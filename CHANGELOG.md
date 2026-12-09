# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).
Versionado semántico: el salto a 9.0.0 corresponde al cambio del contrato de
datos publicado, que no es compatible con el anterior.

---

## [9.0.0] — 2026-12-04

Reescritura del motor y del tablero a partir de la auditoría documentada en
[DIAGNOSTICO.md](DIAGNOSTICO.md). Las cifras citadas se comprobaron contra el
corte 2026-11-18 publicado por v8.4.

### Corregido · defectos que alteraban las cifras publicadas

- **Reglas MOC-80, MOC-81, MOC-82, MOC-83, MOC-84 y MOC-85 evaluaban variables
  no declaradas.** `MODULOS["MOCE"]["variables"]` no incluía `CVE_MATRICULA`,
  `DES_SERVICIO`, `DES_OCASION_SERVICIO_DIAG_PRINCIPAL`, `HORA_CITA`,
  `INI_ATENCION` ni `FIN_ATENCION`, así que la resolución de columnas devolvía
  `None`, el valor se leía como nulo y el veredicto era `NO CUMPLE` para todos
  los registros. Se declararon las seis variables con sus alias reales del
  layout (`IND_*`). Efecto: 2,917,915 incumplimientos falsos retirados; el
  cumplimiento de MOCE pasa de 70.82 % a 98.06 %.
  *(`pipeline/config.py`)*
- **Diez variables de MOCE con el nombre del layout v3 sin declarar.**
  `FEC_ATENCION`, `DES_PACIENTE_SEXO`, `NUM_PESO`, `NUM_TALLA`,
  `NUM_PRESION_SISTOLICA`, `NUM_PRESION_DIASTOLICA`, `NUM_FREC_CARDIACA`,
  `NUM_FREC_RESPIRATORIA`, `NUM_TEMPERATURA` y `CVE_CIE_10_PRINCIPAL` quedaron
  declaradas como alias. El extracto vigente usa los nombres anteriores, pero
  al migrar al layout v3 once reglas —incluida la fecha que arma toda la serie
  temporal de MOCE— habrían fallado en silencio igual que MOC-80 a MOC-85.
- **Identificadores de regla duplicados.** `MOC-82` y `MOC-86` aparecían dos
  veces en el catálogo, de modo que cada registro se evaluaba dos veces contra
  ellas: 1,167,166 veredictos sobre 583,583 registros. El catálogo se deduplicó
  y la migración divide entre dos los conteos afectados (5,238 filas semanales y
  1,628 mensuales). *(`pipeline/catalogo_reglas.py`, `scripts/migrar_v8_a_v9.py`)*
- **Transposición de día y mes en fechas ISO-8601.** `pd.to_datetime` se llamaba
  siempre con `dayfirst=True`: con pandas 3, `2026-01-10` se interpretaba como 1
  de octubre y `2026-11-20` se descartaba por inválida. Afectaba tanto a las
  reglas de fecha como a la asignación de semana y mes del histórico. Ahora el
  formato se detecta antes de convertir. *(`pipeline/motor.py::fecha`)*
- **Regla de secuencia horaria CIR-23.** Comparaba horas convertidas con un
  analizador de fechas, de modo que el resultado dependía de la fecha inferida
  para cada valor; reprobaba 41,866 de 41,866 registros evaluables. Ahora las
  horas se interpretan como horas (`HH:MM`, `HH:MM:SS`, `HHMMSS`, objetos `time`
  y fracciones de día de Excel) y se comparan dentro del mismo día.
  *(`pipeline/motor.py::hora`)*
- **El filtro mensual ocultaba 2025.** `months()` filtraba con
  `/^2026-(0[1-9]|1[0-2])$/`, descartando los doce meses de 2025 presentes en
  los datos (9,559 registros). Los periodos ahora provienen de `meta.json`.
- **El selector semanal estaba anclado a 2026.** `weeks()` devolvía una lista
  vacía para cualquier año anterior y las 53 semanas completas para 2026,
  existieran o no datos; el tablero habría quedado inservible en 2027.
- **Recorte silencioso de tablas.** La tabla de unidades mostraba 200 de 211
  filas sin indicarlo. Sustituido por paginación con el total declarado.
- **Reconstrucción del siglo en el CURP.** La derivación de la fecha de
  nacimiento ahora resuelve el siglo contra la fecha de referencia del registro.

### Corregido · seguridad

- **Inyección de fórmulas en CSV.** Las exportaciones del tablero y del visor
  local escribían los valores sin tratar: una celda que empieza con `=`, `+`,
  `-`, `@` o tabulador se ejecuta al abrir el archivo en Excel o en Sheets. Se
  antepone un apóstrofo. *(`js/core/formato.js::celdaCsv`,
  `auditoria_local/app.py::celda_segura`)*
