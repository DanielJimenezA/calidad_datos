"""Nombre de cada variable tal como se muestra en el aplicativo.

GENERADO por gen_etiquetas.py desde los diccionarios de variables
institucionales (columna APLICATIVO). No editar a mano: corregir el
diccionario de origen y volver a generar.

El nombre técnico se conserva en el campo `variable` de cada regla porque
es la llave con la que se resuelve la columna del archivo de origen. Esto
es sólo la etiqueta de presentación.
"""

ETIQUETAS_VARIABLE = {
    'Cirugías': {
        'CIE10 - Diagnóstico principal de la solicitud': 'CIE10 - Diagnóstico principal de la solicitud',
        'CLAVE_REGISTRO': 'Clave del registro',
        'CLUES': 'CLUES',
        'CURP': 'CURP',
        'CVE_REGISTRO_CIR': 'Clave de registro de cirugía',
        'CVE_REGISTRO_HOS': 'Clave de registro de hospital',
        'CVE_REGISTRO_URG': 'Clave de registro de urgencias',
        'Estatus de la solicitud': 'Estatus de la solicitud',
        'Fecha de nacimiento': 'Fecha de nacimiento',
        'Fecha de programación': 'Fecha de programación',
        'Fecha de realización': 'Fecha de Realización',
        'Fecha solicitud': 'Fecha solicitud',
        'Hora de entrada a sala': 'Hora de entrada a sala',
        'Hora de inicio de cirugía': 'Hora de inicio de cirugía',
        'Hora de salida de sala': 'Hora de salida de sala',
        'Hora de término de cirugía': 'Hora de término de cirugía',
        'Horas de sala': 'Horas de sala',
        'PAC_EDAD_ANO': 'Edad del paciente en años',
        'PAC_EDAD_SEMANA': 'Edad del paciente en semanas',
        'Procedimiento principal de la solicitud': 'Procedimiento principal de la solicitud',
        'Sexo': 'Sexo',
    },
    'MOCE': {
        '10_PRINCIPAL': 'Diagnóstico Principal CIE10',
        'CLAVE_REGISTRO': 'Clave del registro',
        'CLUES': 'CLUES',
        'CVE_CURP': 'CURP',
        'CVE_MATRICULA': 'Matrícula del personal médico',
        'DES_OCASION_SERVICIO_DIAG_PRINCIPAL': 'Ocasión de servicio de diagnóstico principal',
        'DES_SERVICIO': 'Descripción del Servicio',
        'FECHA_ATENCION': 'Fecha y hora de cita',
        'FEC_NACIMIENTO': 'Fecha de nacimiento',
        'FIN_ATENCION': 'Hora de fin de atención',
        'FRECUENCIA_CARDIACA': 'Frecuencia cardiaca',
        'FRECUENCIA_RESPIRATORIA': 'Frecuencia respiratoria',
        'HORA_CITA': 'Hora de la cita',
        'INI_ATENCION': 'Hora de Inicio de atención',
        'PACIENTE_SEXO': 'Sexo',
        'PESO': 'Peso',
        'PRESION_DIASISTOLICA': 'TA diástolica',
        'PRESION_SISTOLICA': 'TA sistólica',
        'TALLA': 'Talla',
        'TEMPERATURA': 'Temperatura',
    },
    'Urgencias': {
        'CLAVE_REGISTRO': 'Clave del registro',
        'CLUES': 'CLUES',
        'CVE_REGISTRO_URG': 'Clave de registro de urgencias',
        'DX_INGRESO': 'Diagnóstico de ingreso',
        'DX_PRIN_EGRESO': 'Diagnóstico principal de egreso',
        'FECHA_HORA_EGRESO': 'Fecha y hora de egreso',
        'FECHA_HORA_INGRESO': 'Fecha y hora de ingreso',
        'FECHA_HORA_INICIO_TRIAGE': 'Fecha y hora de inicio de TRIAGE',
        'FECHA_HORA_TERMINO_TRIAGE': 'Fecha y hora de termino de TRIAGE',
    },
    'Egresos UCI': {
        'CLAVE_REGISTRO': 'Clave del registro',
        'CLUES': 'CLUES',
        'CVE_ESP_INGRESO': 'Clave especialidad de ingreso',
        'CVE_REGISTRO_HOS': 'Clave de registro de hospital',
        'CVE_REGISTRO_UCI': 'Clave de registro en UCI',
        'DESC_ESP_INGRESO': 'Especialidad de ingreso',
        'DX_INGRESO': 'Diagnóstico de ingreso',
        'DX_PRIN_EGRESO': 'Diagnóstico principal de egreso',
        'FECHA_HORA_EGRESO': 'Fecha y hora de egreso',
        'FECHA_HORA_INGRESO': 'Fecha y hora de ingreso',
        'FECHA_HORA_INGRESO_UCI': 'Fecha y hora de ingreso a UCI',
        'PAC_CURP': 'CURP del paciente',
        'PAC_EDAD_ANO': 'Edad en años del paciente',
        'PAC_SEXO': 'Sexo del paciente',
    },
    'Egresos': {
        'CLAVE_REGISTRO': 'Clave del registro',
        'CLUES': 'CLUES',
        'CVE_REGISTRO_HOS': 'Clave de registro de hospital',
        'CVE_REGISTRO_URG': 'Clave de registro de urgencias',
        'DESC_ESP_INGRESO': 'Especialidad de ingreso',
        'DX_INGRESO': 'Diagnóstico de ingreso',
        'DX_PRIN_EGRESO': 'Diagnóstico principal de egreso',
        'FECHA_HORA_EGRESO': 'Fecha y hora de egreso',
        'FECHA_HORA_INGRESO': 'Fecha y hora de ingreso',
        'PAC_CURP': 'CURP del paciente',
        'PAC_EDAD_ANO': 'Edad en años del paciente',
        'PAC_EDAD_SEMANA': 'Edad en semanas del paciente',
        'PAC_FECHANAC': 'Fecha de nacimiento del paciente',
        'PAC_SEXO': 'Sexo del paciente',
        'PROCEDENCIA': 'Procedencia',
    },
}


def etiqueta_de(modulo, variable):
    """Etiqueta de presentación; el nombre técnico si no hay equivalencia."""
    return ETIQUETAS_VARIABLE.get(modulo, {}).get(variable, variable)
