# EDS · Calidad de datos institucionales

Tablero y motor de evaluación de la calidad de los datos clínicos del
Expediente Digital en Salud de IMSS-Bienestar. Evalúa cinco módulos —MOCE,
Urgencias, Egresos, Cirugías y Egresos UCI— contra 97 reglas organizadas en seis
dimensiones de calidad, y publica un tablero estático con agregados.

El detalle de registros individuales **nunca se publica**: queda en archivos
Parquet privados que se consultan con un visor local en el equipo autorizado.

- Diagnóstico de la versión anterior: [DIAGNOSTICO.md](DIAGNOSTICO.md)
- Resumen para dirección: [RESUMEN_EJECUTIVO.md](RESUMEN_EJECUTIVO.md)
- Cambios de esta versión: [CHANGELOG.md](CHANGELOG.md)

---

## Requisitos

| Componente | Requisito |
|------------|-----------|
| Motor y visor | Python 3.10 o superior |
| Tablero | Cualquier navegador actual con módulos ES (Chrome, Edge, Firefox, Safari) |
| Dependencias | `pandas`, `pyarrow`, `xlsxwriter`, `openpyxl`, `duckdb`; `polars` opcional |
| Internet | No se necesita: Chart.js se sirve desde el propio repositorio |

El tablero no requiere proceso de construcción: se publica tal cual desde la
raíz del repositorio en GitHub Pages o en cualquier servidor de archivos
estáticos.

---

## Instalación

```bat
git clone <url-del-repositorio>
cd calidad_datos

py -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

En Linux o macOS:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

---

## Ver el tablero

El tablero lee los datos con `fetch`, así que **no funciona abriendo
`index.html` con doble clic**: el navegador bloquea la lectura de archivos
locales. Hay que servir la carpeta.

```bash
python -m http.server 8000
```

Abrir <http://127.0.0.1:8000>.

En VS Code también sirve la extensión **Live Server**: clic derecho sobre
`index.html` → *Open with Live Server*. La configuración recomendada ya está en
`.vscode/`.

---

## Procesar un corte nuevo

Deje los cinco archivos de origen en una carpeta **fuera del repositorio**. Se
identifican por su nombre; se admiten `.csv`, `.xlsx`, `.xlsm`, `.xls` y
`.parquet`:

```
C:\fuentes\
  moce.csv
  urgencias.csv
  egresos.csv
  cirugias.csv
  egresos_uci.csv
```

Validar primero, sin procesar registros:

```bat
python scripts\analizar_calidad.py --entrada C:\fuentes --solo-validar
```

Procesar:

```bat
python scripts\analizar_calidad.py ^
  --entrada C:\fuentes ^
  --salida  C:\salidas_privadas ^
  --corte   2026-11-18
