/**
 * Vista 4 · Desempeño por entidad y unidad médica.
 *
 * Responde qué unidades tienen más incidencias, cuáles se deterioraron en el
 * periodo más reciente y cuáles tienen mejor desempeño. El deterioro es la
 * lectura que el tablero anterior no ofrecía: mostraba el nivel, no el cambio,
 * así que una unidad que cayó diez puntos en una semana pasaba inadvertida si
 * su nivel seguía siendo aceptable.
 */

import { el, fmt, pct, pp } from '../core/formato.js';
import { deterioroPorUnidad } from '../core/calidad.js';
import { colorTermico, colorVariacion } from '../core/tema.js';
import { barrasRanking, alPintar } from '../charts/graficos.js';
import { chip, leyendaEscala, mapaCalor, panel, vacio } from '../ui/componentes.js';
import { tabla } from '../ui/tabla.js';

export function render(contenedor, datos) {
  const { cubo, grupos, filtro } = datos;
  // Sin un filtro explícito de regla o dimensión, el desempeño territorial se
  // mide con las reglas sanas: incluir las excluidas del score mezclaría el
  // defecto de catálogo con la calidad real de captura de cada unidad.
  const reglasActivas = datos.reglasActivas || datos.reglasSanas;

  // --- Entidades ----------------------------------------------------------
  const porEntidad = cubo.agregarPor(grupos, 'entidad', { reglas: reglasActivas });
  const filasEntidad = [];
  porEntidad.forEach((acumulado, indice) => {
    const entidad = cubo.entidades[indice];
    filasEntidad.push({
      indice,
      codigo: entidad.codigo,
      etiqueta: entidad.nombre,
      cumplimiento: acumulado.cumplimiento,
      conformidad: acumulado.conformidad,
      registros: acumulado.registros,
      afectados: acumulado.afectados,
      noCumple: acumulado.noCumple,
      unidades: acumulado.unidades.size,
    });
  });
  filasEntidad.sort((a, b) => (a.cumplimiento ?? 101) - (b.cumplimiento ?? 101));

  if (filasEntidad.length) {
    const grafica = el('div', { class: 'grafica grafica-alta' }, [
      el('canvas', { id: 'g-entidades' }),
    ]);
    contenedor.append(
      panel(
        'Cumplimiento por entidad',
        'De menor a mayor cumplimiento de evaluaciones. Seleccione una barra ' +
          'para filtrar el tablero por esa entidad.',
        grafica
      )
    );
    alPintar(() => {
      barrasRanking(
        'g-entidades',
        filasEntidad.map((fila) => ({
          etiqueta: fila.etiqueta,
          // Un color por serie, no por valor: la longitud de la barra ya
          // codifica el cumplimiento, y teñirla además con una rampa gastaría
          // el único canal libre en información que la barra ya muestra.
          valor: fila.cumplimiento,
          color: colorTermico(fila.cumplimiento ?? 0),
          detalle: `${pct(fila.cumplimiento)} · ${fmt(fila.noCumple)} incidencias · ${fmt(
            fila.unidades
          )} unidades con registros`,
          codigo: fila.codigo,
        })),
        { onClick: (fila) => datos.onFiltro({ entidad: fila.codigo }) }
      );
    });

    // --- Cumplimiento de cada módulo dentro de cada entidad ---------------
    // El ranking resume la entidad en un solo número y no dice dónde está el
    // problema. La matriz abre ese número por módulo, que es el nivel en que
    // se asigna la corrección.
    const porEntidadModulo = new Map();
    cubo.modulos.forEach((_, indiceModulo) => {
      const subconjunto = grupos.filter((g) => cubo.M[g] === indiceModulo);
      if (!subconjunto.length) return;
      cubo
        .agregarPor(subconjunto, 'entidad', { reglas: reglasActivas })
        .forEach((acumulado, indiceEntidad) => {
          porEntidadModulo.set(`${indiceEntidad}|${indiceModulo}`, acumulado);
        });
    });

    const columnasModulo = cubo.modulos
      .map((nombre, indice) => ({ id: indice, etiqueta: nombre }))
      .filter((columna) =>
        filasEntidad.some((fila) => {
          const acumulado = porEntidadModulo.get(`${fila.indice}|${columna.id}`);
          return acumulado && acumulado.cumplimiento !== null;
        })
      );

    if (columnasModulo.length) {
      const valorCelda = (fila, columna) => {
        const acumulado = porEntidadModulo.get(`${fila.indice}|${columna.id}`);
        return acumulado ? acumulado.cumplimiento : null;
      };
      contenedor.append(
        panel(
          'Cumplimiento por entidad y módulo',
          'El mismo universo del ranking, abierto por módulo. El color refuerza ' +
            'la magnitud; el valor siempre está escrito. Seleccione una celda ' +
            'para filtrar por esa entidad y ese módulo.',
          el('div', {}, [
            mapaCalor({
              filas: filasEntidad,
              columnas: columnasModulo,
              valor: valorCelda,
              etiquetaValor: (valor) => `${valor.toFixed(1)} %`,
              maximo: 100,
              tono: 'termica',
              onClick: (fila, columna) =>
                datos.onFiltro({
                  entidad: fila.codigo,
                  modulo: cubo.modulos[columna.id],
                }),
            }),
            leyendaEscala('0 %', '100 %', 'Cumplimiento', 'termica'),
            el('p', {
              class: 'nota',
              text:
                'Una celda vacía significa que esa entidad no tiene registros ' +
                'de ese módulo en el periodo elegido, o que ninguna de sus ' +
                'reglas sanas pudo evaluarse.',
            }),
          ])
        )
      );
    }
  }

  // --- Deterioro reciente -------------------------------------------------
  const deterioro = deterioroPorUnidad(cubo, filtro, {
    reglas: reglasActivas,
    minimo: 30,
  });
  const caidas = deterioro.filter((fila) => fila.delta < -1).slice(0, 10);
  const mejoras = [...deterioro].reverse().filter((fila) => fila.delta > 1).slice(0, 10);

  if (caidas.length || mejoras.length) {
    const columnasCambio = [
      {
        clave: 'nombre',
        etiqueta: 'Unidad',
        celda: (fila) =>
          el('div', { class: 'celda-regla' }, [
            el('strong', { text: fila.nombre }),
            el('small', { text: fila.clues }),
          ]),
        exportar: (fila) => fila.nombre,
      },
      {
        clave: 'previo',
        etiqueta: 'Periodo anterior',
        alineacion: 'derecha',
        celda: (fila) => pct(fila.previo, 1),
      },
      {
        clave: 'actual',
        etiqueta: 'Último periodo',
        alineacion: 'derecha',
        celda: (fila) => pct(fila.actual, 1),
      },
      {
        clave: 'delta',
        etiqueta: 'Variación',
        alineacion: 'derecha',
        celda: (fila) =>
          el('span', { style: `color:${colorVariacion(fila.delta)}`, text: pp(fila.delta, 1) }),
      },
      {
        clave: 'registros',
        etiqueta: 'Registros',
        alineacion: 'derecha',
        celda: (fila) => fmt(fila.registros),
      },
    ];

    const referencia = deterioro[0];
    contenedor.append(
      panel(
        'Cambio en el último periodo',
        referencia
          ? `Comparación de ${referencia.periodoPrevio} contra ${referencia.periodoActual}, ` +
            'sólo para unidades con al menos 30 registros en ambos periodos.'
          : '',
        el('div', { class: 'dos-columnas' }, [
          el('div', {}, [
            el('h3', { class: 'subtitulo', text: 'Mayor deterioro' }),
            caidas.length
              ? tabla({
                  columnas: columnasCambio,
                  filas: caidas,
                  orden: { clave: 'delta', direccion: 1 },
                  pagina: 1,
                  porPagina: 10,
                  onOrden: () => {},
                  onPagina: () => {},
                  onFila: (fila) =>
                    datos.onFiltro({ unidades: new Set([fila.clues]) }),
                })
              : vacio('Ninguna unidad perdió más de un punto porcentual.'),
          ]),
          el('div', {}, [
            el('h3', { class: 'subtitulo', text: 'Mayor mejora' }),
            mejoras.length
              ? tabla({
                  columnas: columnasCambio,
                  filas: mejoras,
                  orden: { clave: 'delta', direccion: -1 },
                  pagina: 1,
                  porPagina: 10,
                  onOrden: () => {},
                  onPagina: () => {},
                  onFila: (fila) =>
                    datos.onFiltro({ unidades: new Set([fila.clues]) }),
                })
              : vacio('Ninguna unidad ganó más de un punto porcentual.'),
          ]),
        ])
      )
    );
  }

  // --- Tabla de unidades --------------------------------------------------
  const porUnidad = cubo.agregarPor(grupos, 'unidad', { reglas: reglasActivas });
  const filas = [];
  porUnidad.forEach((acumulado, indice) => {
    const unidad = cubo.unidades[indice];
    filas.push({
      clues: unidad.clues,
      nombre: unidad.nombre,
      municipio: unidad.municipio,
      entidadNombre:
        cubo.entidades[cubo.indiceEntidad.get(unidad.clues.slice(0, 2))]?.nombre ||
        unidad.entidad ||
        '',
      enCatalogo: unidad.en_catalogo,
      registros: acumulado.registros,
      afectados: acumulado.afectados,
      noCumple: acumulado.noCumple,
      evaluables: acumulado.evaluables,
      cumplimiento: acumulado.cumplimiento,
      conformidad: acumulado.conformidad,
    });
  });

  const columnas = [
    { clave: 'clues', etiqueta: 'CLUES', ancho: '12%' },
    {
      clave: 'nombre',
      etiqueta: 'Unidad',
      ancho: '26%',
      celda: (fila) =>
        el('div', { class: 'celda-regla' }, [
          el('strong', { text: fila.nombre }),
          el('small', { text: fila.municipio || fila.entidadNombre }),
          fila.enCatalogo
            ? null
            : chip('fuera de catálogo', {
                tipo: 'advertencia',
                titulo:
                  'La CLUES no existe en el catálogo oficial de unidades cargado.',
              }),
        ]),
      exportar: (fila) => fila.nombre,
    },
    { clave: 'entidadNombre', etiqueta: 'Entidad' },
    {
      clave: 'registros',
      etiqueta: 'Registros',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.registros),
    },
    {
      clave: 'afectados',
      etiqueta: 'Afectados',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.afectados),
    },
    {
      clave: 'noCumple',
      etiqueta: 'Incidencias',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.noCumple),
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
              style: `--tono:${colorTermico(fila.cumplimiento)}`,
              text: pct(fila.cumplimiento, 1),
            }),
      valor: (fila) => (fila.cumplimiento === null ? -1 : fila.cumplimiento),
      exportar: (fila) =>
        fila.cumplimiento === null ? '' : fila.cumplimiento.toFixed(2),
    },
  ];

  contenedor.append(
    panel(
      'Unidades médicas',
      `${filas.length} unidades con registros en el alcance seleccionado. ` +
        'La tabla pagina todas las filas: no hay recorte silencioso.',
      tabla({
        columnas,
        filas,
        orden: datos.estado.get().ordenUnidades,
        pagina: datos.estado.get().pagina,
        porPagina: 25,
        onOrden: (orden) => datos.estado.asignar({ ordenUnidades: orden }),
        onPagina: (pagina) => datos.estado.asignar({ pagina }),
        onFila: (fila) => datos.onFiltro({ unidades: new Set([fila.clues]) }),
        nombreCsv: `calidad_unidades_${filtro.hasta || 'periodo'}.csv`,
      })
    )
  );
}
