/**
 * Motor de consulta del cubo columnar.
 *
 * El cubo llega como columnas de enteros y aquí se convierte a arrays
 * tipados. Las incidencias vienen ordenadas por grupo, así que se construye
 * un índice de desplazamientos y cada grupo se consulta como un segmento
 * contiguo: una agregación completa recorre los 12,098 grupos y las 84,197
 * incidencias en una sola pasada, sin crear objetos intermedios.
 *
 * Identidades del contrato de datos:
 *   cumple(g, r)     = n[g] - noCumple - noAplica
 *   evaluables(g, r) = cumple + noCumple
 * La ausencia de una fila de incidencia significa cero, pero sólo para las
 * reglas que el cubo declara en `reglas`: una regla no procesada también
 * estaría ausente y aparentaría cumplimiento perfecto.
 *
 * @typedef {{cumple:number, noCumple:number, noAplica:number}} ConteoRegla
 */

/** Conteos de un corte de agregación. */
export class Acumulado {
  constructor() {
    this.registros = 0;
    this.afectados = 0;
    this.cumple = 0;
    this.noCumple = 0;
    this.noAplica = 0;
    this.grupos = 0;
    this.unidades = new Set();
  }

  get evaluables() {
    return this.cumple + this.noCumple;
  }

  /** Cumplimiento de evaluaciones: CUMPLE / (CUMPLE + NO CUMPLE). */
  get cumplimiento() {
    return this.evaluables ? (100 * this.cumple) / this.evaluables : null;
  }

  /** Proporción de registros sin ningún incumplimiento. */
  get conformidad() {
    return this.registros
      ? (100 * (this.registros - this.afectados)) / this.registros
      : null;
  }
}

export class Cubo {
  /**
   * @param {object} meta contenido de meta.json
   * @param {object} crudo contenido de un cubo_*.json
   * @param {string} granularidad 'semanal' | 'mensual'
   */
  constructor(meta, crudo, granularidad) {
    this.meta = meta;
    this.granularidad = granularidad;
    this.periodos = meta.periodos[granularidad];
    this.modulos = meta.modulos;
    this.entidades = meta.entidades;
    this.unidades = meta.unidades;
    // El catálogo publica el nombre técnico y el del aplicativo. El tablero
    // muestra el segundo y conserva el primero: es el que la gente escribe al
    // buscar y el que aparece en el archivo de origen.
    this.reglas = meta.reglas.map((regla) => ({
      ...regla,
      variableTecnica: regla.variable,
      variable: regla.variable_etiqueta || regla.variable,
    }));

    const grupos = crudo.grupos;
    this.P = Int32Array.from(grupos.p);
    this.M = Int32Array.from(grupos.m);
    this.E = Int32Array.from(grupos.e);
    this.U = Int32Array.from(grupos.u);
    this.N = Float64Array.from(grupos.n);
    this.B = Float64Array.from(grupos.b);
    this.totalGrupos = this.P.length;

    const inc = crudo.incidencias;
    this.IG = Int32Array.from(inc.g);
    this.IR = Int32Array.from(inc.r);
    this.IX = Float64Array.from(inc.x);
    this.IA = Float64Array.from(inc.a);

    // Índice de desplazamientos: inicio[g] .. inicio[g+1] es el segmento de g.
    this.inicio = new Int32Array(this.totalGrupos + 1);
    for (let i = 0; i < this.IG.length; i += 1) this.inicio[this.IG[i] + 1] += 1;
    for (let g = 0; g < this.totalGrupos; g += 1) {
      this.inicio[g + 1] += this.inicio[g];
    }

    // Reglas que el cubo cubre, agrupadas por módulo.
    this.reglasCubiertas = new Set(crudo.reglas);
    this.reglasPorModulo = this.modulos.map(() => []);
    crudo.reglas.forEach((indice) => {
      this.reglasPorModulo[this.reglas[indice].modulo].push(indice);
    });

    // Índices auxiliares por nombre.
    this.indiceModulo = new Map(this.modulos.map((m, i) => [m, i]));
    this.indiceEntidad = new Map(this.entidades.map((e, i) => [e.codigo, i]));
    this.indiceUnidad = new Map(this.unidades.map((u, i) => [u.clues, i]));
    this.indicePeriodo = new Map(this.periodos.map((p, i) => [p, i]));
    this.indiceRegla = new Map(this.reglas.map((r, i) => [`${r.modulo}|${r.id}`, i]));
    this.conteos = crudo.conteos || {};
  }

  /** Carga meta y un cubo desde la carpeta data/. */
  static async cargar(rutaMeta, rutaCubo, granularidad) {
    const [meta, crudo] = await Promise.all([
      Cubo.leerJson(rutaMeta),
      Cubo.leerJson(rutaCubo),
    ]);
    return new Cubo(meta, crudo, granularidad);
  }

  static async leerJson(ruta) {
    const respuesta = await fetch(ruta, { cache: 'no-store' });
    if (!respuesta.ok) {
      throw new Error(
        `No se encontró ${ruta} (HTTP ${respuesta.status}). Ejecute ` +
          'scripts/analizar_calidad.py o scripts/migrar_v8_a_v9.py para generarlo.'
      );
    }
    return respuesta.json();
  }

