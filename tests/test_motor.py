"""Pruebas del motor de reglas, centradas en los defectos corregidos.

Ejecutar:  python tests/test_motor.py
"""

from __future__ import annotations

import sys
from datetime import date, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pipeline.config import MODULOS  # noqa: E402
from pipeline.motor import (  # noqa: E402
    CUMPLE,
    NO_APLICA,
    NO_CUMPLE,
    Contexto,
    eval_regla,
    fecha_nacimiento_desde_curp,
    hora,
)
from pipeline.reglas import construir_catalogo, validar_catalogo  # noqa: E402

fallos = []


def comprobar(descripcion, obtenido, esperado):
    if obtenido != esperado:
        fallos.append(f"{descripcion}: esperado {esperado!r}, obtenido {obtenido!r}")


def regla(modulo, regla_id):
    for r in construir_catalogo()[modulo]:
        if r["id"] == regla_id:
            return r
    raise AssertionError(f"No existe {modulo}/{regla_id}")


def contexto(modulo, columnas=None, **extra):
    variables = list(MODULOS[modulo]["variables"])
    mapa = {v: v for v in variables}
    if columnas:
        mapa.update(columnas)
    return Contexto(modulo=modulo, columnas=mapa, **extra)


# --- 1. El catálogo se valida y ya no admite variables sin declarar ---------
validar_catalogo()

catalogo = construir_catalogo()
ids_moce = [r["id"] for r in catalogo["MOCE"]]
comprobar("MOC-82 aparece una sola vez", ids_moce.count("MOC-82"), 1)
comprobar("MOC-86 aparece una sola vez", ids_moce.count("MOC-86"), 1)

# --- 2. Las reglas de MOCE que reprobaban el 100% ahora miden ---------------
ctx = contexto("MOCE")
fila_buena = {
    "CVE_MATRICULA": "A1234567",
    "DES_SERVICIO": "MEDICINA FAMILIAR",
    "HORA_CITA": "09:30",
    "INI_ATENCION": "09:35:00",
    "FIN_ATENCION": "10:05:00",
    "DES_OCASION_SERVICIO_DIAG_PRINCIPAL": "PRIMERA VEZ",
}
for rid in ("MOC-80", "MOC-81", "MOC-83", "MOC-84", "MOC-85"):
    comprobar(
        f"{rid} cumple con dato válido",
        eval_regla(regla("MOCE", rid), fila_buena, ctx).estado,
        CUMPLE,
    )
comprobar(
    "MOC-82 cumple cuando INI_ATENCION está informado",
    eval_regla(regla("MOCE", "MOC-82"), fila_buena, ctx).estado,
    CUMPLE,
)
comprobar(
    "MOC-86 cumple cuando fin es posterior a inicio",
    eval_regla(regla("MOCE", "MOC-86"), fila_buena, ctx).estado,
    CUMPLE,
)

# Y siguen detectando los problemas reales.
comprobar(
    "MOC-80 rechaza matrícula con espacios",
    eval_regla(regla("MOCE", "MOC-80"), {**fila_buena, "CVE_MATRICULA": "A 123"}, ctx).estado,
    NO_CUMPLE,
)
comprobar(
    "MOC-80 rechaza matrícula de más de 12 caracteres",
    eval_regla(
        regla("MOCE", "MOC-80"), {**fila_buena, "CVE_MATRICULA": "A" * 13}, ctx
    ).estado,
    NO_CUMPLE,
)
comprobar(
    "MOC-83 rechaza hora inválida",
    eval_regla(regla("MOCE", "MOC-83"), {**fila_buena, "HORA_CITA": "25:90"}, ctx).estado,
    NO_CUMPLE,
)
comprobar(
    "MOC-83 rechaza hora vacía",
    eval_regla(regla("MOCE", "MOC-83"), {**fila_buena, "HORA_CITA": ""}, ctx).estado,
    NO_CUMPLE,
)
comprobar(
    "MOC-86 detecta fin anterior al inicio",
    eval_regla(
        regla("MOCE", "MOC-86"), {**fila_buena, "FIN_ATENCION": "08:00"}, ctx
    ).estado,
    NO_CUMPLE,
)
comprobar(
    "MOC-82 no aplica si INI_ATENCION está vacío",
    eval_regla(
        regla("MOCE", "MOC-82"), {**fila_buena, "INI_ATENCION": None}, ctx
    ).estado,
    NO_APLICA,
)

