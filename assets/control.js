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
  return firebase.firestore.FieldValue.delete();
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

/* ---------- terminar ronda ---------- */

async function terminarRonda(store, { guestId, motivo = "manual" } = {}) {
  const db = store.db;
  const j = await store.getJuego();
  if (!j) throw new Error("El juego no está listo.");
  if (j.adminId !== guestId) throw new Error("Solo el encargado puede terminar la ronda.");
  if (j.terminada) throw new Error("La ronda ya terminó.");
  if (j.anuncio && j.anuncio.abierto) throw new Error("Cierra el reclamo antes de terminar la ronda.");
  if (![FASES.TABLAS, FASES.MODOS, FASES.CUENTA, FASES.JUEGO].includes(j.fase)) {
    throw new Error("La ronda no se puede terminar ahora.");
  }

  const rondaN = Number(j.ronda) || 1;
  const tabSnap = await db.collection(COL.tableros).where("ronda", "==", rondaN).get();
  const genteSnap = await db.collection(COL.gente).get();
  const boards = tabSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const contrib = {};
  let total = 0;
  for (const b of boards) {
    if (Number(b.rondaCompra) !== rondaN) continue;
    const precio = Number(b.precio) || 0;
    contrib[b.dueno] = (contrib[b.dueno] || 0) + precio;
    total += precio;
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

  const batch = db.batch();
  const devolucion = [];
  for (const p of pagos) {
    const doc = genteSnap.docs.find((d) => d.id === p.id);
    if (!doc) continue;
    const g = doc.data();
    batch.set(doc.ref, { saldo: (Number(g.saldo) || 0) + p.monto }, { merge: true });
    devolucion.push({ id: p.id, nombre: g.nombre || "Invitado", monto: p.monto });
  }
  for (const b of boards) {
    batch.delete(db.collection(COL.tableros).doc(b.id));
  }
  const ahora = Date.now();
  batch.set(db.collection(COL.juego).doc("principal"), {
    fase: FASES.TERMINADA,
    terminada: true,
    terminadaPor: motivo,
    terminadaEn: ahora,
    pozo: 0,
    devolucion,
    anuncio: j.anuncio ? { ...j.anuncio, abierto: false } : null
  }, { merge: true });
  await batch.commit();
  return { pagos: devolucion, pot, total };
}

/* ---------- terminar juego ---------- */

async function terminarJuego(store, { guestId } = {}) {
  const j = await store.getJuego();
  if (!j) throw new Error("El juego no está listo.");
  if (j.adminId !== guestId) throw new Error("Solo el encargado puede terminar el juego.");
  if (!j.terminada) {
    await terminarRonda(store, { guestId, motivo: "terminar-juego" });
  }
  await store.setJuego({
    fase: FASES.TERMINADA,
    juegoTerminado: true,
    mostrarRanking: true,
    terminadaEn: Date.now()
  });
  return true;
}

/* ---------- nueva ronda ---------- */

async function nuevaRonda(store, { guestId } = {}) {
  const db = store.db;
  const j = await store.getJuego();
  if (!j) throw new Error("El juego no está listo.");
  if (j.adminId !== guestId) throw new Error("Solo el encargado puede pasar a la siguiente ronda.");
  if (j.juegoTerminado) throw new Error("El juego terminó. Inicia un juego nuevo desde el panel o desde el celular del encargado.");
  if (!j.terminada && j.fase !== FASES.TERMINADA) {
    throw new Error("Primero termina la ronda.");
  }

  const rondaN = Number(j.ronda) || 1;
  const nuevo = rondaN + 1;
  const genteSnap = await db.collection(COL.gente).get();
  const tabSnap = await db.collection(COL.tableros).get();
  const batch = db.batch();

  tabSnap.forEach((d) => batch.delete(d.ref));
  genteSnap.forEach((d) => {
    batch.set(d.ref, {
      entro: false,
      listo: false,
      fuera: false,
      tablerosRonda: 0,
      rondaTableros: nuevo,
      entradoEn: campoBorrado(),
      listoEn: campoBorrado(),
      fueraEn: campoBorrado(),
      motivoFuera: campoBorrado()
    }, { merge: true });
  });
  batch.set(db.collection(COL.juego).doc("principal"), limpiarJuegoParaRonda(j, nuevo), { merge: true });
  await batch.commit();
  return { ronda: nuevo };
}

/* ---------- juego nuevo desde el panel o el celular del encargado ---------- */

async function comenzarJuego(store, { guestId } = {}) {
  const db = store.db;
  const j = await store.getJuego();
  if (!j) throw new Error("El juego no está listo.");
  if (guestId !== undefined && j.adminId !== guestId) {
    throw new Error("Solo el encargado puede comenzar un juego nuevo.");
  }

  const genteSnap = await db.collection(COL.gente).get();
  const tabSnap = await db.collection(COL.tableros).get();
  const invitados = genteSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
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
  const batch = db.batch();
  tabSnap.forEach((d) => batch.delete(d.ref));
  genteSnap.forEach((d) => {
    batch.set(d.ref, {
      saldo: saldoInicial,
      premios: 0,
      entro: false,
      listo: false,
      fuera: false,
      tablerosRonda: 0,
      rondaTableros: 0,
      entradoEn: campoBorrado(),
      listoEn: campoBorrado(),
      fueraEn: campoBorrado(),
      motivoFuera: campoBorrado()
    }, { merge: true });
  });
  batch.set(db.collection(COL.juego).doc("principal"), {
    ...limpiarJuegoParaRonda(j, 1),
    adminId
  }, { merge: true });
  await batch.commit();
  return true;
}
