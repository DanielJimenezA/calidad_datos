/**
 * Componentes de interfaz reutilizables.
 *
 * Todos devuelven nodos y no consultan el estado: reciben datos ya calculados.
 * Así la misma tarjeta sirve en el resumen ejecutivo y en el análisis por
 * módulo, que es lo que el tablero anterior no podía hacer porque cada bloque
 * leía variables globales y escribía directamente en `innerHTML`.
 */

import { el, fmt, pct, pp } from '../core/formato.js';
import { icono } from './iconos.js';
import {
  colorSecuencial,
  colorTermico,
  colorVariacion,
  presentacionBanda,
  tinta,
  tintaSobre,
} from '../core/tema.js';

/**
 * Tarjeta de indicador.
 * @param {{titulo:string, valor:string, nota?:string, ayuda?:string,
 *          variacion?:number|null, acento?:string, etiquetaEstado?:string,
 *          iconoEstado?:string}} opciones
 */
export function tarjetaKpi(opciones) {
  const hijos = [
    el('div', { class: 'kpi-encabezado' }, [
      el('span', { class: 'kpi-titulo', text: opciones.titulo }),
      opciones.ayuda ? botonAyuda(opciones.titulo, opciones.ayuda) : null,
    ]),
    el('strong', { class: 'kpi-valor', text: opciones.valor }),
  ];

  if (opciones.etiquetaEstado) {
    hijos.push(
      el('span', { class: 'kpi-estado' }, [
        el('span', {
          class: 'kpi-estado-icono',
          'aria-hidden': 'true',
          text: opciones.iconoEstado || '●',
          style: `color:${opciones.acento || tinta().secundaria}`,
        }),
        el('span', { text: opciones.etiquetaEstado }),
      ])
    );
  }

  if (opciones.variacion !== undefined) {
    const delta = opciones.variacion;
    const direccion = delta === null || !Number.isFinite(delta)
      ? 'sin cambio'
      : delta > 0
      ? 'al alza'
      : delta < 0
      ? 'a la baja'
      : 'sin cambio';
    hijos.push(
      el('span', { class: 'kpi-variacion', style: `color:${colorVariacion(delta)}` }, [
        el('span', { 'aria-hidden': 'true', text: delta > 0 ? '▲ ' : delta < 0 ? '▼ ' : '◆ ' }),
        el('span', { text: `${pp(delta)} ${opciones.notaVariacion || ''}`.trim() }),
        el('span', { class: 'sr-solo', text: ` (${direccion})` }),
      ])
    );
  }

  if (opciones.nota) hijos.push(el('small', { class: 'kpi-nota', text: opciones.nota }));

  return el(
    'article',
    { class: `kpi kpi-${opciones.tinte || 'menta'}` },
    [
      opciones.icono
        ? el('span', { class: 'kpi-icono', html: icono(opciones.icono, { tamano: 26 }) })
        : null,
      el('div', { class: 'kpi-cuerpo' }, hijos),
    ]
  );
}

/** Botón de ayuda contextual que abre el panel explicativo. */
export function botonAyuda(titulo, texto) {
  return el('button', {
    type: 'button',
    class: 'ayuda',
    'aria-label': `Cómo se calcula: ${titulo}`,
    'aria-expanded': 'false',
    'data-ayuda': texto,
    text: 'i',
  });
}

/**
 * Medidor del Data Quality Score.
 * Arco SVG con la banda escrita, nunca solo el color.
 */
