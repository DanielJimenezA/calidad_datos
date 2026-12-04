/** Utilidades de formato, texto y exportación. */

const numero = new Intl.NumberFormat('es-MX');
const numeroCorto = new Intl.NumberFormat('es-MX', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export const n = (valor) => Number(valor || 0);

export const fmt = (valor) => numero.format(Math.round(n(valor)));

export const fmtCorto = (valor) => numeroCorto.format(n(valor));

export const pct = (valor, decimales = 2) =>
  valor === null || !Number.isFinite(valor)
    ? '—'
    : `${valor.toFixed(decimales)} %`;

export const pp = (valor, decimales = 2) => {
  if (valor === null || !Number.isFinite(valor)) return '—';
  const signo = valor > 0 ? '+' : '';
  return `${signo}${valor.toFixed(decimales)} pp`;
};

export const esc = (valor) =>
  String(valor ?? '').replace(
    /[&<>"']/g,
    (caracter) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[caracter])
  );

/** Normaliza para búsquedas: sin acentos, mayúsculas, sin espacios extremos. */
export const norm = (valor) =>
  String(valor ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .trim();

/** Nombre legible de un periodo: 2026-S45 o 2026-11. */
export function etiquetaPeriodo(periodo) {
  if (!periodo) return '—';
  if (periodo.includes('S')) {
    const [anio, semana] = periodo.split('-S');
    return `Sem ${Number(semana)} · ${anio}`;
  }
  const meses = [
    'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
    'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
  ];
  const [anio, mes] = periodo.split('-');
  return `${meses[Number(mes) - 1]} ${anio}`;
}

/** Fecha y hora legibles a partir de un ISO. */
export function etiquetaFecha(iso) {
  if (!iso) return '—';
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return fecha.toLocaleString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Neutraliza la inyección de fórmulas en CSV.
 *
 * Una celda que empieza con =, +, -, @, tabulador o retorno se ejecuta como
 * fórmula al abrir el archivo en Excel o Sheets. El tablero anterior exportaba
 * los valores sin tratar, así que un nombre de unidad capturado como
 * `=HYPERLINK(...)` se convertía en código ejecutable en la máquina de quien
 * abriera el reporte.
 */
export function celdaCsv(valor) {
  let texto = valor === null || valor === undefined ? '' : String(valor);
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return `"${texto.replaceAll('"', '""')}"`;
}

/** Construye y descarga un CSV con BOM para Excel. */
export function descargarCsv(nombre, columnas, filas) {
  const lineas = [columnas.map(celdaCsv).join(',')];
  filas.forEach((fila) => {
    lineas.push(fila.map(celdaCsv).join(','));
  });
  const blob = new Blob([`﻿${lineas.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Atajo para crear elementos con atributos y contenido. */
export function el(etiqueta, atributos = {}, hijos = []) {
  const nodo = document.createElement(etiqueta);
  Object.entries(atributos).forEach(([clave, valor]) => {
    if (valor === null || valor === undefined || valor === false) return;
    if (clave === 'class') nodo.className = valor;
    else if (clave === 'html') nodo.innerHTML = valor;
    else if (clave === 'text') nodo.textContent = valor;
    else if (clave.startsWith('on') && typeof valor === 'function') {
      nodo.addEventListener(clave.slice(2), valor);
    } else if (clave === 'dataset') {
      Object.entries(valor).forEach(([k, v]) => {
        nodo.dataset[k] = v;
      });
    } else nodo.setAttribute(clave, valor);
  });
  (Array.isArray(hijos) ? hijos : [hijos]).forEach((hijo) => {
    if (hijo === null || hijo === undefined) return;
    nodo.append(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  });
  return nodo;
}

/** Vacía un nodo. */
export function limpiar(nodo) {
  while (nodo.firstChild) nodo.removeChild(nodo.firstChild);
  return nodo;
}
