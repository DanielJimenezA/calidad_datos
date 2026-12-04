"""Ejecuta el análisis de calidad de los cinco módulos y publica el cubo.

Flujo:
  1. Identifica los cinco archivos de entrada en la carpeta indicada.
  2. Valida el catálogo de reglas antes de leer un solo registro.
  3. Evalúa cada módulo, escribiendo el detalle a Parquet privado por lotes.
  4. Clasifica la salud de cada regla y arma meta.json y los cubos del tablero.
  5. Exporta el Excel consolidado de resúmenes y muestras.

Ejemplos:
    python scripts/analizar_calidad.py --entrada C:\\fuentes --salida C:\\salidas
    python scripts/analizar_calidad.py --entrada ./fuentes --solo-validar

A diferencia de v8.4 no requiere Tkinter: funciona en terminal, en VS Code y en
tareas programadas. Con --dialogos usa los cuadros de selección de archivos.
"""

from __future__ import annotations

import argparse
import json
import sys
import traceback
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline.analizador import (  # noqa: E402
    a_listas,
    agregados_salud,
    analizar_modulo,
)
from pipeline.config import MODULOS, ORDEN_MODULOS  # noqa: E402
from pipeline.cubo import (  # noqa: E402
    Diccionario,
    construir_cubo,
    construir_meta,
    escribir_json,
    ordenar_modulos,
)
from pipeline.exportar import EscritorParquet, exportar_excel  # noqa: E402
from pipeline.lectura import identificar_archivos, validar_identificacion  # noqa: E402
from pipeline.reglas import validar_catalogo  # noqa: E402
from pipeline.salud import analizar_salud  # noqa: E402


def cargar_catalogo_unidades(ruta):
    ruta = Path(ruta)
    if not ruta.exists():
        return {}
    with ruta.open(encoding="utf-8") as archivo:
        datos = json.load(archivo)
    return {
        str(u.get("clues", "")).strip().upper(): u
        for u in datos.get("unidades", [])
    }


