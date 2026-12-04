"""Lectura de las fuentes clínicas e identificación de archivos.

Mantiene el comportamiento de v8.3 (pandas por omisión, Polars opcional para
CSV y Parquet) y conserva la decisión acertada de leer todo como texto para no
perder los ceros iniciales de CLUES y de las claves de registro.

Cambios frente a v8.4
---------------------
- La identificación de archivos ya no exige diálogos de Tkinter: funciona desde
  la línea de comandos, lo que permite ejecutarla en un servidor o en una tarea
  programada. Los diálogos quedan como opción.
- `on_bad_lines="warn"` se sustituye por un conteo explícito de filas
  descartadas, que se reporta y queda en los metadatos: una línea mal formada
  dejaba de contarse sin que nadie se enterara.
"""

from __future__ import annotations

import csv
import os
import time
import unicodedata
from pathlib import Path

import pandas as pd

EXTENSIONES_VALIDAS = {".csv", ".xlsx", ".xlsm", ".xls", ".parquet", ".pq"}

PATRONES_ARCHIVOS = {
    "Egresos UCI": [("egreso", "uci"), ("uci",)],
    "Cirugías": [("cirugia",), ("cirugias",)],
    "MOCE": [("moce",), ("moc e",)],
    "Urgencias": [("urgencia",)],
    "Egresos": [("egreso",)],
}

ORDEN_IDENTIFICACION = ["Egresos UCI", "Cirugías", "MOCE", "Urgencias", "Egresos"]


def normalizar_nombre(nombre):
    texto = unicodedata.normalize("NFKD", nombre)
    texto = "".join(c for c in texto if not unicodedata.combining(c))
    return texto.lower().replace("_", " ").replace("-", " ")


def detectar_separador_csv(ruta):
    with Path(ruta).open("r", encoding="utf-8-sig", errors="replace", newline="") as f:
        muestra = f.read(100_000)
    try:
        return csv.Sniffer().sniff(muestra, delimiters=",;|\t").delimiter
    except csv.Error:
        primera = muestra.splitlines()[0] if muestra.splitlines() else ""
        return max([",", ";", "\t", "|"], key=primera.count)


def leer_archivo(ruta):
    """Devuelve (DataFrame, diagnostico)."""
    ruta = Path(ruta)
    ext = ruta.suffix.lower()
    motor = os.environ.get("EDS_MOTOR_LECTURA", "pandas").strip().lower()
    if motor not in ("pandas", "polars"):
        raise ValueError("EDS_MOTOR_LECTURA debe ser pandas o polars")
    inicio = time.perf_counter()
    diagnostico = {"motor": motor, "archivo": ruta.name, "filas_descartadas": 0}

    if motor == "polars" and ext in (".csv", ".parquet", ".pq"):
        try:
            import polars as pl
        except ImportError as exc:  # pragma: no cover
            raise RuntimeError("Instale polars: pip install polars") from exc
        if ext == ".csv":
            separador = detectar_separador_csv(ruta)
            errores = []
            marco = None
            for codificacion in ("utf8", "utf8-lossy", "windows-1252"):
                try:
                    # infer_schema_length=0 conserva todo como texto y protege
                    # los ceros iniciales de CLUES y claves.
                    marco = pl.scan_csv(
                        str(ruta),
                        separator=separador,
                        encoding=codificacion,
                        infer_schema_length=0,
                        ignore_errors=False,
                        truncate_ragged_lines=False,
                    ).collect(engine="streaming")
                    diagnostico["codificacion"] = codificacion
                    break
                except Exception as exc:  # noqa: BLE001
                    errores.append(f"{codificacion}: {exc}")
            if marco is None:
                raise ValueError("Polars no pudo leer el CSV: " + "; ".join(errores))
        else:
            marco = pl.scan_parquet(str(ruta)).collect(engine="streaming")
        datos = marco.to_pandas()
    elif ext == ".csv":
        separador = detectar_separador_csv(ruta)
        errores = []
        datos = None
        for codificacion in ("utf-8-sig", "utf-8", "latin-1"):
            try:
                datos = pd.read_csv(
                    ruta,
                    sep=separador,
                    encoding=codificacion,
                    dtype=object,
                    engine="python",
                    on_bad_lines="skip",
                )
                diagnostico["codificacion"] = codificacion
                diagnostico["separador"] = separador
                break
            except Exception as exc:  # noqa: BLE001
                errores.append(f"{codificacion}: {exc}")
        if datos is None:
            raise ValueError("No fue posible leer el CSV:\n" + "\n".join(errores))
        with Path(ruta).open("r", encoding=diagnostico["codificacion"],
                             errors="replace", newline="") as f:
            lineas = sum(1 for _ in f) - 1
        if lineas > len(datos):
            diagnostico["filas_descartadas"] = lineas - len(datos)
    elif ext in {".xlsx", ".xlsm"}:
        datos = pd.read_excel(ruta, dtype=object, engine="openpyxl")
    elif ext == ".xls":
        datos = pd.read_excel(ruta, dtype=object)
    elif ext in {".parquet", ".pq"}:
        datos = pd.read_parquet(ruta)
    else:
        raise ValueError(
            f"Formato no admitido: {ext}. Use CSV, XLSX, XLSM, XLS o Parquet."
        )

    datos.columns = [str(c).strip() for c in datos.columns]
    diagnostico["filas"] = int(len(datos))
    diagnostico["segundos"] = round(time.perf_counter() - inicio, 2)
    return datos, diagnostico


