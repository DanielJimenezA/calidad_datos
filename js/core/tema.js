/**
 * Tema de visualización · paleta institucional IMSS-Bienestar 2026.
 *
 * Todos los colores derivan de los tonos oficiales: se conserva el matiz y se
 * ajustan luminosidad y croma hasta la banda que un canal de datos necesita
 * para ser legible en pantalla. Los tonos de identidad están pensados para
 * impresión, donde la tinta es opaca; en una barra de 10 px sobre blanco, el
 * verde 626C a su luminosidad original queda por debajo del piso de croma y se
 * lee gris.
 *
 * Matices de origen (OKLCH H):
 *   vino 7420C  12.2°   dorado 1255C 83.3°   sábila 143.9°
 *   balmoral   161.9°   verde 626C/561C 176°  almendra 106.7°
 *
 * Verificación con el validador de paletas, sobre las superficies reales
 * (#ffffff en claro, #161A1D en oscuro):
 *   categórica claro  — todas las comprobaciones pasan; CVD ΔE 13.4,
 *                       visión normal ΔE 21.6. El dorado queda en 2.90:1
 *                       contra el blanco, así que toda gráfica lleva etiqueta
 *                       directa de valor o su tabla equivalente.
 *   categórica oscuro — todas pasan; CVD ΔE 10.5, visión normal ΔE 17.7,
 *                       contraste ≥ 3:1.
 *   secuencial        — rampa de un solo matiz con luminosidad monótona
 *                       (L 0.96 → 0.29), de ALMENDRA a 627C.
 *   estado            — los cuatro tonos superan 3:1 en ambos modos, mejor que
 *                       la paleta anterior, donde advertencia y grave no lo
 *                       alcanzaban sobre blanco.
 */

/**
 * Paleta categórica: identidad, en orden fijo. Nunca se cicla ni se reasigna.
 *
 * La identidad institucional sólo ofrece tres familias con croma suficiente
 * para codificar identidad (vino, dorado y verde). Por eso el tablero no
 * asigna un color por módulo: las comparaciones entre los cinco módulos usan
 * series pequeñas repetidas (una gráfica por módulo) en lugar de cinco líneas
 * de cinco colores, que habría obligado a inventar dos matices ajenos a la
 * identidad o a repetir uno.
 */
export const CATEGORICA = {
  claro: ['#00806b', '#ad3a51', '#bc9133'],
  oscuro: ['#319a84', '#d05a6d', '#c2973a'],
};

/**
 * Rampas secuenciales de un solo matiz para magnitud.
 *
 * Dos contextos de magnitud conviven en el tablero y cada uno toma su propio
 * matiz, con significado fijo:
 *   verde — cuánto se cumple. Más tinta, mejor.
 *   vino  — cuánto se incumple. Más tinta, peor.
 * El mapa de incumplimiento por módulo y dimensión estaba pintado con la rampa
 * verde, de modo que la celda más oscura, la peor, era la más verde: la lectura
 * contradecía el color.
 */
export const SECUENCIAL_VINO = {
  claro: [
    '#ffe7e9', '#f9d8dc', '#f3c8cf', '#ebb5bf', '#e1a0ae', '#d7889b', '#ca657e',
    '#bb3f60', '#b02f52', '#a52747', '#96213f', '#7f1f39', '#691c32',
  ],
  oscuro: [
    '#691c32', '#7f1f39', '#96213f', '#a52747', '#b02f52', '#bb3f60', '#ca657e',
    '#d7889b', '#e1a0ae', '#ebb5bf', '#f3c8cf', '#f9d8dc', '#ffe7e9',
  ],
};

/**
 * Rampa térmica semántica: rojo en el extremo malo, verde en el bueno.
 *
 * Es la excepción admitida a «magnitud con un solo matiz»: aquí la escala no
 * es neutra, va de peor a mejor, y el salto de matiz es justamente la
 * información. Se construye con los tres matices institucionales —vino 12°,
 * dorado 83° y verde 176°— en versión pastel, y siempre se acompaña de su
 * leyenda de escala y del valor escrito, porque la separación de luminosidad
 * entre los extremos (ΔL 0.11) no basta por sí sola bajo protanopía.
 *
 * Contraste de texto: 5.61:1 en el peor paso del modo claro.
 */
