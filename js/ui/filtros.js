/**
 * Barra de filtros global, en una sola fila sobre las vistas.
 *
 * Diferencias con el tablero anterior:
 *  - Los periodos salen de los datos, no de un año escrito en el código. Antes
 *    `weeks()` generaba las 53 semanas de 2026 y devolvía una lista vacía para
 *    cualquier otro año, y `months()` filtraba con /^2026-/, así que los doce
 *    meses de 2025 que sí existen en los datos no se podían consultar.
 *  - Los periodos posteriores a la fecha de corte se marcan y quedan fuera del
 *    rango inicial, en lugar de aparecer como caídas de calidad.
 *  - El filtro por dimensión de calidad es nuevo.
 */

import { el, etiquetaPeriodo, limpiar, norm } from '../core/formato.js';
import { icono } from './iconos.js';

/** Opciones de un select, con grupo opcional. */
function opciones(select, valores, { todos, seleccionado } = {}) {
  limpiar(select);
  if (todos) select.append(el('option', { value: '', text: todos }));
  valores.forEach(({ valor, etiqueta, deshabilitado }) => {
    select.append(
      el('option', {
        value: valor,
        text: etiqueta,
        disabled: deshabilitado ? 'disabled' : null,
      })
    );
  });
  if (seleccionado !== undefined) select.value = seleccionado;
}

export class Filtros {
  /**
   * @param {HTMLElement} contenedor
   * @param {import('../core/cubo.js').Cubo} cubo
   * @param {import('../core/estado.js').Estado} estado
   * @param {{onGranularidad:Function}} enlaces
   */
  constructor(contenedor, cubo, estado, enlaces = {}) {
    this.contenedor = contenedor;
    this.cubo = cubo;
    this.estado = estado;
    this.enlaces = enlaces;
    this.construir();
    this.montarControles();
  }

  /**
   * Botones de fijar y ocultar.
   *
   * La preferencia se guarda por navegador, no en la URL: fijar u ocultar es
   * una decisión de visualización, no del alcance del dato, y un enlace
   * compartido no debería imponerle al otro cómo ve su pantalla.
   */
  montarControles() {
    this.seccion = this.contenedor.closest('.barra-filtros');
    this.botonFijar = document.getElementById('boton-fijar-filtros');
    this.botonOcultar = document.getElementById('boton-ocultar-filtros');
    if (!this.seccion || !this.botonFijar || !this.botonOcultar) return;

    const guardada = this.leerPreferencia();
    // Sin preferencia guardada, en pantallas chicas arranca suelta: una barra
    // fija ahí se come la mitad del alto útil.
    const fijadaInicial =
      guardada.fijada ?? !window.matchMedia('(max-width: 860px)').matches;
    this.fijar(fijadaInicial, { guardar: false });
    this.ocultar(guardada.oculta ?? false, { guardar: false });

    this.botonFijar.addEventListener('click', () =>
      this.fijar(!this.seccion.classList.contains('fijada'))
    );
    this.botonOcultar.addEventListener('click', () =>
      this.ocultar(!this.seccion.classList.contains('oculta'))
    );

    // Atajo: F alterna la visibilidad, salvo mientras se escribe.
    document.addEventListener('keydown', (evento) => {
      if (evento.key !== 'f' && evento.key !== 'F') return;
      if (evento.ctrlKey || evento.metaKey || evento.altKey) return;
      const activo = document.activeElement;
      if (activo && activo.closest('input, select, textarea, [contenteditable]')) {
        return;
      }
      evento.preventDefault();
      this.ocultar(!this.seccion.classList.contains('oculta'));
    });
  }

