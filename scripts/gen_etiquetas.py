"""Genera pipeline/etiquetas_variables.py desde los diccionarios institucionales.

Lee los dos archivos de diccionario de variables entregados por la institución
y construye, para cada variable del catálogo de reglas, el nombre con el que se
muestra en el aplicativo. Se conserva como evidencia de trazabilidad: ninguna
etiqueta fue redactada a mano.

Fuentes:
  MoCE_diccionario_variables.xlsx   hoja mc_productividad_consultas_v3
  PHEDS_diccionario_variables.xlsx  hojas MV_CIRUGIA, MV_INGRESO_EGRESO_HOSPITAL,
                                          MV_INGRESO_EGRESO_UCI,
                                          MV_INGRESO_EGRESO_URGENCIAS

Columnas usadas: LAYOUT (nombre técnico) y APLICATIVO (nombre a mostrar).
"""

import sys
import unicodedata
from pathlib import Path

from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline.config import MODULOS  # noqa: E402
from pipeline.reglas import construir_catalogo  # noqa: E402

ENTRADA = Path("/mnt/user-data/uploads")
DESTINO = Path(__file__).resolve().parents[1] / "pipeline/etiquetas_variables.py"

HOJAS_PHEDS = {
    "MV_CIRUGIA": "Cirugías",
    "MV_INGRESO_EGRESO_HOSPITAL": "Egresos",
    "MV_INGRESO_EGRESO_UCI": "Egresos UCI",
    "MV_INGRESO_EGRESO_URGENCIAS": "Urgencias",
}

# Correspondencia entre el nombre canónico que usa el motor y el nombre del
# layout v3 de MOCE, para las variables cuyo nombre técnico cambió.
EQUIVALENCIAS_MOCE = {
    "FECHA_ATENCION": "FEC_ATENCION",
    "PACIENTE_SEXO": "DES_PACIENTE_SEXO",
    "PESO": "NUM_PESO",
    "TALLA": "NUM_TALLA",
    "PRESION_SISTOLICA": "NUM_PRESION_SISTOLICA",
    "PRESION_DIASISTOLICA": "NUM_PRESION_DIASTOLICA",
    "FRECUENCIA_CARDIACA": "NUM_FREC_CARDIACA",
    "FRECUENCIA_RESPIRATORIA": "NUM_FREC_RESPIRATORIA",
    "TEMPERATURA": "NUM_TEMPERATURA",
    "10_PRINCIPAL": "CVE_CIE_10_PRINCIPAL",
}

# Variables sintéticas: las calcula el analizador, no vienen de ningún layout.
ETIQUETAS_SINTETICAS = {
    "CLAVE_REGISTRO": "Clave del registro",
    "Horas de sala": "Horas de sala",
}


def normalizar(texto):
    descompuesto = unicodedata.normalize("NFKD", str(texto or ""))
    sin_acentos = "".join(c for c in descompuesto if not unicodedata.combining(c))
    return sin_acentos.strip().upper().replace(" ", "_").replace("-", "_")


def leer_hoja(hoja, columna_layout, columna_aplicativo):
    filas = list(hoja.iter_rows(values_only=True))
    encabezado = [str(c).strip() if c else "" for c in filas[0]]
    i_layout = encabezado.index(columna_layout)
    i_aplicativo = encabezado.index(columna_aplicativo)
    salida = {}
    for fila in filas[1:]:
        if not fila or not fila[i_layout]:
            continue
        etiqueta = str(fila[i_aplicativo]).strip() if fila[i_aplicativo] else ""
        if etiqueta:
            salida[normalizar(fila[i_layout])] = etiqueta
    return salida


def cargar_diccionarios():
    diccionarios = {}
    moce = load_workbook(ENTRADA / "1c1edbc4-MoCE_diccionario_variables.xlsx", read_only=True)
    diccionarios["MOCE"] = leer_hoja(
        moce["mc_productividad_consultas_v3"], "Layout", "Aplicativo"
    )
    pheds = load_workbook(ENTRADA / "e8bce19d-PHEDS_diccionario_variables.xlsx", read_only=True)
    for hoja, modulo in HOJAS_PHEDS.items():
        diccionarios[modulo] = leer_hoja(pheds[hoja], "LAYOUT", "APLICATIVO")
    return diccionarios


def main():
    diccionarios = cargar_diccionarios()
    catalogo = construir_catalogo()

    etiquetas = {}
    sin_equivalencia = []
    for modulo, reglas in catalogo.items():
        candidatas = sorted({r["variable"] for r in reglas})
        por_modulo = {}
        layout = diccionarios[modulo]
        for variable in candidatas:
            if variable in ETIQUETAS_SINTETICAS:
                por_modulo[variable] = ETIQUETAS_SINTETICAS[variable]
                continue
            # Se prueban: el nombre canónico, sus alias declarados y la
            # equivalencia explícita con el layout nuevo de MOCE.
            nombres = [variable]
            nombres.extend(MODULOS[modulo]["variables"].get(variable, []))
            if modulo == "MOCE" and variable in EQUIVALENCIAS_MOCE:
                nombres.append(EQUIVALENCIAS_MOCE[variable])
            encontrada = next(
                (layout[normalizar(n)] for n in nombres if normalizar(n) in layout), None
            )
            if encontrada:
                por_modulo[variable] = encontrada
            else:
                sin_equivalencia.append((modulo, variable))
        etiquetas[modulo] = por_modulo

    lineas = [
        '"""Nombre de cada variable tal como se muestra en el aplicativo.',
        "",
        "GENERADO por gen_etiquetas.py desde los diccionarios de variables",
        "institucionales (columna APLICATIVO). No editar a mano: corregir el",
        "diccionario de origen y volver a generar.",
        "",
        "El nombre técnico se conserva en el campo `variable` de cada regla porque",
        "es la llave con la que se resuelve la columna del archivo de origen. Esto",
        "es sólo la etiqueta de presentación.",
        '"""',
        "",
        "ETIQUETAS_VARIABLE = {",
    ]
    for modulo, mapa in etiquetas.items():
        lineas.append(f"    {modulo!r}: {{")
        for variable, etiqueta in sorted(mapa.items()):
            lineas.append(f"        {variable!r}: {etiqueta!r},")
        lineas.append("    },")
    lineas.append("}")
    lineas.append("")
    lineas.append("")
    lineas.append("def etiqueta_de(modulo, variable):")
    lineas.append('    """Etiqueta de presentación; el nombre técnico si no hay equivalencia."""')
    lineas.append("    return ETIQUETAS_VARIABLE.get(modulo, {}).get(variable, variable)")
    lineas.append("")

    DESTINO.write_text("\n".join(lineas), encoding="utf-8")
    total = sum(len(v) for v in etiquetas.values())
    print(f"Escrito {DESTINO}")
    print(f"  {total} etiquetas en {len(etiquetas)} módulos")
    if sin_equivalencia:
        print(f"  SIN equivalencia ({len(sin_equivalencia)}):")
        for modulo, variable in sin_equivalencia:
            print(f"    {modulo}/{variable}")
    else:
        print("  todas las variables del catálogo tienen equivalencia")


if __name__ == "__main__":
    main()