def identificar_archivos(carpeta):
    """Localiza los cinco archivos de entrada en una carpeta."""
    carpeta = Path(carpeta)
    archivos = [
        p
        for p in carpeta.iterdir()
        if p.is_file()
        and p.suffix.lower() in EXTENSIONES_VALIDAS
        and not p.name.startswith("~$")
        and not p.name.lower().startswith("calidad_")
    ]

    encontrados = {}
    usados = set()
    for modulo in ORDEN_IDENTIFICACION:
        candidatos = []
        for archivo in archivos:
            if archivo in usados:
                continue
            nombre = normalizar_nombre(archivo.stem)
            for patron in PATRONES_ARCHIVOS[modulo]:
                if all(normalizar_nombre(p) in nombre for p in patron):
                    if modulo == "Egresos" and "uci" in nombre:
                        continue
                    candidatos.append(archivo)
                    break
        if len(candidatos) == 1:
            encontrados[modulo] = candidatos[0]
            usados.add(candidatos[0])
        else:
            encontrados[modulo] = candidatos or None
    return encontrados, archivos


def validar_identificacion(encontrados):
    problemas = []
    for modulo in ORDEN_IDENTIFICACION:
        valor = encontrados.get(modulo)
        if valor is None:
            problemas.append(f"{modulo}: no se encontró archivo.")
        elif isinstance(valor, list):
            problemas.append(
                f"{modulo}: hay varios candidatos: "
                + ", ".join(p.name for p in valor)
            )
    if problemas:
        raise ValueError(
            "No fue posible identificar de forma única los cinco archivos.\n\n- "
            + "\n- ".join(problemas)
            + "\n\nNombres sugeridos: cirugias, moce, urgencias, egresos_uci, egresos."
        )


def resolver_columnas(datos, modulo, modulos_cfg):
    """Asocia cada variable canónica con la columna real del archivo."""
    disponibles = {str(c).strip().casefold(): str(c) for c in datos.columns}
    resueltas = {}
    faltantes = []
    for canonica, alias in modulos_cfg[modulo]["variables"].items():
        encontrada = None
        for nombre in alias:
            clave = nombre.strip().casefold()
            if clave in disponibles:
                encontrada = disponibles[clave]
                break
        resueltas[canonica] = encontrada
        if encontrada is None:
            faltantes.append(canonica)
    return resueltas, faltantes