- **Dependencia de CDN para ejecutar código.** Chart.js se cargaba desde
  `cdn.jsdelivr.net` sin `integrity`. Ahora se sirve desde el repositorio
  (`js/vendor/chart.umd.js`, 4.4.7, MIT) y el tablero funciona sin internet.
- **Cabeceras del visor local**: se añadieron `X-Content-Type-Options` y
  `Content-Length`; se conserva la escucha exclusiva en `127.0.0.1`.

### Añadido · nombres del aplicativo

- **Las variables se muestran con el nombre del aplicativo**, no con el nombre
  técnico de la columna: «Matrícula del personal médico» en lugar de
  `CVE_MATRICULA`. Las 79 etiquetas provienen de la columna APLICATIVO de los
  diccionarios de variables institucionales y las genera `gen_etiquetas.py` a
  `pipeline/etiquetas_variables.py`; ninguna fue redactada a mano.
- El nombre técnico se conserva en el campo `variable` de cada regla, porque es
  la llave con la que se resuelve la columna del archivo de origen, y la
  búsqueda de la vista operativa acepta los dos.
- La etiqueta viaja también al Excel consolidado (columna
  `VARIABLE_APLICATIVO`) y al detalle privado en Parquet.

### Añadido · modelo de calidad

- **Seis dimensiones** (completitud, validez, consistencia, integridad,
  unicidad y oportunidad) con peso declarado. Cada regla del catálogo tiene una
  dimensión primaria asignada. *(`pipeline/config.py::DIMENSIONES`)*
- **Quince reglas nuevas**, tres por módulo, que cubren las tres dimensiones que
  no tenían ninguna:
  - `{COD}-INT-01`: la CLUES debe existir en el catálogo oficial de unidades.
  - `{COD}-UNQ-01`: la clave del registro no debe repetirse dentro del módulo.
  - `{COD}-TMP-01`: la fecha del evento debe ser plausible y no posterior al corte.
  El catálogo pasa de 82 reglas efectivas a 97. *(`pipeline/reglas_nuevas.py`)*
- **Data Quality Score** ponderado, con bandas (95-100 excelente, 85-94 buena,
  70-84 riesgo moderado, menos de 70 crítica) y fórmula publicada en el tablero.
  *(`js/core/calidad.js`)*
- **Guardián de salud de reglas.** Clasifica cada regla en `ok`, `sospechosa`
  (reprueba el 100 % en todas las unidades), `sin_evaluar` (sólo produjo
  `NO APLICA`), `informativa` (no puede detectar fallos) o `sin_datos`. Las que
  no son `ok` quedan fuera del score y se publican con su motivo.
  *(`pipeline/salud.py`)*
- **Código de motivo y dimensión en cada incidencia** del detalle privado, para
  análisis de causa raíz. *(`pipeline/analizador.py`)*

### Añadido · tablero

- Cinco vistas con carga diferida: resumen ejecutivo, módulos, reglas, unidades
  y operativa.
- Medidor del score con banda, variación contra el periodo anterior y fórmula.
- Viñetas por dimensión contra una meta de 95 %. Las dimensiones sin reglas con
  datos no ocupan una viñeta vacía: se declaran en una franja compacta con su
  peso y con lo que falta para activarlas.
- Cobertura del score declarada bajo el medidor («calculado sobre N % del peso
  del modelo») y fórmula completa en la ayuda contextual, en lugar del párrafo
  que empujaba la portada hacia abajo.
- Indicadores del resumen en rejilla de dos por dos, que ocupa la altura del
  medidor.
- **Pareto de incidencias** en una sola escala de porcentaje (participación y
  acumulado), sin el eje doble que inventa correlaciones.
- **Matriz de impacto**: volumen contra tasa, tamaño por unidades afectadas.
- **Mapa de calor módulo × dimensión** como tabla accesible, con el valor
  escrito en cada celda.
- **Cambio en el último periodo** por unidad: mayor deterioro y mayor mejora.
- Minigráficas de tendencia por módulo.
- Filtro por dimensión de calidad.
- Búsqueda en texto libre en la vista operativa.
- Estado reflejado en la URL: una vista filtrada se comparte y se recupera al
  recargar.
- Tema claro y oscuro con conmutador y respeto a la preferencia del sistema.
- Avisos de salud de datos en la vista donde se actúa sobre ellos: la salud del
  catálogo acompaña al catálogo de reglas y la cobertura acompaña al detalle
  operativo. El resumen ejecutivo queda para decidir, no para auditar.
- El mapa de calor por dimensión omite las columnas que ningún módulo puede
  llenar todavía y lo declara al pie, en lugar de mostrar una columna de
  guiones.

