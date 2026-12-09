"""Exportación privada: detalle en Parquet por lotes y resumen en Excel.

El detalle de incumplimientos nunca se publica: va a `auditoria_privada/` junto
al Excel elegido y se consulta con el visor local. El Excel conserva los
resúmenes y una muestra acotada por módulo.

A diferencia de v8.4, el Parquet se escribe por lotes con pyarrow mientras el
analizador recorre el archivo, así que la memoria no crece con el número de
incumplimientos.
"""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from .analizador import CAMPOS_DETALLE
from .etiquetas_variables import etiqueta_de

LIMITE_MUESTRA_EXCEL = 10_000


class EscritorParquet:
    """Escribe el detalle de un módulo a Parquet en lotes sucesivos."""

    def __init__(self, ruta, campos=None):
        self.ruta = Path(ruta)
        self.campos = campos or CAMPOS_DETALLE
        self.ruta.parent.mkdir(parents=True, exist_ok=True)
        self._escritor = None
        self._esquema = None
        self.filas = 0
        self.muestra = []

    def __call__(self, lote):
        if not lote:
            return
        import pyarrow as pa
        import pyarrow.parquet as pq

        marco = pd.DataFrame(lote, columns=self.campos).astype(
            {"FILA_ORIGEN": "int64"}
        )
        tabla = pa.Table.from_pandas(marco, preserve_index=False)
        if self._escritor is None:
            self._esquema = tabla.schema
            self._escritor = pq.ParquetWriter(
                self.ruta, self._esquema, compression="zstd"
            )
        self._escritor.write_table(tabla.cast(self._esquema))
        self.filas += len(lote)
        if len(self.muestra) < LIMITE_MUESTRA_EXCEL:
            self.muestra.extend(lote[: LIMITE_MUESTRA_EXCEL - len(self.muestra)])

    def cerrar(self):
        if self._escritor is not None:
            self._escritor.close()
            self._escritor = None
        elif not self.ruta.exists():
            # Un módulo sin incumplimientos también debe dejar su Parquet, para
            # que el visor no falle al abrir la carpeta.
            pd.DataFrame(columns=self.campos).to_parquet(
                self.ruta, index=False, engine="pyarrow"
            )


ABREVIATURA = {
    "Cirugías": "Cir",
    "MOCE": "MOCE",
    "Urgencias": "Urg",
    "Egresos UCI": "UCI",
    "Egresos": "Egr",
}


def exportar_excel(ruta_salida, resultados, catalogo, salud, muestras):
    """Genera el Excel consolidado de resúmenes y muestras."""
    ruta_salida = Path(ruta_salida)
    ruta_salida.parent.mkdir(parents=True, exist_ok=True)

    filas_modulo = []
    filas_regla = []
    for modulo, resultado in resultados.items():
        evaluaciones = 0
        no_cumple = 0
        for regla_id, conteo in resultado.por_regla.items():
            regla = next(r for r in catalogo[modulo] if r["id"] == regla_id)
            estado = salud.get((modulo, regla_id), {})
            propias = conteo["cumple"] + conteo["no_cumple"]
            if estado.get("estado") == "ok":
                evaluaciones += propias
                no_cumple += conteo["no_cumple"]
            filas_regla.append(
                {
                    "MODULO": modulo,
                    "REGLA_ID": regla_id,
                    "VARIABLE": regla["variable"],
                    "VARIABLE_APLICATIVO": etiqueta_de(modulo, regla["variable"]),
                    "DIMENSION": regla["dimension"],
                    "REGLA": regla["regla"],
                    "SALUD": estado.get("estado", ""),
                    "EVALUABLES": propias,
                    "CUMPLE": conteo["cumple"],
                    "NO_CUMPLE": conteo["no_cumple"],
                    "NO_APLICA": conteo["no_aplica"],
                    "PORCENTAJE_CUMPLIMIENTO": (
                        round(100 * conteo["cumple"] / propias, 2) if propias else None
                    ),
                    "MOTIVO_SALUD": estado.get("motivo", ""),
                }
            )
        afectados = sum(v[1] for v in resultado.grupos.values())
        filas_modulo.append(
            {
                "MODULO": modulo,
                "ARCHIVO": Path(resultado.archivo).name,
                "REGISTROS": resultado.registros,
                "REGISTROS_SIN_FECHA": resultado.registros_sin_fecha,
                "REGISTROS_CON_INCUMPLIMIENTO_EN_SERIE": afectados,
                "EVALUACIONES_REGLAS_SANAS": evaluaciones,
                "NO_CUMPLE_REGLAS_SANAS": no_cumple,
                "CUMPLIMIENTO_REGLAS_SANAS": (
                    round(100 * (evaluaciones - no_cumple) / evaluaciones, 2)
                    if evaluaciones
                    else None
                ),
                "REGLAS_NO_EVALUABLES": len(resultado.reglas_no_evaluables),
                "DETALLE_FILAS": resultado.detalle_filas,
            }
        )

    with pd.ExcelWriter(ruta_salida, engine="xlsxwriter") as libro:
        pd.DataFrame(filas_modulo).to_excel(
            libro, sheet_name="Resumen_Modulos", index=False
        )
        pd.DataFrame(filas_regla).to_excel(
            libro, sheet_name="Resumen_Reglas", index=False
        )
        for modulo, filas in muestras.items():
            hoja = f"{ABREVIATURA.get(modulo, modulo[:8])}_Muestra"
            marco = pd.DataFrame(filas, columns=CAMPOS_DETALLE)
            marco.to_excel(libro, sheet_name=hoja[:31], index=False)
            hoja_obj = libro.sheets[hoja[:31]]
            hoja_obj.freeze_panes(1, 0)
        for nombre in ("Resumen_Modulos", "Resumen_Reglas"):
            libro.sheets[nombre].freeze_panes(1, 0)

    return ruta_salida