  /** Fija o suelta la barra al desplazarse. */
  fijar(valor, { guardar = true } = {}) {
    this.seccion.classList.toggle('fijada', valor);
    this.botonFijar.setAttribute('aria-pressed', String(valor));
    this.botonFijar.title = valor
      ? 'La barra acompaña el desplazamiento'
      : 'La barra se queda arriba de la página';
    this.botonFijar.innerHTML =
      `${icono('fijar', { tamano: 16 })}<span>${valor ? 'Fijada' : 'Fijar'}</span>`;
    if (guardar) this.guardarPreferencia({ fijada: valor });
  }

  /** Oculta o muestra los controles, conservando el resumen del alcance. */
  ocultar(valor, { guardar = true } = {}) {
    // Un desplegable abierto quedaría flotando sobre el tablero.
    if (valor) this.cerrarUnidades();
    this.seccion.classList.toggle('oculta', valor);
    this.botonOcultar.setAttribute('aria-expanded', String(!valor));
    this.botonOcultar.title = valor
      ? 'Mostrar los filtros (tecla F)'
      : 'Ocultar los filtros (tecla F)';
    this.botonOcultar.innerHTML =
      `${icono(valor ? 'mostrar' : 'ocultar', { tamano: 16 })}` +
      `<span>${valor ? 'Mostrar' : 'Ocultar'}</span>`;
    if (guardar) this.guardarPreferencia({ oculta: valor });
  }

  leerPreferencia() {
    try {
      return JSON.parse(window.localStorage.getItem('eds-filtros') || '{}');
    } catch (error) {
      // Almacenamiento bloqueado o lleno: la preferencia dura la sesión.
      return {};
    }
  }

  guardarPreferencia(cambios) {
    try {
      const actual = this.leerPreferencia();
      window.localStorage.setItem(
        'eds-filtros',
        JSON.stringify({ ...actual, ...cambios })
      );
    } catch (error) {
      // Sin almacenamiento disponible no hay nada que hacer y nada que romper.
    }
  }