  /**
   * Selecciona los grupos que cumplen el filtro.
   * @param {{modulo?:string, entidad?:string, unidades?:Set<string>,
   *          desde?:string, hasta?:string, periodo?:string}} filtro
   * @returns {Int32Array}
   */
  seleccionarGrupos(filtro = {}) {
    const modulo = filtro.modulo ? this.indiceModulo.get(filtro.modulo) : -1;
    const entidad = filtro.entidad ? this.indiceEntidad.get(filtro.entidad) : -1;
    let unidades = null;
    if (filtro.unidades && filtro.unidades.size) {
      unidades = new Set();
      filtro.unidades.forEach((clues) => {
        const indice = this.indiceUnidad.get(clues);
        if (indice !== undefined) unidades.add(indice);
      });
    }
    let desde = 0;
    let hasta = this.periodos.length - 1;
    if (filtro.periodo !== undefined && filtro.periodo !== null) {
      const exacto = this.indicePeriodo.get(filtro.periodo);
      desde = exacto === undefined ? -1 : exacto;
      hasta = desde;
    } else {
      if (filtro.desde && this.indicePeriodo.has(filtro.desde)) {
        desde = this.indicePeriodo.get(filtro.desde);
      }
      if (filtro.hasta && this.indicePeriodo.has(filtro.hasta)) {
        hasta = this.indicePeriodo.get(filtro.hasta);
      }
    }

    const salida = new Int32Array(this.totalGrupos);
    let total = 0;
    for (let g = 0; g < this.totalGrupos; g += 1) {
      const p = this.P[g];
      if (p < desde || p > hasta) continue;
      if (modulo >= 0 && this.M[g] !== modulo) continue;
      if (entidad >= 0 && this.E[g] !== entidad) continue;
      if (unidades && !unidades.has(this.U[g])) continue;
      salida[total] = g;
      total += 1;
    }
    return salida.subarray(0, total);
  }

  /**
   * Conteos por regla sobre los grupos indicados.
   * @returns {Map<number, ConteoRegla>}
   */
  agregarPorRegla(grupos) {
    const salida = new Map();
    const obtener = (indice) => {
      let celda = salida.get(indice);
      if (!celda) {
        celda = { cumple: 0, noCumple: 0, noAplica: 0, unidades: new Set() };
        salida.set(indice, celda);
      }
      return celda;
    };

    for (let i = 0; i < grupos.length; i += 1) {
      const g = grupos[i];
      const n = this.N[g];
      const reglas = this.reglasPorModulo[this.M[g]];
      for (let j = 0; j < reglas.length; j += 1) obtener(reglas[j]).cumple += n;
      const fin = this.inicio[g + 1];
      for (let k = this.inicio[g]; k < fin; k += 1) {
        const celda = obtener(this.IR[k]);
        const x = this.IX[k];
        const a = this.IA[k];
        celda.cumple -= x + a;
        celda.noCumple += x;
        celda.noAplica += a;
        if (x > 0) celda.unidades.add(this.U[g]);
      }
    }
    return salida;
  }

  /**
   * Agrega por una dimensión del cubo.
   * @param {Int32Array} grupos
   * @param {'periodo'|'modulo'|'entidad'|'unidad'} clave
   * @param {{reglas?:Set<number>}} opciones restringe las evaluaciones a un
   *        subconjunto de reglas (por regla elegida o por dimensión).
   * @returns {Map<number, Acumulado>}
   */
  agregarPor(grupos, clave, opciones = {}) {
    const columna =
      clave === 'periodo'
        ? this.P
        : clave === 'modulo'
        ? this.M
        : clave === 'entidad'
        ? this.E
        : this.U;
    const reglasFiltro = opciones.reglas || null;
    const salida = new Map();

    for (let i = 0; i < grupos.length; i += 1) {
      const g = grupos[i];
      const llave = columna[g];
      let celda = salida.get(llave);
      if (!celda) {
        celda = new Acumulado();
        salida.set(llave, celda);
      }
      const n = this.N[g];
      celda.registros += n;
      celda.afectados += this.B[g];
      celda.grupos += 1;
      celda.unidades.add(this.U[g]);

      const reglas = this.reglasPorModulo[this.M[g]];
      for (let j = 0; j < reglas.length; j += 1) {
        if (!reglasFiltro || reglasFiltro.has(reglas[j])) celda.cumple += n;
      }
      const fin = this.inicio[g + 1];
      for (let k = this.inicio[g]; k < fin; k += 1) {
        const r = this.IR[k];
        if (reglasFiltro && !reglasFiltro.has(r)) continue;
        celda.cumple -= this.IX[k] + this.IA[k];
        celda.noCumple += this.IX[k];
        celda.noAplica += this.IA[k];
      }
    }
    return salida;
  }

