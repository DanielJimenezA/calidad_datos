"""Configuración del motor de calidad: módulos, variables y modelo de calidad.

Este módulo concentra lo que antes estaba disperso en un único archivo de 2,597
líneas: el mapa de variables por módulo, el modelo de dimensiones de calidad,
los pesos del Data Quality Score y las bandas de clasificación.

Corrección crítica frente a v8.4
--------------------------------
El diccionario de variables de MOCE no declaraba CVE_MATRICULA, DES_SERVICIO,
DES_OCASION_SERVICIO_DIAG_PRINCIPAL, HORA_CITA, INI_ATENCION ni FIN_ATENCION,
pese a que las reglas MOC-80 a MOC-86 las evalúan. Al no estar declaradas, la
resolución de columnas devolvía None y todas esas reglas reprobaban el 100% de
los registros. Aquí se declaran con sus alias reales del layout (IND_*) y
pipeline.validacion comprueba al arranque que toda variable referenciada por
una regla esté declarada.
"""

from __future__ import annotations

VERSION_MOTOR = "9.0.0"
VERSION_REGLAS = "v9-reglas"

# ---------------------------------------------------------------------------
# Dimensiones de calidad (DAMA-DMBOK / ISO 8000)
# ---------------------------------------------------------------------------
# peso: participación de la dimensión en el Data Quality Score. Suman 1.0.
# Se publican en meta.json para que el tablero muestre la fórmula aplicada.
DIMENSIONES = {
    "completeness": {
        "nombre": "Completitud",
        "descripcion": "El dato obligatorio está presente.",
        "peso": 0.25,
        "orden": 1,
    },
    "validity": {
        "nombre": "Validez",
        "descripcion": "El dato se ajusta al formato, tipo o dominio esperado.",
        "peso": 0.25,
        "orden": 2,
    },
    "consistency": {
        "nombre": "Consistencia",
        "descripcion": "Los atributos del registro son coherentes entre sí.",
        "peso": 0.20,
        "orden": 3,
    },
    "integrity": {
        "nombre": "Integridad",
        "descripcion": "Las claves corresponden a entidades existentes en catálogo.",
        "peso": 0.15,
        "orden": 4,
    },
    "uniqueness": {
        "nombre": "Unicidad",
        "descripcion": "El registro no está duplicado dentro de su módulo.",
        "peso": 0.10,
        "orden": 5,
    },
    "timeliness": {
        "nombre": "Oportunidad",
        "descripcion": "La fecha del evento es plausible y está dentro de ventana.",
        "peso": 0.05,
        "orden": 6,
    },
}

# Bandas del Data Quality Score. Límite inferior inclusivo.
BANDAS_SCORE = [
    {"id": "excelente", "nombre": "Excelente", "min": 95, "color": "verde"},
    {"id": "buena", "nombre": "Buena", "min": 85, "color": "verde-claro"},
    {"id": "moderada", "nombre": "Riesgo moderado", "min": 70, "color": "ambar"},
    {"id": "critica", "nombre": "Crítica", "min": 0, "color": "rojo"},
]

# Ventana de oportunidad: días hacia atrás y hacia adelante admitidos para la
# fecha clínica respecto a la fecha de corte del procesamiento.
VENTANA_OPORTUNIDAD_DIAS_PASADO = 365 * 3
VENTANA_OPORTUNIDAD_DIAS_FUTURO = 0

TOLERANCIA_EDAD_SEMANAS_ANOS = 1.0

