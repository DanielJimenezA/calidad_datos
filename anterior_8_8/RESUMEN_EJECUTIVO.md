# Resumen ejecutivo · EDS Calidad de datos v9.0

Para dirección y para el área normativa. El detalle técnico está en
[DIAGNOSTICO.md](DIAGNOSTICO.md) y la lista de cambios en
[CHANGELOG.md](CHANGELOG.md).

---

## Lo esencial en cinco puntos

1. **El indicador publicado subestimaba la calidad de MOCE en 27 puntos
   porcentuales.** Cinco reglas evaluaban campos que el programa nunca leía, así
   que reprobaban el 100 % de los registros. Corregido el defecto, el
   cumplimiento de MOCE pasa de 70.82 % a 98.06 %.
2. **El tablero descargaba 45.8 MB antes de mostrar el primer dato.** Ahora
   descarga 1.3 MB —179 KB con compresión del servidor—, sin perder un solo
   nivel de detalle.
3. **El tablero habría dejado de funcionar en enero de 2027** porque el año 2026
   estaba escrito en el código. Ya estaba ocultando los doce meses de 2025 que
   sí existen en los datos.
4. **Tres de las seis dimensiones de calidad no tenían ninguna regla**: nunca se
   verificó que un registro no estuviera duplicado, que la CLUES existiera en el
   catálogo oficial ni que la fecha del evento fuera plausible. Se incorporaron
   quince reglas que cubren esas tres dimensiones.
5. **El tablero responde ahora las preguntas de decisión en una pantalla**: cuál
   es la calidad global, hacia dónde va, qué módulo está peor, qué regla
   concentra el daño y qué corregir primero.

---

## Qué cambió y por qué

### Un indicador que se puede defender

Se incorporó un **Data Quality Score** sobre las seis dimensiones reconocidas
internacionalmente —completitud, validez, consistencia, integridad, unicidad y
oportunidad—, con pesos declarados y fórmula visible en el propio tablero:

```
cumplimiento(dimensión) = Σ CUMPLE / Σ (CUMPLE + NO CUMPLE)
score = Σ (peso × cumplimiento) / Σ pesos de las dimensiones con datos
```

Escala: 95-100 excelente · 85-94 buena · 70-84 riesgo moderado · menos de 70
crítica. Con el corte vigente el score institucional es **92.9 (buena)**.

Lo más importante del diseño no es la fórmula sino **qué se excluye de ella**.
Una regla que reprueba el 100 % de los registros en todas las unidades del país
no está midiendo la calidad del dato: está señalando un defecto propio. El nuevo
motor detecta esas reglas, las deja fuera del score y las publica en un panel
visible con el motivo. Así el indicador deja de hundirse por un error de
programación y, al mismo tiempo, el error no se puede ignorar.

### Decisiones en diez segundos

El tablero se organiza en cinco vistas:

| Vista | Pregunta que responde |
|-------|----------------------|
| Resumen ejecutivo | ¿Cuál es la calidad global? ¿Mejora o empeora? ¿Qué corrijo primero? |
| Módulos | ¿Qué módulo está peor y en qué dimensión falla? |
| Reglas | ¿Qué validaciones generan más errores? ¿Es local o sistémico? |
| Unidades | ¿Qué unidades concentran incidencias? ¿Cuáles se deterioraron esta semana? |
| Vista operativa | El detalle filtrable y exportable para el equipo que corrige |

Tres lecturas nuevas que antes no existían:

- **Pareto de incidencias**: siete reglas concentran el 80 % de todos los
  incumplimientos. Ese es el orden de trabajo.
- **Matriz de impacto**: separa el problema sistémico del local. Una tasa alta
  en muchas unidades suele ser catálogo, sistema de origen o definición de la
  regla; una tasa alta en pocas unidades es capacitación.
- **Cambio en el último periodo**: qué unidades se deterioraron, no sólo cuáles
  están mal. Una unidad que cae cinco puntos en una semana necesita atención
  aunque su nivel siga siendo aceptable.

### Transparencia sobre lo que el dato no dice

El tablero ahora declara sus propios límites en lugar de ocultarlos:

- **34.3 % de los registros de Cirugías** (21,849 de 63,715) no tiene fecha de
  realización, porque son solicitudes no realizadas, y por lo tanto no aparece
  en ninguna serie temporal. Antes la tendencia describía ese subconjunto sin
  avisarlo.