```

Qué genera:

| Destino | Contenido | ¿Se publica? |
|---------|-----------|--------------|
| `data/meta.json` | Catálogos, reglas, dimensiones, salud y cobertura | Sí |
| `data/cubo_semanal.json` | Hechos agregados por semana ISO | Sí |
| `data/cubo_mensual.json` | Hechos agregados por mes | Sí |
| `C:\salidas_privadas\calidad_5_modulos_*.xlsx` | Resúmenes y muestras | **No** |
| `C:\salidas_privadas\auditoria_privada\*.parquet` | Detalle registro por registro | **No** |

Opciones útiles:

| Opción | Para qué |
|--------|----------|
| `--datos RUTA` | Publicar el cubo en otra carpeta (por omisión `data`) |
| `--corte AAAA-MM-DD` | Fecha de referencia de la dimensión de oportunidad |
| `--sin-detalle` | No escribir el Parquet privado |
| `--dialogos` | Elegir carpetas con cuadros de diálogo |
| `--solo-validar` | Validar catálogo y archivos sin procesar |

### Variables de entorno

| Variable | Valores | Efecto |
|----------|---------|--------|
| `EDS_MOTOR_LECTURA` | `pandas` (omisión) o `polars` | Lector de CSV y Parquet. Polars acelera la lectura de archivos grandes a costa de más memoria en la conversión. Los `.xlsx` siempre se leen con pandas. |

```bat
set EDS_MOTOR_LECTURA=polars
python scripts\analizar_calidad.py --entrada C:\fuentes --salida C:\salidas_privadas
```

> Antes de publicar un corte procesado con un lector distinto, compare los
> resultados de ambos sobre el mismo conjunto: la inferencia de tipos y nulos
> puede diferir, sobre todo en Parquet.

---

## Consultar el detalle privado

```bat
python auditoria_local\app.py --carpeta "C:\salidas_privadas\auditoria_privada"
```

Abrir <http://127.0.0.1:8765> **en el mismo equipo**. El visor escucha sólo en
la interfaz local, no tiene autenticación y consulta los Parquet con DuckDB sin
copiarlos. Permite filtrar por módulo, entidad, CLUES, regla, dimensión y
motivo, y exportar hasta 100,000 filas filtradas a CSV.

Proteja la carpeta con permisos del sistema operativo y **no la suba nunca al
repositorio**. El `.gitignore` la excluye, pero revise `git status` antes de
publicar.

---

## Migrar datos de la versión anterior

Para ver el tablero nuevo con el último corte de v8.4 sin volver a procesar las
fuentes:

```bat
python scripts\migrar_v8_a_v9.py --origen RUTA\data_v8 --destino data
```

La migración convierte el formato y corrige el doble conteo heredado, pero **no
recalcula nada**: las reglas nuevas aparecen como `sin_datos` y los conteos de
las reglas defectuosas siguen afectando al indicador de registros conformes.
Para un diagnóstico completo hay que reprocesar.

---

## Pruebas

```bash
python tests/test_motor.py
python tests/test_extremo_a_extremo.py
python tests/test_cubo_contra_v8.py --v8 RUTA/data_v8 --v9 data
```

La primera cubre el motor de reglas; la segunda ejecuta el proceso completo
sobre fuentes sintéticas con errores sembrados; la tercera comprueba que el
cubo publicado reproduce exactamente los agregados de la versión anterior.

---

## Estructura

```
calidad_datos/
├─ index.html                 Tablero
├─ css/                       tokens · base · componentes
├─ js/
│  ├─ main.js                 Arranque y ciclo de render
│  ├─ core/                   cubo · calidad · estado · formato · tema
│  ├─ charts/graficos.js      Fábrica de gráficas sobre Chart.js
│  ├─ ui/                     filtros · pestañas · tablas · componentes
│  ├─ views/                  resumen · modulos · reglas · unidades · operativa
│  └─ vendor/chart.umd.js     Chart.js 4.4.7 (MIT)
├─ data/                      meta.json · cubo_semanal.json · cubo_mensual.json
│  └─ catalogos/unidades.json Catálogo oficial de unidades (entrada del motor)
├─ pipeline/                  Motor: config · reglas · motor · lectura ·
│                             analizador · salud · cubo · exportar
├─ scripts/                   analizar_calidad.py · migrar_v8_a_v9.py
├─ auditoria_local/app.py     Visor privado (127.0.0.1)
└─ tests/                     Pruebas del motor, extremo a extremo y del cubo
```

---

## Cómo se calcula el Data Quality Score

```
cumplimiento(dimensión) = Σ CUMPLE / Σ (CUMPLE + NO CUMPLE)
                          sobre las reglas sanas de esa dimensión

score = Σ (peso_dimensión × cumplimiento_dimensión)
        ─────────────────────────────────────────────
        Σ pesos de las dimensiones con evaluaciones
