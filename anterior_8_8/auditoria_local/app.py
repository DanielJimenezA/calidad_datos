"""Visor local de la auditoría privada. Escucha sólo en 127.0.0.1.

Consulta con DuckDB los Parquet que el motor escribe en `auditoria_privada/`,
sin copiar nada al repositorio público ni cargar millones de filas en memoria.

Cambios frente a v8.4
---------------------
- La exportación CSV neutraliza la inyección de fórmulas: una celda que empieza
  con =, +, -, @ o un tabulador se ejecuta al abrir el archivo en Excel o en
  Sheets, y el valor observado de un incumplimiento es exactamente el tipo de
  dato que puede traer ese contenido desde el origen.
- Se muestran la dimensión de calidad y el código de motivo, que el motor v9
  guarda en cada incidencia, para análisis de causa raíz.
- Filtro por motivo y por dimensión, además de los anteriores.
- La paginación informa el total de páginas en lugar de ofrecer «Siguiente»
  indefinidamente.
"""

from __future__ import annotations

import argparse
import csv
import html
import io
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

import duckdb

CAMPOS = [
    'MODULO',
    'ENTIDAD',
    'CLUES',
    'ARCHIVO_ORIGEN',
    'FILA_ORIGEN',
    'CLAVE_REGISTRO',
    'REGLA_ID',
    'VARIABLE',
    'DIMENSION',
    'MOTIVO_CODIGO',
    'VALOR_OBSERVADO',
    'MOTIVO',
    'PERIODO_SEMANA',
]
FILTROS = ['MODULO', 'ENTIDAD', 'CLUES', 'REGLA_ID', 'DIMENSION', 'MOTIVO_CODIGO']
POR_PAGINA = 100
LIMITE_EXPORTACION = 100_000
PELIGROSO = re.compile(r'^[=+\-@\t\r]')


def celda_segura(valor):
    """Antepone un apóstrofo a lo que Excel interpretaría como fórmula."""
    texto = '' if valor is None else str(valor)
    return f"'{texto}" if PELIGROSO.match(texto) else texto


def consultar(carpeta, args, exportar=False):
    archivos = list(carpeta.glob('*_Resultados.parquet'))
    if not archivos:
        raise FileNotFoundError(
            'No se encontraron archivos *_Resultados.parquet en la carpeta indicada. '
            'Ejecute scripts/analizar_calidad.py para generarlos.'
        )
    conexion = duckdb.connect(':memory:')
    patron = str(carpeta.resolve() / '*_Resultados.parquet').replace("'", "''")
    conexion.execute(
        f"CREATE VIEW auditoria AS SELECT * FROM read_parquet('{patron}', union_by_name=true)"
    )
    columnas = {fila[0] for fila in conexion.execute('DESCRIBE auditoria').fetchall()}

    condiciones = []
    parametros = []
    for campo in FILTROS:
        valor = args.get(campo, [''])[0].strip()
        if valor and campo in columnas:
            condiciones.append(f'CAST("{campo}" AS VARCHAR) ILIKE ?')
            parametros.append(f'%{valor}%')
    busqueda = args.get('q', [''])[0].strip()
    if busqueda:
        presentes = [c for c in CAMPOS if c in columnas]
        condiciones.append(
            '(' + ' OR '.join(f'CAST("{c}" AS VARCHAR) ILIKE ?' for c in presentes) + ')'
        )
        parametros.extend([f'%{busqueda}%'] * len(presentes))

    donde = (' WHERE ' + ' AND '.join(condiciones)) if condiciones else ''
    total = conexion.execute('SELECT count(*) FROM auditoria' + donde, parametros).fetchone()[0]

    try:
        pagina = max(1, int(args.get('pagina', ['1'])[0]))
    except ValueError:
        pagina = 1

    vista = [c for c in CAMPOS if c in columnas]
    seleccion = ','.join(f'"{c}"' for c in vista)
    if exportar:
        filas = conexion.execute(
            f'SELECT {seleccion} FROM auditoria{donde} LIMIT {LIMITE_EXPORTACION}',
            parametros,
        ).fetchall()
    else:
        filas = conexion.execute(
            f'SELECT {seleccion} FROM auditoria{donde} LIMIT {POR_PAGINA} OFFSET ?',
            parametros + [(pagina - 1) * POR_PAGINA],
        ).fetchall()
    conexion.close()
    return total, pagina, vista, filas


