# Diagnóstico técnico · EDS Calidad de datos institucionales

Auditoría del proyecto entregado (v8.4) y fundamento de la versión 9.0.

Alcance revisado: `index.html`, `js/app.js`, `js/tooltips.js`, `css/styles.css`,
`scripts/calidad_5_modulos.py` (2,597 líneas), `auditoria_local/app.py`, los
cinco archivos JSON publicados en `data/`, la carpeta `anterior/` y la
documentación `README_*.md` y `CAMBIOS_*.md`.

Cada hallazgo se comprobó contra los datos publicados en el corte 2026-11-18.
Las cifras de este documento son reproducibles con los archivos del repositorio
original.

---

## 1. Resumen de severidad

| # | Hallazgo | Severidad | Efecto comprobado |
|---|----------|-----------|-------------------|
| 1 | Cinco reglas de MOCE evalúan variables que el mapa de columnas no declara | **Crítica** | El cumplimiento publicado de MOCE es 70.82 % en lugar de 98.06 % |
| 2 | Dos identificadores de regla duplicados en el catálogo | **Crítica** | 1,167,166 evaluaciones contadas por duplicado |
| 3 | `dayfirst=True` sin discriminar formato transpone día y mes en fechas ISO | **Crítica** | Comparaciones de fecha y asignación de semana dependen del formato de origen |
| 4 | CIR-23 reprueba el 100 % de los registros evaluables | **Alta** | 41,866 incumplimientos de una regla que compara horas con un analizador de fechas |
| 5 | El tablero descarga 45.8 MB de JSON antes de pintar | **Alta** | Primera carga inviable en red institucional |
| 6 | Año 2026 escrito en el código del frontend | **Alta** | El tablero deja de funcionar en 2027; los 12 meses de 2025 ya son invisibles |
| 7 | Sin modelo de dimensiones de calidad | **Alta** | Tres de las seis dimensiones declaradas no tienen una sola regla |
| 8 | Periodos posteriores al corte sin señalar | **Media** | 2026-S49 y 2026-S50 aparecen como caída de calidad |
| 9 | 34.3 % de Cirugías fuera de toda serie temporal, sin aviso | **Media** | La tendencia describe un subconjunto no declarado |
| 10 | Exportación CSV sin neutralizar fórmulas | **Media** | Inyección de fórmulas en el equipo de quien abre el reporte |
| 11 | Dependencia de CDN público para ejecutar código | **Media** | Falla sin internet; ejecución delegada a un tercero |
| 12 | Paleta de datos inaccesible | **Media** | El degradado institucional no se distingue con protanopía |
| 13 | Tabla de unidades recortada a 200 filas sin avisar | **Media** | Unidades que nunca aparecen |
| 14 | Acoplamiento total del frontend en un archivo de estado global | **Media** | Cada cambio de filtro redibuja todo |
| 15 | Carpeta `anterior/` con una copia completa del proyecto | **Baja** | 85 MB de datos obsoletos versionados |

---

## 2. Hallazgos críticos

### 2.1 Cinco reglas de MOCE no miden nada: reprueban todo

`MODULOS["MOCE"]["variables"]` declara trece variables. El catálogo `REGLAS`
evalúa seis más que no están declaradas: `CVE_MATRICULA`, `DES_SERVICIO`,
`DES_OCASION_SERVICIO_DIAG_PRINCIPAL`, `HORA_CITA`, `INI_ATENCION` y
`FIN_ATENCION`.

El mecanismo del fallo:

```python
def normalizar_columnas(df, modulo):
    for canonica, aliases in MODULOS[modulo]["variables"].items():   # sólo las declaradas
        ...
    return out                       # CVE_MATRICULA no está en el diccionario

def getv(row, campo, columnas):
    col = columnas.get(campo)        # None, porque la clave no existe
    return None if col is None else row.get(col)
```

`getv` devuelve `None`, `es_nulo(None)` es verdadero y el veredicto es
`NO CUMPLE`. Para **todos** los registros.

La comprobación de arranque no lo detecta porque recorre las variables
declaradas, no las que las reglas usan:

```python
faltantes = [c for c, real in columnas.items() if real is None]   # ninguna
```

Efecto medido sobre el histórico publicado:

