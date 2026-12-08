/**
 * Fábrica de gráficas sobre Chart.js.
 *
 * Reglas que se aplican en todas:
 *   - Un solo eje de valor. El Pareto grafica participación y acumulado, que
 *     son porcentajes de la misma escala, en lugar del clásico eje doble de
 *     conteo contra porcentaje: dos escalas en un plano inventan correlaciones.
 *   - El color sigue a la entidad, no a su posición en el orden actual, así que
 *     filtrar no repinta a los sobrevivientes.
 *   - Magnitud con rampa de un solo tono y leyenda de escala; identidad con la
 *     paleta categórica; estado con la paleta reservada más icono y etiqueta.
 *   - Toda gráfica tiene etiqueta directa de valor o su tabla equivalente,
 *     porque en modo claro cuatro tonos quedan por debajo de 3:1.
 */

import { fmt, pct } from '../core/formato.js';
import { colorCategorico, colorSecuencial, opcionesBase, tinta } from '../core/tema.js';

const instancias = new Map();

/**
 * Difiere el dibujo hasta que el navegador haya asentado el diseño.
 *
 * Crear la gráfica en el mismo cuadro en que se inserta el panel la dibuja con
 * el ancho que el contenedor tenía antes de aplicarse la rejilla, y queda
 * comprimida hasta que el observador de tamaño de Chart.js reacciona. Dos
 * cuadros bastan para que la medida sea la definitiva.
 */
export function alPintar(fn) {
  requestAnimationFrame(() => requestAnimationFrame(fn));
}

/** Destruye la gráfica anterior del mismo lienzo antes de dibujar. */
function montar(id, configuracion) {
  const lienzo = document.getElementById(id);
  if (!lienzo) return null;
  if (typeof window.Chart === 'undefined') {
    // Sin la biblioteca el tablero sigue siendo utilizable: cada gráfica tiene
    // su tabla equivalente, así que se avisa en lugar de dejar un hueco.
    const aviso = document.createElement('p');
    aviso.className = 'vacio';
    aviso.textContent =
      'No se pudo cargar js/vendor/chart.umd.js. Las tablas de esta vista ' +
      'contienen los mismos datos que las gráficas.';
    lienzo.replaceWith(aviso);
    return null;
  }
  const previa = instancias.get(id);
  if (previa) previa.destroy();
  const grafica = new window.Chart(lienzo, configuracion);
  instancias.set(id, grafica);
  return grafica;
}

export function destruirTodas() {
  instancias.forEach((grafica) => grafica.destroy());
  instancias.clear();
}

export function redibujarTodas() {
  instancias.forEach((grafica) => {
    grafica.update('none');
  });
}

/** Serie de tiempo de una o varias líneas, en una sola escala de porcentaje. */
export function lineaTemporal(
  id,
  etiquetas,
  series,
  { titulo = '', maximo = 100, compacto = false } = {}
) {
  const colores = tinta();
  const base = opcionesBase();
  return montar(id, {
    type: 'line',
    data: {
      labels: etiquetas,
      datasets: series.map((serie) => ({
        label: serie.nombre,
        data: serie.datos,
        borderColor: serie.color,
        backgroundColor: serie.relleno || 'transparent',
        borderWidth: 2,
        borderDash: serie.guion || [],
        pointRadius: etiquetas.length > 30 ? 0 : 3,
        pointHoverRadius: 8,
        pointBackgroundColor: serie.color,
        pointBorderColor: colores.superficie,
        pointBorderWidth: 2,
        fill: Boolean(serie.relleno),
        tension: 0.2,
        spanGaps: false,
      })),
    },
    options: {
      ...base,
      plugins: {
        ...base.plugins,
        legend: { ...base.plugins.legend, display: series.length > 1 },
        title: titulo
          ? { display: true, text: titulo, color: colores.secundaria }
          : { display: false },
        tooltip: {
          ...base.plugins.tooltip,
          callbacks: {
            label: (contexto) =>
              `${contexto.dataset.label}: ${pct(contexto.parsed.y)}`,
          },
        },
      },
      scales: {
        ...base.scales,
        // En una serie pequeña el eje de categorías no cabe sin encimarse y
        // tampoco hace falta: la comparación es de forma y de nivel, y el
        // periodo exacto está en el tooltip.
        x: compacto
          ? { ...base.scales.x, ticks: { display: false }, grid: { display: false } }
          : {
              ...base.scales.x,
              // Sin rotación: cuando no caben todas, se rotulan unas cuantas.
              // Rotadas a 45 grados se encimaban y robaban alto a la gráfica.
              ticks: { ...base.scales.x.ticks, maxRotation: 0, autoSkip: true },
            },
        y: {
          ...base.scales.y,
          min: 0,
          max: maximo,
          ticks: {
            ...base.scales.y.ticks,
            maxTicksLimit: compacto ? 3 : undefined,
            callback: (valor) => `${valor} %`,
          },
        },
      },
    },
  });
}

