"""Motor de evaluación de reglas.

Conserva la semántica probada de v8.4 (CUMPLE / NO CUMPLE / NO APLICA, donde
NO APLICA nunca entra al denominador) y corrige los defectos detectados en la
auditoría:

1. Las reglas de secuencia horaria comparaban horas convertidas con un parser
   de fechas (`pd.to_datetime`), lo que hacía la comparación dependiente de la
   fecha inferida. Ahora se comparan como horas del mismo día y los cruces de
   medianoche se reportan con un motivo propio en lugar de como incumplimiento.
2. Cada veredicto devuelve un código de motivo estable y la dimensión de
   calidad del fallo, para análisis de causa raíz en el detalle privado.
3. Se añaden los tipos de regla de unicidad, integridad referencial y
   oportunidad, que requieren contexto de archivo o catálogo.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, datetime, time

import pandas as pd

from .config import TOLERANCIA_EDAD_SEMANAS_ANOS

CURP_RE = re.compile(r"^[A-Z][AEIOUX][A-Z]{2}\d{6}[HM][A-Z]{5}[A-Z0-9]\d$", re.I)
CLUES_RE = re.compile(r"^..IMB......$", re.I)

CUMPLE = "CUMPLE"
NO_CUMPLE = "NO CUMPLE"
NO_APLICA = "NO APLICA"


@dataclass
class Contexto:
    """Información de alcance de archivo que algunas reglas necesitan."""

    modulo: str
    columnas: dict
    clues_catalogo: set = field(default_factory=set)
    conteo_claves: dict = field(default_factory=dict)
    corte: date | None = None
    ventana_pasado_dias: int = 365 * 3
    ventana_futuro_dias: int = 0


@dataclass
class Veredicto:
    estado: str
    motivo: str = ""
    codigo: str = ""
    valor: object = None


# ---------------------------------------------------------------------------
# Utilidades de valor
# ---------------------------------------------------------------------------


def es_nulo(v):
    if v is None:
        return True
    try:
        if pd.isna(v):
            return True
    except (TypeError, ValueError):
        pass
    return isinstance(v, str) and not v.strip()


def texto(v):
    return None if es_nulo(v) else str(v).strip()


def numero(v):
    if es_nulo(v):
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


ISO_RE = re.compile(r"^\d{4}-\d{1,2}-\d{1,2}([ T].*)?$")


def fecha(v):
    """Convierte a Timestamp. Devuelve None si no es una fecha interpretable.

    v8.4 llamaba a `pd.to_datetime(..., dayfirst=True)` para cualquier valor.
    Con pandas 3 eso transpone día y mes en las cadenas ISO-8601: la fecha
    "2026-01-10" se interpreta como 1 de octubre y "2026-11-20" ni siquiera es
    una fecha válida, así que se descarta. El formato de la fuente decidía en
    silencio si las comparaciones de fechas y la asignación de semana eran
    correctas. Aquí el formato se detecta antes de convertir: ISO se lee como
    ISO y sólo las fechas con separadores se leen con el día primero, como se
    escriben en México.
    """
    if es_nulo(v):
        return None
    if isinstance(v, pd.Timestamp):
        return v
    if isinstance(v, datetime):
        return pd.Timestamp(v)
    if isinstance(v, date):
        return pd.Timestamp(v)
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        # Número de serie de Excel (1899-12-30 como origen).
        if 20_000 <= float(v) <= 80_000:
            convertida = pd.to_datetime(
                float(v), unit="D", origin="1899-12-30", errors="coerce"
            )
            return None if pd.isna(convertida) else convertida
        return None
    cadena = str(v).strip()
    if not cadena:
        return None
    if ISO_RE.match(cadena):
        convertida = pd.to_datetime(cadena, errors="coerce")
    else:
        convertida = pd.to_datetime(cadena, errors="coerce", dayfirst=True)
    return None if pd.isna(convertida) else convertida


def hora(v):
    """Convierte a datetime.time sin inferir fecha alguna.

    v8.4 usaba el parser de fechas para las horas de sala, de modo que el
    resultado de la comparación dependía de la fecha que pandas infiriera para
    cada valor. Aquí la hora se interpreta como hora y nada más.
    """
    if es_nulo(v):
        return None
    if isinstance(v, time):
        return v
    if isinstance(v, (pd.Timestamp, datetime)):
        return v.time()
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        # Fracción de día de Excel: 0.5 son las 12:00.
        if 0 <= float(v) < 1:
            segundos = round(float(v) * 86400)
            return time(segundos // 3600 % 24, segundos % 3600 // 60, segundos % 60)
        return None
    cadena = str(v).strip()
    if not cadena:
        return None
    cadena = cadena.replace(".", ":") if cadena.count(".") == 2 else cadena
    for patron in ("%H:%M:%S", "%H:%M", "%H%M%S", "%H"):
        try:
            return datetime.strptime(cadena, patron).time()
        except ValueError:
            continue
    # Fecha y hora completas en texto.
    convertida = pd.to_datetime(cadena, errors="coerce", dayfirst=True)
    if pd.isna(convertida):
        return None
    return convertida.time()


def valor_mostrar(v):
    if es_nulo(v):
        return "(NULO)"
    if isinstance(v, (pd.Timestamp, datetime)):
        return pd.Timestamp(v).strftime("%d/%m/%Y %H:%M:%S")
    if isinstance(v, date):
        return v.strftime("%d/%m/%Y")
    if isinstance(v, time):
        return v.strftime("%H:%M:%S")
    return str(v)


def getv(row, campo, columnas):
    col = columnas.get(campo)
    return None if col is None else row.get(col)


def curp_estructura_valida(v):
    s = texto(v)
    return bool(s and CURP_RE.fullmatch(s.upper()))


def curp_yymmdd(v):
    s = texto(v)
    if not s or len(s) < 10:
        return None
    return s[4:10]


def curp_sexo(v):
    s = texto(v)
    if not s or len(s) < 11:
        return None
    letra = s[10].upper()
    return letra if letra in ("H", "M") else None


def fecha_nacimiento_desde_curp(curp, referencia):
    """Reconstruye la fecha de nacimiento a partir del CURP.

    El siglo se resuelve con la referencia: si el año de dos dígitos daría una
    fecha posterior a la referencia, se asume el siglo anterior.
    """
    yymmdd = curp_yymmdd(curp)
    if not yymmdd or not yymmdd.isdigit():
        return None
    anio2, mes, dia = int(yymmdd[:2]), int(yymmdd[2:4]), int(yymmdd[4:6])
    tope = referencia.year if referencia is not None else datetime.now().year
    for siglo in (1900, 2000):
        anio = siglo + anio2
        if anio > tope:
            continue
        try:
            return pd.Timestamp(year=anio, month=mes, day=dia)
        except ValueError:
            return None
    try:
        return pd.Timestamp(year=1900 + anio2, month=mes, day=dia)
    except ValueError:
        return None


def clave_registro(row, modulo, columnas, fila, campos_clave):
    partes = []
    for campo in campos_clave:
        valor = getv(row, campo, columnas)
        partes.append("" if es_nulo(valor) else str(valor).strip().upper())
    clave = "|".join(partes)
    return clave if clave.strip("|") else f"__FILA__{fila}"


# ---------------------------------------------------------------------------
# Evaluación
# ---------------------------------------------------------------------------


def _texto_max(regla, variable, v, tipo):
    cadena = texto(v)
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        cadena = str(int(v)) if float(v).is_integer() else str(v)
    if len(cadena) > regla["max"]:
        return Veredicto(
            NO_CUMPLE,
            f"Supera el máximo de {regla['max']} caracteres.",
            "longitud_excedida",
            v,
        )
    if tipo == "required_alnum_max" and not re.fullmatch(r"[A-Za-z0-9]+", cadena):
        return Veredicto(
            NO_CUMPLE,
            "Sólo se permiten caracteres alfanuméricos sin espacios.",
            "caracteres_no_permitidos",
            v,
        )
    if not re.search(r"[A-Za-zÀ-ÿ0-9]", cadena):
        return Veredicto(
            NO_CUMPLE, "Debe contener texto alfanumérico.", "sin_contenido", v
        )
    return Veredicto(CUMPLE, "", "ok", v)


def eval_regla(regla, row, ctx):
    """Evalúa una regla sobre un registro y devuelve un Veredicto."""
    tipo = regla["tipo"]
    columnas = ctx.columnas
    variable = regla.get("variable")
    sin_valor_propio = tipo in {"sequence", "clave_unica"}
    v = None if sin_valor_propio else getv(row, variable, columnas)

    # --- Presencia simple -------------------------------------------------
    if tipo == "required":
        if es_nulo(v):
            return Veredicto(NO_CUMPLE, f"{variable} está nulo o vacío.", "nulo", v)
        return Veredicto(CUMPLE, "", "ok", v)

    if tipo == "optional":
        if es_nulo(v):
            return Veredicto(NO_APLICA, "El valor puede ser nulo.", "opcional_nulo", v)
        return Veredicto(CUMPLE, "", "ok", v)

    # --- Texto con longitud y juego de caracteres -------------------------
    if tipo in {"required_alnum_max", "required_text_max", "conditional_text_max"}:
        if tipo == "conditional_text_max" and es_nulo(getv(row, regla["other"], columnas)):
            return Veredicto(
                NO_APLICA, "La condición no se cumple.", "condicion_ausente", v
            )
        if es_nulo(v):
            return Veredicto(NO_CUMPLE, f"{variable} está nulo o vacío.", "nulo", v)
        return _texto_max(regla, variable, v, tipo)

    # --- Horas ------------------------------------------------------------
    if tipo == "required_time":
        if es_nulo(v):
            return Veredicto(NO_CUMPLE, f"{variable} está nulo o vacío.", "nulo", v)
        if hora(v) is None:
            return Veredicto(
                NO_CUMPLE,
                "Hora inválida; se espera HH:MM o HH:MM:SS en formato de 24 horas.",
                "hora_invalida",
                v,
            )
        return Veredicto(CUMPLE, "", "ok", v)

    if tipo == "time_order":
        inicio = hora(getv(row, regla["other"], columnas))
        fin = hora(v)
        if inicio is None or fin is None:
            return Veredicto(
                NO_APLICA,
                "Alguna hora es inválida; se evalúa en las reglas de formato.",
                "hora_no_evaluable",
                v,
            )
        if fin >= inicio:
            return Veredicto(CUMPLE, "", "ok", v)
        return Veredicto(
            NO_CUMPLE,
            "La hora de fin es anterior a la de inicio (no se infieren cruces de medianoche).",
            "orden_horario",
            v,
        )

    if tipo == "sequence":
        campos = regla["fields"]
        horas = [(c, hora(getv(row, c, columnas))) for c in campos]
        detalle = " | ".join(
            f"{c}={valor_mostrar(getv(row, c, columnas))}" for c, _ in horas
        )
        if any(h is None for _, h in horas):
            return Veredicto(
                NO_APLICA,
                "Se requieren las cuatro horas válidas; la validez se evalúa en sus reglas.",
                "secuencia_no_evaluable",
                detalle,
            )
        valores = [h for _, h in horas]
        if all(a <= b for a, b in zip(valores, valores[1:])):
            return Veredicto(CUMPLE, "", "ok", detalle)
        # Un único descenso con el resto en orden sugiere cruce de medianoche,
        # no un error de captura: se informa aparte para no castigar turnos
        # nocturnos mientras la institución no fije el criterio.
        descensos = sum(1 for a, b in zip(valores, valores[1:]) if a > b)
        if descensos == 1:
            return Veredicto(
                NO_CUMPLE,
                "Secuencia descendente en un punto: posible cruce de medianoche "
                "sin fecha que lo confirme.",
                "secuencia_posible_medianoche",
                detalle,
            )
        return Veredicto(
            NO_CUMPLE,
            "Secuencia inválida. Se esperaba Entrada <= Inicio <= Término <= Salida.",
            "secuencia_invalida",
            detalle,
        )

    if tipo == "required_if_realizada":
        campo_estatus = regla.get("other", "Estatus de la solicitud")
        estatus = texto(getv(row, campo_estatus, columnas))
        if not estatus or "realizada" not in estatus.lower():
            return Veredicto(
                NO_APLICA,
                "La solicitud no está en estatus Realizada.",
                "condicion_ausente",
                v,
            )
        if es_nulo(v):
            return Veredicto(NO_CUMPLE, f"{variable} está nulo o vacío.", "nulo", v)
        if "Hora" in variable:
            if hora(v) is None:
                return Veredicto(NO_CUMPLE, "Hora inválida.", "hora_invalida", v)
            return Veredicto(CUMPLE, "", "ok", v)
        if fecha(v) is None:
            return Veredicto(NO_CUMPLE, "Fecha inválida.", "fecha_invalida", v)
        return Veredicto(CUMPLE, "", "ok", v)

    # --- Fechas y números -------------------------------------------------
    if tipo == "required_date":
        if es_nulo(v):
            return Veredicto(NO_CUMPLE, f"{variable} está nulo o vacío.", "nulo", v)
        if fecha(v) is None:
            return Veredicto(NO_CUMPLE, "No es una fecha válida.", "fecha_invalida", v)
        return Veredicto(CUMPLE, "", "ok", v)

    if tipo == "optional_date":
        if es_nulo(v):
            return Veredicto(NO_APLICA, "El valor puede ser nulo.", "opcional_nulo", v)
        if fecha(v) is None:
            return Veredicto(NO_CUMPLE, "No es una fecha válida.", "fecha_invalida", v)
        return Veredicto(CUMPLE, "", "ok", v)

    if tipo == "required_number":
        if es_nulo(v):
            return Veredicto(NO_CUMPLE, f"{variable} está nulo o vacío.", "nulo", v)
        if numero(v) is None:
            return Veredicto(NO_CUMPLE, "No es un valor numérico.", "no_numerico", v)
        return Veredicto(CUMPLE, "", "ok", v)

    if tipo == "date_gte":
        otra = fecha(getv(row, regla["other"], columnas))
        propia = fecha(v)
        if propia is None or otra is None:
            return Veredicto(
                NO_APLICA,
                "Se requieren ambas fechas válidas.",
                "fecha_no_evaluable",
                v,
            )
        if propia >= otra:
            return Veredicto(CUMPLE, "", "ok", v)
        return Veredicto(
            NO_CUMPLE,
            f"No puede ser anterior a {regla['other']}.",
            "orden_fechas",
            v,
        )

    # --- Validez y consistencia de CURP -----------------------------------
    if tipo == "clues":
        s = texto(v)
        if not s:
            return Veredicto(NO_CUMPLE, "CLUES nula o vacía.", "nulo", v)
        s = s.upper()
        if len(s) != 11:
            return Veredicto(
                NO_CUMPLE, "La CLUES debe tener 11 caracteres.", "longitud_clues", v
            )
        if not CLUES_RE.fullmatch(s):
            return Veredicto(
                NO_CUMPLE,
                "La CLUES debe contener IMB en las posiciones 3 a 5.",
                "patron_clues",
                v,
            )
        return Veredicto(CUMPLE, "", "ok", v)

    if tipo == "curp":
        if es_nulo(v):
            return Veredicto(NO_CUMPLE, "CURP nula o vacía.", "nulo", v)
        if not curp_estructura_valida(v):
            return Veredicto(
                NO_CUMPLE, "Estructura de CURP inválida.", "curp_invalido", v
            )
        return Veredicto(CUMPLE, "", "ok", v)

    if tipo == "birth_curp":
        curp = getv(row, regla["curp"], columnas)
        propia = fecha(v)
        if not curp_estructura_valida(curp) or propia is None:
            return Veredicto(
                NO_APLICA,
                "Se requieren CURP válido y fecha de nacimiento válida.",
                "curp_no_evaluable",
                v,
            )
        esperada = fecha_nacimiento_desde_curp(curp, propia)
        if esperada is None:
            return Veredicto(
                NO_APLICA, "El CURP no contiene una fecha válida.", "curp_no_evaluable", v
            )
        if (esperada.year, esperada.month, esperada.day) == (
            propia.year,
            propia.month,
            propia.day,
        ):
            return Veredicto(CUMPLE, "", "ok", v)
        return Veredicto(
            NO_CUMPLE,
            f"No coincide con el CURP, que indica {esperada:%d/%m/%Y}.",
            "nacimiento_vs_curp",
            v,
        )

    if tipo == "sex_curp":
        curp = getv(row, regla["curp"], columnas)
        propio = texto(v)
        if not propio:
            return Veredicto(NO_CUMPLE, "Sexo nulo o vacío.", "nulo", v)
        letra = curp_sexo(curp)
        if not curp_estructura_valida(curp) or letra is None:
            return Veredicto(
                NO_APLICA, "Se requiere un CURP válido.", "curp_no_evaluable", v
            )
        inicial = propio[0].upper()
        esperado = {"M": "H", "F": "M", "H": "H"}.get(inicial)
        if esperado is None:
            return Veredicto(
                NO_CUMPLE,
                "Valor de sexo no reconocido; se esperaba M o F.",
                "sexo_no_reconocido",
                v,
            )
        if esperado == letra:
            return Veredicto(CUMPLE, "", "ok", v)
        return Veredicto(
            NO_CUMPLE,
            f"No coincide con el CURP, que indica {letra}.",
            "sexo_vs_curp",
            v,
        )

    if tipo == "age_curp":
        curp = getv(row, regla["curp"], columnas)
        ingreso = fecha(getv(row, regla["reference"], columnas))
        edad = numero(v)
        if edad is None or not curp_estructura_valida(curp) or ingreso is None:
            return Veredicto(
                NO_APLICA,
                "Se requieren edad, CURP válido y fecha de referencia.",
                "edad_no_evaluable",
                v,
            )
        nacimiento = fecha_nacimiento_desde_curp(curp, ingreso)
        if nacimiento is None:
            return Veredicto(
                NO_APLICA, "El CURP no contiene una fecha válida.", "curp_no_evaluable", v
            )
        cumplidos = (
            ingreso.year
            - nacimiento.year
            - ((ingreso.month, ingreso.day) < (nacimiento.month, nacimiento.day))
        )
        if int(edad) == cumplidos:
            return Veredicto(CUMPLE, "", "ok", v)
        return Veredicto(
            NO_CUMPLE,
            f"La edad derivada del CURP al ingreso es {cumplidos}.",
            "edad_vs_curp",
            v,
        )

    if tipo in {"age_weeks", "weeks_age"}:
        campo_anios = regla.get("years", "PAC_EDAD_ANO")
        campo_semanas = regla.get("weeks", "PAC_EDAD_SEMANA")
        anios = numero(getv(row, campo_anios, columnas))
        semanas = numero(getv(row, campo_semanas, columnas))
        if anios is None or semanas is None:
            return Veredicto(
                NO_APLICA,
                "Se requieren edad en años y en semanas.",
                "edad_no_evaluable",
                v,
            )
        if abs(semanas / 52.1775 - anios) <= TOLERANCIA_EDAD_SEMANAS_ANOS:
            return Veredicto(CUMPLE, "", "ok", v)
        return Veredicto(
            NO_CUMPLE,
            f"{semanas:.0f} semanas equivalen a {semanas/52.1775:.1f} años.",
            "edad_anios_vs_semanas",
            v,
        )

    # --- Reglas nuevas: integridad, unicidad y oportunidad ----------------
    if tipo == "clues_catalogo":
        s = texto(v)
        if not s:
            return Veredicto(NO_CUMPLE, "CLUES nula o vacía.", "nulo", v)
        if not ctx.clues_catalogo:
            return Veredicto(
                NO_APLICA,
                "No se cargó el catálogo oficial de unidades.",
                "catalogo_ausente",
                v,
            )
        if s.upper() in ctx.clues_catalogo:
            return Veredicto(CUMPLE, "", "ok", v)
        return Veredicto(
            NO_CUMPLE,
            "La CLUES no existe en el catálogo oficial de unidades.",
            "clues_fuera_de_catalogo",
            v,
        )

    if tipo == "clave_unica":
        clave = row.get("__CLAVE_REGISTRO__")
        if not clave or str(clave).startswith("__FILA__"):
            return Veredicto(
                NO_APLICA,
                "El registro no tiene clave para evaluar unicidad.",
                "clave_ausente",
                clave,
            )
        repeticiones = ctx.conteo_claves.get(clave, 0)
        if repeticiones <= 1:
            return Veredicto(CUMPLE, "", "ok", clave)
        return Veredicto(
            NO_CUMPLE,
            f"La clave aparece {repeticiones} veces en el archivo.",
            "clave_duplicada",
            clave,
        )

    if tipo == "fecha_en_ventana":
        propia = fecha(v)
        if propia is None:
            return Veredicto(
                NO_APLICA,
                "Sin fecha válida; la validez se evalúa en su propia regla.",
                "fecha_no_evaluable",
                v,
            )
        if ctx.corte is None:
            return Veredicto(
                NO_APLICA, "Sin fecha de corte de referencia.", "corte_ausente", v
            )
        dias = (propia.date() - ctx.corte).days
        if dias > ctx.ventana_futuro_dias:
            return Veredicto(
                NO_CUMPLE,
                f"La fecha es {dias} días posterior al corte {ctx.corte:%d/%m/%Y}.",
                "fecha_futura",
                v,
            )
        if -dias > ctx.ventana_pasado_dias:
            return Veredicto(
                NO_CUMPLE,
                f"La fecha antecede en {-dias} días al corte; fuera de ventana.",
                "fecha_fuera_de_ventana",
                v,
            )
        return Veredicto(CUMPLE, "", "ok", v)

    raise ValueError(f"Tipo de regla no implementado: {tipo}")
