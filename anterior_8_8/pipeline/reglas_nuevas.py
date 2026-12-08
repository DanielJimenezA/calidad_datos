"""Reglas que completan el modelo de seis dimensiones.

El catálogo heredado sólo cubría completitud, validez y consistencia, pese a
que el alcance declarado del tablero incluía unicidad, integridad referencial y
oportunidad. Estas tres dimensiones quedaban sin una sola regla, así que el
tablero no podía reportarlas. Aquí se añaden tres reglas por módulo.

Requieren contexto de archivo completo o catálogo externo, por eso el motor las
evalúa con el objeto `Contexto` (pipeline/motor.py) y no sólo con la fila.
"""

from __future__ import annotations

from .config import MODULOS

PLANTILLAS = [
    {
        "sufijo": "INT-01",
        "variable": "CLUES",
        "regla": "La CLUES debe existir en el catálogo oficial de unidades",
        "tipo": "clues_catalogo",
        "dimension": "integrity",
    },
    {
        "sufijo": "UNQ-01",
        "variable": "CLAVE_REGISTRO",
        "regla": "La clave del registro no debe repetirse dentro del módulo",
        "tipo": "clave_unica",
        "dimension": "uniqueness",
    },
    {
        "sufijo": "TMP-01",
        "variable": "FECHA_EVENTO",
        "regla": "La fecha del evento debe ser plausible y no posterior al corte",
        "tipo": "fecha_en_ventana",
        "dimension": "timeliness",
    },
]


def reglas_nuevas_por_modulo():
    """Construye las reglas nuevas para los cinco módulos."""
    salida = {}
    for modulo, cfg in MODULOS.items():
        reglas = []
        for plantilla in PLANTILLAS:
            regla = dict(plantilla)
            regla["id"] = f"{cfg['codigo']}-{regla.pop('sufijo')}"
            regla["informativa"] = False
            regla["origen"] = "v9.0"
            if regla["tipo"] == "fecha_en_ventana":
                regla["variable"] = cfg["fecha_evento"]
            if regla["tipo"] == "clave_unica":
                regla["campos_clave"] = list(cfg["clave_registro"])
            reglas.append(regla)
        salida[modulo] = reglas
    return salida