/** Barras horizontales ordenadas, con el valor escrito junto a cada barra. */
export function barrasRanking(
  id,
  filas,
  { formato = pct, maximo = 100, onClick, grosorMaximo = 22 } = {}
) {
  const colores = tinta();
  const base = opcionesBase();
  const etiquetasDirectas = {
    id: 'etiquetasDirectas',
    afterDatasetsDraw(grafica) {
      const { ctx } = grafica;
      ctx.save();
      ctx.font = '600 11px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.fillStyle = colores.primaria;
      ctx.textBaseline = 'middle';
      grafica.getDatasetMeta(0).data.forEach((barra, indice) => {
        const valor = filas[indice] ? filas[indice].valor : null;
        if (valor === null || !Number.isFinite(valor)) return;
        ctx.fillText(formato(valor), barra.x + 8, barra.y);
      });
      ctx.restore();
    },
  };
  return montar(id, {
    type: 'bar',
    plugins: [etiquetasDirectas],
    data: {
      labels: filas.map((fila) => fila.etiqueta),
      datasets: [
        {
          label: 'Valor',
          data: filas.map((fila) => fila.valor),
          backgroundColor: filas.map((fila) => fila.color),
          borderRadius: 4,
          borderSkipped: false,
          barThickness: 'flex',
          maxBarThickness: grosorMaximo,
        },
      ],
    },
    options: {
      ...base,
      indexAxis: 'y',
      layout: { padding: { right: 56 } },
      plugins: {
        ...base.plugins,
        legend: { display: false },
        tooltip: {
          ...base.plugins.tooltip,
          callbacks: {
            label: (contexto) => {
              const fila = filas[contexto.dataIndex];
              return fila.detalle || formato(contexto.parsed.x);
            },
          },
        },
      },
      scales: {
        ...base.scales,
        x: {
          ...base.scales.x,
          min: 0,
          max: maximo,
          ticks: { ...base.scales.x.ticks, callback: (valor) => `${valor} %` },
        },
        y: { ...base.scales.y, grid: { display: false } },
      },
      onClick: onClick
        ? (evento, elementos) => {
            if (elementos.length) onClick(filas[elementos[0].index]);
          }
        : undefined,
    },
  });
}

/**
 * Pareto en una sola escala: participación de cada regla y acumulado.
 * El conteo absoluto viaja en el tooltip y en la tabla, no en un segundo eje.
 */
export function pareto(id, filas, { onClick } = {}) {
  const colores = tinta();
  const base = opcionesBase();
  // Una sola serie, un solo color: la barra ya codifica la magnitud con su
  // longitud, así que teñirla con el extremo de la rampa no añade nada. El
  // vino es el matiz reservado a lo que falla.
  const serie = colorCategorico(1);
  return montar(id, {
    type: 'bar',
    data: {
      labels: filas.map((fila) => fila.id),
      datasets: [
        {
          type: 'bar',
          label: 'Participación en las incidencias (%)',
          data: filas.map((fila) => fila.participacion),
          backgroundColor: serie,
          borderRadius: 4,
          borderSkipped: false,
          order: 2,
        },
        {
          type: 'line',
          label: 'Acumulado (%)',
          data: filas.map((fila) => fila.acumulado),
          borderColor: colores.primaria,
          borderWidth: 2,
          borderDash: [6, 4],
          pointRadius: 3,
          pointBackgroundColor: colores.primaria,
          fill: false,
          order: 1,
        },
      ],
    },
    options: {
      ...base,
      plugins: {
        ...base.plugins,
        tooltip: {
          ...base.plugins.tooltip,
          callbacks: {
            afterBody: (contextos) => {
              const fila = filas[contextos[0].dataIndex];
              return [
                `${fmt(fila.noCumple)} evaluaciones no cumplen`,
                `${pct(fila.tasa)} de lo evaluado`,
                `${fmt(fila.unidades)} unidades afectadas`,
                fila.descripcion,
              ];
            },
            label: (contexto) => `${contexto.dataset.label}: ${pct(contexto.parsed.y)}`,
          },
        },
      },
      scales: {
        ...base.scales,
        y: {
          ...base.scales.y,
          min: 0,
          max: 100,
          ticks: { ...base.scales.y.ticks, callback: (valor) => `${valor} %` },
        },
      },
      onClick: onClick
        ? (evento, elementos) => {
            if (elementos.length) onClick(filas[elementos[0].index]);
          }
        : undefined,
    },
  });
}

