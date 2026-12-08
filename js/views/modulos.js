/**
 * Vista 2 · Análisis por módulo.
 *
 * Responde qué módulo está peor, cuál concentra más incidencias y cómo se
 * compara su desempeño por dimensión. El mapa de calor módulo × dimensión es
 * la lectura que faltaba: permite ver de un golpe si el problema de un módulo
 * es de completitud, de validez o de consistencia.
 */

import { el, etiquetaPeriodo, fmt, pct, pp } from '../core/formato.js';
import { calcularScore } from '../core/calidad.js';
import { colorModulo, colorTermico } from '../core/tema.js';
import { barrasRanking, lineaTemporal, sparkline, alPintar } from '../charts/graficos.js';
import {
  leyendaEscala,
  mapaCalor,
  panel,
  vacio,
} from '../ui/componentes.js';
import { tabla } from '../ui/tabla.js';

/** Conteos por módulo y dimensión. */
function matrizDimensiones(datos) {
  const { cubo, grupos, meta } = datos;
  const porRegla = cubo.agregarPorRegla(grupos);
  const matriz = new Map();
  porRegla.forEach((conteo, indice) => {
    const regla = cubo.reglas[indice];
    if (regla.salud !== 'ok') return;
    const clave = `${regla.modulo}|${regla.dimension}`;
    const celda = matriz.get(clave) || { cumple: 0, noCumple: 0 };
    celda.cumple += conteo.cumple;
    celda.noCumple += conteo.noCumple;
    matriz.set(clave, celda);
  });
  return matriz;
}