# ---------------------------------------------------------------------------
# Módulos, variables y alias de columna
# ---------------------------------------------------------------------------
# clave canónica -> alias aceptados en el archivo de origen (sin distinguir
# mayúsculas ni espacios sobrantes).
MODULOS = {
    "Cirugías": {
        "codigo": "CIR",
        "clave_registro": ["CVE_REGISTRO_CIR"],
        "fecha_evento": "Fecha de realización",
        "variables": {
            "CVE_REGISTRO_CIR": ["CVE_REGISTRO_CIR"],
            "CVE_REGISTRO_URG": ["CVE_REGISTRO_URG"],
            "CVE_REGISTRO_HOS": ["CVE_REGISTRO_HOS"],
            "CLUES": ["CLUES"],
            "Fecha de nacimiento": ["Fecha de nacimiento", "FECHA DE NACIMIENTO"],
            "PAC_EDAD_ANO": ["PAC_EDAD_ANO"],
            "PAC_EDAD_SEMANA": ["PAC_EDAD_SEMANA"],
            "CURP": ["curp", "CURP"],
            "Sexo": ["Sexo", "SEXO"],
            "Fecha solicitud": [
                "Fecha solicitud",
                "FECHA SOLICITUD",
                "FECHA DE SOLICITUD",
            ],
            "CIE10 - Diagnóstico principal de la solicitud": [
                "CIE10 - Diagnóstico principal de la solicitud",
                "CIE 10 - Diagnóstico principal de la solicitud",
                "CIE 10 – Diagnóstico principal de la solicitud",
            ],
            "Procedimiento principal de la solicitud": [
                "Procedimiento principal de la solicitud"
            ],
            "Fecha de programación": [
                "Fecha de programación",
                "FECHA DE PROGRAMACIÓN",
            ],
            "Estatus de la solicitud": [
                "Estatus de la solicitud",
                "ESTATUS DE LA SOLICITUD",
            ],
            "Hora de entrada a sala": [
                "Hora de entrada a sala",
                "Hora de entrada a la sala",
            ],
            "Hora de inicio de cirugía": ["Hora de inicio de cirugía"],
            "Hora de término de cirugía": ["Hora de término de cirugía"],
            "Hora de salida de sala": ["Hora de salida de sala"],
            "Fecha de realización": ["Fecha de realización", "Fecha de Realización"],
        },
    },
    "MOCE": {
        "codigo": "MOC",
        "clave_registro": ["CVE_CURP", "FECHA_ATENCION", "HORA_CITA"],
        "fecha_evento": "FECHA_ATENCION",
        "variables": {
            "CLUES": ["CLUES"],
            "FECHA_ATENCION": ["FECHA_ATENCION", "FEC_ATENCION", "FECHA ATENCION", "FECHA_ATENCIÓN"],
            "FEC_NACIMIENTO": ["FEC_NACIMIENTO", "FECHA_NACIMIENTO"],
            "CVE_CURP": ["CVE_CURP", "CURP", "curp"],
            "PACIENTE_SEXO": ["PACIENTE_SEXO", "DES_PACIENTE_SEXO", "SEXO"],
            "PESO": ["PESO", "NUM_PESO"],
            "TALLA": ["TALLA", "NUM_TALLA"],
            "PRESION_SISTOLICA": ["PRESION_SISTOLICA", "NUM_PRESION_SISTOLICA", "PRESIÓN_SISTÓLICA"],
            # El layout v3 escribe DIASTOLICA; el nombre canónico heredado
            # dice DIASISTOLICA, que es una errata del layout anterior.
            "PRESION_DIASISTOLICA": [
                "PRESION_DIASISTOLICA",
                "NUM_PRESION_DIASTOLICA",
                "PRESIÓN_DIASTÓLICA",
                "PRESION_DIASTOLICA",
            ],
            "FRECUENCIA_CARDIACA": ["FRECUENCIA_CARDIACA", "NUM_FREC_CARDIACA"],
            "FRECUENCIA_RESPIRATORIA": ["FRECUENCIA_RESPIRATORIA", "NUM_FREC_RESPIRATORIA"],
            "TEMPERATURA": ["TEMPERATURA", "NUM_TEMPERATURA"],
            "10_PRINCIPAL": ["10_PRINCIPAL", "CVE_CIE_10_PRINCIPAL", "CIE10_PRINCIPAL"],
            # Variables que v8.4 evaluaba sin declararlas (defecto corregido).
            # Los nombres con prefijo IND_ y NUM_ son los del layout v3
            # (mc_productividad_consultas_v3), confirmados contra el
            # diccionario de variables institucional.
            "CVE_MATRICULA": ["CVE_MATRICULA", "IND_CVE_MATRICULA", "MATRICULA"],
            "DES_SERVICIO": ["DES_SERVICIO", "IND_DES_SERVICIO", "SERVICIO"],
            "DES_OCASION_SERVICIO_DIAG_PRINCIPAL": [
                "DES_OCASION_SERVICIO_DIAG_PRINCIPAL",
                "IND_DES_OCASION_SERVICIO_DIAG_PRINCIPAL",
                "OCASION_SERVICIO",
            ],
            "HORA_CITA": ["HORA_CITA", "IND_HORA_CITA"],
            "INI_ATENCION": ["INI_ATENCION", "IND_INI_ATENCION"],
            "FIN_ATENCION": ["FIN_ATENCION", "IND_FIN_ATENCION"],
        },
    },
    "Urgencias": {
        "codigo": "URG",
        "clave_registro": ["CVE_REGISTRO_URG"],
        "fecha_evento": "FECHA_HORA_INGRESO",
        "variables": {
            "CVE_REGISTRO_URG": ["CVE_REGISTRO_URG"],
            "CLUES": ["CLUES"],
            "FECHA_HORA_INICIO_TRIAGE": ["FECHA_HORA_INICIO_TRIAGE"],
            "FECHA_HORA_TERMINO_TRIAGE": ["FECHA_HORA_TERMINO_TRIAGE"],
            "FECHA_HORA_INGRESO": ["FECHA_HORA_INGRESO"],
            "DX_INGRESO": ["DX_INGRESO"],
            "FECHA_HORA_EGRESO": ["FECHA_HORA_EGRESO"],
            "DX_PRIN_EGRESO": ["DX_PRIN_EGRESO"],
        },
    },
    "Egresos UCI": {
        "codigo": "UCI",
        "clave_registro": ["CVE_REGISTRO_UCI"],
        "fecha_evento": "FECHA_HORA_INGRESO",
        "variables": {
            "CVE_REGISTRO_UCI": ["CVE_REGISTRO_UCI"],
            "CVE_REGISTRO_HOS": ["CVE_REGISTRO_HOS"],
            "CLUES": ["CLUES"],
            "FECHA_HORA_INGRESO": ["FECHA_HORA_INGRESO"],
            "FECHA_HORA_INGRESO_UCI": ["FECHA_HORA_INGRESO_UCI"],
            "CVE_ESP_INGRESO": ["CVE_ESP_INGRESO"],
            "DESC_ESP_INGRESO": ["DESC_ESP_INGRESO"],
            "DX_INGRESO": ["DX_INGRESO"],
            "DX_PRIN_EGRESO": ["DX_PRIN_EGRESO"],
            "FECHA_HORA_EGRESO": ["FECHA_HORA_EGRESO"],
            "PAC_SEXO": ["PAC_SEXO"],
            "PAC_EDAD_ANO": ["PAC_EDAD_ANO"],
            "PAC_CURP": ["PAC_CURP", "CURP"],
        },
    },
    "Egresos": {
        "codigo": "EGR",
        "clave_registro": ["CVE_REGISTRO_HOS"],
        "fecha_evento": "FECHA_HORA_EGRESO",
        "variables": {
            "CVE_REGISTRO_HOS": ["CVE_REGISTRO_HOS"],
            "CVE_REGISTRO_URG": ["CVE_REGISTRO_URG"],
            "CLUES": ["CLUES"],
            "FECHA_HORA_INGRESO": ["FECHA_HORA_INGRESO"],
            "PROCEDENCIA": ["PROCEDENCIA"],
            "DESC_ESP_INGRESO": ["DESC_ESP_INGRESO"],
            "DX_INGRESO": ["DX_INGRESO"],
            "FECHA_HORA_EGRESO": ["FECHA_HORA_EGRESO"],
            "DX_PRIN_EGRESO": ["DX_PRIN_EGRESO"],
            "PAC_FECHANAC": ["PAC_FECHANAC", "PAC_FECHA_NAC"],
            "PAC_SEXO": ["PAC_SEXO"],
            "PAC_EDAD_ANO": ["PAC_EDAD_ANO"],
            "PAC_EDAD_SEMANA": ["PAC_EDAD_SEMANA"],
            "PAC_CURP": ["PAC_CURP", "CURP"],
        },
    },
}