| Regla | Evaluaciones | NO CUMPLE | Tasa |
|-------|-------------:|----------:|-----:|
| MOC-80 CVE_MATRICULA | 583,583 | 583,583 | 100.00 % |
| MOC-81 DES_SERVICIO | 583,583 | 583,583 | 100.00 % |
| MOC-83 HORA_CITA | 583,583 | 583,583 | 100.00 % |
| MOC-84 INI_ATENCION | 583,583 | 583,583 | 100.00 % |
| MOC-85 FIN_ATENCION | 583,583 | 583,583 | 100.00 % |

Son **2,917,915 incumplimientos inventados**. El cumplimiento publicado de MOCE
es 70.82 %; sin estas cinco reglas es **98.06 %**. Y como todo registro de MOCE
incumple al menos una de ellas, el tablero reporta que el 100 % de los 583,583
registros de MOCE tiene incumplimientos.

Este defecto llegó a producción con la versión v8.4, cuya documentación anuncia
las reglas de hora «exclusivamente sobre IND_HORA_CITA, IND_INI_ATENCION e
IND_FIN_ATENCION»: los nombres reales del layout llevan el prefijo `IND_`, pero
el catálogo usa los nombres sin prefijo y el mapa de columnas no los traduce.

**Confirmado contra el diccionario institucional (diciembre 2026)**: las seis
variables existen en el layout `mc_productividad_consultas_v3` con los nombres
`CVE_MATRICULA`, `DES_SERVICIO`, `DES_OCASION_SERVICIO_DIAG_PRINCIPAL`,
`IND_HORA_CITA`, `IND_INI_ATENCION` e `IND_FIN_ATENCION`. El defecto era
exactamente lo que parecía: no estaban declaradas.

**El mismo diccionario destapó diez variables más en riesgo.** Sus nombres en el
layout v3 tampoco están entre los alias que declaraba v8.4:

| Nombre canónico en el motor | Nombre real en el layout v3 |
|---|---|
| `FECHA_ATENCION` | `FEC_ATENCION` |
| `PACIENTE_SEXO` | `DES_PACIENTE_SEXO` |
| `PESO` · `TALLA` | `NUM_PESO` · `NUM_TALLA` |
| `PRESION_SISTOLICA` | `NUM_PRESION_SISTOLICA` |
| `PRESION_DIASISTOLICA` | `NUM_PRESION_DIASTOLICA` |
| `FRECUENCIA_CARDIACA` | `NUM_FREC_CARDIACA` |
| `FRECUENCIA_RESPIRATORIA` | `NUM_FREC_RESPIRATORIA` |
| `TEMPERATURA` | `NUM_TEMPERATURA` |
| `10_PRINCIPAL` | `CVE_CIE_10_PRINCIPAL` |

El corte vigente resolvió esas columnas, así que el extracto que consume el
proceso todavía usa los nombres anteriores. El día que la fuente pase al layout
v3, las once reglas que dependen de ellas —incluida la fecha con la que se
arma toda la serie temporal de MOCE— fallarían en silencio y del mismo modo que
MOC-80 a MOC-85. También se detectó que el nombre canónico `PRESION_DIASISTOLICA`
es una errata heredada: el layout escribe `DIASTOLICA`.

**Corregido en v9**: los nombres de ambos layouts quedan declarados como alias,
de modo que el motor funciona con el extracto actual y con el layout v3 sin
tocar código. Las seis variables se declaran con sus alias reales y
`pipeline/reglas.py::validar_catalogo` recorre toda regla reuniendo las
variables que necesita (`variable`, `other`, `curp`, `reference`, `fields`,
`campos_clave`) y aborta si alguna no está declarada. La validación corre antes
de leer un solo registro.

### 2.2 Identificadores de regla duplicados: doble conteo

`MOC-82` y `MOC-86` aparecen dos veces cada uno en el catálogo (líneas 353 y
361; 387 y 394). El motor itera la lista, así que evalúa cada registro dos
veces contra esas reglas. Los acumuladores por entidad y los históricos se
indexan por identificador, de modo que los conteos salen al doble:

```
MOC-82: 1,167,166 NO APLICA sobre 583,583 registros  (ratio 2.00)
MOC-86: 1,167,166 NO APLICA sobre 583,583 registros  (ratio 2.00)
```