/**
 * Matriz de impacto: tasa de incumplimiento contra volumen, tamaño por
 * unidades afectadas. Separa el problema local del sistémico.
 */
export function matrizImpacto(id, filas, { onClick } = {}) {
  const base = opcionesBase();
  const colores = tinta();
  const maxUnidades = Math.max(1, ...filas.map((fila) => fila.unidades));
  return montar(id, {
    type: 'bubble',
    data: {
      datasets: [
        {
          label: 'Reglas',
          data: filas.map((fila) => ({
            x: fila.noCumple,
            y: fila.tasa,
            r: 5 + 14 * Math.sqrt(fila.unidades / maxUnidades),
            fila,
          })),
          backgroundColor: filas.map((fila) =>
            colorSecuencial(fila.unidades, maxUnidades, 'vino')
          ),
          borderColor: colores.superficie,
          borderWidth: 2,
        },
      ],
    },
    options: {
      ...base,
      plugins: {
        ...base.plugins,
        legend: { display: false },
        tooltip: {
          ...base.plugins.tooltip,
          callbacks: {
            label: (contexto) => {
              const { fila } = contexto.raw;
              return [
                `${fila.id} · ${fila.modulo}`,
                fila.variable,
                `${fmt(fila.noCumple)} incidencias · ${pct(fila.tasa)}`,
                `${fmt(fila.unidades)} unidades afectadas`,
              ];
            },
          },
        },
      },
      scales: {
        x: {
          ...base.scales.x,
          type: 'logarithmic',
          title: {
            display: true,
            text: 'Volumen de incidencias (escala logarítmica)',
            color: colores.secundaria,
          },
          ticks: {
            ...base.scales.x.ticks,
            autoSkip: false,
            // En escala logarítmica Chart.js propone marcas intermedias que se
            // enciman; sólo se rotulan las potencias de diez.
            callback: (valor) => {
              const exponente = Math.log10(valor);
              return Number.isInteger(exponente) ? fmt(valor) : '';
            },
          },
        },
        y: {
          ...base.scales.y,
          min: 0,
          max: 100,
          title: {
            display: true,
            text: 'Tasa de incumplimiento sobre lo evaluado',
            color: colores.secundaria,
          },
          ticks: { ...base.scales.y.ticks, callback: (valor) => `${valor} %` },
        },
      },
      onClick: onClick
        ? (evento, elementos) => {
            if (elementos.length) onClick(filas[elementos[0].index]);
          }
        : undefined,
    },
  });
}

/** Minigráfica de tendencia sin ejes, para incrustar en tablas y tarjetas. */
export function sparkline(contenedor, valores, { color, alto = 32, ancho = 110 } = {}) {
  const colores = tinta();
  const limpios = valores.filter((valor) => Number.isFinite(valor));
  if (limpios.length < 2) {
    contenedor.textContent = '—';
    return;
  }
  const minimo = Math.min(...limpios);
  const maximo = Math.max(...limpios);
  const rango = maximo - minimo || 1;
  const paso = ancho / (valores.length - 1);
  const puntos = valores
    .map((valor, indice) =>
      Number.isFinite(valor)
        ? `${indice * paso},${alto - ((valor - minimo) / rango) * (alto - 6) - 3}`
        : null
    )
    .filter(Boolean)
    .join(' ');
  const trazo = color || colores.secundaria;
  contenedor.innerHTML =
    `<svg viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" ` +
    `role="img" aria-label="Tendencia de ${limpios.length} periodos, ` +
    `de ${limpios[0].toFixed(1)} a ${limpios[limpios.length - 1].toFixed(1)} por ciento">` +
    `<polyline fill="none" stroke="${trazo}" stroke-width="2" ` +
    `stroke-linecap="round" stroke-linejoin="round" points="${puntos}"/></svg>`;
}
