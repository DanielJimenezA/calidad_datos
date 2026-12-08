/**
 * Tabla ordenable, paginada y exportable.
 *
 * El tablero anterior construía las tablas con plantillas de cadena y las
 * recortaba a 200 filas sin decirlo, de modo que una unidad podía no aparecer
 * nunca. Aquí la paginación es explícita y el total se declara.
 */

import { descargarCsv, el, limpiar } from '../core/formato.js';

const FILAS_POR_PAGINA = 25;

/**
 * @param {{columnas:Array<{clave:string,etiqueta:string,alineacion?:string,
 *          ancho?:string,ayuda?:string,celda?:Function,valor?:Function,
 *          exportar?:Function}>,
 *         filas:Array<object>, orden:{clave:string,direccion:number},
 *         pagina:number, porPagina?:number, onOrden:Function, onPagina:Function,
 *         onFila?:Function, descripcion?:string, nombreCsv?:string,
 *         totalDeclarado?:number}} opciones
 */
export function tabla(opciones) {
  const {
    columnas,
    filas,
    orden,
    pagina = 1,
    porPagina = FILAS_POR_PAGINA,
    onOrden,
    onPagina,
    onFila,
    descripcion = '',
    nombreCsv,
  } = opciones;

  const valorDe = (fila, columna) =>
    columna.valor ? columna.valor(fila) : fila[columna.clave];

  const ordenadas = [...filas].sort((a, b) => {
    const columna = columnas.find((c) => c.clave === orden.clave) || columnas[0];
    const va = valorDe(a, columna);
    const vb = valorDe(b, columna);
    if (typeof va === 'number' || typeof vb === 'number') {
      return orden.direccion * ((Number(va) || 0) - (Number(vb) || 0));
    }
    return (
      orden.direccion *
      String(va ?? '').localeCompare(String(vb ?? ''), 'es', { numeric: true })
    );
  });

  const paginas = Math.max(1, Math.ceil(ordenadas.length / porPagina));
  const actual = Math.min(Math.max(1, pagina), paginas);
  const visibles = ordenadas.slice((actual - 1) * porPagina, actual * porPagina);

  const encabezado = el(
    'tr',
    {},
    columnas.map((columna) => {
      const activa = orden.clave === columna.clave;
      const boton = el('button', {
        type: 'button',
        class: 'orden',
        text: columna.etiqueta,
        title: `Ordenar por ${columna.etiqueta}`,
        onclick: () =>
          onOrden({
            clave: columna.clave,
            direccion: activa ? -orden.direccion : -1,
          }),
      });
      if (activa) {
        boton.append(
          el('span', { 'aria-hidden': 'true', text: orden.direccion === 1 ? ' ▲' : ' ▼' })
        );
      }
      return el(
        'th',
        {
          scope: 'col',
          class: columna.alineacion === 'derecha' ? 'derecha' : null,
          style: columna.ancho ? `width:${columna.ancho}` : null,
          'aria-sort': activa
            ? orden.direccion === 1
              ? 'ascending'
              : 'descending'
            : 'none',
        },
        [boton]
      );
    })
  );

  const cuerpo = visibles.length
    ? visibles.map((fila) =>
        el(
          'tr',
          {
            tabindex: onFila ? '0' : null,
            class: onFila ? 'fila-activable' : null,
            onclick: onFila ? () => onFila(fila) : null,
            onkeydown: onFila
              ? (evento) => {
                  if (evento.key === 'Enter') {
                    evento.preventDefault();
                    onFila(fila);
                  }
                }
              : null,
          },
          columnas.map((columna) => {
            const contenido = columna.celda
              ? columna.celda(fila)
              : String(valorDe(fila, columna) ?? '');
            return el(
              'td',
              { class: columna.alineacion === 'derecha' ? 'derecha' : null },
              [contenido instanceof Node ? contenido : document.createTextNode(contenido)]
            );
          })
        )
      )
    : [
        el('tr', {}, [
          el('td', {
            colspan: String(columnas.length),
            class: 'tabla-vacia',
            text: 'No hay filas con los filtros seleccionados.',
          }),
        ]),
      ];

  const pie = el('div', { class: 'tabla-pie' }, [
    el('span', {
      class: 'tabla-conteo',
      role: 'status',
      text: `${ordenadas.length.toLocaleString('es-MX')} fila(s) · página ${actual} de ${paginas}`,
    }),
    el('div', { class: 'tabla-paginas' }, [
      el('button', {
        type: 'button',
        class: 'boton-suave',
        text: 'Anterior',
        disabled: actual <= 1 ? 'disabled' : null,
        onclick: () => onPagina(actual - 1),
      }),
      el('button', {
        type: 'button',
        class: 'boton-suave',
        text: 'Siguiente',
        disabled: actual >= paginas ? 'disabled' : null,
        onclick: () => onPagina(actual + 1),
      }),
      nombreCsv
        ? el('button', {
            type: 'button',
            class: 'boton-primario',
            text: 'Exportar CSV',
            onclick: () =>
              descargarCsv(
                nombreCsv,
                columnas.map((columna) => columna.etiqueta),
                ordenadas.map((fila) =>
                  columnas.map((columna) =>
                    columna.exportar ? columna.exportar(fila) : valorDe(fila, columna)
                  )
                )
              ),
          })
        : null,
    ]),
  ]);

  return el('div', { class: 'tabla-bloque' }, [
    descripcion ? el('p', { class: 'tabla-descripcion', text: descripcion }) : null,
    el('div', { class: 'tabla-contenedor' }, [
      el('table', { class: 'tabla' }, [
        el('thead', {}, [encabezado]),
        el('tbody', {}, cuerpo),
      ]),
    ]),
    pie,
  ]);
}

/** Reemplaza el contenido de un contenedor por una tabla nueva. */
export function montarTabla(contenedor, opciones) {
  limpiar(contenedor).append(tabla(opciones));
}