Se verificó que para toda combinación periodo/módulo/entidad/unidad se cumple
`CUMPLE + NO CUMPLE + NO APLICA = REGISTROS`, **salvo en 5,238 filas del
histórico semanal y 1,628 del mensual**, que son exactamente las de estas dos
reglas y suman el doble.

Ambas reglas, además, nunca produjeron una sola evaluación: su condición
depende de `INI_ATENCION`, que por el defecto 2.1 siempre se leía como nula, así
que el veredicto era siempre `NO APLICA`.

**Corregido en v9**: el generador del catálogo deduplica y `validar_catalogo`
rechaza identificadores repetidos. La migración detecta las filas cuyo total es
el doble de los registros del grupo y las divide entre dos, dejando constancia
en `meta.json`.

### 2.3 `dayfirst=True` transpone día y mes en fechas ISO-8601

`fecha()` y `convertir_fecha_historica()` llaman a
`pd.to_datetime(valor, errors="coerce", dayfirst=True)` para cualquier valor.
Con pandas 3 el resultado es:

| Cadena de origen | `dayfirst=True` | Interpretación correcta |
|------------------|-----------------|-------------------------|
| `2026-01-10` | 1 de octubre de 2026 | 10 de enero de 2026 |
| `2026-12-09 08:00` | 9 de septiembre de 2026 | 9 de diciembre de 2026 |
| `2026-11-20` | *no es fecha válida* → se descarta | 20 de noviembre de 2026 |

La consecuencia es doble. En las reglas de fecha, cualquier comparación queda
sujeta al formato con que la fuente exporte. En la clasificación histórica,
`convertir_fecha_historica` usa el mismo parámetro: si un módulo entrega fechas
ISO en texto, los días 1 a 12 se asignan a la semana y al mes equivocados y los
días 13 a 31 se descartan como «sin fecha».

Hay un patrón en los datos publicados que esta hipótesis explica y que ninguna
otra explica bien: el histórico tiene **2026-S49 y 2026-S50, posteriores a la
fecha de corte 2026-11-18, mientras faltan por completo 2026-S47 y 2026-S48**,
las dos semanas inmediatamente anteriores al corte. Una fecha ISO de mayo o
junio leída como día-primero cae en diciembre; una fecha de noviembre con día
mayor que 12 se descarta. Confirmarlo requiere el archivo de origen, que no
forma parte del repositorio, pero el comportamiento de pandas sí es
demostrable y está reproducido en `tests/test_motor.py`.

**Corregido en v9**: `pipeline/motor.py::fecha` detecta el formato antes de
convertir. Las cadenas ISO se leen como ISO; sólo las que llevan separadores se
leen con el día primero, como se escriben en México. Se añadió además el
reconocimiento del número de serie de Excel.

---

## 3. Hallazgos altos

### 3.1 CIR-23 reprueba el 100 % de los registros evaluables

Las cinco reglas que validan cada hora de sala por separado (CIR-18 a CIR-22)
tienen 0 % de incumplimiento: las horas existen y son válidas. La regla que
compara su orden reprueba **41,866 de 41,866** registros.

La causa está en el tipo de comparación: la regla convierte horas con `fecha()`,
un analizador de fechas, en lugar de interpretarlas como horas. El resultado
depende de la fecha que pandas infiera para cada valor, y basta que dos valores
reciban fechas distintas para que la comparación pierda sentido. Una regla que
rechaza el 100 % de los registros válidos no está midiendo la calidad del dato.

**Corregido en v9**: `motor.py::hora` interpreta horas como horas —admite
`HH:MM`, `HH:MM:SS`, `HHMMSS`, objetos `time` y fracciones de día de Excel— y la
regla de secuencia compara horas del mismo día. El caso de un único descenso en
la secuencia se reporta con el motivo `secuencia_posible_medianoche` en lugar de
castigar los turnos nocturnos mientras la institución no fije el criterio.

### 3.2 El tablero descarga 45.8 MB antes de pintar

| Archivo | Tamaño |
|---------|-------:|
| `historico_semanal.json` | 33,035,148 B |
| `historico_mensual.json` | 11,939,687 B |
| `calidad.json` | 790,593 B |
| `catalogos/unidades.json` | 116,588 B |
| `tendencia.json` | 1,256,284 B (generado y publicado, **nunca leído** por el tablero) |
| **Total publicado** | **47,138,300 B** |

