/**
 * Vista 1 · Resumen ejecutivo.
 *
 * Responde en una pantalla las preguntas de dirección: cuál es la calidad
 * global, hacia dónde va, qué módulo está peor, qué regla concentra el daño y
 * qué conviene corregir primero. Lo que el tablero anterior obligaba a deducir
 * cruzando seis gráficas y dos tablas.
 */

import { fmt, el, etiquetaPeriodo, pct } from '../core/formato.js';
import { calcularScore, priorizar, variacion } from '../core/calidad.js';
import { colorModulo, colorSecuencial, colorTermico, tinta } from '../core/tema.js';
import { barrasRanking, lineaTemporal, sparkline, alPintar } from '../charts/graficos.js';
import {
  botonAyuda,
  chip,
  medidorScore,
  panel,
  tarjetaKpi,
  vacio,
  vinetaDimension,
} from '../ui/componentes.js';
import { tabla } from '../ui/tabla.js';

const META_DIMENSION = 95;

/** Serie del score y de la conformidad por periodo. */
export function seriesTemporales(datos) {
  const { cubo, grupos, meta, reglasSanas } = datos;
  const porPeriodo = cubo.agregarPorPeriodoYRegla(grupos);
  const acumuladoPeriodo = cubo.agregarPor(grupos, 'periodo');
  const periodos = cubo.periodosEntre(datos.filtro.desde, datos.filtro.hasta);

  const score = [];
  const conformidad = [];
  periodos.forEach((periodo) => {
    const indice = cubo.indicePeriodo.get(periodo);
    const porRegla = porPeriodo.get(indice);
    if (!porRegla) {
      score.push(null);
      conformidad.push(null);
      return;
    }
    const sanas = new Map();
    porRegla.forEach((conteo, regla) => {
      if (reglasSanas.has(regla)) sanas.set(regla, conteo);
    });
    score.push(calcularScore(sanas, meta).score);
    const acumulado = acumuladoPeriodo.get(indice);
    conformidad.push(acumulado ? acumulado.conformidad : null);
  });
  return { periodos, score, conformidad };
}

function bloqueIndicadores(datos, series) {
  const { totales, score, meta, estado } = datos;
  const valores = estado.get();
  const ultimoScore = series.score.filter((valor) => valor !== null).slice(-2);
  const delta =
    ultimoScore.length === 2
      ? variacion(ultimoScore[1], ultimoScore[0])
      : null;

  const alcance = valores.regla
    ? `regla ${valores.regla}`
    : valores.dimension
    ? `dimensión ${
        meta.modelo_calidad.dimensiones.find((d) => d.id === valores.dimension).nombre
      }`
    : 'todas las reglas sanas';

  const tarjetas = [
    tarjetaKpi({
      icono: 'registros',
      tinte: 'menta',
      titulo: 'Registros evaluados',
      valor: fmt(totales.registros),
      nota: `${fmt(totales.unidades.size)} unidades · ${fmt(totales.grupos)} cortes`,
      ayuda:
        'Registros con fecha clínica válida en el periodo y filtros elegidos. ' +
        'No es el número de evaluaciones: cada registro se evalúa contra todas ' +
        'las reglas de su módulo.',
    }),
    tarjetaKpi({
      icono: 'conforme',
      tinte: 'rosa',
      titulo: 'Registros conformes',
      valor: pct(totales.conformidad),
      nota:
        `${fmt(totales.registros - totales.afectados)} de ${fmt(
          totales.registros
        )} sin ningún incumplimiento` +
        (datos.hayReglasExcluidas
          ? '. Incluye los fallos de las reglas excluidas del score.'
          : ''),
      etiquetaEstado: datos.hayReglasExcluidas ? 'Dato por reprocesar' : null,
      iconoEstado: datos.hayReglasExcluidas ? '▲' : null,
      ayuda:
        'Porcentaje de registros que no incumplen ninguna regla. El dato de ' +
        'origen marca el registro como afectado sin decir qué regla lo afectó, ' +
        'así que los fallos de las reglas excluidas del score no se pueden ' +
        'descontar de este indicador: para depurarlo hay que reprocesar las ' +
        'fuentes con el motor corregido. Mientras tanto, el Data Quality Score ' +
        'es el indicador confiable, porque sí excluye esas reglas.',
    }),
    tarjetaKpi({
      icono: 'incumple',
      tinte: 'ambar',
      titulo: 'Evaluaciones incumplidas',
      valor: fmt(totales.noCumple),
      nota: `de ${fmt(totales.evaluables)} evaluaciones · alcance: ${alcance}`,
      ayuda:
        'Suma de veredictos NO CUMPLE. Un registro puede acumular varios, así ' +
        'que este total puede superar el número de registros afectados. ' +
        'NO APLICA no entra en el denominador.',
    }),
    tarjetaKpi({
      icono: 'alerta',
      tinte: 'salvia',
      titulo: 'Reglas en riesgo',
      valor: fmt(datos.prioridades.todas.filter((fila) => fila.tasa >= 5).length),
      nota: `de ${fmt(datos.prioridades.todas.length)} reglas con incidencias`,
      ayuda:
        'Reglas sanas cuya tasa de incumplimiento supera el 5 % de lo evaluado ' +
        'en el periodo y filtros elegidos.',
    }),
  ];

  return el('div', { class: 'cuadricula-kpi' }, tarjetas);
}