# --- 3. La secuencia horaria se compara como hora, no como fecha -----------
ctx_cir = contexto("Cirugías")
base_cir = {
    "Estatus de la solicitud": "Realizada",
    "Hora de entrada a sala": "08:00",
    "Hora de inicio de cirugía": "08:15",
    "Hora de término de cirugía": "09:40",
    "Hora de salida de sala": "09:55",
}
comprobar(
    "CIR-23 cumple con secuencia en orden",
    eval_regla(regla("Cirugías", "CIR-23"), base_cir, ctx_cir).estado,
    CUMPLE,
)
comprobar(
    "CIR-23 acepta horas como objetos time",
    eval_regla(
        regla("Cirugías", "CIR-23"),
        {
            "Hora de entrada a sala": time(8, 0),
            "Hora de inicio de cirugía": time(8, 15),
            "Hora de término de cirugía": time(9, 40),
            "Hora de salida de sala": time(9, 55),
        },
        ctx_cir,
    ).estado,
    CUMPLE,
)
comprobar(
    "CIR-23 acepta fracciones de día de Excel",
    eval_regla(
        regla("Cirugías", "CIR-23"),
        {
            "Hora de entrada a sala": 0.25,
            "Hora de inicio de cirugía": 0.30,
            "Hora de término de cirugía": 0.40,
            "Hora de salida de sala": 0.45,
        },
        ctx_cir,
    ).estado,
    CUMPLE,
)
desorden = eval_regla(
    regla("Cirugías", "CIR-23"),
    {**base_cir, "Hora de término de cirugía": "07:00"},
    ctx_cir,
)
comprobar("CIR-23 detecta desorden real", desorden.estado, NO_CUMPLE)
medianoche = eval_regla(
    regla("Cirugías", "CIR-23"),
    {
        "Hora de entrada a sala": "23:00",
        "Hora de inicio de cirugía": "23:30",
        "Hora de término de cirugía": "00:40",
        "Hora de salida de sala": "01:00",
    },
    ctx_cir,
)
comprobar(
    "CIR-23 distingue el posible cruce de medianoche",
    medianoche.codigo,
    "secuencia_posible_medianoche",
)
comprobar(
    "CIR-23 no aplica si falta una hora",
    eval_regla(
        regla("Cirugías", "CIR-23"),
        {**base_cir, "Hora de salida de sala": None},
        ctx_cir,
    ).estado,
    NO_APLICA,
)

# --- 4. Reglas nuevas: integridad, unicidad y oportunidad ------------------
ctx_int = contexto("Urgencias", clues_catalogo={"CSIMB003511"})
comprobar(
    "URG-INT-01 acepta CLUES del catálogo",
    eval_regla(regla("Urgencias", "URG-INT-01"), {"CLUES": "CSIMB003511"}, ctx_int).estado,
    CUMPLE,
)
comprobar(
    "URG-INT-01 detecta CLUES fuera de catálogo",
    eval_regla(regla("Urgencias", "URG-INT-01"), {"CLUES": "ZZIMB999999"}, ctx_int).estado,
    NO_CUMPLE,
)
comprobar(
    "URG-INT-01 no aplica sin catálogo cargado",
    eval_regla(
        regla("Urgencias", "URG-INT-01"), {"CLUES": "CSIMB003511"}, contexto("Urgencias")
    ).estado,
    NO_APLICA,
)

