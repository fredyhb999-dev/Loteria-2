/* ============================================================
   Lotería 2 · control de la partida
   Ranking, terminar ronda, terminar juego, nueva ronda y juego nuevo.
   ============================================================ */

function listaGente(gente, { soloDentro = false } = {}) {
  return Object.entries(gente || {})
    .map(([id, g]) => ({ id, ...g }))
    .filter((g) => !soloDentro || (g.entro && !g.fuera))
    .sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", { sensitivity: "base" }));
}

function rankingDe(gente, soloGanadores = false) {
  return Object.entries(gente || {})
    .map(([id, g]) => ({ id, ...g }))
    .filter((g) => !soloGanadores || (Number(g.premios) || 0) > 0)
    .sort((a, b) =>
      (Number(b.premios) || 0) - (Number(a.premios) || 0) ||
      (Number(b.saldo) || 0) - (Number(a.saldo) || 0) ||
      String(a.nombre || "").localeCompare(String(b.nombre || ""), "es")
    );
}

function campoBorrado() {
  return undefined;
}

const CAMPOS_DE_RONDA = [
  "cuentaHasta", "inicioCuenta", "inicioJuego", "terminadaEn", "terminadaPor",
  "entradaCerradaEn", "ganadorAbsoluto", "devolucion"
];

function limpiarJuegoParaRonda(juego, rondaN) {
  const datos = {
    ronda: rondaN,
    fase: FASES.ENTRADA,
    pozo: 0,
    pozoBase: 0,
    modosElegidos: null,
    modos: {},
    anuncio: null,
    terminada: false,
    baraja: [],
    indice: 0,
    vista: -1,
    cantadas: [],
    ciclo: 1,
    cartaEn: 0,
    proximaCartaEn: 0,
    cartaPausada: false,
    restanteCartaMs: 0,
    juegoTerminado: false,
    mostrarRanking: false
  };
  for (const campo of CAMPOS_DE_RONDA) datos[campo] = campoBorrado();
  return datos;
}

function cierreRondaDatos(j, ahora) {
  const rondaN = Number(j.ronda) || 1;
  const gente = { ...genteDelJuego(j) };
  const contrib = {};
  let total = 0;
  for (const [id, g] of Object.entries(gente)) {
    const c = Number(g.rondaTableros) === rondaN ? (Number(g.aportado) || 0) : 0;
    if (c <= 0) continue;
    contrib[id] = c;
    total += c;
  }

  const pot = Number(j.pozo) || 0;
  const base = Number(j.pozoBase) || total;
  const pagos = [];
  if (base > 0 && pot > 0) {
    for (const [id, c] of Object.entries(contrib)) {
      const monto = Math.floor(pot * c / base);
      if (monto > 0) pagos.push({ id, monto });
    }
    let sobra = pot - pagos.reduce((s, p) => s + p.monto, 0);
    for (let i = 0; i < pagos.length && sobra > 0; i++) {
      pagos[i].monto += 1;
      sobra -= 1;
    }
  }

  const devolucion = [];
  for (const p of pagos) {
    if (!gente[p.id]) continue;
    const g = gente[p.id];
    gente[p.id] = { ...g, saldo: (Number(g.saldo) || 0) + p.monto };
    devolucion.push({ id: p.id, nombre: g.nombre || "Invitado", monto: p.monto });
  }
  return { gente, devolucion, pot, total };
}

/* ---------- terminar ronda ---------- */

async function terminarRonda(store, { guestId, motivo = "manual" } = {}) {
  return store.transaccionJuego(async ({ tx, ref, j, ahora }) => {
    if (j.adminId !== guestId) throw new Error("Solo el encargado puede terminar la ronda.");
    if (j.terminada) throw new Error("La ronda ya terminó.");
    if (j.anuncio && j.anuncio.abierto) throw new Error("Cierra el reclamo antes de terminar la ronda.");
    if (![FASES.TABLAS, FASES.MODOS, FASES.CUENTA, FASES.JUEGO].includes(j.fase)) {
      throw new Error("La ronda no se puede terminar ahora.");
    }

    const rondaN = Number(j.ronda) || 1;
    const cierre = cierreRondaDatos(j, ahora);
    for (const id of idsTablerosDeRonda(j)) tx.delete(store.refTablero(id, rondaN));
    guardarJuegoEnTx(tx, ref, j, {
      fase: FASES.TERMINADA,
      terminada: true,
      terminadaPor: motivo,
      terminadaEn: ahora,
      pozo: 0,
      devolucion: cierre.devolucion,
      anuncio: j.anuncio ? { ...j.anuncio, abierto: false } : null,
      gente: cierre.gente
    });
    return { pagos: cierre.devolucion, pot: cierre.pot, total: cierre.total };
  });
}

/* ---------- terminar juego ---------- */