function bloqueDimensiones(datos) {
  const { score } = datos;
  // Una dimensión sin reglas con datos no merece el mismo espacio que una
  // medida: ocupaba una viñeta completa para decir «—». Las medidas se grafican
  // y las pendientes se declaran en una línea, con lo que falta para activarlas.
  const medidas = score.dimensiones.filter((dimension) => dimension.cumplimiento !== null);
  const pendientes = score.dimensiones.filter((dimension) => dimension.cumplimiento === null);

  const cuerpo = el('div', {}, [
    medidas.length
      ? el(
          'div',
          { class: 'dimensiones' },
          medidas.map((dimension) => vinetaDimension(dimension, { meta: META_DIMENSION }))
        )
      : vacio('Ninguna dimensión tiene reglas con datos en el alcance elegido.'),
    pendientes.length
      ? el('div', { class: 'dimensiones-pendientes' }, [
          el('div', { class: 'pendientes-encabezado' }, [
            el('strong', {
              text: `Declaradas sin medir · ${(
                pendientes.reduce((suma, dimension) => suma + dimension.peso, 0) * 100
              ).toFixed(0)} % del peso`,
            }),
            el(
              'span',
              { class: 'pendientes-lista' },
              pendientes.map((dimension) =>
                chip(`${dimension.nombre} · ${(dimension.peso * 100).toFixed(0)} %`, {
                  tipo: dimension.id,
                  titulo: dimension.descripcion,
                })
              )
            ),
          ]),
          el('p', {
            class: 'nota',
            text:
              'El catálogo heredado no traía ninguna regla de estas tres ' +
              'dimensiones. El motor v9 ya las incorpora —una regla por módulo: ' +
              'CLUES contra el catálogo oficial, clave de registro no repetida y ' +
              'fecha del evento plausible—, pero el corte publicado proviene de ' +
              'v8.4 y no las contiene. Se activan al reprocesar las cinco ' +
              'fuentes. Mientras tanto el score se normaliza sobre el peso de ' +
              'las dimensiones que sí tienen datos, así que no castiga por lo ' +
              'que todavía no se mide.',
          }),
        ])
      : null,
  ]);

  return panel(
    'Dimensiones de calidad',
    `Cumplimiento por dimensión frente a una meta de ${META_DIMENSION} %.`,
    cuerpo,
    botonAyuda(
      'Peso de una dimensión',
      'El peso es cuánto aporta cada dimensión al Data Quality Score, no un ' +
        'valor derivado de los datos: es una decisión de política de medición. ' +
        'Los seis pesos suman 100 % y se definen en pipeline/config.py, de donde ' +
        'pasan a meta.json, así que el tablero siempre muestra los vigentes. ' +
        'El score promedia el cumplimiento de cada dimensión usando esos pesos y ' +
        'divide entre la suma de los pesos de las dimensiones que tienen datos.'
    )
  );
}