def seleccionar_con_dialogos():
    import tkinter as tk
    from tkinter import filedialog

    raiz = tk.Tk()
    raiz.withdraw()
    raiz.attributes("-topmost", True)
    entrada = filedialog.askdirectory(title="Carpeta con los cinco archivos")
    salida = (
        filedialog.askdirectory(title="Carpeta de salida privada") if entrada else ""
    )
    raiz.destroy()
    return (Path(entrada) if entrada else None, Path(salida) if salida else None)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--entrada", help="Carpeta con los cinco archivos de origen")
    parser.add_argument(
        "--salida",
        help="Carpeta privada de salida (Excel y auditoria_privada/). "
        "Debe quedar fuera del repositorio publicado.",
    )
    parser.add_argument(
        "--datos",
        default="data",
        help="Carpeta data/ del tablero donde se publica el cubo (por omisión: data)",
    )
    parser.add_argument(
        "--corte",
        help="Fecha de corte AAAA-MM-DD para la dimensión de oportunidad "
        "(por omisión: hoy)",
    )
    parser.add_argument(
        "--solo-validar",
        action="store_true",
        help="Valida catálogo y archivos sin procesar registros",
    )
    parser.add_argument(
        "--sin-detalle",
        action="store_true",
        help="No escribe el detalle privado en Parquet",
    )
    parser.add_argument("--dialogos", action="store_true", help="Usar cuadros Tkinter")
    args = parser.parse_args()

    entrada = Path(args.entrada) if args.entrada else None
    salida = Path(args.salida) if args.salida else None
    if args.dialogos or entrada is None:
        elegidas = seleccionar_con_dialogos()
        entrada = entrada or elegidas[0]
        salida = salida or elegidas[1]
    if entrada is None:
        parser.error("Indique --entrada o use --dialogos")
    salida = salida or entrada / "salidas_privadas"

    corte = (
        date.fromisoformat(args.corte) if args.corte else date.today()
    )

    print("=" * 78)
    print("EDS · Análisis de calidad de datos institucionales")
    print("=" * 78)

    # El catálogo se valida antes de leer datos: una regla que evalúe una
    # variable no declarada es un defecto de software, no un dato sucio.
    catalogo = validar_catalogo()
    print(f"Catálogo válido: {sum(len(v) for v in catalogo.values())} reglas")

    encontrados, _ = identificar_archivos(entrada)
    validar_identificacion(encontrados)
    for modulo in ORDEN_MODULOS:
        print(f"  {modulo:12} -> {encontrados[modulo].name}")
    if args.solo_validar:
        print("\nValidación completa. No se procesaron registros.")
        return 0

    catalogo_unidades = cargar_catalogo_unidades(
        Path(args.datos) / "catalogos" / "unidades.json"
    )
    clues_catalogo = set(catalogo_unidades)
    if not clues_catalogo:
        print("Aviso: sin catálogo de unidades; las reglas de integridad no aplican.")

    carpeta_privada = salida / "auditoria_privada"
    resultados = {}
    escritores = {}
    advertencias = []

    for modulo in ORDEN_MODULOS:
        archivo = encontrados[modulo]
        print(f"\n--- {modulo} ({archivo.name})")
        escritor = None
        if not args.sin_detalle:
            escritor = EscritorParquet(
                carpeta_privada / f"{modulo.replace(' ', '_')}_Resultados.parquet"
            )
            escritores[modulo] = escritor
        resultado = analizar_modulo(
            modulo=modulo,
            ruta=archivo,
            catalogo=catalogo,
            clues_catalogo=clues_catalogo,
            corte=corte,
            escritor_detalle=escritor,
            progreso=lambda hechos, total: print(f"    {hechos:,}/{total:,}"),
        )
        if escritor:
            escritor.cerrar()
        resultados[modulo] = resultado
        print(
            f"    {resultado.registros:,} registros · "
            f"{resultado.detalle_filas:,} incumplimientos · "
            f"{resultado.registros_sin_fecha:,} sin fecha clínica"
        )
        if resultado.variables_faltantes:
            advertencias.append(
                f"{modulo}: el archivo no trae "
                f"{', '.join(resultado.variables_faltantes)}."
            )
        for nota in resultado.reglas_no_evaluables:
            advertencias.append(
                f"{modulo}/{nota['regla']}: no evaluable, faltan "
                f"{', '.join(nota['variables_ausentes'])}."
            )

    # Salud de reglas sobre el conjunto completo.
    agregados = {}
    for resultado in resultados.values():
        agregados.update(agregados_salud(resultado))
    salud = analizar_salud(catalogo, agregados)
    evaluadas = set()
    for resultado in resultados.values():
        evaluadas |= resultado.reglas_evaluadas
    for clave, datos in salud.items():
        if clave not in evaluadas:
            datos["estado"] = "sin_datos"
            datos["motivo"] = (
                "La regla no se evaluó en esta ejecución: faltan variables en el "
                "archivo de origen."
            )
    for (modulo, regla_id), datos in salud.items():
        if datos["estado"] == "sospechosa":
            advertencias.append(
                f"{modulo}/{regla_id} quedó fuera del score: {datos['motivo']}"
            )

    # Publicación del cubo.
    grupos_s, incidencias_s, grupos_m, incidencias_m = [], [], [], []
    for resultado in resultados.values():
        g, i = a_listas(resultado, mensual=False)
        grupos_s.extend(g)
        incidencias_s.extend(i)
        g, i = a_listas(resultado, mensual=True)
        grupos_m.extend(g)
        incidencias_m.extend(i)

    dicc_modulos = Diccionario(ordenar_modulos(MODULOS))
    dicc_entidades = Diccionario(
        sorted({g["entidad"] for g in grupos_s} | {g["entidad"] for g in grupos_m})
    )
    dicc_unidades = Diccionario(
        sorted({g["clues"] for g in grupos_s} | {g["clues"] for g in grupos_m})
    )
    dicc_sem = Diccionario(sorted({g["periodo"] for g in grupos_s}))
    dicc_men = Diccionario(sorted({g["periodo"] for g in grupos_m}))

    semana_corte = f"{corte.isocalendar()[0]}-S{corte.isocalendar()[1]:02d}"
    mes_corte = corte.strftime("%Y-%m")
    periodos = {
        "semanal": dicc_sem.valores,
        "mensual": dicc_men.valores,
        "corte": corte.isoformat(),
        "semana_corte": semana_corte,
        "mes_corte": mes_corte,
        "posteriores_al_corte": {
            "semanal": [p for p in dicc_sem.valores if p > semana_corte],
            "mensual": [p for p in dicc_men.valores if p > mes_corte],
        },
    }
    cobertura = {
        "registros_totales": {m: r.registros for m, r in resultados.items()},
        "registros_sin_fecha": {
            m: r.registros_sin_fecha for m, r in resultados.items()
        },
        "campo_fecha": {m: MODULOS[m]["fecha_evento"] for m in resultados},
        "nota": (
            "Los registros sin fecha clínica válida no forman parte de ninguna "
            "serie temporal, pero sí del universo evaluado."
        ),
    }
    fuente = {
        "origen": "procesamiento_v9",
        "corte": corte.isoformat(),
        "archivos": {m: Path(r.archivo).name for m, r in resultados.items()},
        "lectura": {m: r.diagnostico_lectura for m, r in resultados.items()},
    }

    meta, indice_reglas = construir_meta(
        catalogo=catalogo,
        salud=salud,
        dicc_modulos=dicc_modulos,
        dicc_entidades=dicc_entidades,
        dicc_unidades=dicc_unidades,
        periodos=periodos,
        catalogo_unidades=catalogo_unidades,
        cobertura=cobertura,
        fuente=fuente,
        advertencias=list(dict.fromkeys(advertencias)),
    )
    destino = Path(args.datos)
    escribir_json(destino / "meta.json", meta, compacto=False)
    escribir_json(
        destino / "cubo_semanal.json",
        construir_cubo(
            grupos_s, incidencias_s, indice_reglas, dicc_sem, dicc_modulos,
            dicc_entidades, dicc_unidades, evaluadas,
        ),
    )
    escribir_json(
        destino / "cubo_mensual.json",
        construir_cubo(
            grupos_m, incidencias_m, indice_reglas, dicc_men, dicc_modulos,
            dicc_entidades, dicc_unidades, evaluadas,
        ),
    )

    marca = datetime.now().strftime("%Y%m%d_%H%M%S")
    ruta_excel = salida / f"calidad_5_modulos_{marca}.xlsx"
    exportar_excel(
        ruta_excel,
        resultados,
        catalogo,
        salud,
        {m: e.muestra for m, e in escritores.items()},
    )

    print("\n" + "=" * 78)
    print("RESULTADO")
    print("=" * 78)
    print(f"Cubo publicado en      {destino}")
    print(f"Excel consolidado      {ruta_excel}")
    if escritores:
        print(f"Detalle privado        {carpeta_privada}")
    print(f"Salud del catálogo     {meta['salud_resumen']}")
    for texto in meta["advertencias"]:
        print(f"  aviso: {texto}")
    print("\nNo publique la carpeta privada ni el Excel en el repositorio.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:  # noqa: BLE001
        print("\n" + "=" * 78)
        print("ERROR")
        print("=" * 78)
        print(str(exc))
        traceback.print_exc()
        raise SystemExit(1)
