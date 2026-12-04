/**
 * Avisos de salud de datos.
 *
 * Estaban en el resumen ejecutivo y lo ocupaban casi por completo antes de que
 * se viera el primer indicador. Aquí quedan agrupados y cada vista muestra los
 * que le corresponden: la salud del catálogo acompaña al catálogo de reglas, y
 * la cobertura de los datos acompaña al detalle operativo. El resumen queda
 * para decidir, no para auditar.
 */

import { el, etiquetaPeriodo, fmt } from '../core/formato.js';
import { aviso } from './componentes.js';

/** Reglas excluidas del score y reglas que nunca produjeron una evaluación. */
export function avisosDeReglas(datos) {
  const { cubo, meta } = datos;
  const salida = [];

  const sospechosas = meta.reglas.filter((regla) => regla.salud === 'sospechosa');
  if (sospechosas.length) {
    salida.push(
      aviso(
        'critico',
        `${sospechosas.length} regla(s) excluida(s) del score por incumplimiento universal`,
        el('div', {}, [
          el('p', {
            text:
              'Reprueban el 100 % de los registros en todas las unidades. Un ' +
              'incumplimiento universal indica un defecto en la regla o en el ' +
              'mapeo de columnas antes que un problema de captura, así que no ' +
              'participan en el Data Quality Score.',
          }),
          el('details', { class: 'detalle-aviso' }, [
            el('summary', {
              text: `Ver las ${sospechosas.length} reglas y el motivo de cada una`,
            }),
            el(
              'ul',
              { class: 'lista-avisos' },
              sospechosas.map((regla) =>
                el('li', {}, [
                  el('strong', {
                    text: `${regla.id} · ${cubo.modulos[regla.modulo]} · ${regla.variable}`,
                  }),
                  el('span', { text: ` ${regla.salud_motivo}` }),
                ])
              )
            ),
          ]),
        ])
      )
    );
  }

  const sinEvaluar = meta.reglas.filter((regla) => regla.salud === 'sin_evaluar');
  if (sinEvaluar.length) {
    salida.push(
      aviso(
        'advertencia',
        `${sinEvaluar.length} regla(s) sin una sola evaluación`,
        `Todos los registros resultaron NO APLICA: ${sinEvaluar
          .map((regla) => regla.id)
          .join(', ')}. Revise la condición de la regla o el mapeo de columnas.`
      )
    );
  }

  return salida;
}

/** Periodos fuera del corte y registros que no entran en las series. */
export function avisosDeCobertura(datos) {
  const { cubo, meta } = datos;
  const salida = [];

  const posteriores =
    (meta.periodos.posteriores_al_corte || {})[cubo.granularidad] || [];
  if (posteriores.length) {
    salida.push(
      aviso(
        'advertencia',
        'Hay periodos con fecha posterior al corte',
        `${posteriores.map(etiquetaPeriodo).join(', ')} provienen de fechas ` +
          `clínicas posteriores al corte ${meta.periodos.corte}. Quedan fuera del ` +
          'rango inicial porque no representan actividad observada.'
      )
    );
  }

  const sinFecha = meta.cobertura.registros_sin_fecha || {};
  const totales = meta.cobertura.registros_totales || {};
  const relevantes = Object.entries(sinFecha)
    .map(([modulo, cantidad]) => ({
      modulo,
      cantidad,
      total: totales[modulo] || 0,
      porcentaje: totales[modulo] ? (100 * cantidad) / totales[modulo] : 0,
    }))
    .filter((fila) => fila.porcentaje >= 1)
    .sort((a, b) => b.porcentaje - a.porcentaje);

  if (relevantes.length) {
    salida.push(
      aviso(
        'info',
        'Registros fuera de las series temporales',
        `${relevantes
          .map(
            (fila) =>
              `${fila.modulo}: ${fmt(fila.cantidad)} de ${fmt(fila.total)} ` +
              `(${fila.porcentaje.toFixed(1)} %)`
          )
          .join(' · ')}. Sin fecha clínica válida no se pueden ubicar en un ` +
          'periodo, así que la tendencia describe sólo a los registros fechados.'
      )
    );
  }

  return salida;
}

/** Envuelve una lista de avisos; devuelve null si no hay ninguno. */
export function bloqueAvisos(lista) {
  if (!lista.length) return null;
  return el('div', { class: 'avisos' }, lista);
}
