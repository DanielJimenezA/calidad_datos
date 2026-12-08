/**
 * Navegación por pestañas con carga diferida de cada vista.
 *
 * Cada vista es un módulo propio que se importa la primera vez que se abre
 * (`import()` dinámico), así que la primera pintura sólo paga el costo del
 * resumen ejecutivo. El tablero anterior era un único archivo que construía
 * las seis gráficas y las dos tablas en cada cambio de filtro.
 */

import { el, limpiar } from '../core/formato.js';

export const VISTAS = [
  {
    id: 'resumen',
    etiqueta: 'Resumen ejecutivo',
    descripcion: 'Score global, dimensiones y prioridades',
    cargar: () => import('../views/resumen.js'),
  },
  {
    id: 'modulos',
    etiqueta: 'Módulos',
    descripcion: 'Comparación y evolución por módulo',
    cargar: () => import('../views/modulos.js'),
  },
  {
    id: 'reglas',
    etiqueta: 'Reglas',
    descripcion: 'Pareto, matriz de impacto y catálogo',
    cargar: () => import('../views/reglas.js'),
  },
  {
    id: 'unidades',
    etiqueta: 'Unidades',
    descripcion: 'Desempeño por entidad y establecimiento',
    cargar: () => import('../views/unidades.js'),
  },
  {
    id: 'operativa',
    etiqueta: 'Vista operativa',
    descripcion: 'Detalle filtrable y exportación',
    cargar: () => import('../views/operativa.js'),
  },
];

export class Pestanas {
  constructor(contenedorNav, contenedorVista, contexto) {
    this.nav = contenedorNav;
    this.panel = contenedorVista;
    this.contexto = contexto;
    this.modulos = new Map();
    this.actual = null;
    this.botones = new Map();
    this.construir();
  }

  construir() {
    limpiar(this.nav);
    const lista = el('div', { class: 'pestanas', role: 'tablist', 'aria-label': 'Vistas del tablero' });
    VISTAS.forEach((vista) => {
      const boton = el('button', {
        type: 'button',
        role: 'tab',
        id: `pestana-${vista.id}`,
        class: 'pestana',
        'aria-selected': 'false',
        'aria-controls': 'vista-actual',
        tabindex: '-1',
        title: vista.descripcion,
        text: vista.etiqueta,
        onclick: () => this.contexto.onCambio(vista.id),
      });
      this.botones.set(vista.id, boton);
      lista.append(boton);
    });
    lista.addEventListener('keydown', (evento) => this.navegarTeclado(evento));
    this.nav.append(lista);
  }

  navegarTeclado(evento) {
    const orden = VISTAS.map((vista) => vista.id);
    const posicion = orden.indexOf(this.actual);
    let destino = null;
    if (evento.key === 'ArrowRight') destino = orden[(posicion + 1) % orden.length];
    if (evento.key === 'ArrowLeft') {
      destino = orden[(posicion - 1 + orden.length) % orden.length];
    }
    if (evento.key === 'Home') [destino] = orden;
    if (evento.key === 'End') destino = orden[orden.length - 1];
    if (!destino) return;
    evento.preventDefault();
    this.contexto.onCambio(destino);
    this.botones.get(destino).focus();
  }

  /** Activa una vista, cargando su módulo si hace falta. */
  async activar(id, datos) {
    const vista = VISTAS.find((v) => v.id === id) || VISTAS[0];
    this.botones.forEach((boton, clave) => {
      const activa = clave === vista.id;
      boton.setAttribute('aria-selected', String(activa));
      boton.tabIndex = activa ? 0 : -1;
      boton.classList.toggle('activa', activa);
    });
    this.actual = vista.id;

    if (!this.modulos.has(vista.id)) {
      this.panel.setAttribute('aria-busy', 'true');
      const modulo = await vista.cargar();
      this.modulos.set(vista.id, modulo);
      this.panel.removeAttribute('aria-busy');
    }
    const modulo = this.modulos.get(vista.id);
    limpiar(this.panel);
    this.panel.setAttribute('aria-labelledby', `pestana-${vista.id}`);
    modulo.render(this.panel, datos);
  }

  /** Vuelve a pintar la vista vigente. */
  repintar(datos) {
    if (!this.actual) return Promise.resolve();
    return this.activar(this.actual, datos);
  }
}