def pagina_html(carpeta, args):
    total, pagina, columnas, filas = consultar(carpeta, args)
    paginas = max(1, -(-total // POR_PAGINA))
    esc = lambda valor: html.escape('' if valor is None else str(valor), quote=True)

    campos = ''.join(
        f'<label>{campo}<input name="{campo}" value="{esc(args.get(campo, [""])[0])}"></label>'
        for campo in FILTROS
    )
    campos += f'<label>Buscar<input name="q" value="{esc(args.get("q", [""])[0])}"></label>'
    encabezados = ''.join(f'<th>{esc(c)}</th>' for c in columnas)
    cuerpo = ''.join(
        '<tr>' + ''.join(f'<td>{esc(v)}</td>' for v in fila) + '</tr>' for fila in filas
    )
    base = {k: v[0] for k, v in args.items() if k != 'pagina' and v}
    anterior = '/?' + urlencode({**base, 'pagina': max(1, pagina - 1)})
    siguiente = '/?' + urlencode({**base, 'pagina': min(paginas, pagina + 1)})
    csv_url = '/exportar.csv?' + urlencode(base)

    return f"""<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Auditoría privada EDS</title><style>
body{{font:15px system-ui,-apple-system,"Segoe UI",sans-serif;margin:24px;color:#191919;background:#f9f9f9}}
header{{background:#611232;color:#fff;padding:18px 20px;border-radius:12px}}
header p{{margin:6px 0 0;font-size:13px;opacity:.9}}
form{{display:flex;flex-wrap:wrap;gap:12px;margin:18px 0;align-items:end}}
label{{display:grid;gap:4px;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#585f66}}
input{{padding:9px;border:1px solid #c9ced2;border-radius:8px;font:inherit;font-size:14px;text-transform:none}}
button{{background:#235b4e;color:#fff;border:0;padding:10px 18px;border-radius:8px;font:inherit;font-weight:600;cursor:pointer}}
.panel{{background:#fff;border:1px solid #e4e6e8;border-radius:12px;padding:16px;margin-top:14px}}
.tabla{{overflow:auto;max-height:70vh;border:1px solid #e4e6e8;border-radius:8px}}
table{{border-collapse:separate;border-spacing:0;width:100%;font-size:13px}}
th{{position:sticky;top:0;background:#f4f5f6;text-align:left;padding:9px;border-bottom:1px solid #e4e6e8;white-space:nowrap}}
td{{padding:9px;border-bottom:1px solid #eef0f2;white-space:nowrap;max-width:420px;overflow:hidden;text-overflow:ellipsis}}
nav{{display:flex;gap:12px;margin-top:12px;align-items:center}}
a{{color:#611232}}
</style></head><body>
<header><strong>EDS · Auditoría privada de incumplimientos</strong>
<p>Visor local sobre Parquet. No publique esta carpeta ni exponga este puerto fuera del equipo.</p></header>
<div class="panel">
<form method="get">{campos}<button type="submit">Filtrar</button></form>
<p><strong>{total:,}</strong> incumplimientos · página {pagina} de {paginas}
 · <a href="{esc(csv_url)}">Exportar CSV filtrado (máximo {LIMITE_EXPORTACION:,} filas)</a></p>
<div class="tabla"><table><thead><tr>{encabezados}</tr></thead><tbody>{cuerpo}</tbody></table></div>
<nav><a href="{esc(anterior)}">« Anterior</a><a href="{esc(siguiente)}">Siguiente »</a></nav>
</div></body></html>"""


class Manejador(BaseHTTPRequestHandler):
    carpeta = None

    def log_message(self, formato, *args):  # Silencio en consola.
        return

    def do_GET(self):  # noqa: N802
        try:
            partes = urlparse(self.path)
            if partes.path == '/exportar.csv':
                _, _, columnas, filas = consultar(
                    self.carpeta, parse_qs(partes.query), exportar=True
                )
                memoria = io.StringIO()
                escritor = csv.writer(memoria)
                escritor.writerow(columnas)
                for fila in filas:
                    escritor.writerow([celda_segura(valor) for valor in fila])
                datos = ('﻿' + memoria.getvalue()).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'text/csv; charset=utf-8')
                self.send_header(
                    'Content-Disposition',
                    'attachment; filename=incidencias_filtradas.csv',
                )
            elif partes.path == '/':
                datos = pagina_html(self.carpeta, parse_qs(partes.query)).encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
            else:
                self.send_error(404)
                return
        except Exception as exc:  # noqa: BLE001
            datos = f'Error: {html.escape(str(exc))}'.encode('utf-8')
            self.send_response(500)
            self.send_header('Content-Type', 'text/plain; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header(
            'Content-Security-Policy',
            "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
        )
        self.send_header('Content-Length', str(len(datos)))
        self.end_headers()
        self.wfile.write(datos)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--carpeta', required=True, help='Ruta a auditoria_privada')
    parser.add_argument('--puerto', type=int, default=8765)
    args = parser.parse_args()

    carpeta = Path(args.carpeta).resolve()
    if not carpeta.is_dir():
        raise SystemExit(f'No existe la carpeta {carpeta}')
    Manejador.carpeta = carpeta
    print(f'Visor privado en http://127.0.0.1:{args.puerto}  (Ctrl+C para detener)')
    print(f'Carpeta: {carpeta}')
    ThreadingHTTPServer(('127.0.0.1', args.puerto), Manejador).serve_forever()


if __name__ == '__main__':
    main()