export function medidorScore(
  score,
  banda,
  { variacion = null, formula = '', pesoUtilizado = null } = {}
) {
  const colores = tinta();
  const presentacion = presentacionBanda(banda);
  const valor = score === null || !Number.isFinite(score) ? null : score;
  const radio = 78;
  const circunferencia = Math.PI * radio;
  const avance = valor === null ? 0 : (valor / 100) * circunferencia;

  const svg = `
    <svg viewBox="0 0 200 118" class="medidor-svg" role="img"
         aria-label="Data Quality Score ${valor === null ? 'sin datos' : `${valor.toFixed(1)} por ciento, banda ${presentacion.etiqueta}`}">
      <path d="M 22 104 A ${radio} ${radio} 0 0 1 178 104" fill="none"
            stroke="${colores.rejilla}" stroke-width="14" stroke-linecap="round"/>
      <path d="M 22 104 A ${radio} ${radio} 0 0 1 178 104" fill="none"
            stroke="${presentacion.color}" stroke-width="14" stroke-linecap="round"
            stroke-dasharray="${avance} ${circunferencia}"/>
      <text x="100" y="86" text-anchor="middle" class="medidor-valor"
            fill="${colores.primaria}">${valor === null ? '—' : valor.toFixed(1)}</text>
      <text x="100" y="108" text-anchor="middle" class="medidor-unidad"
            fill="${colores.secundaria}">de 100</text>
    </svg>`;

  return el('div', { class: 'medidor' }, [
    el('div', { class: 'medidor-grafico', html: svg }),
    el('div', { class: 'medidor-detalle' }, [
      el('span', { class: 'medidor-banda' }, [
        el('span', {
          'aria-hidden': 'true',
          text: `${presentacion.icono} `,
          style: `color:${presentacion.color}`,
        }),
        el('span', { text: presentacion.etiqueta }),
      ]),
      variacion !== undefined && variacion !== null
        ? el('span', {
            class: 'medidor-variacion',
            style: `color:${colorVariacion(variacion)}`,
            text: `${pp(variacion)} frente al periodo anterior`,
          })
        : null,
      // La fórmula completa vive en la ayuda contextual: ocupaba un párrafo
      // entero bajo el medidor y empujaba el resto de la portada hacia abajo.
      pesoUtilizado !== null
        ? el('span', { class: 'medidor-cobertura' }, [
            el('span', {
              text: `Calculado sobre ${(pesoUtilizado * 100).toFixed(0)} % del peso del modelo`,
            }),
            botonAyuda('Data Quality Score', formula),
          ])
        : null,
    ]),
  ]);
}

/**
 * Gráfica de viñeta por dimensión: valor actual contra la meta de 95.
 * Barra delgada, meta como marca vertical, valor escrito al lado.
 */
export function vinetaDimension(dimension, { meta = 95 } = {}) {
  const colores = tinta();
  const valor = dimension.cumplimiento;
  const ancho = valor === null ? 0 : Math.max(0.5, valor);
  const clase = valor === null ? 'vineta-sin-datos' : 'vineta-termica';
  return el('div', { class: 'vineta' }, [
    el('div', { class: 'vineta-encabezado' }, [
      el('span', { class: 'vineta-nombre', text: dimension.nombre }),
      el('span', {
        class: 'vineta-peso',
        text: `peso ${(dimension.peso * 100).toFixed(0)} %`,
      }),
      el('span', { class: 'vineta-valor', text: pct(valor, 1) }),
    ]),
    el('div', { class: 'vineta-pista', role: 'img', 'aria-label':
      `${dimension.nombre}: ${pct(valor, 1)} frente a una meta de ${meta} por ciento` }, [
      el('div', {
        class: `vineta-barra ${clase}`,
        style:
          valor === null
            ? `width:${ancho}%`
            : `width:${ancho}%;background:${colorTermico(valor)}`,
      }),
      el('div', { class: 'vineta-meta', style: `left:${meta}%`, title: `Meta ${meta} %` }),
    ]),
    el('small', {
      class: 'vineta-nota',
      text:
        valor === null
          ? 'Sin reglas con datos en esta dimensión'
          : `${fmt(dimension.noCumple)} de ${fmt(dimension.evaluables)} evaluaciones no cumplen · ` +
            `${dimension.reglas} regla(s)${dimension.excluidas ? `, ${dimension.excluidas} excluida(s)` : ''}`,
    }),
  ]);
}

/** Etiqueta de dimensión o estado de salud. */
export function chip(texto, { tipo = 'neutro', titulo = '' } = {}) {
  return el('span', {
    class: `chip chip-${tipo}`,
    title: titulo || undefined,
    text: texto,
  });
}