- **Hay periodos con fecha posterior al corte** (semanas 49 y 50 de 2026, y
  diciembre), mientras faltan las dos semanas inmediatamente anteriores al
  corte. Se señalan y quedan fuera del rango inicial.
- **Las reglas nuevas aún no tienen datos**: se declaran como tales en lugar de
  aparentar un cumplimiento perfecto que nadie ha medido.

### Seguridad y operación

- El detalle de registros individuales sigue sin publicarse: vive en Parquet
  local y se consulta con el visor que escucha sólo en el equipo autorizado.
- Se cerró una vía de **inyección de fórmulas** en las exportaciones a CSV: un
  valor capturado como `=...` se ejecutaba al abrir el archivo en Excel.
- El tablero ya **no depende de un servicio externo** para ejecutar código:
  la biblioteca de gráficas se sirve desde el propio repositorio, así que
  funciona en intranet y sin internet.
- Toda la interfaz usa la **paleta institucional IMSS-Bienestar 2026**. Los
  colores con que se codifican datos son pasos derivados de los mismos matices
  oficiales, ajustados para que una marca pequeña se distinga en pantalla y
  verificados para daltonismo en tema claro y oscuro. Ningún dato se codifica
  sólo con color.

---

## Impacto operativo

| Antes | Ahora |
|-------|-------|
| 45.8 MB por carga, por usuario | 1.3 MB (179 KB comprimidos) |
| MOCE reportado al 70.82 % de cumplimiento | 98.06 % real; el defecto queda a la vista |
| Sin orden de prioridad | Siete reglas concentran el 80 % de las incidencias |
| Tendencia sin declarar su cobertura | Cobertura y exclusiones declaradas |
| Tabla recortada a 200 unidades en silencio | Paginación con el total a la vista |
| Dejaba de funcionar en 2027 | Los periodos salen de los datos |
| Tres dimensiones sin medir | Las seis dimensiones declaradas |
| 84 entradas de catálogo, 2 duplicadas | 97 reglas, catálogo validado al arrancar |

---

## Lo que falta y qué decidir

**Acción inmediata recomendada**: reprocesar las cinco fuentes con el motor v9.
Los datos que el tablero muestra hoy se migraron de formato, no se volvieron a
calcular. Mientras eso no ocurra:

- el Data Quality Score es confiable, porque excluye las reglas defectuosas;
- el indicador «registros conformes» es un piso pesimista, porque el dato de
  origen no permite saber qué regla afectó a cada registro;
- las quince reglas de integridad, unicidad y oportunidad aparecen sin datos.

**Dos decisiones del área normativa**:

1. **URG-07 y URG-08** (fecha y diagnóstico de egreso en Urgencias) exigen datos
   de egreso en todos los registros, incluidos los pacientes que siguen en
   atención. Fallan en los mismos 131,384 registros y por sí solas representan
   la mitad de todas las incidencias del país. Cirugías ya resuelve ese caso con
   reglas condicionales. Convertirlas en condicionales al egreso cambiaría de
   forma sustantiva el panorama de Urgencias. **No se aplicó por iniciativa
   propia porque cambia el criterio institucional de medición.**
2. **Cruces de medianoche** en las secuencias horarias: el motor los distingue
   ahora con un motivo propio en lugar de contarlos como incumplimiento, a la
   espera de un criterio formal.

**Dos verificaciones que requieren los archivos de origen**, no incluidos en el
repositorio: la causa exacta del fallo universal de CIR-23 y la confirmación de
que el defecto de interpretación de fechas explica las semanas faltantes.

---

## Verificación de este trabajo

Nada de lo anterior se afirma sin comprobación reproducible:

- `tests/test_cubo_contra_v8.py` reconstruye las 189,718 filas semanales y las
  71,735 mensuales desde el nuevo formato y las compara una por una con los
  datos originales. **Cero diferencias**, salvo la corrección deliberada del
  doble conteo.
- `tests/test_motor.py` comprueba 35 casos del motor de reglas, incluidos todos
  los defectos corregidos.
- `tests/test_extremo_a_extremo.py` genera cinco fuentes sintéticas con errores
  sembrados, ejecuta el proceso completo y verifica que cada error se detecte.
- El tablero se probó en navegador en sus cinco vistas, en tema claro y oscuro,
  sin errores de consola.
