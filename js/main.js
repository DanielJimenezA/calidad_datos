/**
 * Arranque del tablero.
 *
 * Secuencia: cargar metadatos y cubo, preparar el estado desde la URL, montar
 * filtros y pestañas, y calcular una sola vez por ciclo los agregados que
 * comparten las vistas. Cada vista recibe datos ya resueltos y no vuelve a
 * recorrer el cubo para lo mismo.
 */

import { Cubo } from './core/cubo.js';
import { calcularScore, priorizar, reglasSanas } from './core/calidad.js';
import { el, etiquetaFecha, etiquetaPeriodo, fmt, limpiar } from './core/formato.js';
import { estado } from './core/estado.js';
import { modoActual } from './core/tema.js';
import { icono } from './ui/iconos.js';
import { redibujarTodas } from './charts/graficos.js';
import { Filtros } from './ui/filtros.js';
import { Pestanas } from './ui/pestanas.js';

const RUTAS = {
  meta: 'data/meta.json',
  semanal: 'data/cubo_semanal.json',
  mensual: 'data/cubo_mensual.json',
};

const aplicacion = {
  cubo: null,
  crudos: {},
  meta: null,
  filtros: null,
  pestanas: null,
  ayudaAbierta: null,
};

function mostrarEstado(mensaje, { error = false } = {}) {
  const nodo = document.getElementById('cargando');
  if (!nodo) return;
  nodo.hidden = false;
  nodo.className = error ? 'cargando error' : 'cargando';
  limpiar(nodo).append(
    error
      ? el('div', {}, [
          el('strong', { text: 'No fue posible cargar el tablero' }),
          el('p', { text: mensaje }),
          el('p', {
            class: 'nota',
            text:
              'Si abrió index.html con doble clic, el navegador bloquea la ' +
              'lectura de archivos locales. Sirva la carpeta con ' +
              '"python -m http.server 8000" y abra http://127.0.0.1:8000.',
          }),
        ])
      : el('span', { text: mensaje })
  );
}

function ocultarEstado() {
  const nodo = document.getElementById('cargando');
  if (nodo) nodo.hidden = true;
}

/** Agregados compartidos por las vistas, calculados una vez por ciclo. */
function construirDatos() {
  const { cubo, meta } = aplicacion;
  const valores = estado.get();
  const filtro = estado.filtro();
  const grupos = cubo.seleccionarGrupos(filtro);

  let reglasActivas = null;
  if (valores.regla) {
    reglasActivas = cubo.reglaPorId(valores.regla, valores.modulo || null);
  } else if (valores.dimension) {
    reglasActivas = cubo.reglasDeDimension(valores.dimension);
  }

  const porRegla = cubo.agregarPorRegla(grupos);
  const sanas = reglasSanas(cubo);
  const porReglaSanas = new Map();
  porRegla.forEach((conteo, indice) => {
    if (sanas.has(indice)) porReglaSanas.set(indice, conteo);
  });

  const totales = cubo.totales(grupos, { reglas: reglasActivas || sanas });
  const score = calcularScore(porReglaSanas, meta);
  const prioridades = priorizar(
    reglasActivas
      ? new Map([...porRegla].filter(([indice]) => reglasActivas.has(indice)))
      : porReglaSanas,
    cubo,
    { limite: 10 }
  );

  const hayReglasExcluidas = meta.reglas.some(
    (regla) => regla.salud === 'sospechosa' || regla.salud === 'sin_evaluar'
  );

  return {
    cubo,
    meta,
    estado,
    hayReglasExcluidas,
    filtro,
    grupos,
    reglasActivas,
    reglasSanas: sanas,
    porRegla,
    porReglaSanas,
    totales,
    score,
    prioridades,
    irA: (vista) => estado.asignar({ vista }),
    onFiltro: (cambios) => {
      const { vista, ...resto } = cambios;
      estado.asignar(vista ? { ...resto, vista } : resto);
    },
    repintarVista: () => aplicacion.pestanas.repintar(construirDatos()),
  };
}

