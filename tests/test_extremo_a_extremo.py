"""Prueba de extremo a extremo con fuentes sintéticas.

Genera cinco archivos con errores sembrados, ejecuta el analizador completo y
comprueba que el cubo publicado, el detalle privado y el Excel salen con las
cifras esperadas. No usa datos clínicos reales.

Ejecutar:  python tests/test_extremo_a_extremo.py
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))

import pandas as pd  # noqa: E402

CLUES_BUENA = "CSIMB003511"
CLUES_FUERA = "CSIMB999999"

fallos = []


def comprobar(descripcion, obtenido, esperado):
    if obtenido != esperado:
        fallos.append(f"{descripcion}: esperado {esperado!r}, obtenido {obtenido!r}")


def fuentes(carpeta):
    """Cinco archivos con errores conocidos y contables."""
    # MOCE: 4 registros. El tercero duplica la clave del segundo.
    pd.DataFrame(
        [
            {
                "CLUES": CLUES_BUENA,
                "FECHA_ATENCION": "2026-03-02",
                "FEC_NACIMIENTO": "1985-03-15",
                "CVE_CURP": "HEGA850315HDFRRR01",
                "PACIENTE_SEXO": "M",
                "PESO": 70,
                "TALLA": 170,
                "PRESION_SISTOLICA": 120,
                "PRESION_DIASISTOLICA": 80,
                "FRECUENCIA_CARDIACA": 70,
                "FRECUENCIA_RESPIRATORIA": 18,
                "TEMPERATURA": 36.5,
                "10_PRINCIPAL": "J00",
                "CVE_MATRICULA": "A1234567",
                "DES_SERVICIO": "MEDICINA FAMILIAR",
                "DES_OCASION_SERVICIO_DIAG_PRINCIPAL": "PRIMERA VEZ",
                "IND_HORA_CITA": "09:00",
                "IND_INI_ATENCION": "09:05",
                "IND_FIN_ATENCION": "09:35",
            },
            {
                "CLUES": CLUES_BUENA,
                "FECHA_ATENCION": "2026-03-03",
                "FEC_NACIMIENTO": "1990-01-01",
                "CVE_CURP": "MAPA900101MDFRRR02",
                "PACIENTE_SEXO": "F",
                "PESO": 60,
                "TALLA": 160,
                "PRESION_SISTOLICA": 110,
                "PRESION_DIASISTOLICA": 70,
                "FRECUENCIA_CARDIACA": 68,
                "FRECUENCIA_RESPIRATORIA": 16,
                "TEMPERATURA": 36.8,
                "10_PRINCIPAL": "A09",
                "CVE_MATRICULA": "B7654321",
                "DES_SERVICIO": "ENFERMERIA",
                "DES_OCASION_SERVICIO_DIAG_PRINCIPAL": "SUBSECUENTE",
                "IND_HORA_CITA": "10:00",
                "IND_INI_ATENCION": "10:10",
                "IND_FIN_ATENCION": "10:40",
            },
            # Duplicado exacto de clave (CURP + fecha + hora) del anterior.
            {
                "CLUES": CLUES_BUENA,
                "FECHA_ATENCION": "2026-03-03",
                "FEC_NACIMIENTO": "1990-01-01",
                "CVE_CURP": "MAPA900101MDFRRR02",
                "PACIENTE_SEXO": "F",
                "PESO": 60,
                "TALLA": 160,
                "PRESION_SISTOLICA": 110,
                "PRESION_DIASISTOLICA": 70,
                "FRECUENCIA_CARDIACA": 68,
                "FRECUENCIA_RESPIRATORIA": 16,
                "TEMPERATURA": 36.8,
                "10_PRINCIPAL": "A09",
                "CVE_MATRICULA": "B7654321",
                "DES_SERVICIO": "ENFERMERIA",
                "DES_OCASION_SERVICIO_DIAG_PRINCIPAL": "SUBSECUENTE",
                "IND_HORA_CITA": "10:00",
                "IND_INI_ATENCION": "10:10",
                "IND_FIN_ATENCION": "10:40",
            },
            # Varios errores: matrícula con espacio, hora inválida, fin antes
            # del inicio, peso vacío, CLUES fuera de catálogo.
            {
                "CLUES": CLUES_FUERA,
                "FECHA_ATENCION": "2026-03-04",
                "FEC_NACIMIENTO": "1975-07-20",
                "CVE_CURP": "ROLA750720HDFRRR03",
                "PACIENTE_SEXO": "M",
                "PESO": None,
                "TALLA": 175,
                "PRESION_SISTOLICA": 130,
                "PRESION_DIASISTOLICA": 85,
                "FRECUENCIA_CARDIACA": 75,
                "FRECUENCIA_RESPIRATORIA": 20,
                "TEMPERATURA": 37.0,
                "10_PRINCIPAL": "I10",
                "CVE_MATRICULA": "C 123",
                "DES_SERVICIO": "URGENCIAS",
                "DES_OCASION_SERVICIO_DIAG_PRINCIPAL": "PRIMERA VEZ",
                "IND_HORA_CITA": "25:90",
                "IND_INI_ATENCION": "11:00",
                "IND_FIN_ATENCION": "10:00",
            },
        ]
    ).to_csv(carpeta / "moce.csv", index=False)

    # Cirugías: 2 registros, uno con secuencia horaria inválida.
    pd.DataFrame(
        [
            {
                "CVE_REGISTRO_CIR": "C1",
                "CVE_REGISTRO_URG": "U1",
                "CVE_REGISTRO_HOS": "H1",
                "CLUES": CLUES_BUENA,
                "Fecha de nacimiento": "1985-03-15",
                "PAC_EDAD_ANO": 41,
                "PAC_EDAD_SEMANA": 2139,
                "curp": "HEGA850315HDFRRR01",
                "Sexo": "M",
                "Fecha solicitud": "2026-02-01",
                "CIE10 - Diagnóstico principal de la solicitud": "K35",
                "Procedimiento principal de la solicitud": "APENDICECTOMIA",
                "Fecha de programación": "2026-02-05",
                "Estatus de la solicitud": "Realizada",
                "Hora de entrada a sala": "08:00",
                "Hora de inicio de cirugía": "08:15",
                "Hora de término de cirugía": "09:40",
                "Hora de salida de sala": "09:55",
                "Fecha de realización": "2026-02-05",
            },
            {
                "CVE_REGISTRO_CIR": "C2",
                "CVE_REGISTRO_URG": None,
                "CVE_REGISTRO_HOS": None,
                "CLUES": CLUES_BUENA,
                "Fecha de nacimiento": "1990-01-01",
                "PAC_EDAD_ANO": 36,
                "PAC_EDAD_SEMANA": 1878,
                "curp": "MAPA900101MDFRRR02",
                "Sexo": "F",
                "Fecha solicitud": "2026-02-10",
                "CIE10 - Diagnóstico principal de la solicitud": "O82",
                "Procedimiento principal de la solicitud": "CESAREA",
                "Fecha de programación": "2026-02-01",
                "Estatus de la solicitud": "Realizada",
                "Hora de entrada a sala": "10:00",
                "Hora de inicio de cirugía": "09:00",
                "Hora de término de cirugía": "11:00",
                "Hora de salida de sala": "11:30",
                "Fecha de realización": "2026-02-12",
            },
        ]
    ).to_csv(carpeta / "cirugias.csv", index=False)

    # Urgencias: 2 registros, uno con fecha futura respecto al corte.
    pd.DataFrame(
        [
            {
                "CVE_REGISTRO_URG": "U1",
                "CLUES": CLUES_BUENA,
                "FECHA_HORA_INICIO_TRIAGE": "2026-03-01 07:00",
                "FECHA_HORA_TERMINO_TRIAGE": "2026-03-01 07:20",
                "FECHA_HORA_INGRESO": "2026-03-01 07:30",
                "DX_INGRESO": "R10",
                "FECHA_HORA_EGRESO": "2026-03-01 12:00",
                "DX_PRIN_EGRESO": "K35",
            },
            {
                "CVE_REGISTRO_URG": "U2",
                "CLUES": CLUES_BUENA,
                "FECHA_HORA_INICIO_TRIAGE": "2026-12-20 07:00",
                "FECHA_HORA_TERMINO_TRIAGE": "2026-12-20 07:20",
                "FECHA_HORA_INGRESO": "2026-12-20 07:30",
                "DX_INGRESO": "R50",
                "FECHA_HORA_EGRESO": "2026-12-20 10:00",
                "DX_PRIN_EGRESO": "J18",
            },
        ]
    ).to_csv(carpeta / "urgencias.csv", index=False)

    pd.DataFrame(
        [
            {
                "CVE_REGISTRO_UCI": "I1",
                "CVE_REGISTRO_HOS": "H1",
                "CLUES": CLUES_BUENA,
                "FECHA_HORA_INGRESO": "2026-03-01 08:00",
                "FECHA_HORA_INGRESO_UCI": "2026-03-01 09:00",
                "CVE_ESP_INGRESO": "01",
                "DESC_ESP_INGRESO": "MEDICINA INTERNA",
                "DX_INGRESO": "J18",
                "DX_PRIN_EGRESO": "J18",
                "FECHA_HORA_EGRESO": "2026-03-05 10:00",
                "PAC_SEXO": "M",
                "PAC_EDAD_ANO": 41,
                "PAC_CURP": "HEGA850315HDFRRR01",
            }
        ]
    ).to_csv(carpeta / "egresos_uci.csv", index=False)

    pd.DataFrame(
        [
            {
                "CVE_REGISTRO_HOS": "H1",
                "CVE_REGISTRO_URG": "U1",
                "CLUES": CLUES_BUENA,
                "FECHA_HORA_INGRESO": "2026-03-01 08:00",
                "PROCEDENCIA": "URGENCIAS",
                "DESC_ESP_INGRESO": "CIRUGIA",
                "DX_INGRESO": "K35",
                "FECHA_HORA_EGRESO": "2026-03-04 11:00",
                "DX_PRIN_EGRESO": "K35",
                "PAC_FECHANAC": "1985-03-15",
                "PAC_SEXO": "M",
                "PAC_EDAD_ANO": 41,
                "PAC_EDAD_SEMANA": 2139,
                "PAC_CURP": "HEGA850315HDFRRR01",
            }
        ]
    ).to_csv(carpeta / "egresos.csv", index=False)


def main():
    with tempfile.TemporaryDirectory() as temporal:
        temporal = Path(temporal)
        entrada = temporal / "fuentes"
        entrada.mkdir()
        salida = temporal / "privado"
        datos = temporal / "data"
        (datos / "catalogos").mkdir(parents=True)
        # Catálogo con una sola unidad: la segunda CLUES queda fuera.
        (datos / "catalogos" / "unidades.json").write_text(
            json.dumps(
                {
                    "version": "prueba",
                    "unidades": [
                        {
                            "clues": CLUES_BUENA,
                            "nombre": "HOSPITAL DE PRUEBA",
                            "entidad": "CHIAPAS",
                            "municipio": "TUXTLA",
                        }
                    ],
                }
            ),
            encoding="utf-8",
        )
        fuentes(entrada)

        proceso = subprocess.run(
            [
                sys.executable,
                str(RAIZ / "scripts" / "analizar_calidad.py"),
                "--entrada",
                str(entrada),
                "--salida",
                str(salida),
                "--datos",
                str(datos),
                "--corte",
                "2026-03-31",
            ],
            capture_output=True,
            text=True,
        )
        if proceso.returncode != 0:
            print(proceso.stdout)
            print(proceso.stderr)
            fallos.append("el analizador terminó con error")
            return 1

        meta = json.loads((datos / "meta.json").read_text(encoding="utf-8"))
        cubo = json.loads((datos / "cubo_semanal.json").read_text(encoding="utf-8"))

        comprobar("registros de MOCE", meta["cobertura"]["registros_totales"]["MOCE"], 4)
        comprobar(
            "registros de Cirugías",
            meta["cobertura"]["registros_totales"]["Cirugías"],
            2,
        )
        comprobar("reglas publicadas", len(meta["reglas"]), 97)

        reglas = {r["id"]: r for r in meta["reglas"]}
        indices = {r["id"]: i for i, r in enumerate(meta["reglas"])}
        incidencias = {}
        for i, indice in enumerate(cubo["incidencias"]["r"]):
            identificador = meta["reglas"][indice]["id"]
            acumulado = incidencias.setdefault(identificador, [0, 0])
            acumulado[0] += cubo["incidencias"]["x"][i]
            acumulado[1] += cubo["incidencias"]["a"][i]

        # Errores sembrados en MOCE.
        comprobar("MOC-80 detecta la matrícula con espacio", incidencias.get("MOC-80", [0, 0])[0], 1)
        comprobar("MOC-83 detecta la hora inválida", incidencias.get("MOC-83", [0, 0])[0], 1)
        comprobar("MOC-86 detecta fin anterior al inicio", incidencias.get("MOC-86", [0, 0])[0], 1)
        comprobar("MOC-07 detecta el peso vacío", incidencias.get("MOC-07", [0, 0])[0], 1)
        comprobar(
            "MOC-UNQ-01 detecta las dos filas duplicadas",
            incidencias.get("MOC-UNQ-01", [0, 0])[0],
            2,
        )
        comprobar(
            "MOC-INT-01 detecta la CLUES fuera de catálogo",
            incidencias.get("MOC-INT-01", [0, 0])[0],
            1,
        )
        comprobar(
            "CIR-23 detecta la secuencia inválida",
            incidencias.get("CIR-23", [0, 0])[0],
            1,
        )
        comprobar(
            "CIR-16 detecta programación anterior a la solicitud",
            incidencias.get("CIR-16", [0, 0])[0],
            1,
        )
        comprobar(
            "URG-TMP-01 detecta la fecha posterior al corte",
            incidencias.get("URG-TMP-01", [0, 0])[0],
            1,
        )

        # Ninguna regla debería quedar marcada sospechosa en esta muestra:
        # el guardián exige volumen mínimo para no castigar muestras pequeñas.
        comprobar(
            "sin reglas sospechosas en una muestra pequeña",
            meta["salud_resumen"].get("sospechosa", 0),
            0,
        )
        comprobar(
            "las dimensiones publicadas son seis",
            len(meta["modelo_calidad"]["dimensiones"]),
            6,
        )

        # Detalle privado y Excel.
        parquet = list((salida / "auditoria_privada").glob("*_Resultados.parquet"))
        comprobar("hay un Parquet por módulo", len(parquet), 5)
        detalle = pd.concat([pd.read_parquet(p) for p in parquet], ignore_index=True)
        comprobar(
            "el detalle trae dimensión y motivo",
            {"DIMENSION", "MOTIVO_CODIGO", "ARCHIVO_ORIGEN"}
            <= set(detalle.columns),
            True,
        )
        comprobar(
            "el detalle registra el duplicado",
            int((detalle["MOTIVO_CODIGO"] == "clave_duplicada").sum()),
            2,
        )
        excel = list(salida.glob("calidad_5_modulos_*.xlsx"))
        comprobar("se generó el Excel consolidado", len(excel), 1)
        hojas = pd.read_excel(excel[0], sheet_name=None)
        comprobar(
            "el Excel trae resumen de reglas",
            "Resumen_Reglas" in hojas,
            True,
        )
        comprobar(
            "el resumen de reglas incluye la dimensión",
            "DIMENSION" in hojas["Resumen_Reglas"].columns,
            True,
        )

    if fallos:
        print(f"FALLOS: {len(fallos)}")
        for linea in fallos:
            print("  - " + linea)
        return 1
    print("Prueba de extremo a extremo superada.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