export const TERMICA = {
  claro: [
    '#e78290', '#ee8c8a', '#f39786', '#f7a284', '#fcb483', '#fdc789', '#fbda94',
    '#e5de98', '#cee1a2', '#b9e2b0', '#a8e0b6', '#98ddbd', '#89dac5',
  ],
  oscuro: [
    '#942f44', '#99383c', '#9e4335', '#a14d2f', '#a35c24', '#a16b22', '#9d7b2a',
    '#877f30', '#6f813e', '#57814e', '#448056', '#2d7e5e', '#0a7a67',
  ],
};

/** Rampa verde: ALMENDRA → 627C. */
export const SECUENCIAL = {
  claro: [
    '#f3f3e7', '#d9dfd0', '#becdbd', '#a2baad', '#93ab9b', '#849c88', '#778d76',
    '#5d7c66', '#416c59', '#235b4e', '#1c4d42', '#163f36', '#10312b',
  ],
  oscuro: [
    '#10312b', '#163f36', '#1c4d42', '#235b4e', '#416c59', '#5d7c66', '#778d76',
    '#849c88', '#93ab9b', '#a2baad', '#becdbd', '#d9dfd0', '#f3f3e7',
  ],
};

/**
 * Paleta de estado, reservada: nunca se usa como serie.
 * Acompaña siempre a un icono y a una etiqueta.
 */
export const ESTADO = {
  claro: {
    bueno: '#006956',
    advertencia: '#a67f2b',
    grave: '#af5331',
    critico: '#a02342',
  },
  oscuro: {
    bueno: '#39ae96',
    advertencia: '#cfa448',
    grave: '#db7a58',
    critico: '#d76073',
  },
};

/** Bandas del score: color, icono y etiqueta. El color nunca va solo. */
export const BANDAS = {
  claro: {
    excelente: { color: '#006956', icono: '●', etiqueta: 'Excelente' },
    buena: { color: '#658c63', icono: '◕', etiqueta: 'Buena' },
    moderada: { color: '#a67f2b', icono: '◑', etiqueta: 'Riesgo moderado' },
    critica: { color: '#a02342', icono: '◔', etiqueta: 'Crítica' },
  },
  oscuro: {
    excelente: { color: '#39ae96', icono: '●', etiqueta: 'Excelente' },
    buena: { color: '#8ab189', icono: '◕', etiqueta: 'Buena' },
    moderada: { color: '#cfa448', icono: '◑', etiqueta: 'Riesgo moderado' },
    critica: { color: '#d76073', icono: '◔', etiqueta: 'Crítica' },
  },
};

export const TINTA = {
  claro: {
    superficie: '#ffffff',
    plano: '#f3f3e7',
    primaria: '#2b3b36',
    secundaria: '#5a6b65',
    rejilla: '#e4ebe6',
    eje: '#aebbb4',
    positivo: '#006956',
    negativo: '#a02342',
  },
  oscuro: {
    superficie: '#161a1d',
    plano: '#0e1614',
    primaria: '#e8eceb',
    secundaria: '#a9b5b1',
    rejilla: '#2e3835',
    eje: '#4b5955',
    positivo: '#39ae96',
    negativo: '#d76073',
  },
};

/** Modo vigente, según el conmutador del usuario o la preferencia del sistema. */
export function modoActual() {
  const marcado = document.documentElement.dataset.tema;
  if (marcado === 'oscuro' || marcado === 'claro') return marcado;
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'oscuro'
    : 'claro';
}

export function tinta() {
  return TINTA[modoActual()];
}

export function estado() {
  return ESTADO[modoActual()];
}

/** Color categórico de un índice, estable por entidad y no por posición. */
export function colorCategorico(indice) {
  const paleta = CATEGORICA[modoActual()];
  return paleta[indice % paleta.length];
}