function actualizarResumenFiltros() {
  const nodo = document.getElementById('resumen-filtros');
  if (!nodo) return;
  const valores = estado.get();
  const partes = [
    valores.modulo || 'Todos los módulos',
    valores.entidad
      ? aplicacion.meta.entidades.find((e) => e.codigo === valores.entidad)?.nombre
      : 'Todas las entidades',
    valores.unidades.size
      ? `${valores.unidades.size} unidad(es)`
      : 'Todas las unidades',
    `${etiquetaPeriodo(valores.desde)} a ${etiquetaPeriodo(valores.hasta)}`,
  ];
  if (valores.regla) partes.push(`Regla ${valores.regla}`);
  if (valores.dimension) {
    partes.push(
      aplicacion.meta.modelo_calidad.dimensiones.find((d) => d.id === valores.dimension)
        .nombre
    );
  }
  limpiar(nodo).append(
    el('span', { class: 'sr-solo', text: 'Alcance actual: ' }),
    el('span', { text: partes.join(' · ') })
  );
}

async function ciclo() {
  const datos = construirDatos();
  actualizarResumenFiltros();
  await aplicacion.pestanas.activar(estado.get().vista, datos);
}

/** Cambia la granularidad temporal recargando el cubo correspondiente. */
async function cambiarGranularidad(granularidad) {
  if (!aplicacion.crudos[granularidad]) {
    mostrarEstado('Cargando la serie mensual…');
    aplicacion.crudos[granularidad] = await Cubo.leerJson(RUTAS[granularidad]);
    ocultarEstado();
  }
  aplicacion.cubo = new Cubo(
    aplicacion.meta,
    aplicacion.crudos[granularidad],
    granularidad
  );
  const utiles = aplicacion.cubo.periodos;
  const posteriores = new Set(
    (aplicacion.meta.periodos.posteriores_al_corte || {})[granularidad] || []
  );
  const validos = utiles.filter((periodo) => !posteriores.has(periodo));
  const referencia = validos.length ? validos : utiles;
  estado.asignar({
    granularidad,
    desde: referencia[Math.max(0, referencia.length - 12)],
    hasta: referencia[referencia.length - 1],
  });
  aplicacion.filtros.cubo = aplicacion.cubo;
  aplicacion.filtros.sincronizar();
}

/** Panel de ayuda contextual: se abre al pasar el mouse o con el teclado. */
function montarAyuda() {
  const panel = document.getElementById('ayuda-flotante');
  if (!panel) return;

  const cerrar = () => {
    panel.hidden = true;
    if (aplicacion.ayudaAbierta) {
      aplicacion.ayudaAbierta.setAttribute('aria-expanded', 'false');
      aplicacion.ayudaAbierta = null;
    }
  };

  const abrir = (boton) => {
    if (aplicacion.ayudaAbierta && aplicacion.ayudaAbierta !== boton) {
      aplicacion.ayudaAbierta.setAttribute('aria-expanded', 'false');
    }
    aplicacion.ayudaAbierta = boton;
    boton.setAttribute('aria-expanded', 'true');
    panel.textContent = boton.dataset.ayuda || '';
    panel.hidden = false;
    const caja = boton.getBoundingClientRect();
    const ancho = panel.offsetWidth;
    const alto = panel.offsetHeight;
    const margen = 12;
    let x = caja.right + 16;
    if (x + ancho + margen > window.innerWidth) x = caja.left - 16 - ancho;
    if (x < margen) x = margen;
    let y = caja.top;
    if (y + alto + margen > window.innerHeight) y = window.innerHeight - alto - margen;
    panel.style.left = `${x}px`;
    panel.style.top = `${Math.max(margen, y)}px`;
  };

  document.addEventListener('mouseover', (evento) => {
    const boton = evento.target.closest('.ayuda');
    if (boton && window.matchMedia('(hover: hover)').matches) abrir(boton);
  });
  document.addEventListener('focusin', (evento) => {
    const boton = evento.target.closest('.ayuda');
    if (boton) abrir(boton);
  });
  document.addEventListener('click', (evento) => {
    const boton = evento.target.closest('.ayuda');
    if (!boton) {
      cerrar();
      return;
    }
    evento.stopPropagation();
    if (aplicacion.ayudaAbierta === boton && !panel.hidden) cerrar();
    else abrir(boton);
  });
  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape') cerrar();
  });
  window.addEventListener('scroll', cerrar, true);
}