`js/app.js` descarga los cuatro primeros antes de la primera pintura: 45.8 MB.
El peso no viene del número de filas sino de la codificación: 189,718 filas de
regla ocupan 33 MB porque cada una repite los nombres de sus nueve campos.

La auditoría verificó que, para cada combinación periodo/módulo/entidad/unidad,
`CUMPLE + NO CUMPLE + NO APLICA = REGISTROS` sin excepción: cada regla se evalúa
exactamente una vez por registro. Por lo tanto `CUMPLE` es derivable y sólo hace
falta publicar `NO CUMPLE` y `NO APLICA`, que son cero en el 55.6 % de las filas.

**Corregido en v9** con un cubo columnar disperso:

| | v8.4 | v9.0 | Reducción |
|---|---:|---:|---:|
| Datos publicados | 47,138,300 B | 1,937,328 B | **24.3×** |
| Descarga inicial | 45,882,016 B | 1,333,216 B | **34.4×** |
| Descarga inicial con gzip del servidor | — | 179,066 B | **256×** |

Sin pérdida de granularidad: `tests/test_cubo_contra_v8.py` reconstruye las
189,718 filas semanales y las 71,735 mensuales desde el cubo y las compara una
por una con el original. Cero diferencias, salvo la corrección deliberada del
doble conteo.

### 3.3 El año 2026 está escrito en el código del frontend

```javascript
function weeks(){ const limit=lastCompleteWeek();
  if(limit.year<2026) return [];                       // vacío fuera de 2026
  const max=limit.year===2026?limit.week:53; ... }

function months(){ return [...].filter(x=>/^2026-(0[1-9]|1[0-2])$/.test(x)) ... }
```

Dos efectos. El primero es futuro: en 2027 `weeks()` devuelve las 53 semanas de
2026 y el tablero queda anclado al año anterior. El segundo ya ocurre: el
histórico mensual contiene **doce meses de 2025 con 9,559 registros** que el
filtro `/^2026-/` descarta, de modo que la vista mensual es inaccesible para
más de la mitad del periodo disponible.

Además, `weeks()` genera las 53 semanas del año existan o no datos, de manera
que el selector ofrece periodos vacíos, y `lastCompleteWeek()` mezcla la hora
local del navegador con cálculos en UTC.

**Corregido en v9**: los periodos provienen de `meta.json`, que los deriva de
los datos. No hay ningún año escrito en el código.

### 3.4 No existe modelo de dimensiones de calidad

El alcance declarado del tablero menciona completitud, validez, consistencia,
integridad, unicidad, formatos, catálogos y duplicidad. El catálogo de 84
entradas (82 reglas tras deduplicar) sólo cubre tres de esas dimensiones:

| Dimensión | Reglas en v8.4 |
|-----------|---------------:|
| Completitud | 33 |
| Validez | 35 |
| Consistencia | 14 |
| Integridad referencial | **0** |
| Unicidad | **0** |
| Oportunidad | **0** |

No hay una sola regla que detecte un registro duplicado, ni que valide la CLUES
contra el catálogo oficial de unidades —CIR-04 y equivalentes sólo comprueban
que tenga once caracteres e `IMB` en las posiciones 3 a 5, no que exista—, ni
que verifique que la fecha del evento sea plausible. Por eso los periodos
posteriores al corte pasaron inadvertidos: ninguna regla los mira.

Tampoco hay un indicador compuesto. El tablero publica «tasa de registros con
incumplimiento», que mezcla reglas de distinta naturaleza y peso sin declararlo.

**Corregido en v9**: cada regla declara su dimensión primaria, se añaden tres
reglas por módulo (integridad, unicidad y oportunidad; 15 en total, 97 reglas) y
se publica un Data Quality Score ponderado con la fórmula visible en el tablero.

### 3.5 Dos reglas de Urgencias concentran el 50 % de las incidencias

No es un defecto del software sino un hallazgo de negocio que el tablero
anterior no permitía ver:

| Regla | Variable | NO CUMPLE | Tasa |
|-------|----------|----------:|-----:|
| URG-07 | FECHA_HORA_EGRESO | 131,384 | 62.8 % |
| URG-08 | DX_PRIN_EGRESO | 131,384 | 62.8 % |