async function terminarJuego(store, { guestId } = {}) {
  return store.transaccionJuego(async ({ tx, ref, j, ahora }) => {
    if (j.adminId !== guestId) throw new Error("Solo el encargado puede terminar el juego.");
    if (j.terminada) {
      guardarJuegoEnTx(tx, ref, j, {
        fase: FASES.TERMINADA,
        juegoTerminado: true,
        mostrarRanking: true,
        terminadaEn: ahora
      });
      return true;
    }

    if (j.anuncio && j.anuncio.abierto) throw new Error("Cierra el reclamo antes de terminar la ronda.");
    if (![FASES.TABLAS, FASES.MODOS, FASES.CUENTA, FASES.JUEGO].includes(j.fase)) {
      throw new Error("La ronda no se puede terminar ahora.");
    }

    const rondaN = Number(j.ronda) || 1;
    const cierre = cierreRondaDatos(j, ahora);
    for (const id of idsTablerosDeRonda(j)) tx.delete(store.refTablero(id, rondaN));
    guardarJuegoEnTx(tx, ref, j, {
      fase: FASES.TERMINADA,
      terminada: true,
      terminadaPor: "terminar-juego",
      terminadaEn: ahora,
      juegoTerminado: true,
      mostrarRanking: true,
      pozo: 0,
      devolucion: cierre.devolucion,
      anuncio: j.anuncio ? { ...j.anuncio, abierto: false } : null,
      gente: cierre.gente
    });
    return true;
  });
}

/* ---------- nueva ronda ---------- */

async function nuevaRonda(store, { guestId } = {}) {
  return store.transaccionJuego(async ({ tx, ref, j }) => {
    if (j.adminId !== guestId) throw new Error("Solo el encargado puede pasar a la siguiente ronda.");
    if (j.juegoTerminado) throw new Error("El juego terminó. Inicia un juego nuevo desde el panel o desde el celular del encargado.");
    if (!j.terminada && j.fase !== FASES.TERMINADA) {
      throw new Error("Primero termina la ronda.");
    }

    const rondaN = Number(j.ronda) || 1;
    const nuevo = rondaN + 1;
    const nuevaGente = {};
    for (const [id, g] of Object.entries(genteDelJuego(j))) {
      const datos = {
        ...g,
        entro: false,
        listo: false,
        fuera: false,
        tablerosRonda: 0,
        rondaTableros: nuevo,
        aportado: 0
      };
      delete datos.entradoEn;
      delete datos.listoEn;
      delete datos.fueraEn;
      delete datos.motivoFuera;
      nuevaGente[id] = datos;
    }
    guardarJuegoEnTx(tx, ref, j, {
      ...limpiarJuegoParaRonda(j, nuevo),
      gente: nuevaGente
    });
    return { ronda: nuevo };
  });
}

/* ---------- juego nuevo desde el panel o el celular del encargado ---------- */

async function comenzarJuego(store, { guestId } = {}) {
  return store.transaccionJuego(async ({ tx, ref, j, ahora }) => {
    if (guestId !== undefined && j.adminId !== guestId) {
      throw new Error("Solo el encargado puede comenzar un juego nuevo.");
    }

    const invitados = Object.entries(genteDelJuego(j)).map(([id, g]) => ({ id, ...g }));
    const ids = invitados.map((g) => g.id);
    let adminId = j.adminId && ids.includes(j.adminId) ? j.adminId : null;
    if (!adminId) {
      const fredy = invitados.find((g) => claveNombre(g.nombre) === "fredy");
      const primero = invitados.slice().sort((a, b) =>
        (Number(a.creado) || 0) - (Number(b.creado) || 0) ||
        String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", { sensitivity: "base" })
      )[0];
      adminId = (fredy && fredy.id) || (primero && primero.id) || null;
    }

    const saldoInicial = saldoInicialDe(j);
    const nuevaGente = {};
    for (const [id, g] of Object.entries(genteDelJuego(j))) {
      const datos = {
        ...g,
        saldo: saldoInicial,
        premios: 0,
        entro: false,
        listo: false,
        fuera: false,
        tablerosRonda: 0,
        rondaTableros: 0,
        aportado: 0
      };
      delete datos.entradoEn;
      delete datos.listoEn;
      delete datos.fueraEn;
      delete datos.motivoFuera;
      nuevaGente[id] = datos;
    }

    if (j.fase !== FASES.TERMINADA) {
      const rondaN = Number(j.ronda) || 1;
      for (const id of idsTablerosDeRonda(j)) tx.delete(store.refTablero(id, rondaN));
    }

    guardarJuegoEnTx(tx, ref, j, {
      ...limpiarJuegoParaRonda(j, 1),
      gente: nuevaGente,
      adminId,
      creada: ahora
    });
    return true;
  });
}
