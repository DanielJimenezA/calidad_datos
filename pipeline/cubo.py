"""Contrato de datos público: cubo columnar y metadatos.

Problema que resuelve
---------------------
v8.4 publicaba 47 MB de JSON y el tablero descargaba 45.8 MB antes de pintar
el primer píxel, porque cada fila repetía los nombres de sus nueve campos
(33 MB para 189,718 filas de regla). La auditoría comprobó además que para
cada combinación periodo/módulo/entidad/unidad se cumple sin excepción:

    CUMPLE + NO_CUMPLE + NO_APLICA = REGISTROS del grupo

Es decir: cada regla se evalúa exactamente una vez por registro. Por lo tanto
CUMPLE es derivable y sólo hace falta publicar NO_CUMPLE y NO_APLICA, que son
cero en más de la mitad de las filas.

Formato
-------
`grupos` es la tabla de hechos por periodo, módulo, entidad y unidad, con el
número de registros y cuántos tienen al menos un incumplimiento. `incidencias`
es la tabla dispersa: sólo las combinaciones grupo/regla con NO_CUMPLE o
NO_APLICA distintos de cero. Las dimensiones se guardan como índices enteros
hacia los diccionarios de meta.json.

    cumple(g, r)    = grupos.n[g] - no_cumple - no_aplica
    evaluables(g,r) = cumple + no_cumple

El resultado conserva toda la granularidad del original (unidad por regla por
semana) en alrededor de un veinteavo del tamaño.
"""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

from .etiquetas_variables import etiqueta_de
from .config import (
    BANDAS_SCORE,
    DIMENSIONES,
    ENTIDADES_CLUES,
    ORDEN_MODULOS,
    VERSION_MOTOR,
    VERSION_REGLAS,
)

FORMATO_CUBO = "2.0"


class Diccionario:
    """Asigna índices estables a valores de dimensión."""

    def __init__(self, valores_iniciales=()):
        self.valores = []
        self.indices = {}
        for valor in valores_iniciales:
            self.indice(valor)

    def indice(self, valor):
        if valor not in self.indices:
            self.indices[valor] = len(self.valores)
            self.valores.append(valor)
        return self.indices[valor]

    def __len__(self):
        return len(self.valores)


def construir_cubo(grupos, incidencias, indice_reglas, dicc_periodos, dicc_modulos,
                   dicc_entidades, dicc_unidades, reglas_evaluadas):
    """Convierte las listas de agregados en el cubo columnar.

    grupos: [{"periodo","modulo","entidad","clues","registros","afectados"}]
    incidencias: [{"periodo","modulo","entidad","clues","regla_id",
                   "no_cumple","no_aplica"}]
    indice_reglas: {(modulo, regla_id): indice global en meta["reglas"]}
    reglas_evaluadas: conjunto de (modulo, regla_id) que este cubo cubre.

    La tabla de incidencias es dispersa: la ausencia de una fila significa cero
    NO CUMPLE y cero NO APLICA. Esa convención sólo es válida para las reglas
    que el cubo evaluó, porque una regla no procesada también estaría ausente y
    aparentaría un cumplimiento perfecto. Por eso el cubo publica en `reglas`
    los índices que realmente cubre, y todo consumidor debe ignorar el resto.
    """
    clave_grupo = {}
    columnas = {"p": [], "m": [], "e": [], "u": [], "n": [], "b": []}

    for grupo in grupos:
        clave = (grupo["periodo"], grupo["modulo"], grupo["entidad"], grupo["clues"])
        if clave in clave_grupo:
            raise ValueError(f"Grupo duplicado en el cubo: {clave}")
        clave_grupo[clave] = len(columnas["p"])
        columnas["p"].append(dicc_periodos.indice(grupo["periodo"]))
        columnas["m"].append(dicc_modulos.indice(grupo["modulo"]))
        columnas["e"].append(dicc_entidades.indice(grupo["entidad"]))
        columnas["u"].append(dicc_unidades.indice(grupo["clues"]))
        columnas["n"].append(int(grupo["registros"]))
        columnas["b"].append(int(grupo["afectados"]))

    hechos = {"g": [], "r": [], "x": [], "a": []}
    descartadas = 0
    pendientes = []
    for inc in incidencias:
        no_cumple = int(inc["no_cumple"])
        no_aplica = int(inc["no_aplica"])
        if not no_cumple and not no_aplica:
            descartadas += 1
            continue
        clave = (inc["periodo"], inc["modulo"], inc["entidad"], inc["clues"])
        g = clave_grupo.get(clave)
        if g is None:
            raise ValueError(f"Incidencia sin grupo correspondiente: {clave}")
        r = indice_reglas.get((inc["modulo"], inc["regla_id"]))
        if r is None:
            raise ValueError(f"Regla desconocida en incidencias: {inc['regla_id']}")
        pendientes.append((g, r, no_cumple, no_aplica))

    # El cubo se ordena por grupo y regla para que el tablero construya en una
    # pasada el índice de desplazamientos por grupo y consulte cada grupo como
    # un segmento contiguo, sin recorrer toda la tabla.
    pendientes.sort()
    for g, r, no_cumple, no_aplica in pendientes:
        hechos["g"].append(g)
        hechos["r"].append(r)
        hechos["x"].append(no_cumple)
        hechos["a"].append(no_aplica)

    indices_evaluados = sorted(
        indice_reglas[clave] for clave in reglas_evaluadas if clave in indice_reglas
    )

    return {
        "formato": FORMATO_CUBO,
        "grano": "periodo,modulo,entidad,unidad",
        "derivacion": "cumple = n - x - a ; evaluables = cumple + x",
        "reglas": indices_evaluados,
        "orden_incidencias": "grupo,regla",
        "grupos": columnas,
        "incidencias": hechos,
        "conteos": {
            "grupos": len(columnas["p"]),
            "incidencias": len(hechos["g"]),
            "filas_cero_omitidas": descartadas,
        },
    }