  /**
   * Conteos por periodo y por regla en una sola pasada.
   *
   * La serie de tiempo del score necesita, para cada periodo, el detalle por
   * regla: calcularlo periodo por periodo recorrería el cubo tantas veces como
   * periodos haya. Aquí se recorre una vez.
   * @returns {Map<number, Map<number, ConteoRegla>>}
   */
  agregarPorPeriodoYRegla(grupos) {
    const salida = new Map();
    for (let i = 0; i < grupos.length; i += 1) {
      const g = grupos[i];
      const periodo = this.P[g];
      let porRegla = salida.get(periodo);
      if (!porRegla) {
        porRegla = new Map();
        salida.set(periodo, porRegla);
      }
      const n = this.N[g];
      const reglas = this.reglasPorModulo[this.M[g]];
      for (let j = 0; j < reglas.length; j += 1) {
        const r = reglas[j];
        let celda = porRegla.get(r);
        if (!celda) {
          celda = { cumple: 0, noCumple: 0, noAplica: 0 };
          porRegla.set(r, celda);
        }
        celda.cumple += n;
      }
      const fin = this.inicio[g + 1];
      for (let k = this.inicio[g]; k < fin; k += 1) {
        const celda = porRegla.get(this.IR[k]);
        if (!celda) continue;
        celda.cumple -= this.IX[k] + this.IA[k];
        celda.noCumple += this.IX[k];
        celda.noAplica += this.IA[k];
      }
    }
    return salida;
  }

  /** Totales del conjunto seleccionado. */
  totales(grupos, opciones = {}) {
    const reglasFiltro = opciones.reglas || null;
    const acumulado = new Acumulado();
    for (let i = 0; i < grupos.length; i += 1) {
      const g = grupos[i];
      const n = this.N[g];
      acumulado.registros += n;
      acumulado.afectados += this.B[g];
      acumulado.grupos += 1;
      acumulado.unidades.add(this.U[g]);
      const reglas = this.reglasPorModulo[this.M[g]];
      for (let j = 0; j < reglas.length; j += 1) {
        if (!reglasFiltro || reglasFiltro.has(reglas[j])) acumulado.cumple += n;
      }
      const fin = this.inicio[g + 1];
      for (let k = this.inicio[g]; k < fin; k += 1) {
        const r = this.IR[k];
        if (reglasFiltro && !reglasFiltro.has(r)) continue;
        acumulado.cumple -= this.IX[k] + this.IA[k];
        acumulado.noCumple += this.IX[k];
        acumulado.noAplica += this.IA[k];
      }
    }
    return acumulado;
  }

  /**
   * Filas al grano del cubo para la vista operativa.
   * @returns {Array<object>}
   */
  filasOperativas(grupos, opciones = {}) {
    const reglasFiltro = opciones.reglas || null;
    const limite = opciones.limite || 100000;
    const filas = [];
    for (let i = 0; i < grupos.length && filas.length < limite; i += 1) {
      const g = grupos[i];
      const fin = this.inicio[g + 1];
      for (let k = this.inicio[g]; k < fin && filas.length < limite; k += 1) {
        const r = this.IR[k];
        if (reglasFiltro && !reglasFiltro.has(r)) continue;
        if (this.IX[k] <= 0) continue;
        const regla = this.reglas[r];
        const unidad = this.unidades[this.U[g]];
        filas.push({
          periodo: this.periodos[this.P[g]],
          modulo: this.modulos[this.M[g]],
          entidad: this.entidades[this.E[g]].nombre,
          entidadCodigo: this.entidades[this.E[g]].codigo,
          clues: unidad.clues,
          unidad: unidad.nombre,
          reglaId: regla.id,
          variable: regla.variable,
          variableTecnica: regla.variableTecnica,
          dimension: regla.dimension,
          descripcion: regla.descripcion,
          salud: regla.salud,
          registros: this.N[g],
          noCumple: this.IX[k],
          noAplica: this.IA[k],
          evaluables: this.N[g] - this.IA[k],
        });
      }
    }
    return filas;
  }

  /** Índices de regla que pertenecen a una dimensión. */
  reglasDeDimension(dimension, { soloSanas = false } = {}) {
    const salida = new Set();
    this.reglasCubiertas.forEach((indice) => {
      const regla = this.reglas[indice];
      if (dimension && regla.dimension !== dimension) return;
      if (soloSanas && regla.salud !== 'ok') return;
      salida.add(indice);
    });
    return salida;
  }

  /** Conjunto con una sola regla, por identificador y módulo. */
  reglaPorId(reglaId, modulo) {
    const salida = new Set();
    this.reglas.forEach((regla, indice) => {
      if (regla.id !== reglaId) return;
      if (modulo && this.modulos[regla.modulo] !== modulo) return;
      if (!this.reglasCubiertas.has(indice)) return;
      salida.add(indice);
    });
    return salida;
  }

  /** Periodos disponibles dentro de un rango, en orden. */
  periodosEntre(desde, hasta) {
    const inicio = this.indicePeriodo.get(desde) ?? 0;
    const fin = this.indicePeriodo.get(hasta) ?? this.periodos.length - 1;
    return this.periodos.slice(Math.min(inicio, fin), Math.max(inicio, fin) + 1);
  }
}