  construir() {
    const { cubo, estado } = this;
    const valores = estado.get();
    const meta = cubo.meta;

    this.selModulo = el('select', { id: 'f-modulo' });
    this.selEntidad = el('select', { id: 'f-entidad' });
    this.selDimension = el('select', { id: 'f-dimension' });
    this.selRegla = el('select', { id: 'f-regla' });
    this.selGranularidad = el('select', { id: 'f-granularidad' });
    this.selDesde = el('select', { id: 'f-desde' });
    this.selHasta = el('select', { id: 'f-hasta' });

    opciones(
      this.selModulo,
      meta.modulos.map((modulo) => ({ valor: modulo, etiqueta: modulo })),
      { todos: 'Todos los módulos', seleccionado: valores.modulo }
    );
    opciones(
      this.selEntidad,
      [...meta.entidades]
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
        .map((entidad) => ({ valor: entidad.codigo, etiqueta: entidad.nombre })),
      { todos: 'Todas las entidades', seleccionado: valores.entidad }
    );
    opciones(
      this.selDimension,
      meta.modelo_calidad.dimensiones.map((dimension) => ({
        valor: dimension.id,
        etiqueta: dimension.nombre,
      })),
      { todos: 'Todas las dimensiones', seleccionado: valores.dimension }
    );
    opciones(
      this.selGranularidad,
      [
        { valor: 'semanal', etiqueta: 'Semanal' },
        { valor: 'mensual', etiqueta: 'Mensual' },
      ],
      { seleccionado: valores.granularidad }
    );

    this.unidadesBoton = el('button', {
      type: 'button',
      class: 'selector-unidades',
      'aria-expanded': 'false',
      'aria-controls': 'panel-unidades',
    });
    this.unidadesPanel = el('div', {
      id: 'panel-unidades',
      class: 'panel-unidades',
      hidden: 'hidden',
    });
    this.unidadesBusqueda = el('input', {
      type: 'search',
      id: 'f-unidad-busqueda',
      placeholder: 'CLUES o nombre de unidad',
      autocomplete: 'off',
    });
    this.unidadesLista = el('div', {
      class: 'lista-unidades',
      role: 'group',
      'aria-label': 'Unidades médicas disponibles',
    });
    this.unidadesConteo = el('small', { class: 'unidades-conteo' });

    this.unidadesPanel.append(
      el('label', { for: 'f-unidad-busqueda', text: 'Buscar unidad' }),
      this.unidadesBusqueda,
      el('div', { class: 'unidades-acciones' }, [
        el('button', {
          type: 'button',
          class: 'boton-suave',
          text: 'Seleccionar visibles',
          onclick: () => this.seleccionarVisibles(),
        }),
        el('button', {
          type: 'button',
          class: 'boton-suave',
          text: 'Quitar selección',
          onclick: () => this.limpiarUnidades(),
        }),
      ]),
      this.unidadesLista,
      this.unidadesConteo
    );

    const campo = (etiqueta, control, nombreIcono) =>
      el('div', { class: 'campo' }, [
        el('label', { for: control.id, html: `${icono(nombreIcono)}<span>${etiqueta}</span>` }),
        control,
      ]);

    limpiar(this.contenedor).append(
      el('div', { class: 'filtros-fila' }, [
        campo('Módulo', this.selModulo, 'modulo'),
        campo('Entidad', this.selEntidad, 'entidad'),
        campo('Regla', this.selRegla, 'regla'),
        el('div', { class: 'campo campo-unidades' }, [
          el('span', {
            class: 'campo-etiqueta',
            id: 'etiqueta-unidades',
            html: `${icono('unidad')}<span>CLUES / nombre de unidad</span>`,
          }),
          this.unidadesBoton,
          this.unidadesPanel,
        ]),
        campo('Dimensión de calidad', this.selDimension, 'porcentaje'),
        campo('Vista temporal', this.selGranularidad, 'vista'),
      ]),
      el('div', { class: 'filtros-fila filtros-periodo' }, [
        campo('Periodo inicial', this.selDesde, 'calendario'),
        campo('Periodo final', this.selHasta, 'calendario'),
        el('div', { class: 'filtros-acciones' }, [
          el('button', {
            type: 'button',
            class: 'boton-suave boton-rosa',
            html: `${icono('extremos', { tamano: 18 })}<span>Últimos 12 periodos</span>`,
            onclick: () => this.ultimosPeriodos(12),
          }),
          el('button', {
            type: 'button',
            class: 'boton-suave boton-ambar',
            html: `${icono('restablecer', { tamano: 18 })}<span>Todo el histórico</span>`,
            onclick: () => this.todoElHistorico(),
          }),
          el('button', {
            type: 'button',
            class: 'boton-primario',
            html: `${icono('restablecer', { tamano: 18 })}<span>Restablecer filtros</span>`,
            onclick: () => {
              this.estado.restablecer(this.periodosUtiles());
              this.sincronizar();
            },
          }),
        ]),
      ])
    );

    this.selModulo.addEventListener('change', (evento) => {
      this.estado.asignar({
        modulo: evento.target.value,
        regla: '',
      });
      this.refrescarReglas();
      this.refrescarUnidades();
    });
    this.selEntidad.addEventListener('change', (evento) => {
      this.estado.asignar({ entidad: evento.target.value });
      this.refrescarUnidades();
    });
    this.selDimension.addEventListener('change', (evento) => {
      this.estado.asignar({ dimension: evento.target.value, regla: '' });
      this.refrescarReglas();
    });
    this.selRegla.addEventListener('change', (evento) => {
      this.estado.asignar({ regla: evento.target.value });
    });
    this.selGranularidad.addEventListener('change', (evento) => {
      if (this.enlaces.onGranularidad) this.enlaces.onGranularidad(evento.target.value);
    });
    this.selDesde.addEventListener('change', (evento) => {
      this.estado.asignar({ desde: evento.target.value });
      this.sincronizarRango();
    });
    this.selHasta.addEventListener('change', (evento) => {
      this.estado.asignar({ hasta: evento.target.value });
      this.sincronizarRango();
    });
    this.unidadesBoton.addEventListener('click', () => {
      const abierto = this.unidadesPanel.hidden;
      this.unidadesPanel.hidden = !abierto;
      this.unidadesBoton.setAttribute('aria-expanded', String(abierto));
      if (abierto) this.unidadesBusqueda.focus();
    });
    this.unidadesBusqueda.addEventListener('input', () => this.refrescarUnidades());
    document.addEventListener('click', (evento) => {
      if (!evento.target.closest('.campo-unidades')) this.cerrarUnidades();
    });
    document.addEventListener('keydown', (evento) => {
      if (evento.key === 'Escape') this.cerrarUnidades();
    });

    this.refrescarPeriodos();
    this.refrescarReglas();
    this.refrescarUnidades();
  }

