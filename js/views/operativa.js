/**
 * Vista 5 · Operativa.
 *
 * El nivel más fino que la versión pública puede mostrar: periodo, módulo,
 * entidad, unidad y regla, con el conteo de incumplimientos. El valor
 * observado de cada registro vive en el Parquet privado y se consulta con el
 * visor local, porque publicarlo expondría datos clínicos.
 *
 * Búsqueda en texto libre sobre unidad, CLUES, regla y variable, y exportación
 * del resultado filtrado con las celdas neutralizadas contra inyección de
 * fórmulas.
 */

import { el, etiquetaPeriodo, fmt, norm, pct } from '../core/formato.js';
import { colorTermico } from '../core/tema.js';
import { aviso, chip, panel, vacio } from '../ui/componentes.js';
import { avisosDeCobertura, bloqueAvisos } from '../ui/avisos.js';
import { tabla } from '../ui/tabla.js';

const LIMITE_FILAS = 50000;

function nombreDimension(meta, id) {
  const encontrada = meta.modelo_calidad.dimensiones.find((d) => d.id === id);
  return encontrada ? encontrada.nombre : id;
}

export function render(contenedor, datos) {
  const { cubo, grupos, reglasActivas, meta, estado } = datos;
  const valores = estado.get();

  // La cobertura condiciona cómo se lee este detalle, así que se declara aquí.
  const cobertura = bloqueAvisos(avisosDeCobertura(datos));
  if (cobertura) contenedor.append(cobertura);

  const todas = cubo.filasOperativas(grupos, {
    reglas: reglasActivas,
    limite: LIMITE_FILAS,
  });

  const consulta = norm(valores.busqueda);
  const filas = consulta
    ? todas.filter((fila) =>
        norm(
          `${fila.clues} ${fila.unidad} ${fila.reglaId} ${fila.variable} ` +
            `${fila.variableTecnica} ${fila.entidad} ${fila.modulo}`
        ).includes(consulta)
      )
    : todas;

  const buscador = el('div', { class: 'buscador' }, [
    el('label', { for: 'busqueda-operativa', text: 'Búsqueda en el detalle' }),
    el('input', {
      id: 'busqueda-operativa',
      type: 'search',
      placeholder: 'CLUES, unidad, regla, variable o entidad',
      value: valores.busqueda,
      autocomplete: 'off',
      oninput: (evento) => {
        // Se actualiza sin repintar todo el tablero: sólo esta vista.
        estado.asignar({ busqueda: evento.target.value }, { silencioso: true });
        datos.repintarVista();
      },
    }),
  ]);

  const columnas = [
    {
      clave: 'periodo',
      etiqueta: 'Periodo',
      celda: (fila) => etiquetaPeriodo(fila.periodo),
      exportar: (fila) => fila.periodo,
    },
    { clave: 'modulo', etiqueta: 'Módulo' },
    { clave: 'entidad', etiqueta: 'Entidad' },
    {
      clave: 'unidad',
      etiqueta: 'Unidad',
      ancho: '22%',
      celda: (fila) =>
        el('div', { class: 'celda-regla' }, [
          el('strong', { text: fila.unidad }),
          el('small', { text: fila.clues }),
        ]),
      exportar: (fila) => fila.unidad,
    },
    {
      clave: 'reglaId',
      etiqueta: 'Regla',
      celda: (fila) =>
        el('div', { class: 'celda-regla' }, [
          el('strong', { text: fila.reglaId }),
          el('small', { text: fila.variable }),
        ]),
      exportar: (fila) => fila.reglaId,
    },
    {
      clave: 'dimension',
      etiqueta: 'Dimensión',
      celda: (fila) => chip(nombreDimension(meta, fila.dimension), { tipo: fila.dimension }),
      exportar: (fila) => nombreDimension(meta, fila.dimension),
    },
    {
      clave: 'salud',
      etiqueta: 'Salud de la regla',
      celda: (fila) =>
        fila.salud === 'ok'
          ? chip('Mide con normalidad', { tipo: 'ok' })
          : chip(
              fila.salud === 'sospechosa' ? 'Excluida del score' : fila.salud,
              {
                tipo: fila.salud === 'sospechosa' ? 'critico' : 'advertencia',
                titulo:
                  'Esta regla no participa en el Data Quality Score. Sus ' +
                  'incumplimientos se muestran para que puedan investigarse.',
              }
            ),
      exportar: (fila) => fila.salud,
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
      clave: 'tasa',
      etiqueta: 'Tasa',
      alineacion: 'derecha',
      celda: (fila) => {
        const tasa = fila.evaluables ? (100 * fila.noCumple) / fila.evaluables : null;
        return tasa === null
          ? el('span', { class: 'sin-dato', text: '—' })
          : el('span', {
              class: 'valor-cumplimiento',
              style: `--tono:${colorTermico(100 - tasa)}`,
              text: pct(tasa, 1),
            });
      },
      valor: (fila) => (fila.evaluables ? (100 * fila.noCumple) / fila.evaluables : -1),
      exportar: (fila) =>
        fila.evaluables ? ((100 * fila.noCumple) / fila.evaluables).toFixed(2) : '',
    },
  ];

  contenedor.append(
    panel(
      'Detalle de incumplimientos agregados',
      'Cada fila es la combinación de periodo, módulo, entidad, unidad y regla ' +
        'con al menos un incumplimiento. Es el grano máximo que la versión ' +
        'pública puede contener sin exponer registros individuales.',
      el('div', {}, [
        buscador,
        filas.length
          ? tabla({
              columnas,
              filas,
              orden: valores.ordenOperativa,
              pagina: valores.pagina,
              porPagina: 25,
              onOrden: (orden) => {
                estado.asignar({ ordenOperativa: orden }, { silencioso: true });
                datos.repintarVista();
              },
              onPagina: (pagina) => {
                estado.asignar({ pagina }, { silencioso: true });
                datos.repintarVista();
              },
              nombreCsv: `detalle_calidad_${valores.hasta || 'periodo'}.csv`,
              descripcion:
                todas.length >= LIMITE_FILAS
                  ? `Se alcanzó el límite de ${fmt(LIMITE_FILAS)} filas. Acote el ` +
                    'periodo, el módulo o la regla para ver el resto.'
                  : '',
            })
          : vacio('Ninguna fila coincide con la búsqueda y los filtros actuales.'),
      ])
    )
  );

  contenedor.append(
    panel(
      'Registro por registro: auditoría privada',
      'El valor observado, el número de fila, el archivo de origen y el motivo ' +
        'de cada incumplimiento no se publican.',
      el('div', {}, [
        aviso(
          'info',
          'El detalle individual se consulta en el equipo, no en este sitio',
          el('div', {}, [
            el('p', {
              text:
                'El motor escribe el detalle completo en auditoria_privada/*.parquet ' +
                'junto al Excel de salida. El visor local lo consulta con DuckDB ' +
                'sin copiar nada al repositorio público.',
            }),
            el('pre', {
              class: 'comando',
              text:
                'python auditoria_local/app.py --carpeta "RUTA\\auditoria_privada"',
            }),
            el('p', {
              text:
                'Después abra http://127.0.0.1:8765 en el mismo equipo. Los filtros ' +
                'de este tablero no se transfieren automáticamente al visor.',
            }),
          ])
        ),
      ])
    )
  );
}