ORDEN_MODULOS = ["MOCE", "Urgencias", "Egresos", "Cirugías", "Egresos UCI"]

ENTIDADES_CLUES = {
    "AS": "Aguascalientes",
    "BC": "Baja California",
    "BS": "Baja California Sur",
    "CC": "Campeche",
    "CS": "Chiapas",
    "CH": "Chihuahua",
    "CL": "Coahuila",
    "CM": "Colima",
    "DF": "Ciudad de México",
    "DG": "Durango",
    "GT": "Guanajuato",
    "GR": "Guerrero",
    "HG": "Hidalgo",
    "JC": "Jalisco",
    "MC": "México",
    "MN": "Michoacán",
    "MS": "Morelos",
    "NT": "Nayarit",
    "NL": "Nuevo León",
    "OC": "Oaxaca",
    "PL": "Puebla",
    "QT": "Querétaro",
    "QR": "Quintana Roo",
    "SP": "San Luis Potosí",
    "SL": "Sinaloa",
    "SR": "Sonora",
    "TC": "Tabasco",
    "TS": "Tamaulipas",
    "TL": "Tlaxcala",
    "VZ": "Veracruz",
    "YN": "Yucatán",
    "ZS": "Zacatecas",
}


def banda_de(score):
    """Devuelve la banda de clasificación para un score de 0 a 100."""
    if score is None:
        return None
    for banda in BANDAS_SCORE:
        if score >= banda["min"]:
            return banda["id"]
    return BANDAS_SCORE[-1]["id"]