/** Conmutador de tema con persistencia por navegador. */
function montarTema() {
  const boton = document.getElementById('conmutador-tema');
  if (!boton) return;
  let guardado = null;
  try {
    guardado = window.localStorage.getItem('eds-tema');
  } catch (error) {
    guardado = null;
  }
  if (guardado === 'claro' || guardado === 'oscuro') {
    document.documentElement.dataset.tema = guardado;
  }
  const etiquetar = () => {
    const modo = modoActual();
    boton.setAttribute(
      'aria-label',
      modo === 'oscuro' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'
    );
    boton.textContent = modo === 'oscuro' ? '☀' : '☾';
  };
  etiquetar();
  boton.addEventListener('click', () => {
    const siguiente = modoActual() === 'oscuro' ? 'claro' : 'oscuro';
    document.documentElement.dataset.tema = siguiente;
    try {
      window.localStorage.setItem('eds-tema', siguiente);
    } catch (error) {
      // Sin almacenamiento disponible el tema dura la sesión.
    }
    etiquetar();
    redibujarTodas();
    ciclo();
  });
  window
    .matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', () => {
      if (!document.documentElement.dataset.tema) {
        etiquetar();
        ciclo();
      }
    });
}

function pintarEncabezado() {
  const meta = aplicacion.meta;
  const marcoIcono = document.getElementById('icono-corte');
  if (marcoIcono) marcoIcono.innerHTML = icono('calendario', { tamano: 20 });
  const actualizado = document.getElementById('actualizado');
  if (actualizado) actualizado.textContent = etiquetaFecha(meta.generado);
  const corte = document.getElementById('corte');
  if (corte) corte.textContent = meta.periodos.corte || '—';
  const origen = document.getElementById('origen-datos');
  if (origen) {
    origen.textContent =
      meta.fuente.origen === 'migracion_v8.4'
        ? 'Datos migrados del corte v8.4'
        : 'Procesamiento v9';
    origen.title = meta.fuente.nota || '';
  }
  const cobertura = document.getElementById('cobertura');
  if (cobertura) {
    const totales = Object.values(meta.cobertura.registros_totales || {}).reduce(
      (suma, valor) => suma + valor,
      0
    );
    cobertura.textContent = `${fmt(totales)} registros evaluados · ${
      meta.reglas.length
    } reglas · ${meta.unidades.length} unidades`;
  }
}

async function iniciar() {
  try {
    mostrarEstado('Cargando catálogo y cubo de calidad…');
    const [meta, semanal] = await Promise.all([
      Cubo.leerJson(RUTAS.meta),
      Cubo.leerJson(RUTAS.semanal),
    ]);
    aplicacion.meta = meta;
    aplicacion.crudos.semanal = semanal;
    aplicacion.cubo = new Cubo(meta, semanal, 'semanal');

    const posteriores = new Set(
      (meta.periodos.posteriores_al_corte || {}).semanal || []
    );
    const utiles = aplicacion.cubo.periodos.filter(
      (periodo) => !posteriores.has(periodo)
    );
    const referencia = utiles.length ? utiles : aplicacion.cubo.periodos;
    estado.asignar(
      {
        desde: referencia[Math.max(0, referencia.length - 12)],
        hasta: referencia[referencia.length - 1],
      },
      { silencioso: true }
    );
    estado.desdeUrl({
      vista: ['resumen', 'modulos', 'reglas', 'unidades', 'operativa'],
      granularidad: ['semanal', 'mensual'],
      modulo: meta.modulos,
      entidad: meta.entidades.map((entidad) => entidad.codigo),
      dimension: meta.modelo_calidad.dimensiones.map((dimension) => dimension.id),
      regla: meta.reglas.map((regla) => regla.id),
      desde: aplicacion.cubo.periodos,
      hasta: aplicacion.cubo.periodos,
      unidades: meta.unidades.map((unidad) => unidad.clues),
    });

    pintarEncabezado();
    montarTema();
    montarAyuda();

    aplicacion.filtros = new Filtros(
      document.getElementById('filtros'),
      aplicacion.cubo,
      estado,
      { onGranularidad: cambiarGranularidad }
    );
    aplicacion.pestanas = new Pestanas(
      document.getElementById('navegacion'),
      document.getElementById('vista-actual'),
      { onCambio: (vista) => estado.asignar({ vista }) }
    );

    estado.suscribir(() => {
      ciclo();
    });

    document.getElementById('aplicacion').hidden = false;
    ocultarEstado();
    await ciclo();
  } catch (error) {
    mostrarEstado(error.message, { error: true });
    // eslint-disable-next-line no-console
    console.error(error);
  }
}

iniciar();