/**
 * Color de las marcas de módulo.
 *
 * Una serie, un color: las barras de un ranking comparan longitudes, así que
 * teñir cada barra de un matiz distinto gastaría el único canal libre en
 * información que la barra ya muestra.
 */
export function colorModulo() {
  return colorCategorico(0);
}

/**
 * Paso de una rampa secuencial para un valor entre 0 y máximo.
 * Se usa para magnitud, con leyenda de escala siempre visible.
 * @param {'verde'|'vino'} tono verde para cumplimiento, vino para incumplimiento
 */
export function colorSecuencial(valor, maximo, tono = 'verde') {
  const rampas = { verde: SECUENCIAL, vino: SECUENCIAL_VINO, termica: TERMICA };
  const rampa = (rampas[tono] || SECUENCIAL)[modoActual()];
  if (valor === null || !Number.isFinite(valor) || !maximo) return rampa[0];
  const posicion = Math.min(1, Math.max(0, valor / maximo));
  return rampa[Math.round(posicion * (rampa.length - 1))];
}

/**
 * Color térmico de un valor de 0 a 100, donde 100 es lo deseable.
 * Para una escala invertida —incumplimiento, tasa de error— pase el
 * complemento: colorTermico(100 - tasa, 100).
 */
export function colorTermico(valor, maximo = 100) {
  return colorSecuencial(valor, maximo, 'termica');
}

/**
 * Tinta legible sobre un fondo dado.
 *
 * Elegir el color del texto por la posición del valor en la rampa falla en los
 * pasos intermedios, donde el fondo ya es oscuro pero el umbral aún no se
 * cruzó. Aquí se mide la luminancia relativa del fondo y se toma la tinta que
 * da más contraste.
 */
export function tintaSobre(fondo) {
  const hex = String(fondo).replace('#', '');
  if (hex.length !== 6) return tinta().primaria;
  const canal = (par) => {
    const v = parseInt(par, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const luminancia =
    0.2126 * canal(hex.slice(0, 2)) +
    0.7152 * canal(hex.slice(2, 4)) +
    0.0722 * canal(hex.slice(4, 6));
  const contrasteBlanco = 1.05 / (luminancia + 0.05);
  return contrasteBlanco >= 4.5 ? '#ffffff' : '#1d2b26';
}

/** Banda y presentación de un score. */
export function presentacionBanda(banda) {
  const bandas = BANDAS[modoActual()];
  if (!banda) return { color: tinta().secundaria, icono: '○', etiqueta: 'Sin datos' };
  return bandas[banda.id] || bandas.critica;
}

/** Color de estado para una variación en puntos porcentuales. */
export function colorVariacion(delta) {
  const colores = tinta();
  if (delta === null || !Number.isFinite(delta) || Math.abs(delta) < 0.005) {
    return colores.secundaria;
  }
  return delta > 0 ? colores.positivo : colores.negativo;
}

/** Opciones comunes de Chart.js alineadas al tema. */
export function opcionesBase() {
  const colores = tinta();
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: {
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300,
    },
    interaction: { mode: 'nearest', intersect: false },
    plugins: {
      legend: {
        labels: {
          color: colores.secundaria,
          boxWidth: 10,
          boxHeight: 10,
          usePointStyle: true,
          font: { size: 12 },
        },
      },
      tooltip: {
        backgroundColor: colores.primaria,
        titleColor: colores.superficie,
        bodyColor: colores.superficie,
        padding: 10,
        cornerRadius: 6,
        displayColors: true,
      },
    },
    scales: {
      x: {
        grid: { color: colores.rejilla, drawTicks: false },
        border: { color: colores.eje },
        ticks: { color: colores.secundaria, font: { size: 11 } },
      },
      y: {
        grid: { color: colores.rejilla, drawTicks: false },
        border: { color: colores.eje },
        ticks: { color: colores.secundaria, font: { size: 11 } },
      },
    },
  };
}