  /** Periodos que no son posteriores al corte declarado. */
  periodosUtiles() {
    const meta = this.cubo.meta;
    const posteriores = new Set(
      (meta.periodos.posteriores_al_corte || {})[this.cubo.granularidad] || []
    );
    const utiles = this.cubo.periodos.filter((periodo) => !posteriores.has(periodo));
    return utiles.length ? utiles : this.cubo.periodos;
  }

  refrescarPeriodos() {
    const posteriores = new Set(
      (this.cubo.meta.periodos.posteriores_al_corte || {})[this.cubo.granularidad] || []
    );
    const lista = this.cubo.periodos.map((periodo) => ({
      valor: periodo,
      etiqueta: posteriores.has(periodo)
        ? `${etiquetaPeriodo(periodo)} · posterior al corte`
        : etiquetaPeriodo(periodo),
    }));
    const valores = this.estado.get();
    opciones(this.selDesde, lista, { seleccionado: valores.desde });
    opciones(this.selHasta, lista, { seleccionado: valores.hasta });
  }

  sincronizarRango() {
    const valores = this.estado.get();
    if (valores.desde && valores.hasta && valores.desde > valores.hasta) {
      this.estado.asignar({ desde: valores.hasta, hasta: valores.desde });
      this.selDesde.value = this.estado.get().desde;
      this.selHasta.value = this.estado.get().hasta;
    }
  }

  ultimosPeriodos(cantidad) {
    const utiles = this.periodosUtiles();
    const desde = utiles[Math.max(0, utiles.length - cantidad)];
    const hasta = utiles[utiles.length - 1];
    this.estado.asignar({ desde, hasta });
    this.selDesde.value = desde;
    this.selHasta.value = hasta;
  }

  todoElHistorico() {
    const todos = this.cubo.periodos;
    this.estado.asignar({ desde: todos[0], hasta: todos[todos.length - 1] });
    this.selDesde.value = todos[0];
    this.selHasta.value = todos[todos.length - 1];
  }

  /** Reglas disponibles según módulo y dimensión, con su estado de salud. */
  refrescarReglas() {
    const valores = this.estado.get();
    const lista = [];
    this.cubo.reglasCubiertas.forEach((indice) => {
      const regla = this.cubo.reglas[indice];
      const modulo = this.cubo.modulos[regla.modulo];
      if (valores.modulo && modulo !== valores.modulo) return;
      if (valores.dimension && regla.dimension !== valores.dimension) return;
      lista.push({
        valor: regla.id,
        etiqueta: `${regla.id} · ${regla.variable}${
          regla.salud === 'ok' ? '' : ` (${regla.salud})`
        }`,
      });
    });
    lista.sort((a, b) => a.valor.localeCompare(b.valor, 'es'));
    const vigente = lista.some((opcion) => opcion.valor === valores.regla)
      ? valores.regla
      : '';
    if (vigente !== valores.regla) this.estado.asignar({ regla: '' });
    opciones(this.selRegla, lista, {
      todos: 'Todas las reglas',
      seleccionado: vigente,
    });
  }

