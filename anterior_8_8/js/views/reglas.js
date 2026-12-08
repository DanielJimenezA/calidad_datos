/**
 * Vista 3 · Análisis por reglas.
 *
 * Responde qué validaciones generan más errores y cuáles pesan más en el
 * score. El Pareto ordena por volumen y la matriz de impacto separa el
 * problema local del sistémico. El catálogo completo incluye el estado de
 * salud de cada regla, que es lo que evita volver a publicar un indicador
 * hundido por un defecto de software.
 */

import { el, fmt, pct } from '../core/formato.js';
import { colorSecuencial } from '../core/tema.js';
import { matrizImpacto, pareto, alPintar } from '../charts/graficos.js';
import { chip, panel, vacio } from '../ui/componentes.js';
import { avisosDeReglas, bloqueAvisos } from '../ui/avisos.js';
import { tabla } from '../ui/tabla.js';

const ETIQUETA_SALUD = {
  ok: { texto: 'Mide con normalidad', tipo: 'ok' },
  sospechosa: { texto: 'Sospechosa: excluida del score', tipo: 'critico' },
  sin_evaluar: { texto: 'Sin evaluaciones', tipo: 'advertencia' },
  sin_datos: { texto: 'Declarada, sin datos', tipo: 'neutro' },
  informativa: { texto: 'Informativa: no detecta fallos', tipo: 'neutro' },
};

function nombreDimension(meta, id) {
  const encontrada = meta.modelo_calidad.dimensiones.find((d) => d.id === id);
  return encontrada ? encontrada.nombre : id;
}