ctx_unq = contexto("Urgencias", conteo_claves={"A1": 1, "A2": 3})
comprobar(
    "URG-UNQ-01 acepta clave única",
    eval_regla(
        regla("Urgencias", "URG-UNQ-01"), {"__CLAVE_REGISTRO__": "A1"}, ctx_unq
    ).estado,
    CUMPLE,
)
comprobar(
    "URG-UNQ-01 detecta clave duplicada",
    eval_regla(
        regla("Urgencias", "URG-UNQ-01"), {"__CLAVE_REGISTRO__": "A2"}, ctx_unq
    ).estado,
    NO_CUMPLE,
)

ctx_tmp = contexto("Urgencias", corte=date(2026, 11, 18))
comprobar(
    "URG-TMP-01 acepta fecha dentro de ventana",
    eval_regla(
        regla("Urgencias", "URG-TMP-01"),
        {"FECHA_HORA_INGRESO": "2026-11-10 08:00"},
        ctx_tmp,
    ).estado,
    CUMPLE,
)
futura = eval_regla(
    regla("Urgencias", "URG-TMP-01"),
    {"FECHA_HORA_INGRESO": "2026-12-09 08:00"},
    ctx_tmp,
)
comprobar("URG-TMP-01 detecta fecha futura", futura.estado, NO_CUMPLE)
comprobar("URG-TMP-01 codifica el motivo", futura.codigo, "fecha_futura")
comprobar(
    "URG-TMP-01 detecta fecha fuera de ventana",
    eval_regla(
        regla("Urgencias", "URG-TMP-01"),
        {"FECHA_HORA_INGRESO": "1998-01-01"},
        ctx_tmp,
    ).codigo,
    "fecha_fuera_de_ventana",
)

# --- 5. Utilidades ---------------------------------------------------------
comprobar("hora admite HH:MM:SS", hora("23:59:58"), time(23, 59, 58))
comprobar("hora admite HHMMSS", hora("235958"), time(23, 59, 58))
comprobar("hora rechaza texto", hora("tarde"), None)
comprobar(
    "fecha de nacimiento desde CURP resuelve el siglo",
    fecha_nacimiento_desde_curp("HEGA850315HDFXXX01", __import__("pandas").Timestamp("2026-01-01")).strftime("%Y-%m-%d"),
    "1985-03-15",
)

# --- 6. Consistencia CURP --------------------------------------------------
ctx_egr = contexto("Egresos")
fila_egr = {
    "PAC_CURP": "HEGA850315HDFRRR01",
    "PAC_FECHANAC": "1985-03-15",
    "PAC_SEXO": "M",
    "PAC_EDAD_ANO": 40,
    "FECHA_HORA_INGRESO": "2026-01-10",
}
comprobar(
    "EGR-11 valida nacimiento contra CURP",
    eval_regla(regla("Egresos", "EGR-11"), fila_egr, ctx_egr).estado,
    CUMPLE,
)
comprobar(
    "EGR-11 detecta nacimiento que no coincide",
    eval_regla(
        regla("Egresos", "EGR-11"), {**fila_egr, "PAC_FECHANAC": "1990-01-01"}, ctx_egr
    ).estado,
    NO_CUMPLE,
)
comprobar(
    "EGR-12 traduce M del dato a H del CURP",
    eval_regla(regla("Egresos", "EGR-12"), fila_egr, ctx_egr).estado,
    CUMPLE,
)
comprobar(
    "EGR-12 detecta sexo discordante",
    eval_regla(regla("Egresos", "EGR-12"), {**fila_egr, "PAC_SEXO": "F"}, ctx_egr).estado,
    NO_CUMPLE,
)
comprobar(
    "EGR-14 valida la edad derivada del CURP",
    eval_regla(regla("Egresos", "EGR-14"), fila_egr, ctx_egr).estado,
    CUMPLE,
)
comprobar(
    "EGR-14 detecta edad inconsistente",
    eval_regla(
        regla("Egresos", "EGR-14"), {**fila_egr, "PAC_EDAD_ANO": 12}, ctx_egr
    ).estado,
    NO_CUMPLE,
)

if fallos:
    print(f"FALLOS: {len(fallos)}")
    for linea in fallos:
        print("  - " + linea)
    raise SystemExit(1)
print("Todas las comprobaciones del motor pasaron.")