function bloqueTendencia(datos, series) {
  const colores = tinta();
  const utiles = series.score.filter((valor) => valor !== null);
  if (utiles.length < 2) {
    return panel(
      'Evolución de la calidad',
      'Se necesitan al menos dos periodos comparables.',
      vacio(
        'El rango seleccionado no tiene dos periodos con evaluaciones. ' +
          'Amplíe el rango con «Todo el histórico».'
      )
    );
  }
  const contenedor = el('div', { class: 'grafica grafica-alta' }, [
    el('canvas', { id: 'g-tendencia' }),
  ]);
  const bloque = panel(
    'Evolución de la calidad',
    'Data Quality Score y porcentaje de registros conformes, por periodo.',
    contenedor
  );
  alPintar(() => {
    lineaTemporal(
      'g-tendencia',
      series.periodos.map(etiquetaPeriodo),
      [
        {
          nombre: 'Data Quality Score',
          datos: series.score,
          color: colorSecuencial(1, 1),
          relleno: 'rgba(37,125,224,.08)',
        },
        {
          nombre: 'Registros conformes',
          datos: series.conformidad,
          color: colores.secundaria,
          guion: [6, 4],
        },
      ]
    );
  });
  return bloque;
}

function bloqueModulos(datos, series) {
  const { cubo, grupos, meta, reglasSanas } = datos;
  const porModulo = cubo.agregarPor(grupos, 'modulo', { reglas: reglasSanas });
  const porPeriodo = cubo.agregarPorPeriodoYRegla(grupos);
  const periodos = cubo.periodosEntre(datos.filtro.desde, datos.filtro.hasta);

  // Serie por módulo para las minigráficas.
  const seriesModulo = new Map();
  cubo.modulos.forEach((_, indice) => seriesModulo.set(indice, []));
  periodos.forEach((periodo) => {
    const indicePeriodo = cubo.indicePeriodo.get(periodo);
    const porRegla = porPeriodo.get(indicePeriodo);
    cubo.modulos.forEach((nombre, indiceModulo) => {
      if (!porRegla) {
        seriesModulo.get(indiceModulo).push(null);
        return;
      }
      const sanas = new Map();
      porRegla.forEach((conteo, regla) => {
        if (!reglasSanas.has(regla)) return;
        if (cubo.reglas[regla].modulo !== indiceModulo) return;
        sanas.set(regla, conteo);
      });
      seriesModulo
        .get(indiceModulo)
        .push(sanas.size ? calcularScore(sanas, meta).score : null);
    });
  });

  const filas = [];
  porModulo.forEach((acumulado, indice) => {
    const nombre = cubo.modulos[indice];
    const serie = seriesModulo.get(indice) || [];
    const limpias = serie.filter((valor) => valor !== null);
    filas.push({
      modulo: nombre,
      indice,
      cumplimiento: acumulado.cumplimiento,
      conformidad: acumulado.conformidad,
      registros: acumulado.registros,
      afectados: acumulado.afectados,
      noCumple: acumulado.noCumple,
      unidades: acumulado.unidades.size,
      serie,
      delta:
        limpias.length >= 2
          ? limpias[limpias.length - 1] - limpias[limpias.length - 2]
          : null,
    });
  });
  filas.sort((a, b) => (a.cumplimiento ?? 101) - (b.cumplimiento ?? 101));

  const contenedor = el('div', { class: 'dos-columnas' }, [
    el('div', { class: 'grafica' }, [el('canvas', { id: 'g-modulos' })]),
    el('div', { class: 'lista-modulos' },
      filas.map((fila) => {
        const mini = el('div', { class: 'mini' });
        alPintar(() =>
          sparkline(mini, fila.serie, { color: colorModulo(cubo.modulos, fila.modulo) })
        );
        return el('div', { class: 'modulo-fila' }, [
          el('span', {
            class: 'punto',
            style: `background:${colorModulo(cubo.modulos, fila.modulo)}`,
            'aria-hidden': 'true',
          }),
          el('div', { class: 'modulo-datos' }, [
            el('strong', { text: fila.modulo }),
            el('small', {
              text: `${pct(fila.cumplimiento, 1)} de evaluaciones cumplen · ${fmt(
                fila.registros
              )} registros`,
            }),
          ]),
          mini,
        ]);
      })
    ),
  ]);

  const bloque = panel(
    'Calidad por módulo',
    'Ordenado del peor al mejor cumplimiento de evaluaciones, con su tendencia.',
    contenedor,
    el('button', {
      type: 'button',
      class: 'boton-suave',
      text: 'Ver análisis por módulo',
      onclick: () => datos.irA('modulos'),
    })
  );

  alPintar(() => {
    barrasRanking(
      'g-modulos',
      filas.map((fila) => ({
        etiqueta: fila.modulo,
        valor: fila.cumplimiento,
        color: colorTermico(fila.cumplimiento ?? 0),
        detalle: `${pct(fila.cumplimiento)} · ${fmt(fila.noCumple)} incidencias en ${fmt(
          fila.unidades
        )} unidades`,
      })),
      {
        onClick: (fila) => datos.onFiltro({ modulo: fila.etiqueta }),
      }
    );
  });
  return bloque;
}

