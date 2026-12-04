/**
 * Modelo de calidad: dimensiones, Data Quality Score y priorización.
 *
 * La fórmula se publica en meta.json y se muestra en el tablero, para que
 * cualquiera pueda reproducir el número:
 *
 *   cumplimiento(dimensión) = Σ CUMPLE / Σ (CUMPLE + NO CUMPLE)
 *                             sobre las reglas sanas de la dimensión
 *   score = Σ (peso_d × cumplimiento_d) / Σ pesos de dimensiones con datos
 *
 * NO APLICA nunca entra al denominador. Las reglas informativas, sospechosas,
 * sin evaluar o sin datos quedan fuera: una regla que reprueba el 100% de los
 * registros en todo el país mide un defecto de software, no la calidad del
 * dato, y en v8.4 hundía el indicador de MOCE de 98.06% a 70.82%.
 */

/** Estados de salud que participan en el score. */
export const SALUD_VALIDA = 'ok';

/**
 * Agrupa los conteos por regla en conteos por dimensión.
 * @param {Map<number, {cumple:number,noCumple:number,noAplica:number}>} porRegla
 * @param {Array<object>} reglas catálogo de meta.reglas
 * @returns {Map<string, {cumple:number,noCumple:number,reglas:number,excluidas:number}>}
 */
export function agruparPorDimension(porRegla, reglas) {
  const salida = new Map();
  porRegla.forEach((conteo, indice) => {
    const regla = reglas[indice];
    if (!regla) return;
    let celda = salida.get(regla.dimension);
    if (!celda) {
      celda = { cumple: 0, noCumple: 0, reglas: 0, excluidas: 0 };
      salida.set(regla.dimension, celda);
    }
    if (regla.salud !== SALUD_VALIDA) {
      celda.excluidas += 1;
      return;
    }
    celda.cumple += conteo.cumple;
    celda.noCumple += conteo.noCumple;
    celda.reglas += 1;
  });
  return salida;
}

/**
 * Calcula el Data Quality Score y el detalle por dimensión.
 * @returns {{score:number|null, banda:string|null, dimensiones:Array<object>,
 *            pesoUtilizado:number, dimensionesSinDatos:Array<string>}}
 */
export function calcularScore(porRegla, meta) {
  const porDimension = agruparPorDimension(porRegla, meta.reglas);
  const definiciones = meta.modelo_calidad.dimensiones;
  const detalle = [];
  const sinDatos = [];
  let suma = 0;
  let pesos = 0;

  definiciones.forEach((definicion) => {
    const celda = porDimension.get(definicion.id);
    const evaluables = celda ? celda.cumple + celda.noCumple : 0;
    const cumplimiento = evaluables ? (100 * celda.cumple) / evaluables : null;
    if (cumplimiento === null) sinDatos.push(definicion.id);
    else {
      suma += definicion.peso * cumplimiento;
      pesos += definicion.peso;
    }
    detalle.push({
      id: definicion.id,
      nombre: definicion.nombre,
      descripcion: definicion.descripcion,
      peso: definicion.peso,
      cumplimiento,
      evaluables,
      noCumple: celda ? celda.noCumple : 0,
      reglas: celda ? celda.reglas : 0,
      excluidas: celda ? celda.excluidas : 0,
    });
  });

  const score = pesos ? suma / pesos : null;
  return {
    score,
    banda: bandaDe(score, meta),
    dimensiones: detalle,
    pesoUtilizado: pesos,
    dimensionesSinDatos: sinDatos,
  };
}

/** Banda de clasificación del score según meta.modelo_calidad.bandas. */
export function bandaDe(score, meta) {
  if (score === null || !Number.isFinite(score)) return null;
  const bandas = meta.modelo_calidad.bandas;
  for (let i = 0; i < bandas.length; i += 1) {
    if (score >= bandas[i].min) return bandas[i];
  }
  return bandas[bandas.length - 1];
}

