"""Catálogo unificado de reglas y validación de su integridad.

La auditoría de v8.4 encontró cinco reglas de MOCE que reprobaban el 100% de
los registros porque evaluaban variables que el mapa de columnas no declaraba:
la resolución devolvía None, el valor se leía como nulo y el veredicto era
siempre NO CUMPLE. El defecto era invisible porque la única comprobación de
arranque recorría las variables declaradas, no las que las reglas usan.

`validar_catalogo` cierra ese hueco: recorre cada regla, reúne todas las
variables que necesita (propia, `other`, `curp`, `reference`, `fields`,
`campos_clave`) y falla si alguna no está declarada en config.MODULOS.
"""

from __future__ import annotations

from .catalogo_reglas import REGLAS_HEREDADAS
from .config import DIMENSIONES, MODULOS
from .reglas_nuevas import reglas_nuevas_por_modulo

CLAVES_DE_VARIABLE = ("variable", "other", "curp", "reference")


def construir_catalogo(incluir_nuevas=True):
    """Devuelve {modulo: [regla, ...]} con las reglas heredadas y las nuevas."""
    catalogo = {}
    nuevas = reglas_nuevas_por_modulo() if incluir_nuevas else {}
    for modulo in MODULOS:
        reglas = [dict(r) for r in REGLAS_HEREDADAS.get(modulo, [])]
        reglas.extend(dict(r) for r in nuevas.get(modulo, []))
        catalogo[modulo] = reglas
    return catalogo


def variables_requeridas(regla):
    """Variables canónicas que la regla necesita resolver para evaluarse."""
    requeridas = set()
    for clave in CLAVES_DE_VARIABLE:
        valor = regla.get(clave)
        if isinstance(valor, str):
            requeridas.add(valor)
    for clave in ("fields", "campos_clave"):
        for valor in regla.get(clave, []) or []:
            requeridas.add(valor)
    if regla["tipo"] == "required_if_realizada":
        requeridas.add(regla.get("other", "Estatus de la solicitud"))
    if regla["tipo"] in {"age_weeks", "weeks_age"}:
        requeridas.add(regla.get("years", "PAC_EDAD_ANO"))
        requeridas.add(regla.get("weeks", "PAC_EDAD_SEMANA"))
    # Variables sintéticas que el analizador calcula, no columnas del archivo.
    return {v for v in requeridas if v not in {"CLAVE_REGISTRO", "Horas de sala"}}


def validar_catalogo(catalogo=None):
    """Comprueba la coherencia del catálogo. Lanza ValueError con el detalle."""
    catalogo = catalogo or construir_catalogo()
    problemas = []

    for modulo, reglas in catalogo.items():
        declaradas = set(MODULOS[modulo]["variables"])
        vistos = {}
        for regla in reglas:
            rid = regla["id"]
            if rid in vistos:
                problemas.append(
                    f"{modulo}: el identificador {rid} está repetido; cada regla "
                    "debe evaluarse una sola vez por registro."
                )
            vistos[rid] = regla

            if regla["dimension"] not in DIMENSIONES:
                problemas.append(
                    f"{modulo}/{rid}: dimensión desconocida {regla['dimension']!r}."
                )

            faltantes = sorted(variables_requeridas(regla) - declaradas)
            if faltantes:
                problemas.append(
                    f"{modulo}/{rid}: evalúa variables no declaradas en "
                    f"config.MODULOS: {', '.join(faltantes)}."
                )

    if problemas:
        raise ValueError(
            "El catálogo de reglas es inconsistente:\n- " + "\n- ".join(problemas)
        )
    return catalogo


def reglas_por_id(catalogo=None):
    catalogo = catalogo or construir_catalogo()
    return {
        (modulo, regla["id"]): regla
        for modulo, reglas in catalogo.items()
        for regla in reglas
    }


def resumen_catalogo(catalogo=None):
    """Conteo de reglas por módulo y dimensión, para meta.json y pruebas."""
    catalogo = catalogo or construir_catalogo()
    resumen = {}
    for modulo, reglas in catalogo.items():
        por_dimension = {}
        for regla in reglas:
            por_dimension[regla["dimension"]] = (
                por_dimension.get(regla["dimension"], 0) + 1
            )
        resumen[modulo] = {
            "total": len(reglas),
            "informativas": sum(1 for r in reglas if r["informativa"]),
            "por_dimension": por_dimension,
        }
    return resumen
