"""Migra los datos publicados por v8.4 al contrato de datos v9.

Permite que el tablero nuevo funcione con el último corte disponible sin volver
a procesar las cinco fuentes clínicas, que no forman parte del repositorio.

Correcciones aplicadas durante la migración
-------------------------------------------
1. Doble conteo por identificadores repetidos. En v8.4 los IDs MOC-82 y MOC-86
   aparecían dos veces en el catálogo, así que cada registro se evaluaba dos
   veces contra ellos y sus conteos salieron al doble (1,167,166 NO APLICA
   frente a 583,583 registros). Aquí se detecta la fila cuyo total es
   exactamente el doble de los registros del grupo y se divide entre dos.
2. Periodos posteriores a la fecha de corte. El corte declara 2026-11-18 y la
   serie contiene 2026-S49 y 2026-S50, además de 2026-12, sin que existan
   2026-S47 ni 2026-S48. Se marcan en meta.json para que el tablero los
   señale y los excluya del rango por omisión.
3. Reglas incorporadas en v9 (integridad, unicidad y oportunidad). No existen
   en los datos migrados, así que se publican con estado sin_datos en lugar de
   aparentar un cumplimiento perfecto.

Uso
---
    python scripts/migrar_v8_a_v9.py --origen ruta/a/data_v8 --destino data
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline.cubo import (  # noqa: E402
    Diccionario,
    construir_cubo,
    construir_meta,
    escribir_json,
    ordenar_modulos,
)
from pipeline.reglas import validar_catalogo  # noqa: E402
from pipeline.salud import analizar_salud  # noqa: E402

SIN_CLUES = "SIN CLUES"


def cargar(ruta):
    with Path(ruta).open(encoding="utf-8") as archivo:
        return json.load(archivo)


def normalizar_clues(valor):
    texto = str(valor or "").strip().upper()
    return texto or SIN_CLUES


def preparar_periodo(historico, campo_periodo, advertencias):
    """Agrupa un histórico v8 en grupos e incidencias, corrigiendo el doble conteo."""
    registros = {}
    for fila in historico["registros"]:
        clave = (
            fila[campo_periodo],
            fila["MODULO"],
            fila["ENTIDAD_CODIGO"],
            normalizar_clues(fila["CLUES"]),
        )
        if clave in registros:
            raise ValueError(f"Grupo repetido en el origen: {clave}")
        registros[clave] = {
            "periodo": clave[0],
            "modulo": clave[1],
            "entidad": clave[2],
            "clues": clave[3],
            "registros": int(fila["REGISTROS"]),
            "afectados": int(fila["REGISTROS_CON_INCUMPLIMIENTO"]),
        }

    incidencias = []
    reglas_evaluadas = set()
    dobles = defaultdict(int)
    inconsistentes = 0
    for fila in historico["reglas"]:
        clave = (
            fila[campo_periodo],
            fila["MODULO"],
            fila["ENTIDAD_CODIGO"],
            normalizar_clues(fila["CLUES"]),
        )
        grupo = registros.get(clave)
        if grupo is None:
            raise ValueError(f"Fila de regla sin grupo: {clave}")
        reglas_evaluadas.add((fila["MODULO"], fila["REGLA_ID"]))
        cumple = int(fila["CUMPLE"])
        no_cumple = int(fila["NO_CUMPLE"])
        no_aplica = int(fila["NO_APLICA"])
        total = cumple + no_cumple + no_aplica
        esperado = grupo["registros"]
        if total == 2 * esperado and esperado:
            no_cumple //= 2
            no_aplica //= 2
            dobles[fila["REGLA_ID"]] += 1
        elif total != esperado:
            inconsistentes += 1
            continue
        incidencias.append(
            {
                "periodo": clave[0],
                "modulo": clave[1],
                "entidad": clave[2],
                "clues": clave[3],
                "regla_id": fila["REGLA_ID"],
                "no_cumple": no_cumple,
                "no_aplica": no_aplica,
            }
        )

    if dobles:
        detalle = ", ".join(f"{k} ({v:,} filas)" for k, v in sorted(dobles.items()))
        advertencias.append(
            "Se corrigió el doble conteo heredado de los identificadores de regla "
            f"repetidos en v8.4: {detalle}. Los conteos se dividieron entre dos."
        )
    if inconsistentes:
        advertencias.append(
            f"Se descartaron {inconsistentes:,} filas de regla cuyo total no "
            "coincidía con los registros del grupo."
        )
    return list(registros.values()), incidencias, reglas_evaluadas


def agregados_por_regla(grupos, incidencias):
    """Calcula evaluaciones, NO CUMPLE y unidades por regla para el guardián."""
    registros_grupo = {
        (g["periodo"], g["modulo"], g["entidad"], g["clues"]): g["registros"]
        for g in grupos
    }
    reglas_por_modulo = defaultdict(set)
    for inc in incidencias:
        reglas_por_modulo[inc["modulo"]].add(inc["regla_id"])

    # Toda regla se evalúa una vez por registro, así que las evaluaciones de una
    # regla son los registros de su módulo menos sus NO APLICA.
    registros_modulo = defaultdict(int)
    unidades_modulo = defaultdict(set)
    for g in grupos:
        registros_modulo[g["modulo"]] += g["registros"]
        unidades_modulo[g["modulo"]].add(g["clues"])

    no_aplica = defaultdict(int)
    no_cumple = defaultdict(int)
    unidades_con_eval = defaultdict(set)
    for inc in incidencias:
        clave = (inc["modulo"], inc["regla_id"])
        no_aplica[clave] += inc["no_aplica"]
        no_cumple[clave] += inc["no_cumple"]
        grupo_registros = registros_grupo[
            (inc["periodo"], inc["modulo"], inc["entidad"], inc["clues"])
        ]
        if grupo_registros - inc["no_aplica"] > 0:
            unidades_con_eval[clave].add(inc["clues"])

    salida = {}
    for modulo, reglas in reglas_por_modulo.items():
        for regla_id in reglas:
            clave = (modulo, regla_id)
            evaluaciones = registros_modulo[modulo] - no_aplica[clave]
            unidades = unidades_con_eval[clave] or unidades_modulo[modulo]
            salida[clave] = {
                "evaluaciones": max(0, evaluaciones),
                "no_cumple": no_cumple[clave],
                "unidades": len(unidades),
            }
    return salida


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--origen",
        default="../calidad_datos_v8/data",
        help="Carpeta data/ publicada por v8.4",
    )
    parser.add_argument("--destino", default="data", help="Carpeta data/ de salida")
    args = parser.parse_args()

    origen = Path(args.origen)
    destino = Path(args.destino)
    advertencias = []

    calidad = cargar(origen / "calidad.json")
    semanal = cargar(origen / "historico_semanal.json")
    mensual = cargar(origen / "historico_mensual.json")
    unidades_catalogo = cargar(origen / "catalogos" / "unidades.json")

    catalogo_unidades = {
        str(u.get("clues", "")).strip().upper(): u
        for u in unidades_catalogo.get("unidades", [])
    }

    catalogo = validar_catalogo()

    grupos_s, incidencias_s, evaluadas_s = preparar_periodo(
        semanal, "SEMANA_ISO", advertencias
    )
    grupos_m, incidencias_m, evaluadas_m = preparar_periodo(
        mensual, "MES", advertencias
    )

    # Diccionarios compartidos por los dos cubos.
    modulos = ordenar_modulos({g["modulo"] for g in grupos_s} | {g["modulo"] for g in grupos_m})
    dicc_modulos = Diccionario(modulos)
    dicc_entidades = Diccionario(
        sorted({g["entidad"] for g in grupos_s} | {g["entidad"] for g in grupos_m})
    )
    dicc_unidades = Diccionario(
        sorted({g["clues"] for g in grupos_s} | {g["clues"] for g in grupos_m})
    )
    dicc_sem = Diccionario(sorted({g["periodo"] for g in grupos_s}))
    dicc_men = Diccionario(sorted({g["periodo"] for g in grupos_m}))

    # Salud de reglas sobre el periodo completo del histórico semanal.
    agg = agregados_por_regla(grupos_s, incidencias_s)
    salud = analizar_salud(catalogo, agg)
    con_datos = set(evaluadas_s) | set(evaluadas_m)
    for clave, datos in salud.items():
        if clave not in con_datos:
            datos["estado"] = "sin_datos"
            datos["motivo"] = (
                "Regla incorporada en v9. Los datos migrados provienen de v8.4 y "
                "no la contienen: reprocese las cinco fuentes para obtenerla."
            )
    nuevas = sum(1 for d in salud.values() if d["estado"] == "sin_datos")
    if nuevas:
        advertencias.append(
            f"{nuevas} reglas nuevas de integridad, unicidad y oportunidad están "
            "declaradas pero sin datos: requieren reprocesar las fuentes."
        )
    sospechosas = [
        f"{m}/{r}" for (m, r), d in salud.items() if d["estado"] == "sospechosa"
    ]
    if sospechosas:
        advertencias.append(
            "Reglas excluidas del score por incumplimiento universal, señal de "
            f"defecto de regla o de mapeo: {', '.join(sorted(sospechosas))}."
        )
    sin_evaluar = [
        f"{m}/{r}" for (m, r), d in salud.items() if d["estado"] == "sin_evaluar"
    ]
    if sin_evaluar:
        advertencias.append(
            "Reglas sin una sola evaluación (todo NO APLICA): "
            f"{', '.join(sorted(sin_evaluar))}."
        )

    # Periodos posteriores al corte declarado.
    corte = calidad["metadata"]["fecha_corte"]
    anio, mes, dia = (int(x) for x in corte.split("-"))
    iso = date(anio, mes, dia).isocalendar()
    semana_corte = f"{iso[0]}-S{iso[1]:02d}"
    mes_corte = f"{anio}-{mes:02d}"
    semanas_futuras = [p for p in dicc_sem.valores if p > semana_corte]
    meses_futuros = [p for p in dicc_men.valores if p > mes_corte]
    if semanas_futuras or meses_futuros:
        advertencias.append(
            "Hay periodos posteriores a la fecha de corte "
            f"{corte}: {', '.join(semanas_futuras + meses_futuros)}. "
            "Provienen de fechas clínicas en el futuro y quedan fuera del rango "
            "inicial del tablero."
        )

    periodos = {
        "semanal": dicc_sem.valores,
        "mensual": dicc_men.valores,
        "corte": corte,
        "semana_corte": semana_corte,
        "mes_corte": mes_corte,
        "posteriores_al_corte": {
            "semanal": semanas_futuras,
            "mensual": meses_futuros,
        },
    }

    registros_modulo = {}
    for fila in calidad.get("resumen_modulos", []):
        registros_modulo[fila["MODULO"]] = int(fila["REGISTROS"])
    cobertura = {
        "registros_totales": registros_modulo,
        "registros_sin_fecha": semanal.get("registros_sin_fecha", {}),
        "campo_fecha": semanal.get("fechas", {}),
        "nota": (
            "Los registros sin fecha clínica válida no forman parte de ninguna "
            "serie temporal. En Cirugías son 21,849 de 63,715 (34.3%), porque la "
            "fecha de agrupación es la de realización y las solicitudes no "
            "realizadas no la tienen."
        ),
    }

    fuente = {
        "origen": "migracion_v8.4",
        "corte": corte,
        "generado_v8": calidad["metadata"].get("generado"),
        "reglas_version_v8": calidad["metadata"].get("reglas_version"),
        "nota": (
            "Datos migrados del último corte de v8.4. El detalle por motivo de "
            "incumplimiento y las dimensiones de integridad, unicidad y "
            "oportunidad requieren reprocesar las cinco fuentes con v9."
        ),
    }

    # Un mismo aviso puede originarse en el histórico semanal y en el mensual.
    advertencias = list(dict.fromkeys(advertencias))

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
        advertencias=advertencias,
    )

    cubo_s = construir_cubo(
        grupos_s, incidencias_s, indice_reglas, dicc_sem, dicc_modulos,
        dicc_entidades, dicc_unidades, evaluadas_s,
    )
    cubo_m = construir_cubo(
        grupos_m, incidencias_m, indice_reglas, dicc_men, dicc_modulos,
        dicc_entidades, dicc_unidades, evaluadas_m,
    )

    escribir_json(destino / "meta.json", meta, compacto=False)
    escribir_json(destino / "cubo_semanal.json", cubo_s)
    escribir_json(destino / "cubo_mensual.json", cubo_m)

    print("Migración terminada")
    for nombre in ("meta.json", "cubo_semanal.json", "cubo_mensual.json"):
        ruta = destino / nombre
        print(f"  {nombre:20} {ruta.stat().st_size:>12,} bytes")
    print(f"  reglas en catálogo    {len(meta['reglas'])}")
    print(f"  grupos semanales      {cubo_s['conteos']['grupos']:,}")
    print(f"  incidencias semanales {cubo_s['conteos']['incidencias']:,}")
    print(f"  omitidas por cero     {cubo_s['conteos']['filas_cero_omitidas']:,}")
    print(f"  salud                 {meta['salud_resumen']}")
    for texto in advertencias:
        print(f"  aviso: {texto}")


if __name__ == "__main__":
    main()