function bloquePrioridades(datos) {
  const { prioridades, cubo } = datos;
  if (!prioridades.filas.length) {
    return panel(
      'Prioridades de corrección',
      'Sin incidencias en el periodo y filtros elegidos.',
      vacio('No hay incumplimientos que priorizar.')
    );
  }

  const columnas = [
    {
      clave: 'id',
      etiqueta: 'Regla',
      celda: (fila) =>
        el('div', { class: 'celda-regla' }, [
          el('strong', { text: fila.id }),
          el('small', { text: fila.variable }),
        ]),
      exportar: (fila) => fila.id,
    },
    { clave: 'modulo', etiqueta: 'Módulo' },
    {
      clave: 'dimension',
      etiqueta: 'Dimensión',
      celda: (fila) => chip(nombreDimension(datos.meta, fila.dimension), { tipo: fila.dimension }),
    },
    {
      clave: 'noCumple',
      etiqueta: 'Incidencias',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.noCumple),
    },
    {
      clave: 'tasa',
      etiqueta: 'Tasa',
      alineacion: 'derecha',
      celda: (fila) => pct(fila.tasa, 1),
    },
    {
      clave: 'unidades',
      etiqueta: 'Unidades',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.unidades),
    },
    {
      clave: 'acumulado',
      etiqueta: 'Acumulado',
      alineacion: 'derecha',
      celda: (fila) => pct(fila.acumulado, 1),
    },
  ];

  const cuerpo = tabla({
    columnas,
    filas: prioridades.filas,
    orden: { clave: 'noCumple', direccion: -1 },
    pagina: 1,
    porPagina: 10,
    onOrden: () => {},
    onPagina: () => {},
    onFila: (fila) => datos.onFiltro({ regla: fila.id, modulo: fila.modulo, vista: 'reglas' }),
    descripcion:
      'Orden de Pareto por volumen de incidencias. La tasa indica qué tan ' +
      'sistemático es el problema dentro de lo evaluado y el número de unidades ' +
      'si es local o generalizado: tasa alta en muchas unidades suele ser ' +
      'catálogo, sistema de origen o definición de la regla; tasa alta en pocas, ' +
      'captura local.',
  });

  return panel(
    'Prioridades de corrección',
    `Las ${prioridades.filas.length} reglas que concentran la mayor parte de las incidencias.`,
    cuerpo,
    el('button', {
      type: 'button',
      class: 'boton-suave',
      text: 'Ver Pareto completo',
      onclick: () => datos.irA('reglas'),
    })
  );
}

function nombreDimension(meta, id) {
  const encontrada = meta.modelo_calidad.dimensiones.find((d) => d.id === id);
  return encontrada ? encontrada.nombre : id;
}

export function render(contenedor, datos) {
  const series = seriesTemporales(datos);
  const ultimos = series.score.filter((valor) => valor !== null).slice(-2);
  const delta = ultimos.length === 2 ? variacion(ultimos[1], ultimos[0]) : null;

  contenedor.append(
    el('div', { class: 'hero' }, [
      el('div', { class: 'hero-medidor' }, [
        el('h2', { class: 'hero-titulo', text: 'Data Quality Score' }),
        medidorScore(datos.score.score, datos.score.banda, {
          variacion: delta,
          formula: datos.meta.modelo_calidad.formula,
          pesoUtilizado: datos.score.pesoUtilizado,
        }),
      ]),
      el('div', { class: 'hero-indicadores' }, [bloqueIndicadores(datos, series)]),
    ]),
    bloqueDimensiones(datos),
    bloqueTendencia(datos, series),
    bloqueModulos(datos, series),
    bloquePrioridades(datos)
  );
}