def construir_meta(
    catalogo,
    salud,
    dicc_modulos,
    dicc_entidades,
    dicc_unidades,
    periodos,
    catalogo_unidades,
    cobertura,
    fuente,
    advertencias=(),
):
    """Arma meta.json: diccionarios, catálogo de reglas y modelo de calidad."""
    reglas_salida = []
    indice_reglas = {}
    for modulo in dicc_modulos.valores:
        for regla in catalogo.get(modulo, []):
            clave = (modulo, regla["id"])
            estado = salud.get(clave, {})
            indice_reglas[clave] = len(reglas_salida)
            reglas_salida.append(
                {
                    "id": regla["id"],
                    "modulo": dicc_modulos.indice(modulo),
                    "variable": regla["variable"],
                    # Nombre técnico arriba (llave de resolución de columnas) y
                    # nombre del aplicativo aquí, para mostrar.
                    "variable_etiqueta": etiqueta_de(modulo, regla["variable"]),
                    "descripcion": regla["regla"],
                    "tipo": regla["tipo"],
                    "dimension": regla["dimension"],
                    "informativa": bool(regla["informativa"]),
                    "origen": regla.get("origen", ""),
                    "salud": estado.get("estado", "ok"),
                    "salud_motivo": estado.get("motivo", ""),
                }
            )

    unidades_salida = []
    for clues in dicc_unidades.valores:
        ficha = catalogo_unidades.get(clues, {})
        unidades_salida.append(
            {
                "clues": clues,
                "nombre": ficha.get("nombre") or "Nombre no disponible",
                "municipio": ficha.get("municipio") or "",
                "entidad": ficha.get("entidad") or "",
                "en_catalogo": bool(ficha),
            }
        )

    return {
        "version": VERSION_MOTOR,
        "formato_cubo": FORMATO_CUBO,
        "reglas_version": VERSION_REGLAS,
        "generado": datetime.now().isoformat(timespec="seconds"),
        "fuente": fuente,
        "modelo_calidad": {
            "dimensiones": [
                {"id": clave, **valor}
                for clave, valor in sorted(
                    DIMENSIONES.items(), key=lambda kv: kv[1]["orden"]
                )
            ],
            "bandas": BANDAS_SCORE,
            "formula": (
                "Cumplimiento de dimensión = Σ CUMPLE / Σ (CUMPLE + NO CUMPLE) "
                "sobre las reglas sanas de la dimensión. "
                "Data Quality Score = Σ (peso_dimensión × cumplimiento_dimensión) "
                "/ Σ pesos de las dimensiones con evaluaciones. "
                "NO APLICA nunca entra al denominador; las reglas informativas, "
                "sospechosas o sin evaluar quedan fuera del score."
            ),
        },
        "modulos": list(dicc_modulos.valores),
        "entidades": [
            {"codigo": c, "nombre": ENTIDADES_CLUES.get(c, c)}
            for c in dicc_entidades.valores
        ],
        "unidades": unidades_salida,
        "reglas": reglas_salida,
        "periodos": periodos,
        "cobertura": cobertura,
        "salud_resumen": _resumen_salud(salud),
        "advertencias": list(advertencias),
    }, indice_reglas


def _resumen_salud(salud):
    resumen = {}
    for datos in salud.values():
        estado = datos.get("estado", "ok")
        resumen[estado] = resumen.get(estado, 0) + 1
    return resumen


def escribir_json(ruta, payload, compacto=True):
    ruta = Path(ruta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with ruta.open("w", encoding="utf-8") as archivo:
        if compacto:
            json.dump(payload, archivo, ensure_ascii=False, separators=(",", ":"),
                      allow_nan=False)
        else:
            json.dump(payload, archivo, ensure_ascii=False, indent=1, allow_nan=False)
    return ruta


def ordenar_modulos(modulos):
    """Orden de presentación estable: por volumen institucional conocido."""
    return sorted(
        modulos,
        key=lambda m: (ORDEN_MODULOS.index(m) if m in ORDEN_MODULOS else 99, m),
    )