/**
 * Reglas sanas que participan en el score, como conjunto de índices.
 */
export function reglasSanas(cubo) {
  const salida = new Set();
  cubo.reglasCubiertas.forEach((indice) => {
    if (cubo.reglas[indice].salud === SALUD_VALIDA) salida.add(indice);
  });
  return salida;
}

/**
 * Modelo de priorización operativa.
 *
 * Ordena por volumen de incidencias, que es el criterio de Pareto que permite
 * decidir qué corregir primero, y añade dos atributos que cambian la decisión:
 * la extensión (en cuántas unidades ocurre) y la tasa (qué tan sistemático es
 * dentro de lo evaluado). Un problema con tasa alta y pocas unidades es un
 * caso de capacitación local; uno con tasa alta y muchas unidades suele ser
 * de catálogo, de sistema de origen o de definición de la regla.
 */
export function priorizar(porRegla, cubo, { limite = 10 } = {}) {
  const filas = [];
  porRegla.forEach((conteo, indice) => {
    const regla = cubo.reglas[indice];
    if (!regla || regla.informativa) return;
    const evaluables = conteo.cumple + conteo.noCumple;
    if (!conteo.noCumple) return;
    filas.push({
      indice,
      id: regla.id,
      modulo: cubo.modulos[regla.modulo],
      variable: regla.variable,
      dimension: regla.dimension,
      descripcion: regla.descripcion,
      salud: regla.salud,
      noCumple: conteo.noCumple,
      evaluables,
      tasa: evaluables ? (100 * conteo.noCumple) / evaluables : null,
      unidades: conteo.unidades ? conteo.unidades.size : 0,
    });
  });
  filas.sort((a, b) => b.noCumple - a.noCumple);

  const total = filas.reduce((suma, fila) => suma + fila.noCumple, 0);
  let acumulado = 0;
  filas.forEach((fila) => {
    acumulado += fila.noCumple;
    fila.participacion = total ? (100 * fila.noCumple) / total : 0;
    fila.acumulado = total ? (100 * acumulado) / total : 0;
  });
  return { filas: filas.slice(0, limite), todas: filas, total };
}

/**
 * Compara dos periodos y devuelve la variación en puntos porcentuales.
 */
export function variacion(actual, anterior) {
  if (actual === null || anterior === null) return null;
  if (!Number.isFinite(actual) || !Number.isFinite(anterior)) return null;
  return actual - anterior;
}

/**
 * Detecta deterioro por unidad entre el último periodo y el anterior.
 * @returns {Array<{clues:string, nombre:string, actual:number, previo:number,
 *                  delta:number, registros:number}>}
 */
export function deterioroPorUnidad(cubo, filtro, { reglas = null, minimo = 30 } = {}) {
  const periodos = cubo.periodosEntre(filtro.desde, filtro.hasta);
  if (periodos.length < 2) return [];
  const ultimo = periodos[periodos.length - 1];
  const previo = periodos[periodos.length - 2];

  const mapa = (periodo) =>
    cubo.agregarPor(
      cubo.seleccionarGrupos({ ...filtro, periodo }),
      'unidad',
      { reglas }
    );
  const actual = mapa(ultimo);
  const anterior = mapa(previo);

  const salida = [];
  actual.forEach((celda, indice) => {
    const previa = anterior.get(indice);
    if (!previa) return;
    if (celda.registros < minimo || previa.registros < minimo) return;
    const a = celda.cumplimiento;
    const b = previa.cumplimiento;
    if (a === null || b === null) return;
    const unidad = cubo.unidades[indice];
    salida.push({
      clues: unidad.clues,
      nombre: unidad.nombre,
      entidad: unidad.entidad,
      actual: a,
      previo: b,
      delta: a - b,
      registros: celda.registros,
      periodoActual: ultimo,
      periodoPrevio: previo,
    });
  });
  salida.sort((x, y) => x.delta - y.delta);
  return salida;
}