```

| Dimensión | Qué verifica | Peso |
|-----------|--------------|-----:|
| Completitud | El dato obligatorio está presente | 25 % |
| Validez | Se ajusta al formato, tipo o dominio esperado | 25 % |
| Consistencia | Los atributos del registro son coherentes entre sí | 20 % |
| Integridad | Las claves corresponden a entidades existentes | 15 % |
| Unicidad | El registro no está duplicado | 10 % |
| Oportunidad | La fecha del evento es plausible | 5 % |

Bandas: **95-100** excelente · **85-94** buena · **70-84** riesgo moderado ·
**menos de 70** crítica.

**Qué es el peso**: cuánto aporta cada dimensión al promedio del score. No se
deriva de los datos ni de cuántas reglas tenga la dimensión; es una decisión de
política de medición. Los seis suman 100 %.

**Renormalización**: el denominador es la suma de los pesos de las dimensiones
que *tienen datos*, no 1.00. Con el corte vigente sólo tres dimensiones están
medidas (70 % del peso), así que:

```
0.25×90.3 + 0.25×89.6 + 0.20×96.0 = 64.175
64.175 / 0.70 = 91.7
```

Sin renormalizar, el score sería 64.2: castigaría 27 puntos por lo que todavía
no se mide. El tablero declara la cobertura bajo el medidor
(«calculado sobre 70 % del peso del modelo») y lista las dimensiones pendientes.

Reglas de cálculo:

- `NO APLICA` nunca entra al denominador.
- Las reglas marcadas `informativa`, `sospechosa`, `sin_evaluar` o `sin_datos`
  quedan fuera del score. Una regla que reprueba el 100 % de los registros en
  todas las unidades señala un defecto propio, no la calidad del dato: se
  excluye y se publica con su motivo.
- «Registros conformes» y «cumplimiento de evaluaciones» miden cosas distintas:
  el primero divide entre registros, el segundo entre evaluaciones. Un registro
  puede incumplir varias reglas, así que el total de evaluaciones incumplidas
  puede superar el número de registros afectados.
- Los registros sin fecha clínica válida forman parte del universo evaluado pero
  no de las series temporales.

Los pesos se editan en `pipeline/config.py::DIMENSIONES` y se publican en
`meta.json`, de modo que el tablero siempre muestra la fórmula vigente.

---

## El contrato de datos

El tablero consume tres archivos. `meta.json` trae los catálogos —módulos,
entidades, unidades, reglas con dimensión y salud, periodos y cobertura—. Los
cubos traen los hechos en columnas de enteros que indexan esos catálogos.

```jsonc
{
  "grano": "periodo,modulo,entidad,unidad",
  "derivacion": "cumple = n - x - a ; evaluables = cumple + x",
  "reglas": [0, 1, 2],              // qué reglas cubre este cubo
  "grupos": {
    "p": [...], "m": [...], "e": [...], "u": [...],  // índices de dimensión
    "n": [...],                     // registros
    "b": [...]                      // registros con al menos un incumplimiento
  },
  "incidencias": {                  // tabla dispersa, ordenada por grupo y regla
    "g": [...], "r": [...],
    "x": [...],                     // NO CUMPLE
    "a": [...]                      // NO APLICA
  }
}
```

Como cada regla se evalúa exactamente una vez por registro, `CUMPLE` se deriva y
sólo se publican las combinaciones con incidencias. La ausencia de una fila
significa cero **únicamente para las reglas que el cubo declara en `reglas`**:
una regla no procesada también estaría ausente y aparentaría cumplimiento
perfecto.

---

## Publicar en GitHub Pages

1. Procesar el corte y confirmar que `data/` quedó actualizado.
2. Revisar `git status`: no deben aparecer `.xlsx`, `.parquet` ni
   `auditoria_privada/`.
3. Confirmar y subir. Pages sirve desde la raíz; `.nojekyll` ya está incluido.

```bash
git add data/ && git status
git commit -m "Corte 2026-11-18"
git push
```

---

## Seguridad y privacidad

- El repositorio público contiene **sólo agregados**. El grano máximo publicado
  es periodo × módulo × entidad × unidad × regla, sin valores observados.
- `.gitignore` excluye `auditoria_privada/`, `salidas_privadas/` y todos los
  formatos de datos. Revise `git status` antes de publicar.
- El visor local no tiene autenticación: escucha sólo en `127.0.0.1` y depende
  de los permisos del equipo.
- Las exportaciones a CSV neutralizan la inyección de fórmulas.
- Chart.js se sirve desde el repositorio: no hay ejecución de código de
  terceros ni dependencia de salida a internet.

---

## Créditos

Coordinación de Planeación Estratégica · División de Sistemas de Información en
Salud · IMSS-Bienestar.

[DanielJimenezA](https://github.com/DanielJimenezA)

Chart.js 4.4.7 se distribuye bajo licencia MIT; el texto está en
`js/vendor/LICENSE-chartjs.md`.