export function render(contenedor, datos) {
  const { cubo, grupos, meta, reglasSanas, filtro } = datos;
  const porModulo = cubo.agregarPor(grupos, 'modulo', { reglas: reglasSanas });
  if (!porModulo.size) {
    contenedor.append(
      panel(
        'Análisis por módulo',
        '',
        vacio('No hay datos para los filtros seleccionados.')
      )
    );
    return;
  }

  const periodos = cubo.periodosEntre(filtro.desde, filtro.hasta);
  const porPeriodo = cubo.agregarPorPeriodoYRegla(grupos);

  // Series por módulo, en una sola pasada sobre los periodos.
  const series = new Map();
  cubo.modulos.forEach((_, indice) => series.set(indice, []));
  periodos.forEach((periodo) => {
    const porRegla = porPeriodo.get(cubo.indicePeriodo.get(periodo));
    cubo.modulos.forEach((_, indiceModulo) => {
      if (!porRegla) {
        series.get(indiceModulo).push(null);
        return;
      }
      const sanas = new Map();
      porRegla.forEach((conteo, regla) => {
        if (!reglasSanas.has(regla)) return;
        if (cubo.reglas[regla].modulo !== indiceModulo) return;
        sanas.set(regla, conteo);
      });
      series.get(indiceModulo).push(sanas.size ? calcularScore(sanas, meta).score : null);
    });
  });

  const filas = [];
  porModulo.forEach((acumulado, indice) => {
    const serie = series.get(indice) || [];
    const limpias = serie.filter((valor) => valor !== null);
    filas.push({
      indice,
      modulo: cubo.modulos[indice],
      cumplimiento: acumulado.cumplimiento,
      conformidad: acumulado.conformidad,
      registros: acumulado.registros,
      afectados: acumulado.afectados,
      noCumple: acumulado.noCumple,
      evaluables: acumulado.evaluables,
      unidades: acumulado.unidades.size,
      serie,
      delta:
        limpias.length >= 2 ? limpias[limpias.length - 1] - limpias[limpias.length - 2] : null,
    });
  });
  filas.sort((a, b) => (a.cumplimiento ?? 101) - (b.cumplimiento ?? 101));

  // --- Ranking y evolución, lado a lado -----------------------------------
  // El nivel y su trayectoria se leen juntos: la barra dice dónde está cada
  // módulo hoy y la serie de al lado dice si llegó ahí subiendo o bajando.
  const filaPaneles = el('div', { class: 'fila-paneles' });
  contenedor.append(filaPaneles);

  const ranking = el('div', { class: 'grafica grafica-ranking' }, [
    el('canvas', { id: 'g-mod-ranking' }),
  ]);
  filaPaneles.append(
    panel(
      'Ranking de calidad por módulo',
      'Porcentaje de evaluaciones que cumplen, considerando sólo reglas sanas. ' +
        'Seleccione una barra para filtrar todo el tablero por ese módulo.',
      ranking
    )
  );
  alPintar(() => {
    barrasRanking(
      'g-mod-ranking',
      filas.map((fila) => ({
        etiqueta: fila.modulo,
        valor: fila.cumplimiento,
        color: colorTermico(fila.cumplimiento ?? 0),
        detalle: `${pct(fila.cumplimiento)} · ${fmt(fila.noCumple)} de ${fmt(
          fila.evaluables
        )} evaluaciones no cumplen`,
      })),
      {
        grosorMaximo: 44,
        onClick: (barra) => datos.onFiltro({ modulo: barra.etiqueta }),
      }
    );
  });

  // --- Mapa de calor módulo × dimensión -----------------------------------
  const matriz = matrizDimensiones(datos);
  const valorCelda = (fila, columna) => {
    const celda = matriz.get(`${fila.indice}|${columna.id}`);
    if (!celda) return null;
    const evaluables = celda.cumple + celda.noCumple;
    return evaluables ? (100 * celda.noCumple) / evaluables : null;
  };
  // Una dimensión sin reglas con datos en ningún módulo sólo aportaría una
  // columna de guiones. Se omite aquí y se declara al pie, que es donde la
  // ausencia significa algo.
  const todasLasDimensiones = meta.modelo_calidad.dimensiones.map((dimension) => ({
    id: dimension.id,
    etiqueta: dimension.nombre,
  }));
  const dimensiones = todasLasDimensiones.filter((columna) =>
    filas.some((fila) => valorCelda(fila, columna) !== null)
  );
  const dimensionesSinDatos = todasLasDimensiones.filter(
    (columna) => !dimensiones.includes(columna)
  );
  const maximo = Math.max(
    1,
    ...filas.flatMap((fila) => dimensiones.map((columna) => valorCelda(fila, columna) || 0))
  );

  contenedor.append(
    panel(
      'Incumplimiento por módulo y dimensión',
      'Porcentaje de evaluaciones que no cumplen. El color refuerza la magnitud; ' +
        'el valor siempre está escrito. Seleccione una celda para filtrar.',
      el('div', {}, [
        mapaCalor({
          filas: filas.map((fila) => ({ ...fila, etiqueta: fila.modulo })),
          columnas: dimensiones,
          valor: valorCelda,
          etiquetaValor: (valor) => `${valor.toFixed(1)} %`,
          maximo,
          tono: 'termica',
          // La celda muestra incumplimiento: se colorea por su complemento
          // para que el rojo siga marcando lo peor.
          valorColor: (valor) => maximo - valor,
          onClick: (fila, columna) =>
            datos.onFiltro({ modulo: fila.modulo, dimension: columna.id }),
        }),
        leyendaEscala(
              `${maximo.toFixed(1)} % de incumplimiento`,
              'sin incumplimiento',
              'Severidad',
              'termica'
            ),
        el('p', {
          class: 'nota',
          text: dimensionesSinDatos.length
            ? `No se muestran ${dimensionesSinDatos
                .map((columna) => columna.etiqueta.toLowerCase())
                .join(', ')}: ningún módulo tiene todavía reglas con datos en ` +
              'esas dimensiones. Se activan al reprocesar las fuentes con el ' +
              'motor v9. Una celda vacía dentro de la tabla sí significa que ' +
              'ese módulo no tiene reglas sanas de esa dimensión.'
            : 'Una celda vacía significa que ese módulo no tiene reglas sanas ' +
              'de esa dimensión.',
        }),
      ])
    )
  );

  // --- Evolución comparada ------------------------------------------------
  // Series pequeñas repetidas en lugar de cinco líneas superpuestas: con la
  // paleta institucional sólo hay tres matices con croma suficiente para
  // codificar identidad, y cinco líneas en un mismo plano obligan a seguir
  // cada una por su color. Repetir la misma gráfica deja comparar la forma, el
  // nivel y la pendiente sin depender del color.
  const utiles = filas.filter((fila) => fila.serie.some((valor) => valor !== null));
  if (utiles.length && periodos.length >= 2) {
    const etiquetas = periodos.map(etiquetaPeriodo);
    // Las filas vienen ordenadas de menor a mayor cumplimiento, así que la
    // primera es la que más atención necesita: va en grande y a ancho completo,
    // con su eje de periodos visible. Las demás quedan abajo como contexto, a
    // la misma escala, para comparar nivel y pendiente de un vistazo.
    const rejilla = el(
      'div',
      { class: 'series-pequenas' },
      utiles.map((fila, posicion) =>
        el(
          'figure',
          { class: posicion === 0 ? 'serie-pequena serie-destacada' : 'serie-pequena' },
          [
            el('figcaption', {}, [
              el('strong', { text: fila.modulo }),
              posicion === 0 && utiles.length > 1
                ? el('span', { class: 'serie-insignia', text: 'menor cumplimiento' })
                : null,
              el('span', {
                class: 'serie-pequena-valor',
                text: pct(fila.cumplimiento, 1),
              }),
            ]),
            el('div', { class: 'grafica grafica-mini' }, [
              el('canvas', { id: `g-mod-${fila.indice}` }),
            ]),
          ]
        )
      )
    );
    filaPaneles.append(
      panel(
        'Evolución comparada',
        'Data Quality Score por módulo y periodo. Todas las gráficas comparten ' +
          'la misma escala de 0 a 100 %, así que la altura es comparable entre ' +
          'módulos.',
        rejilla
      )
    );
    alPintar(() => {
      utiles.forEach((fila, posicion) => {
        lineaTemporal(
          `g-mod-${fila.indice}`,
          etiquetas,
          [
            {
              nombre: fila.modulo,
              datos: fila.serie,
              color: colorModulo(),
              relleno: 'rgba(0, 128, 107, .10)',
            },
          ],
          // La destacada tiene ancho de sobra para rotular los periodos; en
          // las de contexto el eje de categorías se encimaría.
          { compacto: posicion !== 0 }
        );
      });
    });
  }

  // --- Tabla comparativa --------------------------------------------------
  const columnas = [
    {
      clave: 'modulo',
      etiqueta: 'Módulo',
      celda: (fila) =>
        el('div', { class: 'celda-modulo' }, [
          el('span', {
            class: 'punto',
            style: `background:${colorModulo(cubo.modulos, fila.modulo)}`,
            'aria-hidden': 'true',
          }),
          el('strong', { text: fila.modulo }),
        ]),
      exportar: (fila) => fila.modulo,
    },
    {
      clave: 'cumplimiento',
      etiqueta: 'Cumplimiento',
      alineacion: 'derecha',
      celda: (fila) => pct(fila.cumplimiento, 1),
    },
    {
      clave: 'conformidad',
      etiqueta: 'Registros conformes',
      alineacion: 'derecha',
      celda: (fila) => pct(fila.conformidad, 1),
    },
    {
      clave: 'delta',
      etiqueta: 'Variación',
      alineacion: 'derecha',
      celda: (fila) => pp(fila.delta, 1),
    },
    {
      clave: 'registros',
      etiqueta: 'Registros',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.registros),
    },
    {
      clave: 'noCumple',
      etiqueta: 'Incidencias',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.noCumple),
    },
    {
      clave: 'unidades',
      etiqueta: 'Unidades',
      alineacion: 'derecha',
      celda: (fila) => fmt(fila.unidades),
    },
    {
      clave: 'serie',
      etiqueta: 'Tendencia',
      celda: (fila) => {
        const mini = el('div', { class: 'mini' });
        alPintar(() =>
          sparkline(mini, fila.serie, { color: colorModulo(cubo.modulos, fila.modulo) })
        );
        return mini;
      },
      valor: (fila) => fila.delta ?? 0,
      exportar: (fila) => (fila.delta === null ? '' : fila.delta.toFixed(2)),
    },
  ];

  contenedor.append(
    panel(
      'Comparación detallada',
      'Cumplimiento de evaluaciones y proporción de registros conformes miden ' +
        'cosas distintas: el primero divide entre evaluaciones, el segundo entre ' +
        'registros. Un módulo con muchas reglas puede tener alto cumplimiento y ' +
        'pocos registros conformes.',
      tabla({
        columnas,
        filas,
        orden: datos.estado.get().ordenReglas,
        pagina: 1,
        porPagina: 10,
        onOrden: (orden) => datos.estado.asignar({ ordenReglas: orden }),
        onPagina: (pagina) => datos.estado.asignar({ pagina }),
        onFila: (fila) => datos.onFiltro({ modulo: fila.modulo }),
        nombreCsv: `calidad_modulos_${filtro.hasta || 'periodo'}.csv`,
      })
    )
  );
}
