/**
 * Juego de iconos en SVG, dibujados en línea.
 *
 * Sin dependencias externas ni fuentes de icono: el tablero debe funcionar en
 * intranet y sin salida a internet. Todos comparten lienzo de 24 por 24 y
 * trazo de 1.75, así que se ven como un sistema y no como un collage.
 *
 * Los iconos son decorativos: siempre acompañan a una etiqueta de texto, así
 * que llevan aria-hidden y nunca cargan solos el significado.
 */

const TRAZOS = {
  modulo: '<path d="M12 3 3 7.5 12 12l9-4.5L12 3Z"/><path d="m3 12 9 4.5L21 12"/><path d="m3 16.5 9 4.5 9-4.5"/>',
  entidad:
    '<path d="M4 21V6a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15"/><path d="M13 10h6a1 1 0 0 1 1 1v10"/><path d="M2 21h20"/><path d="M7 9h2M7 13h2M7 17h2M16 14h1M16 18h1"/>',
  regla:
    '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="m9 13 2 2 4-4"/>',
  unidad:
    '<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  vista:
    '<path d="M4 20V9M10 20V4M16 20v-7M22 20H2"/>',
  calendario:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  registros:
    '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  conforme:
    '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="m9 12.5 2 2 4-4"/>',
  incumple:
    '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="m10 12 4 4M14 12l-4 4"/>',
  porcentaje:
    '<path d="M5 20V12M10.5 20V7M16 20v-5M21 20H3"/>',
  variacion:
    '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  alerta:
    '<path d="M12 4 2.5 20h19L12 4Z"/><path d="M12 10v4M12 17h.01"/>',
  exportar:
    '<path d="M12 3v11M8 10.5l4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  restablecer:
    '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3 4v5h5"/>',
  fijar:
    '<path d="M9 3h6l-1 6 4 3v2H6v-2l4-3-1-6Z"/><path d="M12 14v7"/>',
  mostrar:
    '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  ocultar:
    '<path d="m3 3 18 18"/><path d="M10.6 5.7A10.4 10.4 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a18.5 18.5 0 0 1-3.3 4.3"/><path d="M6.2 7.4A17.9 17.9 0 0 0 2 12s3.6 6.5 10 6.5a10 10 0 0 0 4.1-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  extremos:
    '<path d="M5 5v14M19 5v14M9 12h6M9 12l2.5-2.5M9 12l2.5 2.5"/>',
};

/**
 * Devuelve el marcado de un icono.
 * @param {keyof TRAZOS} nombre
 * @param {{clase?:string, tamano?:number}} opciones
 */
export function icono(nombre, { clase = '', tamano = 20 } = {}) {
  const trazo = TRAZOS[nombre];
  if (!trazo) return '';
  return (
    `<svg class="icono ${clase}" width="${tamano}" height="${tamano}" ` +
    'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ' +
    `focusable="false">${trazo}</svg>`
  );
}

/** El mismo icono como nodo, listo para insertar. */
export function nodoIcono(nombre, opciones) {
  const envoltura = document.createElement('span');
  envoltura.className = 'icono-envoltura';
  envoltura.innerHTML = icono(nombre, opciones);
  return envoltura.firstElementChild;
}

export const NOMBRES_ICONO = Object.keys(TRAZOS);