  /** Unidades que existen en el universo filtrado por módulo y entidad. */
  unidadesDisponibles() {
    const valores = this.estado.get();
    const grupos = this.cubo.seleccionarGrupos({
      modulo: valores.modulo,
      entidad: valores.entidad,
    });
    const indices = new Set();
    for (let i = 0; i < grupos.length; i += 1) indices.add(this.cubo.U[grupos[i]]);
    return [...indices]
      .map((indice) => this.cubo.unidades[indice])
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  refrescarUnidades() {
    const valores = this.estado.get();
    const consulta = norm(this.unidadesBusqueda.value);
    const disponibles = this.unidadesDisponibles();
    const visibles = disponibles.filter((unidad) =>
      norm(`${unidad.clues} ${unidad.nombre}`).includes(consulta)
    );
    const recorte = visibles.slice(0, 300);

    limpiar(this.unidadesLista);
    if (!recorte.length) {
      this.unidadesLista.append(
        el('p', { class: 'vacio-breve', text: 'Ninguna unidad coincide.' })
      );
    }
    recorte.forEach((unidad) => {
      const casilla = el('input', {
        type: 'checkbox',
        checked: valores.unidades.has(unidad.clues) ? 'checked' : null,
      });
      casilla.addEventListener('change', () => {
        const siguiente = new Set(this.estado.get().unidades);
        if (casilla.checked) siguiente.add(unidad.clues);
        else siguiente.delete(unidad.clues);
        this.estado.asignar({ unidades: siguiente });
        this.actualizarBotonUnidades();
      });
      this.unidadesLista.append(
        el('label', { class: 'unidad-opcion' }, [
          casilla,
          el('span', {}, [
            el('strong', { text: unidad.clues }),
            el('span', { text: ` ${unidad.nombre}` }),
            unidad.en_catalogo
              ? null
              : el('span', { class: 'chip chip-advertencia', text: 'fuera de catálogo' }),
          ]),
        ])
      );
    });

    this.unidadesConteo.textContent = `${visibles.length.toLocaleString(
      'es-MX'
    )} coincidencia(s) de ${disponibles.length.toLocaleString('es-MX')} unidades${
      visibles.length > recorte.length ? ` · se listan las primeras ${recorte.length}` : ''
    }`;
    this.actualizarBotonUnidades();
  }

  actualizarBotonUnidades() {
    const total = this.estado.get().unidades.size;
    this.unidadesBoton.textContent = total
      ? `${total} unidad(es) seleccionada(s)`
      : 'Todas las unidades';
    this.unidadesBoton.append(el('span', { 'aria-hidden': 'true', text: ' ▾' }));
  }

  seleccionarVisibles() {
    const consulta = norm(this.unidadesBusqueda.value);
    const siguiente = new Set(this.estado.get().unidades);
    this.unidadesDisponibles()
      .filter((unidad) => norm(`${unidad.clues} ${unidad.nombre}`).includes(consulta))
      .forEach((unidad) => siguiente.add(unidad.clues));
    this.estado.asignar({ unidades: siguiente });
    this.refrescarUnidades();
  }

  limpiarUnidades() {
    this.estado.asignar({ unidades: new Set() });
    this.unidadesBusqueda.value = '';
    this.refrescarUnidades();
  }

  cerrarUnidades() {
    if (this.unidadesPanel.hidden) return;
    this.unidadesPanel.hidden = true;
    this.unidadesBoton.setAttribute('aria-expanded', 'false');
  }

  /** Vuelve a pintar los controles desde el estado, tras un cambio externo. */
  sincronizar() {
    const valores = this.estado.get();
    this.selModulo.value = valores.modulo;
    this.selEntidad.value = valores.entidad;
    this.selDimension.value = valores.dimension;
    this.selGranularidad.value = valores.granularidad;
    this.refrescarPeriodos();
    this.selDesde.value = valores.desde;
    this.selHasta.value = valores.hasta;
    this.refrescarReglas();
    this.refrescarUnidades();
  }
}