Las cifras son idénticas: fallan exactamente los mismos registros. Ambas exigen
datos de egreso en todos los registros de urgencias, incluidos los pacientes que
siguen en atención. El módulo de Cirugías ya resuelve ese caso con reglas
condicionales (`required_if_realizada`, obligatorias sólo cuando el estatus es
«Realizada»).

**Recomendación**: convertir URG-07 y URG-08 en condicionales al egreso. El
efecto previsible es que Urgencias deje de ser el módulo peor evaluado por un
artefacto de definición. No se aplicó en v9 porque cambia el criterio
institucional de medición y requiere decisión del área normativa.

---

## 4. Hallazgos medios

### 4.1 Periodos posteriores a la fecha de corte

El corte declarado es 2026-11-18 y la serie contiene 2026-S49 (7,183 registros)
y 2026-S50 (14,023), además del mes 2026-12 (21,206). Son fechas clínicas en el
futuro. El tablero las grafica como periodos normales, y como su mezcla de
módulos es distinta —no hay registros de MOCE— el cumplimiento aparente sube de
73.6 % a 82.8 %, lo que se lee como una mejora que no existe.

**Corregido en v9**: `meta.json` los marca, el tablero los señala con un aviso y
los deja fuera del rango inicial. La nueva regla de oportunidad los detecta como
incumplimiento al reprocesar.

### 4.2 Un tercio de Cirugías queda fuera de toda serie temporal

| Módulo | Sin fecha | Total | Proporción |
|--------|----------:|------:|-----------:|
| Cirugías | 21,849 | 63,715 | **34.3 %** |
| Egresos | 7,750 | 123,643 | 6.3 % |

La fecha de agrupación de Cirugías es «Fecha de realización», que por definición
no existe en las solicitudes no realizadas. El dato aparece en `calidad.json`
pero el tablero no lo muestra: el usuario ve una tendencia que describe sólo a
las cirugías realizadas sin saberlo. Esto explica, además, por qué el histórico
reporta que el 100 % de los registros de Cirugías tiene incumplimientos: el
subconjunto con fecha es precisamente el que CIR-23 reprueba en su totalidad.

**Corregido en v9**: la cobertura se publica en `meta.json` y el resumen
ejecutivo la muestra como aviso permanente.

### 4.3 Inyección de fórmulas en la exportación CSV

Tanto `exportCsv()` del tablero como `/exportar.csv` del visor local escriben
los valores sin tratar. Una celda que empieza con `=`, `+`, `-` o `@` se ejecuta
como fórmula al abrir el archivo en Excel o en Sheets. El visor exporta
`VALOR_OBSERVADO`, que es justamente el contenido capturado en el sistema de
origen: el campo con mayor probabilidad de traer texto arbitrario.

**Corregido en v9**: `celdaCsv()` en el tablero y `celda_segura()` en el visor
anteponen un apóstrofo a cualquier celda que empiece con esos caracteres.

### 4.4 Ejecución de código delegada a un CDN público

```html
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js"></script>
```

Sin atributo `integrity`. El tablero no funciona sin salida a internet en cada
equipo que lo consulte, y quien controle ese origen ejecuta código en la sesión
del navegador de la institución.

**Corregido en v9**: Chart.js 4.4.7 se sirve desde el repositorio
(`js/vendor/chart.umd.js`, licencia MIT incluida). Si la biblioteca no carga, el
tablero avisa y las tablas siguen mostrando los mismos datos.

### 4.5 La paleta de datos no es accesible

```javascript
function qualityColor(value){ const a=x<=50?[231,168,174]:[243,222,160], ... }
```

Un degradado rosa → amarillo → verde construido con los colores institucionales
aclarados. Medido con el validador de paletas: los extremos quedan por debajo
del piso de croma y los pares adyacentes no alcanzan la separación mínima bajo
protanopía. El color es además el único canal: no hay etiqueta ni icono que
acompañe al tono.

**Corregido en v9**: toda la interfaz usa la paleta institucional IMSS-Bienestar
2026, pero los colores con que se codifican datos son pasos derivados de sus
mismos matices (vino 12°, dorado 83°, verde 176°), con la luminosidad y el croma
que una marca de diez píxeles necesita sobre blanco. El tono original sigue en el
cromado, que es donde la identidad se lee. Verificación con el validador:

| | claro | oscuro |
|---|---|---|
| Categórica | pasa; CVD ΔE 13.4, visión normal ΔE 21.6 | pasa; CVD ΔE 10.5, normal ΔE 17.7 |
| Secuencial verde (magnitud) | un solo matiz, L monótona 0.96 → 0.29 (ALMENDRA → 627C) | la misma rampa invertida |
| Secuencial vino (magnitud) | un solo matiz, L monótona 0.95 → 0.36 (rosa pastel → 7421C) | la misma rampa invertida |
| Térmica (escala de bondad) | tres matices institucionales en pastel; texto a 5.61:1 en el peor paso | versión profunda de los mismos matices |

La rampa térmica es la excepción admitida a «magnitud con un solo matiz»: la
escala no es neutra, va de peor a mejor, y el salto de matiz es justamente la
información. Por eso se acompaña siempre de su leyenda de escala y del valor
escrito en cada celda: la diferencia de luminosidad entre los extremos es de
sólo 0.11, insuficiente por sí sola bajo protanopía.
| Estado | los cuatro tonos ≥ 3.69:1 | los cuatro ≥ 4.84:1 |

Los cuatro tonos de estado superan 3:1 en ambos modos, cosa que la paleta de
referencia no lograba en modo claro. El dorado de serie queda en 2.90:1 contra
el blanco, así que toda gráfica lleva etiqueta directa de valor o su tabla
equivalente.

La identidad sólo ofrece tres familias con croma suficiente para codificar
identidad, así que el tablero dejó de asignar un color por módulo: la evolución
comparada se dibuja como cinco series pequeñas repetidas, una por módulo, con la
misma escala. Comparar forma y nivel no depende del color, y no hubo que
inventar dos matices ajenos a la identidad.

### 4.6 Recorte silencioso de la tabla de unidades

```javascript
const a=sortedRows(rows,sortState.units,unitVal).slice(0,200);
```

De 211 unidades se muestran 200, sin indicarlo. El listado del selector recorta
de forma parecida y el texto anuncia «se muestran las primeras 400» con una
condición (`visible.length>400`) que se evalúa sobre la lista ya recortada.

**Corregido en v9**: paginación explícita con el total declarado en cada tabla.

### 4.7 Acoplamiento y complejidad accidental

- `js/app.js` concentra en 102 líneas de código comprimido el estado global, el
  acceso a datos, el cálculo de indicadores, seis gráficas, dos tablas, los
  filtros y la exportación. Cada cambio de filtro ejecuta `render()` completo.
- La función `analizar()` del motor tiene 306 líneas y nueve acumuladores
  entrelazados.
- `exportar_json_tablero` mezcla lectura de catálogo, armado de cuatro
  estructuras, validación y escritura de dos archivos.
- Código muerto: `semana_historica()` nunca se llama; `qualityLegend()` tampoco;
  `tendencia.json` se genera y publica pero el tablero no lo lee.
- Riesgo de memoria reconocido en la propia documentación de v8.3: el detalle de
  incumplimientos se acumula en una lista y después se convierte a DataFrame, lo
  que duplica el consumo. En MOCE son más de tres millones de filas.
- Versionado de recursos incoherente: `styles.css?v=7.3` y `app.js?v=8.0` en un
  proyecto documentado como v8.4; `tooltips.js` sin versión.

**Corregido en v9**: paquete `pipeline/` con responsabilidades separadas, estado
único con suscripción, vistas cargadas bajo demanda con `import()` dinámico y
escritura de Parquet por lotes de 50,000 filas.

### 4.8 Carpeta `anterior/` versionada

`anterior/` contiene una copia completa del proyecto —incluidos 85 MB de JSON
obsoletos, un `__pycache__` y una segunda copia de los datos en
`anterior/tablero/data/`—. El repositorio comprimido pesa 11 MB y descomprimido
134 MB, en su mayoría por duplicados de datos que ya no se usan.

**Corregido en v9**: se retira del árbol. El historial de Git conserva lo
necesario.

---

## 5. Lo que estaba bien y se conservó

Una auditoría también debe decir qué no tocar:

- **La semántica de tres estados** (`CUMPLE` / `NO CUMPLE` / `NO APLICA`, con
  `NO APLICA` fuera del denominador) es correcta y poco común. Se conservó
  íntegra.
- **La separación público/privado**: agregados en el repositorio y detalle
  individual en Parquet local, con el visor escuchando sólo en `127.0.0.1`. Es
  la decisión de arquitectura más acertada del proyecto.
- **La lectura como texto** de CSV y Parquet, que protege los ceros iniciales de
  CLUES y claves de registro.
- **Las validaciones de invariantes** al final de `analizar()`
  (`Inconsistencia mensual`, `Inconsistencia histórica`): se ampliaron en v9 con
  la verificación de que cada regla produzca exactamente un veredicto por
  registro, que es la que habría detectado el doble conteo.
- **Las correcciones de alcance de KPI de v8.3.1**, documentadas con un ejemplo
  verificable. El razonamiento sobre no sumar incumplimientos de varias reglas
  para obtener registros únicos es correcto y se incorporó al nuevo contrato.
- **El análisis estructural de CURP** (fecha, sexo y edad derivadas), que es
  trabajo de dominio real y se conservó con la corrección del siglo.

---

## 6. Deuda técnica remanente

Lo que v9 **no** resuelve y debe quedar en el plan:

1. **El corte vigente sigue siendo el de v8.4.** Los datos publicados se
   migraron de formato, no se reprocesaron. Las quince reglas nuevas aparecen
   como `sin_datos` y los conteos de las seis reglas defectuosas siguen
   contaminando el indicador «registros conformes», porque el dato de origen
   marca el registro como afectado sin decir qué regla lo afectó. **Hasta que no
   se reprocesen las cinco fuentes, el Data Quality Score es el indicador
   confiable y «registros conformes» es un piso pesimista.**
2. **La causa raíz de CIR-23 no está confirmada.** Requiere el archivo de
   cirugías para verificar el formato real de las horas.
3. **La hipótesis de transposición de fechas tampoco está confirmada.** El
   defecto de `dayfirst` es demostrable; su efecto concreto sobre las semanas
   faltantes requiere el archivo de origen.
4. **El motor de reglas sigue siendo fila por fila.** La lectura puede usar
   Polars, pero la evaluación es Python. Una migración a reglas vectorizadas con
   acumuladores por lotes es la siguiente etapa de rendimiento, igual que
   reconocía v8.3.
5. **Sin pruebas sobre datos reales.** Las pruebas incluidas usan fuentes
   sintéticas. Conviene un conjunto de regresión con una muestra anonimizada.
6. **El catálogo de unidades tiene 612 entradas y los datos 211 CLUES.** No se
   verificó si las 211 están todas en el catálogo; la regla de integridad lo
   dirá en el primer reprocesamiento.
7. **URG-07 y URG-08 siguen sin ser condicionales**, a la espera de decisión
   normativa.
8. **Sin automatización.** No hay integración continua que ejecute las pruebas
   ni que valide el catálogo antes de publicar.

---

## 7. Decisiones de arquitectura y su justificación

**No se migró a React ni a TypeScript.** El tablero se publica en GitHub Pages
desde la raíz del repositorio, sin proceso de construcción. Introducir un
empaquetador obliga a mantener una canalización de compilación y a que cualquier
persona que corrija una etiqueta reproduzca el entorno de Node. La modularidad
que se pedía se obtuvo con módulos ES nativos y carga diferida por vista, que
los navegadores soportan sin herramientas. El tipado se documenta con JSDoc.
Si en el futuro el equipo adopta un proceso de construcción, la separación por
módulos ya está hecha.

**No se adoptó una base de datos ni un servicio.** El requisito de publicación
estática es parte del contexto institucional. El cubo columnar es la forma de
conservar la granularidad completa dentro de esa restricción.

**El color institucional no se usa para codificar datos.** La identidad vive en
el cromado. Los datos usan una paleta validada. Son dos problemas distintos y
mezclarlos costaba accesibilidad sin ganar identidad.

**Las reglas defectuosas no se eliminan: se marcan.** Borrarlas ocultaría el
problema. El guardián de salud las excluye del score y las publica en un panel
propio con el motivo, de modo que el indicador es confiable y el defecto queda a
la vista hasta que alguien lo corrija.
