"""Guardián de salud del catálogo de reglas.

Una regla que reprueba el 100% de los registros en todas las unidades del país
no está midiendo la calidad del dato: casi siempre señala un defecto en la
propia regla o en el mapeo de columnas. En v8.4 ocurrió con cinco reglas de
MOCE y con CIR-23, y el efecto fue que el cumplimiento publicado de MOCE cayó
de 98.06% a 70.82% por un defecto de software, no por los datos.

Este módulo clasifica cada regla en:
  ok          : mide con normalidad.
  sospechosa  : incumplimiento total o nulo en todas las unidades evaluadas.
  sin_evaluar : nunca produjo una evaluación (sólo NO APLICA).
  informativa : por construcción no puede detectar un problema.

Las reglas sospechosas, sin evaluar e informativas quedan fuera del Data
Quality Score y se publican en un panel propio del tablero, de modo que nadie
las pierda de vista ni contaminen el indicador ejecutivo.
"""

from __future__ import annotations

# Mínimos para no marcar como sospechosa una regla con poquísima evidencia.
MIN_EVALUACIONES = 1000
MIN_UNIDADES = 5

ESTADOS = ("ok", "sospechosa", "sin_evaluar", "informativa")


def evaluar_salud(regla, evaluaciones, no_cumple, unidades_evaluadas):
    """Clasifica una regla a partir de sus agregados de todo el periodo."""
    if regla.get("informativa"):
        return (
            "informativa",
            "La regla sólo puede devolver CUMPLE o NO APLICA, así que no "
            "detecta incumplimientos. Se excluye del score.",
        )
    if evaluaciones == 0:
        return (
            "sin_evaluar",
            "La regla no produjo ninguna evaluación: todos los registros "
            "resultaron NO APLICA. Revise la condición o el mapeo de columnas.",
        )
    if (
        no_cumple == evaluaciones
        and evaluaciones >= MIN_EVALUACIONES
        and unidades_evaluadas >= MIN_UNIDADES
    ):
        return (
            "sospechosa",
            f"Reprueba el 100% de {evaluaciones:,} evaluaciones en "
            f"{unidades_evaluadas} unidades. Un incumplimiento universal "
            "indica defecto de regla o de mapeo antes que un problema de "
            "captura. Se excluye del score hasta su validación.",
        )
    return "ok", ""


def analizar_salud(catalogo, agregados_por_regla):
    """Aplica el guardián a todo el catálogo.

    agregados_por_regla: {(modulo, regla_id): {"evaluaciones","no_cumple","unidades"}}
    Devuelve {(modulo, regla_id): {"estado","motivo", ...agregados}}
    """
    salida = {}
    for modulo, reglas in catalogo.items():
        for regla in reglas:
            clave = (modulo, regla["id"])
            agg = agregados_por_regla.get(
                clave, {"evaluaciones": 0, "no_cumple": 0, "unidades": 0}
            )
            estado, motivo = evaluar_salud(
                regla, agg["evaluaciones"], agg["no_cumple"], agg["unidades"]
            )
            salida[clave] = {
                "estado": estado,
                "motivo": motivo,
                "evaluaciones": agg["evaluaciones"],
                "no_cumple": agg["no_cumple"],
                "unidades": agg["unidades"],
            }
    return salida


def cuenta_para_score(estado):
    """Sólo las reglas sanas participan en el Data Quality Score."""
    return estado == "ok"
