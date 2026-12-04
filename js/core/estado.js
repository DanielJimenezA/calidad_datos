/**
 * Estado de la aplicación: una sola fuente de verdad, suscripción y enlace
 * con la URL.
 *
 * El tablero anterior guardaba el estado en un objeto global mutado desde
 * veinte manejadores, y cada uno llamaba a `render()` completo: un cambio de
 * filtro redibujaba las seis gráficas y las dos tablas. Aquí el estado se
 * actualiza por un único camino, se anuncia a quien se haya suscrito y se
 * refleja en el fragmento de la URL, de modo que una vista filtrada se puede
 * compartir por correo y se recupera al recargar.
 */

const ESTADO_INICIAL = {
  vista: 'resumen',
  granularidad: 'semanal',
  modulo: '',
  entidad: '',
  unidades: new Set(),
  regla: '',
  dimension: '',
  desde: '',
  hasta: '',
  busqueda: '',
  ordenUnidades: { clave: 'afectados', direccion: -1 },
  ordenReglas: { clave: 'noCumple', direccion: -1 },
  ordenOperativa: { clave: 'noCumple', direccion: -1 },
  pagina: 1,
};

const CLAVES_URL = [
  'vista',
  'granularidad',
  'modulo',
  'entidad',
  'regla',
  'dimension',
  'desde',
  'hasta',
];

export class Estado {
  constructor() {
    this.valores = { ...ESTADO_INICIAL, unidades: new Set() };
    this.suscriptores = new Set();
    this.inicialAplicado = false;
  }

  get() {
    return this.valores;
  }

  /** Filtro listo para pasar al cubo. */
  filtro() {
    const { modulo, entidad, unidades, desde, hasta } = this.valores;
    return { modulo, entidad, unidades, desde, hasta };
  }

  suscribir(fn) {
    this.suscriptores.add(fn);
    return () => this.suscriptores.delete(fn);
  }

  /**
   * Actualiza el estado y avisa.
   * @param {object} cambios
   * @param {{silencioso?:boolean}} opciones
   */
  asignar(cambios, opciones = {}) {
    const anterior = { ...this.valores };
    Object.assign(this.valores, cambios);
    // Un cambio de filtro siempre regresa a la primera página de las tablas.
    if (!('pagina' in cambios)) this.valores.pagina = 1;
    this.aUrl();
    if (!opciones.silencioso) {
      this.suscriptores.forEach((fn) => fn(this.valores, anterior, cambios));
    }
  }

  /** Vuelve al estado inicial conservando el rango completo disponible. */
  restablecer(periodos) {
    this.valores.unidades = new Set();
    this.asignar({
      modulo: '',
      entidad: '',
      regla: '',
      dimension: '',
      busqueda: '',
      pagina: 1,
      desde: periodos[0] || '',
      hasta: periodos[periodos.length - 1] || '',
    });
  }

  aUrl() {
    const parametros = new URLSearchParams();
    CLAVES_URL.forEach((clave) => {
      const valor = this.valores[clave];
      if (valor) parametros.set(clave, valor);
    });
    if (this.valores.unidades.size) {
      parametros.set('unidades', [...this.valores.unidades].join(','));
    }
    const fragmento = `#${parametros.toString()}`;
    if (window.location.hash !== fragmento) {
      window.history.replaceState(null, '', fragmento);
    }
  }

  /** Lee el estado del fragmento de la URL, validando contra los catálogos. */
  desdeUrl(validos) {
    const parametros = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const cambios = {};
    CLAVES_URL.forEach((clave) => {
      if (!parametros.has(clave)) return;
      const valor = parametros.get(clave);
      const permitidos = validos[clave];
      if (!permitidos || permitidos.includes(valor)) cambios[clave] = valor;
    });
    if (parametros.has('unidades')) {
      const permitidas = new Set(validos.unidades || []);
      this.valores.unidades = new Set(
        parametros
          .get('unidades')
          .split(',')
          .filter((clues) => permitidas.has(clues))
      );
    }
    Object.assign(this.valores, cambios);
    this.inicialAplicado = true;
    return cambios;
  }
}

export const estado = new Estado();