export function render(contenedor, datos) {
  const { cubo, meta, porRegla, prioridades } = datos;

  // La salud del catálogo vive junto al catálogo: es donde se actúa sobre ella.
  const salud = bloqueAvisos(avisosDeReglas(datos));
  if (salud) contenedor.append(salud);

  if (!prioridades.todas.length) {
    contenedor.append(
      panel(
        'Reglas',
        '',
        vacio('No hay incidencias con los filtros seleccionados.')
      )
    );
  } else {
    // --- Pareto -----------------------------------------------------------
    const cuantas = Math.min(15, prioridades.todas.length);
    const filasPareto = prioridades.todas.slice(0, cuantas);
    const grafica = el('div', { class: 'grafica grafica-alta' }, [
      el('canvas', { id: 'g-pareto' }),
    ]);
    const corte = filasPareto.findIndex((fila) => fila.acumulado >= 80);
    contenedor.append(
      panel(
        'Pareto de incidencias',
        `Las ${cuantas} reglas con más evaluaciones incumplidas. Participación y ` +
          'acumulado comparten la misma escala de porcentaje, así que la lectura ' +
          'no depende de alinear dos ejes.' +
          (corte >= 0
            ? ` Las primeras ${corte + 1} reglas concentran el 80 % de las incidencias.`
            : ''),
        grafica
      )
    );
    alPintar(() => {
      pareto('g-pareto', filasPareto, {
        onClick: (fila) => datos.onFiltro({ regla: fila.id, modulo: fila.modulo }),
      });
    });

    // --- Matriz de impacto ------------------------------------------------
    const burbujas = el('div', { class: 'grafica grafica-alta' }, [
      el('canvas', { id: 'g-impacto' }),
    ]);
    contenedor.append(
      panel(
        'Matriz de impacto',
        'Volumen de incidencias contra tasa de incumplimiento; el tamaño de la ' +
          'burbuja es el número de unidades afectadas. Arriba a la derecha está ' +
          'lo urgente y generalizado; arriba a la izquierda, lo sistemático pero ' +
          'acotado a pocas unidades.',
        burbujas
      )
    );
    alPintar(() => {
      matrizImpacto('g-impacto', prioridades.todas, {
        onClick: (fila) => datos.onFiltro({ regla: fila.id, modulo: fila.modulo }),
      });
    });
  }

  // --- Catálogo completo --------------------------------------------------
  const filas = [];
  cubo.reglas.forEach((regla, indice) => {
    const conteo = porRegla.get(indice);
    const evaluables = conteo ? conteo.cumple + conteo.noCumple : 0;
    const cubierta = cubo.reglasCubiertas.has(indice);
    const valores = datos.estado.get();
    const modulo = cubo.modulos[regla.modulo];
    if (valores.modulo && modulo !== valores.modulo) return;
    if (valores.dimension && regla.dimension !== valores.dimension) return;
    filas.push({
      indice,
      id: regla.id,
      modulo,
      variable: regla.variable,
      descripcion: regla.descripcion,
      dimension: regla.dimension,
      salud: regla.salud,
      saludMotivo: regla.salud_motivo,
      origen: regla.origen,
      cubierta,
      evaluables,
      cumple: conteo ? conteo.cumple : 0,
      noCumple: conteo ? conteo.noCumple : 0,
      noAplica: conteo ? conteo.noAplica : 0,
      cumplimiento: evaluables ? (100 * conteo.cumple) / evaluables : null,
      unidades: conteo && conteo.unidades ? conteo.unidades.size : 0,
    });
  });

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
      celda: (fila) =>
        chip(nombreDimension(meta, fila.dimension), { tipo: fila.dimension }),
      exportar: (fila) => nombreDimension(meta, fila.dimension),
    },
    {
      clave: 'descripcion',
      etiqueta: 'Qué valida',
      ancho: '26%',
      celda: (fila) => el('span', { class: 'texto-regla', text: fila.descripcion }),
    },
    {
      clave: 'salud',
      etiqueta: 'Salud',
      celda: (fila) => {
        const etiqueta = ETIQUETA_SALUD[fila.salud] || ETIQUETA_SALUD.ok;
        return chip(etiqueta.texto, { tipo: etiqueta.tipo, titulo: fila.saludMotivo });
      },
      exportar: (fila) => fila.salud,
    },
    {
      clave: 'cumplimiento',
      etiqueta: 'Cumplimiento',
      alineacion: 'derecha',
      celda: (fila) =>
        fila.cumplimiento === null
          ? el('span', { class: 'sin-dato', text: '—' })
          : el('span', {
              class: 'valor-cumplimiento',
              style: `--tono:${colorSecuencial(fila.cumplimiento, 100)}`,
              text: pct(fila.cumplimiento, 1),
            }),
      valor: (fila) => (fila.cumplimiento === null ? -1 : fila.cumplimiento),
      exportar: (fila) =>
        fila.cumplimiento === null ? '' : fila.cumplimiento.toFixed(2),
    },
    {
      clave: 'noCumple',
      etiqueta: 'No cumple',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.noCumple),
    },
    {
      clave: 'evaluables',
      etiqueta: 'Evaluables',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.evaluables),
    },
    {
      clave: 'noAplica',
      etiqueta: 'No aplica',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.noAplica),
    },
    {
      clave: 'unidades',
      etiqueta: 'Unidades',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.unidades),
    },
  ];

  contenedor.append(
    panel(
      'Catálogo de reglas',
      `${filas.length} reglas en el alcance seleccionado. El cumplimiento se ` +
        'calcula como CUMPLE entre CUMPLE más NO CUMPLE: NO APLICA no entra al ' +
        'denominador. Seleccione una fila para filtrar el tablero por esa regla.',
      tabla({
        columnas,
        filas,
        orden: datos.estado.get().ordenReglas,
        pagina: datos.estado.get().pagina,
        onOrden: (orden) => datos.estado.asignar({ ordenReglas: orden }),
        onPagina: (pagina) => datos.estado.asignar({ pagina }),
        onFila: (fila) =>
          fila.cubierta
            ? datos.onFiltro({ regla: fila.id, modulo: fila.modulo })
            : null,
        nombreCsv: 'catalogo_reglas.csv',
      })
    )
  );

  const sinDatos = filas.filter((fila) => !fila.cubierta);
  if (sinDatos.length) {
    contenedor.append(
      panel(
        'Reglas declaradas sin datos',
        'Estas reglas existen en el catálogo del motor v9 pero el corte vigente ' +
          'proviene de v8.4 y no las contiene. Aparecen aquí en lugar de mostrar ' +
          'un cumplimiento perfecto que nadie ha medido.',
        el(
          'ul',
          { class: 'lista-reglas' },
          sinDatos.map((fila) =>
            el('li', {}, [
              el('strong', { text: `${fila.id} · ${fila.modulo}` }),
              el('span', { text: ` ${fila.descripcion}` }),
              chip(nombreDimension(meta, fila.dimension), { tipo: fila.dimension }),
            ])
          )
        )
      )
    );
  }
}