/**
 * Mapa de calor como tabla accesible: filas y columnas con encabezado, el
 * valor escrito en cada celda y el color sólo como refuerzo.
 */
export function mapaCalor({
  filas,
  columnas,
  valor,
  etiquetaValor,
  maximo,
  onClick,
  tono = 'verde',
  // Para escalas invertidas: la celda muestra el incumplimiento pero el color
  // se elige por lo deseable, de modo que rojo siga siendo lo peor.
  valorColor = null,
}) {
  const tope = maximo || Math.max(1, ...filas.flatMap((fila) => columnas.map((c) => valor(fila, c) || 0)));
  const cuerpo = filas.map((fila) =>
    el(
      'tr',
      {},
      [el('th', { scope: 'row', text: fila.etiqueta })].concat(
        columnas.map((columna) => {
          const v = valor(fila, columna);
          const base = v === null ? null : valorColor ? valorColor(v) : v;
          const fondo =
            v === null ? 'transparent' : colorSecuencial(base, tope, tono);
          return el('td', {
            class: 'celda-calor',
            style:
              v === null
                ? `color:${tinta().secundaria}`
                : `background:${fondo};color:${tintaSobre(fondo)}`,
            text: v === null ? '—' : etiquetaValor(v),
            tabindex: onClick ? '0' : null,
            role: onClick ? 'button' : null,
            onclick: onClick ? () => onClick(fila, columna) : null,
            onkeydown: onClick
              ? (evento) => {
                  if (evento.key === 'Enter' || evento.key === ' ') {
                    evento.preventDefault();
                    onClick(fila, columna);
                  }
                }
              : null,
          });
        })
      )
    )
  );

  return el('div', { class: 'tabla-contenedor' }, [
    el('table', { class: 'tabla tabla-calor' }, [
      el('thead', {}, [
        el(
          'tr',
          {},
          [el('th', { scope: 'col', text: '' })].concat(
            columnas.map((columna) =>
              el('th', { scope: 'col', text: columna.etiqueta })
            )
          )
        ),
      ]),
      el('tbody', {}, cuerpo),
    ]),
  ]);
}

/** Leyenda de escala para la rampa secuencial. */
export function leyendaEscala(minimo, maximo, etiqueta, tono = 'verde') {
  const pasos = [0, 0.25, 0.5, 0.75, 1].map((posicion) =>
    el('span', {
      class: 'escala-paso',
      style: `background:${colorSecuencial(posicion, 1, tono)}`,
    })
  );
  return el('div', { class: 'escala' }, [
    el('span', { class: 'escala-etiqueta', text: etiqueta }),
    el('span', { class: 'escala-barra' }, pasos),
    el('span', { class: 'escala-limites', text: `${minimo} — ${maximo}` }),
  ]);
}

/** Aviso de salud de datos. Nivel: info, advertencia o critico. */
export function aviso(nivel, titulo, cuerpo, acciones = []) {
  return el('div', { class: `aviso aviso-${nivel}`, role: 'note' }, [
    el('div', { class: 'aviso-cuerpo' }, [
      el('strong', { text: titulo }),
      typeof cuerpo === 'string' ? el('p', { text: cuerpo }) : cuerpo,
    ]),
    acciones.length ? el('div', { class: 'aviso-acciones' }, acciones) : null,
  ]);
}

/** Bloque vacío con explicación, en lugar de una gráfica en blanco. */
export function vacio(mensaje) {
  return el('div', { class: 'vacio', role: 'status', text: mensaje });
}

/** Tarjeta contenedora con título, descripción y cuerpo. */
export function panel(titulo, descripcion, cuerpo, extras = null) {
  return el('section', { class: 'panel' }, [
    el('div', { class: 'panel-encabezado' }, [
      el('div', {}, [
        el('h2', { text: titulo }),
        descripcion ? el('p', { class: 'panel-descripcion', text: descripcion }) : null,
      ]),
      extras,
    ]),
    cuerpo,
  ]);
}