### Cambiado · contrato de datos

- **Nuevo formato: cubo columnar disperso.** Sustituye a `calidad.json`,
  `tendencia.json`, `historico_semanal.json` e `historico_mensual.json` por
  `data/meta.json`, `data/cubo_semanal.json` y `data/cubo_mensual.json`.
  Aprovecha la identidad verificada `CUMPLE + NO CUMPLE + NO APLICA = REGISTROS`
  para derivar `CUMPLE` y publicar sólo las filas con incidencias.

  | | v8.4 | v9.0 |
  |---|---:|---:|
  | Publicado | 47,138,300 B | 1,937,328 B |
  | Descarga inicial | 45,882,016 B | 1,333,216 B |

  Sin pérdida de granularidad: se conserva el grano
  periodo × módulo × entidad × unidad × regla.
- El cubo declara en `reglas` qué reglas cubre, para que la ausencia de una fila
  nunca se confunda con un cumplimiento perfecto.
- Las incidencias se ordenan por grupo y regla, lo que permite al tablero
  construir un índice de desplazamientos y consultar cada grupo como un
  segmento contiguo.

### Cambiado · arquitectura

- **El motor pasa de un archivo de 2,597 líneas a un paquete** `pipeline/` con
  responsabilidades separadas: configuración, catálogo, motor de reglas,
  lectura, analizador, salud, exportación y contrato de datos.
- **El tablero pasa de un archivo de 102 líneas comprimidas a módulos ES** con
  núcleo, gráficas, interfaz y vistas; las vistas se cargan con `import()`
  dinámico al abrirse por primera vez.
- **Estado único con suscripción** en lugar de un objeto global mutado desde
  veinte manejadores.
- **El detalle privado se escribe a Parquet por lotes de 50,000 filas** mientras
  se recorre el archivo, en lugar de acumularse completo en memoria: era el
  pendiente que reconocía la documentación de v8.3.
- **La ejecución ya no requiere Tkinter.** `scripts/analizar_calidad.py` acepta
  `--entrada`, `--salida`, `--datos` y `--corte`, lo que permite ejecutarlo en
  terminal, en VS Code o en una tarea programada. Los diálogos siguen
  disponibles con `--dialogos`.
- **Validación del catálogo antes de leer datos**: toda variable que una regla
  necesite debe estar declarada, y ningún identificador puede repetirse. Es la
  comprobación que habría impedido los dos defectos críticos.
- **Nuevo invariante verificado**: cada regla debe producir exactamente un
  veredicto por registro.

### Cambiado · diseño

- **Identidad visual del encabezado**: logotipo, bloque de título con
  sobretítulo y lema, trama decorativa de nodos en degradado institucional y
  tarjeta de última actualización con la fecha de corte y el origen de los
  datos.
- **Tarjeta de filtros** con icono por campo, controles en verde menta y
  acciones diferenciadas en pastel.
- **Tarjetas de indicador** con icono en bloque, separador y fondo pastel
  asignado por la vista, nunca por el valor: el número siempre está escrito.
- **Juego de iconos propio en SVG** (`js/ui/iconos.js`), dibujado en línea, sin
  fuentes de icono ni dependencias externas, para que el tablero siga
  funcionando en intranet. Son decorativos y siempre acompañan a una etiqueta.

- **Paleta institucional IMSS-Bienestar 2026 en toda la interfaz.** Los tonos de
  identidad visten el cromado y los pastel —ALMENDRA, BALMORAL, SÁBILA,
  KIOSKO— forman planos, bordes y fondos de etiqueta. Los colores que codifican
  datos son pasos derivados de los mismos matices (vino 12°, dorado 83°, verde
  176°), ajustados en luminosidad y croma hasta la banda que una marca pequeña
  necesita para distinguirse. Validado en ambos modos: categórica CVD ΔE 13.4
  claro / 10.5 oscuro, visión normal ΔE 21.6 / 17.7; secuencial de un solo matiz
  con luminosidad monótona (ALMENDRA → 627C); los cuatro tonos de estado superan
  3:1 en los dos modos.
- **Rampa térmica semántica en todo el tablero**: rojo en el extremo malo,
  dorado al centro y verde en el bueno, en versión pastel y construida con los
  tres matices institucionales (vino 12°, dorado 83°, verde 176°). Se aplica a
  las dos matrices, a las barras de ranking por módulo y por entidad, a las
  viñetas de dimensión y a los indicadores de cumplimiento de las tablas. Las
  escalas invertidas —incumplimiento, tasa de error— se colorean por su
  complemento, de modo que el rojo siempre marca lo peor. Cada uso lleva su
  leyenda de escala y el valor escrito, porque la separación de luminosidad
  entre los extremos (ΔL 0.11) no basta por sí sola bajo protanopía. Contraste
  mínimo del texto sobre la rampa: 5.61:1.
