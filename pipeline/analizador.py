"""Analizador de calidad por módulo.

Reemplaza la función `analizar` de v8.4 (306 líneas con nueve acumuladores
entrelazados) por un recorrido con responsabilidades separadas y dos
diferencias de fondo:

1. El detalle de incumplimientos se escribe a Parquet por lotes en lugar de
   acumularse en una lista en memoria. v8.4 construía una lista con todos los
   incumplimientos del módulo (más de tres millones en MOCE) y después un
   DataFrame con ella, lo que duplicaba el consumo: era el pendiente que la
   propia documentación de v8.3 reconocía.
2. Cada incumplimiento guarda el código de motivo y la dimensión de calidad,
   para que la vista operativa permita análisis de causa raíz.

Las variables que faltan en el archivo de origen ya no abortan el proceso: se
reportan y sus reglas se marcan no_evaluable, de modo que un layout incompleto
no impide medir el resto. Lo que sí aborta es que una regla evalúe una variable
no declarada en la configuración, porque eso es un defecto de software y fue el
origen del incidente de MOC-80 a MOC-85.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date

import pandas as pd

from .config import (
    MODULOS,
    VENTANA_OPORTUNIDAD_DIAS_FUTURO,
    VENTANA_OPORTUNIDAD_DIAS_PASADO,
    ENTIDADES_CLUES,
)
from .lectura import leer_archivo, resolver_columnas
from .motor import (
    CUMPLE,
    NO_APLICA,
    NO_CUMPLE,
    Contexto,
    clave_registro,
    es_nulo,
    eval_regla,
    fecha,
    getv,
    texto,
    valor_mostrar,
)
from .etiquetas_variables import etiqueta_de
from .reglas import variables_requeridas

CAMPOS_DETALLE = [
    "MODULO",
    "ARCHIVO_ORIGEN",
    "ENTIDAD_CODIGO",
    "ENTIDAD",
    "CLUES",
    "FILA_ORIGEN",
    "CLAVE_REGISTRO",
    "REGLA_ID",
    "VARIABLE",
    "VARIABLE_APLICATIVO",
    "DIMENSION",
    "MOTIVO_CODIGO",
    "MOTIVO",
    "VALOR_OBSERVADO",
    "PERIODO_SEMANA",
    "PERIODO_MES",
]


@dataclass
class ResultadoModulo:
    modulo: str
    archivo: str
    registros: int = 0
    registros_sin_fecha: int = 0
    grupos: dict = field(default_factory=dict)
    incidencias: dict = field(default_factory=dict)
    grupos_mes: dict = field(default_factory=dict)
    incidencias_mes: dict = field(default_factory=dict)
    por_regla: dict = field(default_factory=dict)
    unidades_por_regla: dict = field(default_factory=dict)
    reglas_evaluadas: set = field(default_factory=set)
    variables_faltantes: list = field(default_factory=list)
    reglas_no_evaluables: list = field(default_factory=list)
    diagnostico_lectura: dict = field(default_factory=dict)
    detalle_filas: int = 0


def entidad_desde_clues(valor):
    if es_nulo(valor):
        return "SIN ENTIDAD", "Sin entidad"
    clues = texto(valor).strip().upper()
    codigo = clues[:2] if len(clues) >= 2 else ""
    return codigo or "SIN ENTIDAD", ENTIDADES_CLUES.get(codigo, codigo or "Sin entidad")


def normalizar_clues(valor):
    if es_nulo(valor):
        return "SIN CLUES"
    return texto(valor).strip().upper() or "SIN CLUES"


def periodos_de(valor_fecha):
    """Devuelve (semana ISO, mes) o (None, None) si no hay fecha utilizable."""
    convertida = fecha(valor_fecha)
    if convertida is None:
        return None, None
    iso = convertida.isocalendar()
    return f"{iso.year}-S{iso.week:02d}", convertida.strftime("%Y-%m")


def analizar_modulo(
    modulo,
    ruta,
    catalogo,
    clues_catalogo,
    corte=None,
    escritor_detalle=None,
    progreso=None,
):
    """Evalúa un módulo completo y devuelve sus agregados."""
    datos, diagnostico = leer_archivo(ruta)
    columnas, faltantes = resolver_columnas(datos, modulo, MODULOS)
    reglas = catalogo[modulo]
    corte = corte or date.today()

    resultado = ResultadoModulo(modulo=modulo, archivo=str(ruta))
    resultado.diagnostico_lectura = diagnostico
    resultado.variables_faltantes = faltantes

    # Una regla sólo se evalúa si todas sus variables existen en el archivo.
    activas = []
    for regla in reglas:
        requeridas = variables_requeridas(regla)
        ausentes = sorted(requeridas & set(faltantes))
        if ausentes:
            resultado.reglas_no_evaluables.append(
                {"regla": regla["id"], "variables_ausentes": ausentes}
            )
            continue
        activas.append(regla)
    resultado.reglas_evaluadas = {(modulo, r["id"]) for r in activas}

    campos_clave = MODULOS[modulo]["clave_registro"]
    campo_fecha = MODULOS[modulo]["fecha_evento"]
    nombres = list(datos.columns)

    # Primera pasada: conteo de claves para la regla de unicidad.
    conteo_claves = defaultdict(int)
    necesita_unicidad = any(r["tipo"] == "clave_unica" for r in activas)
    if necesita_unicidad:
        for indice, valores in enumerate(datos.itertuples(index=False, name=None)):
            fila = dict(zip(nombres, valores))
            conteo_claves[
                clave_registro(fila, modulo, columnas, indice + 2, campos_clave)
            ] += 1

    ctx = Contexto(
        modulo=modulo,
        columnas=columnas,
        clues_catalogo=clues_catalogo,
        conteo_claves=conteo_claves,
        corte=corte,
        ventana_pasado_dias=VENTANA_OPORTUNIDAD_DIAS_PASADO,
        ventana_futuro_dias=VENTANA_OPORTUNIDAD_DIAS_FUTURO,
    )

    lote = []
    for indice, valores in enumerate(datos.itertuples(index=False, name=None)):
        fila = dict(zip(nombres, valores))
        numero_fila = indice + 2
        clave = clave_registro(fila, modulo, columnas, numero_fila, campos_clave)
        fila["__CLAVE_REGISTRO__"] = clave

        clues = normalizar_clues(getv(fila, "CLUES", columnas))
        codigo_entidad, nombre_entidad = entidad_desde_clues(
            getv(fila, "CLUES", columnas)
        )
        semana, mes = periodos_de(getv(fila, campo_fecha, columnas))

        resultado.registros += 1
        if semana is None:
            resultado.registros_sin_fecha += 1
        else:
            grupo = (semana, modulo, codigo_entidad, clues)
            acumulado = resultado.grupos.setdefault(grupo, [0, 0])
            acumulado[0] += 1
            grupo_mes = (mes, modulo, codigo_entidad, clues)
            acumulado_mes = resultado.grupos_mes.setdefault(grupo_mes, [0, 0])
            acumulado_mes[0] += 1

        incumple_fila = False
        for regla in activas:
            veredicto = eval_regla(regla, fila, ctx)
            estado = veredicto.estado

            conteo = resultado.por_regla.setdefault(
                regla["id"], {"cumple": 0, "no_cumple": 0, "no_aplica": 0}
            )
            if estado == CUMPLE:
                conteo["cumple"] += 1
            elif estado == NO_CUMPLE:
                conteo["no_cumple"] += 1
                incumple_fila = True
            else:
                conteo["no_aplica"] += 1

            if estado != NO_APLICA:
                resultado.unidades_por_regla.setdefault(regla["id"], set()).add(clues)

            if semana is not None and estado != CUMPLE:
                llave = (semana, modulo, codigo_entidad, clues, regla["id"])
                celda = resultado.incidencias.setdefault(llave, [0, 0])
                llave_mes = (mes, modulo, codigo_entidad, clues, regla["id"])
                celda_mes = resultado.incidencias_mes.setdefault(llave_mes, [0, 0])
                posicion = 0 if estado == NO_CUMPLE else 1
                celda[posicion] += 1
                celda_mes[posicion] += 1

            if estado == NO_CUMPLE and escritor_detalle is not None:
                lote.append(
                    {
                        "MODULO": modulo,
                        "ARCHIVO_ORIGEN": ruta.name if hasattr(ruta, "name") else str(ruta),
                        "ENTIDAD_CODIGO": codigo_entidad,
                        "ENTIDAD": nombre_entidad,
                        "CLUES": clues,
                        "FILA_ORIGEN": numero_fila,
                        "CLAVE_REGISTRO": clave,
                        "REGLA_ID": regla["id"],
                        "VARIABLE": regla["variable"],
                        "VARIABLE_APLICATIVO": etiqueta_de(modulo, regla["variable"]),
                        "DIMENSION": regla["dimension"],
                        "MOTIVO_CODIGO": veredicto.codigo,
                        "MOTIVO": veredicto.motivo,
                        "VALOR_OBSERVADO": valor_mostrar(veredicto.valor),
                        "PERIODO_SEMANA": semana or "",
                        "PERIODO_MES": mes or "",
                    }
                )
                resultado.detalle_filas += 1
                if len(lote) >= 50_000:
                    escritor_detalle(lote)
                    lote = []

        if incumple_fila and semana is not None:
            resultado.grupos[(semana, modulo, codigo_entidad, clues)][1] += 1
            resultado.grupos_mes[(mes, modulo, codigo_entidad, clues)][1] += 1

        if progreso and (indice + 1) % 50_000 == 0:
            progreso(indice + 1, len(datos))

    if lote and escritor_detalle is not None:
        escritor_detalle(lote)

    _verificar_invariantes(resultado, activas)
    return resultado


def _verificar_invariantes(resultado, activas):
    """Comprueba las identidades que el contrato de datos da por ciertas."""
    for regla in activas:
        conteo = resultado.por_regla.get(regla["id"])
        if not conteo:
            continue
        suma = conteo["cumple"] + conteo["no_cumple"] + conteo["no_aplica"]
        if suma != resultado.registros:
            raise ValueError(
                f"{resultado.modulo}/{regla['id']}: la regla produjo {suma:,} "
                f"veredictos para {resultado.registros:,} registros. Cada regla "
                "debe evaluarse exactamente una vez por registro."
            )
    registros_en_grupos = sum(v[0] for v in resultado.grupos.values())
    if registros_en_grupos + resultado.registros_sin_fecha != resultado.registros:
        raise ValueError(
            f"{resultado.modulo}: los grupos suman {registros_en_grupos:,} más "
            f"{resultado.registros_sin_fecha:,} sin fecha, frente a "
            f"{resultado.registros:,} registros leídos."
        )


def a_listas(resultado, mensual=False):
    """Convierte los acumuladores a las listas que espera pipeline.cubo."""
    grupos_origen = resultado.grupos_mes if mensual else resultado.grupos
    incidencias_origen = (
        resultado.incidencias_mes if mensual else resultado.incidencias
    )
    grupos = [
        {
            "periodo": clave[0],
            "modulo": clave[1],
            "entidad": clave[2],
            "clues": clave[3],
            "registros": valor[0],
            "afectados": valor[1],
        }
        for clave, valor in grupos_origen.items()
    ]
    incidencias = [
        {
            "periodo": clave[0],
            "modulo": clave[1],
            "entidad": clave[2],
            "clues": clave[3],
            "regla_id": clave[4],
            "no_cumple": valor[0],
            "no_aplica": valor[1],
        }
        for clave, valor in incidencias_origen.items()
    ]
    return grupos, incidencias


def agregados_salud(resultado):
    """Agregados por regla para el guardián de salud."""
    salida = {}
    for regla_id, conteo in resultado.por_regla.items():
        evaluaciones = conteo["cumple"] + conteo["no_cumple"]
        salida[(resultado.modulo, regla_id)] = {
            "evaluaciones": evaluaciones,
            "no_cumple": conteo["no_cumple"],
            "unidades": len(resultado.unidades_por_regla.get(regla_id, ())),
        }
    return salida