- **Rampa secuencial vino** para magnitudes que no son una escala de bondad,
  como el volumen de incidencias del Pareto y de la matriz de impacto.
- **Cumplimiento por entidad y módulo**: matriz que abre el ranking territorial
  por módulo, que es el nivel en el que se asigna la corrección.
- La tinta de cada celda de un mapa de calor se elige midiendo la luminancia
  del fondo, no por la posición del valor en la rampa: en los pasos intermedios
  el umbral fijo dejaba texto oscuro sobre fondo oscuro.
- **Evolución comparada como series pequeñas repetidas.** La identidad sólo tiene
  tres familias con croma suficiente para codificar identidad, así que las cinco
  líneas de colores se sustituyeron por una gráfica por módulo con la misma
  escala: comparar forma y nivel deja de depender del color. El bloque se coloca
  a la derecha del ranking, de modo que el nivel de cada módulo y su trayectoria
  se leen juntos. Dentro del bloque, el módulo con menor cumplimiento encabeza a
  ancho completo y con su eje de periodos rotulado; los demás quedan debajo en
  dos por dos, como contexto.
- Ningún dato se codifica sólo con color: toda gráfica lleva etiqueta directa de
  valor o su tabla equivalente, y los estados llevan icono y texto.
- Navegación por teclado en pestañas y tablas, `aria-sort` en encabezados,
  regiones con `aria-live`, salto al contenido, foco visible, respeto a
  `prefers-reduced-motion` y a `forced-colors`, y hoja de impresión.

### Eliminado

- **`anterior/`**: copia completa del proyecto con 85 MB de datos obsoletos, un
  `__pycache__` versionado y una segunda copia de los datos en
  `anterior/tablero/data/`. El historial de Git la conserva.
- **`tendencia.json`**: se generaba y publicaba en cada corte (1.2 MB) pero el
  tablero nunca lo leía.
- **Código muerto**: `semana_historica()` y `qualityLegend()`, nunca invocadas.
- **Documentos de versión sueltos** (`README_V8.md`, `README_PARQUET.md`,
  `README_V83_POLARS.md`, `CAMBIOS_V832.md`, `CAMBIOS_V84.md`,
  `CORRECCION_KPI_V831.md`): su contenido vigente se integró en `README.md` y su
  historia en este archivo.

### Pruebas

- `tests/test_cubo_contra_v8.py`: reconstruye las 189,718 filas semanales y las
  71,735 mensuales desde el cubo y las compara con los datos de v8.4. Sin
  diferencias, salvo la corrección del doble conteo.
- `tests/test_motor.py`: 35 comprobaciones del motor, centradas en los defectos
  corregidos.
- `tests/test_extremo_a_extremo.py`: genera cinco fuentes sintéticas con errores
  sembrados, ejecuta el proceso completo y verifica cubo, Parquet y Excel.

### Pendiente

Documentado en la sección 6 de [DIAGNOSTICO.md](DIAGNOSTICO.md). Lo principal:
reprocesar las cinco fuentes con el motor v9, decidir si URG-07 y URG-08 pasan a
ser condicionales al egreso, y confirmar con los archivos de origen la causa
exacta del fallo de CIR-23 y el efecto de la transposición de fechas.

---

## Versiones anteriores

Resumen de la historia previa, reconstruido de la documentación del repositorio
original. Se conserva como contexto; las cifras de calidad de estos cortes están
afectadas por los defectos corregidos en 9.0.0.

### [8.4] — 2026-11-18
- Se retiró la regla MOC-02 (`FECHA_ATENCION`) del catálogo, conservando la
  variable como referencia temporal del histórico.
- Reglas de formato de 24 horas acotadas a `IND_HORA_CITA`, `IND_INI_ATENCION` e
  `IND_FIN_ATENCION`.
- `ARCHIVO_ORIGEN` en cada incidencia; acceso visible a la auditoría privada;
  descarga CSV del visor con tope de 100,000 filas.

### [8.3.2] — 2026-11-17
- Tooltips persistentes que no interceptan el puntero.

### [8.3.1] — 2026-11-17
- Corrección del alcance de los KPI al seleccionar una regla.

### [8.3] — 2026-11-17
- Iteración con `itertuples`; lectura opcional con Polars
  (`EDS_MOTOR_LECTURA=polars`).

### [8.1] — 2026-11-04
- Detalle completo a Parquet privado; el Excel conserva una muestra de hasta
  10,000 filas por módulo.

### [8.0] — 2026-10-27
- Reglas MOC-80 a MOC-86; visor privado local sobre el Excel consolidado.
