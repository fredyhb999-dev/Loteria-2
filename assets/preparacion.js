/* ============================================================
   Lotería 2 · preparación de la ronda
   Entrada, compra de tablas, listos, modos, cuenta, baraja y tiempo.
   ============================================================ */

function tablerosDe(genteId, rondaN, tableros) {
  return Object.values(tableros || {})
    .filter((t) => t.dueno === genteId && Number(t.ronda) === Number(rondaN))
    .sort((a, b) => (Number(a.compradaEn) || 0) - (Number(b.compradaEn) || 0));
}

function jugadoresEnRonda(gente) {
  return Object.entries(gente || {})
    .map(([id, g]) => ({ id, ...g }))
    .filter((g) => g.entro && !g.fuera)
    .sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", { sensitivity: "base" }));
}

function fueraDeRonda(gente) {
  return Object.entries(gente || {})
    .map(([id, g]) => ({ id, ...g }))
    .filter((g) => g.entro && g.fuera)
    .sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", { sensitivity: "base" }));
}

function entrados(gente) {
  return Object.entries(gente || {})
    .map(([id, g]) => ({ id, ...g }))
    .filter((g) => g.entro)
    .sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", { sensitivity: "base" }));
}

function pendientesDeEntrada(gente) {
  return Object.entries(gente || {})
    .map(([id, g]) => ({ id, ...g }))
    .filter((g) => !g.entro)
    .sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", { sensitivity: "base" }));
}

function resumenListos(gente, rondaN) {
  const jugadores = jugadoresEnRonda(gente);
  const conTabla = jugadores.filter((g) => Number(g.rondaTableros) === Number(rondaN) && (Number(g.tablerosRonda) || 0) >= 1);
  const listos = conTabla.filter((g) => g.listo);
  return {
    jugadores,
    conTabla,
    listos,
    fuera: fueraDeRonda(gente),
    total: jugadores.length,
    listosN: listos.length
  };
}

function motivoFueraTexto(g) {
  return {
    "no-juego": "Elegiste no jugar esta ronda.",
    "sin-saldo": "No te alcanzaba para una tabla.",
    "sin-tabla": "No compraste una tabla antes de empezar.",
    "sacado": "El encargado te sacó de la ronda."
  }[(g && g.motivoFuera) || ""] || "Quedaste fuera de esta ronda.";
}

function idsCon(ids, guestId) {
  const set = new Set(Array.isArray(ids) ? ids : []);
  set.add(guestId);
  return Array.from(set);
}

/* ---------- entrada ---------- */

async function cerrarEntrada(store, { guestId }) {
  const db = store.db;
  const refJuego = db.collection(COL.juego).doc("principal");
  const refGente = db.collection(COL.gente).doc(guestId);
  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    const gSnap = await t.get(refGente);
    if (!jSnap.exists) throw new Error("El juego no está listo.");
    if (!gSnap.exists) throw new Error("No encontramos tu registro.");
    const j = jSnap.data();
    if (j.adminId !== guestId) throw new Error("Solo el encargado puede cerrar la entrada.");
    if (j.fase !== FASES.ENTRADA) throw new Error("La entrada ya está cerrada.");
    t.set(refJuego, { fase: FASES.TABLAS, entradaCerradaEn: Date.now() }, { merge: true });
    return { fase: FASES.TABLAS };
  });
}

async function salirDeEntrada(store, { guestId }) {
  const db = store.db;
  const refJuego = db.collection(COL.juego).doc("principal");
  const refGente = db.collection(COL.gente).doc(guestId);
  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    const gSnap = await t.get(refGente);
    if (!jSnap.exists) throw new Error("El juego no está listo.");
    if (!gSnap.exists) throw new Error("No encontramos tu registro.");
    if (jSnap.data().fase !== FASES.ENTRADA) throw new Error("La entrada ya está cerrada.");
    if (!gSnap.data().entro) throw new Error("No estás dentro de la entrada.");
    t.set(refGente, {
      entro: false,
      entradoEn: firebase.firestore.FieldValue.delete()
    }, { merge: true });
    return true;
  });
}

/* ---------- compra de tablas ---------- */

async function comprarTabla(store, { guestId, celdas }) {
  if (!Array.isArray(celdas) || celdas.length !== 16 || new Set(celdas).size !== 16) {
    throw new Error("La tabla no es válida.");
  }
  const db = store.db;
  const refGente = db.collection(COL.gente).doc(guestId);
  const refJuego = db.collection(COL.juego).doc("principal");

  return db.runTransaction(async (t) => {
    const gSnap = await t.get(refGente);
    const jSnap = await t.get(refJuego);
    if (!gSnap.exists) throw new Error("No encontramos tu registro.");
    if (!jSnap.exists) throw new Error("El juego no está listo.");
    const g = gSnap.data();
    const j = jSnap.data();

    if (j.fase !== FASES.TABLAS) throw new Error("La compra de tablas ya cerró.");
    if (!g.entro) throw new Error("No estás dentro de esta ronda.");
    if (g.fuera) throw new Error("Estás fuera de esta ronda.");
    if (g.listo) throw new Error("Ya marcaste que estás listo.");

    const rondaN = Number(j.ronda) || 1;
    const precio = precioTablaDe(j);
    const max = maxTablasDe(j);
    const cuenta = Number(g.rondaTableros) === rondaN ? (Number(g.tablerosRonda) || 0) : 0;
    if (cuenta >= max) throw new Error(`Ya tienes tus ${max} tablas.`);
    const saldo = Number(g.saldo) || 0;
    if (saldo < precio) throw new Error("No te alcanza para otra tabla.");

    const seq = cuenta + 1;
    const boardId = `${rondaN}-${guestId}-${seq}`;
    t.set(db.collection(COL.tableros).doc(boardId), {
      dueno: guestId,
      ronda: rondaN,
      rondaCompra: rondaN,
      celdas,
      marcas: Array(16).fill(false),
      adelantos: 0,
      precio,
      compradaEn: Date.now()
    });
    t.set(refGente, { saldo: saldo - precio, tablerosRonda: seq, rondaTableros: rondaN }, { merge: true });
    t.set(refJuego, { pozo: (Number(j.pozo) || 0) + precio }, { merge: true });
    return { boardId, saldo: saldo - precio, tableros: seq, precio };
  });
}

/* ---------- listo y no juego ---------- */

async function marcarListo(store, { guestId, ids }) {
  const db = store.db;
  const lista = idsCon(ids, guestId);
  const refs = lista.map((id) => db.collection(COL.gente).doc(id));
  const refJuego = db.collection(COL.juego).doc("principal");

  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    const snaps = await Promise.all(refs.map((ref) => t.get(ref)));
    if (!jSnap.exists) throw new Error("El juego no está listo.");
    const j = jSnap.data();
    if (j.fase !== FASES.TABLAS) throw new Error("La compra de tablas ya cerró.");

    const idx = lista.indexOf(guestId);
    const gSnap = snaps[idx];
    if (!gSnap || !gSnap.exists) throw new Error("No encontramos tu registro.");
    const g = gSnap.data();
    if (!g.entro) throw new Error("No estás dentro de esta ronda.");
    if (g.fuera) throw new Error("Estás fuera de esta ronda.");
    if (g.listo) throw new Error("Ya marcaste que estás listo.");

    const rondaN = Number(j.ronda) || 1;
    const cuenta = Number(g.rondaTableros) === rondaN ? (Number(g.tablerosRonda) || 0) : 0;
    if (cuenta < 1) throw new Error("Compra al menos una tabla antes de marcar que estás listo.");

    const docs = snaps.map((s, i) => (s && s.exists ? { id: lista[i], ...s.data() } : null));
    docs[idx] = { ...docs[idx], listo: true };

    t.set(refs[idx], { listo: true, listoEn: Date.now() }, { merge: true });

    const activos = docs.filter(Boolean).filter((x) => x.entro && !x.fuera);
    const pasoAModos = activos.length > 0 && activos.every((x) => x.listo);
    if (pasoAModos) {
      t.set(refJuego, { fase: FASES.MODOS, modosElegidos: null, modos: {} }, { merge: true });
    }
    return { listo: true, pasoAModos };
  });
}

async function salirDeRonda(store, { guestId, ids, motivo = "no-juego" }) {
  const db = store.db;
  const lista = idsCon(ids, guestId);
  const refs = lista.map((id) => db.collection(COL.gente).doc(id));
  const refJuego = db.collection(COL.juego).doc("principal");

  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    const snaps = await Promise.all(refs.map((ref) => t.get(ref)));
    if (!jSnap.exists) throw new Error("El juego no está listo.");
    const j = jSnap.data();
    if (j.fase !== FASES.TABLAS) throw new Error("La compra de tablas ya cerró.");

    const idx = lista.indexOf(guestId);
    const gSnap = snaps[idx];
    if (!gSnap || !gSnap.exists) throw new Error("No encontramos tu registro.");
    const g = gSnap.data();
    if (!g.entro) throw new Error("No estás dentro de esta ronda.");
    if (g.fuera) throw new Error("Ya estás fuera de esta ronda.");
    if (g.listo) throw new Error("Ya marcaste que estás listo.");

    const docs = snaps.map((s, i) => (s && s.exists ? { id: lista[i], ...s.data() } : null));
    docs[idx] = { ...docs[idx], fuera: true, listo: true, motivoFuera: motivo };

    t.set(refs[idx], {
      fuera: true,
      listo: true,
      motivoFuera: motivo,
      fueraEn: Date.now()
    }, { merge: true });

    const activos = docs.filter(Boolean).filter((x) => x.entro && !x.fuera);
    const pasoAModos = activos.length > 0 && activos.every((x) => x.listo);
    if (pasoAModos) {
      t.set(refJuego, { fase: FASES.MODOS, modosElegidos: null, modos: {} }, { merge: true });
    }
    return { fuera: true, pasoAModos };
  });
}

/* ---------- modos y cuenta regresiva ---------- */

async function confirmarModos(store, { guestId, modos }) {
  const db = store.db;
  const refJuego = db.collection(COL.juego).doc("principal");
  const refGente = db.collection(COL.gente).doc(guestId);

  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    const gSnap = await t.get(refGente);
    if (!jSnap.exists) throw new Error("El juego no está listo.");
    if (!gSnap.exists) throw new Error("No encontramos tu registro.");
    const j = jSnap.data();
    if (j.adminId !== guestId) throw new Error("Solo el encargado puede elegir los modos de la ronda.");
    if (j.fase !== FASES.MODOS) throw new Error("Los modos ya quedaron bloqueados para esta ronda.");
    if (j.terminada) throw new Error("La ronda ya terminó.");

    const seleccion = normalizarModos(modos);
    const ahora = Date.now();
    const datos = {
      modosElegidos: seleccion,
      modosElegidosPor: guestId,
      modosElegidosEn: ahora,
      modos: {},
      fase: FASES.CUENTA,
      cuentaHasta: ahora + 5000,
      inicioCuenta: ahora
    };
    t.set(refJuego, datos, { merge: true });
    return datos;
  });
}

async function avanzarCuenta(store) {
  const db = store.db;
  const refJuego = db.collection(COL.juego).doc("principal");
  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    if (!jSnap.exists) return false;
    const j = jSnap.data();
    if (j.fase !== FASES.CUENTA) return false;
    if (Date.now() < (Number(j.cuentaHasta) || 0)) return false;

    const pozo = Number(j.pozo) || 0;
    const ahora = Date.now();
    const baraja = Array.isArray(j.baraja) && j.baraja.length === 40
      ? j.baraja
      : barajar(CARTAS.map((c) => c.n));
    t.set(refJuego, {
      fase: FASES.JUEGO,
      inicioJuego: ahora,
      pozoBase: Number(j.pozoBase) > 0 ? Number(j.pozoBase) : pozo,
      baraja,
      indice: 0,
      vista: -1,
      cantadas: [],
      ciclo: 1,
      cartaEn: 0,
      proximaCartaEn: j.modoCarta === "tiempo" ? ahora : 0,
      cartaPausada: false,
      restanteCartaMs: 0,
      anuncio: null,
      terminada: false,
      juegoTerminado: false,
      mostrarRanking: false
    }, { merge: true });
    return true;
  });
}

/* ---------- baraja ---------- */

async function asegurarBaraja(store) {
  const db = store.db;
  const refJuego = db.collection(COL.juego).doc("principal");
  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    if (!jSnap.exists) return null;
    const j = jSnap.data();
    if (j.fase !== FASES.JUEGO) return null;
    if (Array.isArray(j.baraja) && j.baraja.length === 40) return null;
    const ahora = Date.now();
    const datos = {
      baraja: barajar(CARTAS.map((c) => c.n)),
      indice: 0,
      vista: -1,
      cantadas: [],
      ciclo: 1,
      cartaEn: 0,
      proximaCartaEn: j.modoCarta === "tiempo" ? ahora : 0,
      pozoBase: Number(j.pozoBase) > 0 ? Number(j.pozoBase) : (Number(j.pozo) || 0)
    };
    t.set(refJuego, datos, { merge: true });
    return datos;
  });
}

function siguienteCartaTx(r, { porTiempo = false, ahora = Date.now() } = {}) {
  const baraja = Array.isArray(r.baraja) ? r.baraja : [];
  if (baraja.length !== 40) return null;
  const indice = Number(r.indice) || 0;
  const vista = r.vista != null ? Number(r.vista) : -1;
  const segundos = segundosDeCarta(r);
  const proxima = porTiempo ? ahora + segundos * 1000 : 0;

  if (vista < indice - 1) {
    return { vista: vista + 1, cartaEn: ahora, proximaCartaEn: proxima };
  }
  if (indice >= baraja.length) return null;

  const n = baraja[indice];
  const cantadas = Array.isArray(r.cantadas) ? r.cantadas.slice() : [];
  if (!cantadas.includes(n)) cantadas.push(n);
  return { indice: indice + 1, vista: indice, cantadas, cartaEn: ahora, proximaCartaEn: proxima };
}

async function siguienteCarta(store) {
  const db = store.db;
  const refJuego = db.collection(COL.juego).doc("principal");
  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    if (!jSnap.exists) throw new Error("El juego no está listo.");
    const j = jSnap.data();
    if (j.fase !== FASES.JUEGO) throw new Error("La partida no está en juego.");
    if (j.terminada) throw new Error("La ronda ya terminó.");
    if (j.modoCarta === "tiempo") throw new Error("El paso por tiempo está activo.");
    if (j.anuncio && j.anuncio.abierto) throw new Error("Cierra el reclamo antes de sacar otra carta.");
    if (!Array.isArray(j.baraja) || j.baraja.length !== 40) throw new Error("La baraja todavía no está lista.");
    const salida = siguienteCartaTx(j, { porTiempo: false });
    if (!salida) throw new Error("La baraja se agotó. Vuelve a barajear.");
    t.set(refJuego, salida, { merge: true });
    return salida;
  });
}

async function anteriorCarta(store) {
  const db = store.db;
  const refJuego = db.collection(COL.juego).doc("principal");
  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    if (!jSnap.exists) throw new Error("El juego no está listo.");
    const j = jSnap.data();
    if (j.fase !== FASES.JUEGO) throw new Error("La partida no está en juego.");
    if (j.terminada) throw new Error("La ronda ya terminó.");
    if (j.modoCarta === "tiempo") throw new Error("El paso por tiempo está activo.");
    if (j.anuncio && j.anuncio.abierto) throw new Error("Cierra el reclamo antes de cambiar de carta.");
    const vista = j.vista != null ? Number(j.vista) : -1;
    if (vista <= 0) throw new Error("Ya estás en la primera carta.");
    const datos = { vista: vista - 1, cartaEn: Date.now(), proximaCartaEn: 0 };
    t.set(refJuego, datos, { merge: true });
    return datos;
  });
}

async function volverABarajear(store) {
  const db = store.db;
  const refJuego = db.collection(COL.juego).doc("principal");
  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    if (!jSnap.exists) throw new Error("El juego no está listo.");
    const j = jSnap.data();
    if (j.fase !== FASES.JUEGO) throw new Error("La partida no está en juego.");
    if (j.terminada) throw new Error("La ronda ya terminó.");
    if (j.anuncio && j.anuncio.abierto) throw new Error("Cierra el reclamo antes de volver a barajar.");
    const baraja = Array.isArray(j.baraja) ? j.baraja : [];
    const indice = Number(j.indice) || 0;
    if (baraja.length !== 40) throw new Error("La baraja todavía no está lista.");
    if (indice < baraja.length) throw new Error("Todavía quedan cartas en la baraja.");
    const ahora = Date.now();
    const datos = {
      baraja: barajar(CARTAS.map((c) => c.n)),
      indice: 0,
      vista: -1,
      ciclo: (Number(j.ciclo) || 1) + 1,
      cartaEn: ahora,
      proximaCartaEn: j.modoCarta === "tiempo" ? ahora : 0,
      cartaPausada: false,
      restanteCartaMs: 0
    };
    t.set(refJuego, datos, { merge: true });
    return datos;
  });
}

async function guardarModoCarta(store, { modo, segundos }) {
  const db = store.db;
  const refJuego = db.collection(COL.juego).doc("principal");
  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    if (!jSnap.exists) throw new Error("El juego no está listo.");
    const modoN = modo === "tiempo" ? "tiempo" : "manual";
    const segundosN = Math.trunc(Number(segundos));
    const valido = Number.isFinite(segundosN) &&
      segundosN >= SEGUNDOS_CARTA_MIN && segundosN <= SEGUNDOS_CARTA_MAX;
    if (modoN === "tiempo" && !valido) throw new Error("Elige de 10 a 180 segundos.");
    const guardados = valido ? segundosN : SEGUNDOS_CARTA_POR_DEFECTO;

    const j = jSnap.data();
    const enJuego = j.fase === FASES.JUEGO;
    const vista = j.vista != null ? Number(j.vista) : -1;
    let proximaCartaEn = 0;
    if (modoN === "tiempo" && enJuego) {
      proximaCartaEn = vista >= 0 ? Date.now() + guardados * 1000 : Date.now();
    }
    t.set(refJuego, {
      modoCarta: modoN,
      segundosCarta: guardados,
      proximaCartaEn,
      cartaPausada: false,
      restanteCartaMs: 0
    }, { merge: true });
    return { modo: modoN, segundos: guardados, proximaCartaEn };
  });
}

async function avanzarPorTiempo(store) {
  const db = store.db;
  const refJuego = db.collection(COL.juego).doc("principal");
  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    if (!jSnap.exists) return null;
    const j = jSnap.data();
    if (j.fase !== FASES.JUEGO) return null;
    if (j.modoCarta !== "tiempo") return null;
    if (j.terminada) return null;
    if (j.anuncio && j.anuncio.abierto) return null;
    if (j.cartaPausada) return null;

    const segundos = segundosDeCarta(j);
    const ahora = Date.now();
    const proxima = Number(j.proximaCartaEn) || 0;
    const baraja = Array.isArray(j.baraja) ? j.baraja : [];
    if (baraja.length !== 40) return null;
    const indice = Number(j.indice) || 0;
    const vista = j.vista != null ? Number(j.vista) : -1;
    const agotada = vista >= 0 && indice >= baraja.length && vista >= indice - 1;

    if (!proxima) {
      if (agotada) return null;
      if (vista < 0) {
        const salida = siguienteCartaTx(j, { porTiempo: true, ahora });
        if (!salida) return null;
        t.set(refJuego, salida, { merge: true });
        return salida;
      }
      const nueva = ahora + segundos * 1000;
      t.set(refJuego, { proximaCartaEn: nueva }, { merge: true });
      return { proximaCartaEn: nueva };
    }

    if (ahora < proxima) return null;
    const salida = siguienteCartaTx(j, { porTiempo: true, ahora });
    if (!salida) {
      t.set(refJuego, { proximaCartaEn: 0 }, { merge: true });
      return null;
    }
    t.set(refJuego, salida, { merge: true });
    return salida;
  });
}

async function pausarCarta(store, { pausado }) {
  const db = store.db;
  const refJuego = db.collection(COL.juego).doc("principal");
  return db.runTransaction(async (t) => {
    const jSnap = await t.get(refJuego);
    if (!jSnap.exists) throw new Error("El juego no está listo.");
    const j = jSnap.data();
    if (j.fase !== FASES.JUEGO) throw new Error("La partida no está en juego.");
    if (j.modoCarta !== "tiempo") throw new Error("El paso por tiempo no está activo.");
    if (j.terminada) throw new Error("La ronda ya terminó.");

    const ahora = Date.now();
    if (pausado) {
      if (j.cartaPausada) return { pausada: true, restanteMs: Number(j.restanteCartaMs) || 0 };
      if (j.anuncio && j.anuncio.abierto) throw new Error("Hay un reclamo abierto; espera a cerrarlo.");
      const restanteMs = Math.max(0, (Number(j.proximaCartaEn) || 0) - ahora);
      t.set(refJuego, { cartaPausada: true, restanteCartaMs: restanteMs }, { merge: true });
      return { pausada: true, restanteMs };
    }

    if (!j.cartaPausada) return { pausada: false, restanteMs: 0 };
    const restanteMs = Math.max(0, Number(j.restanteCartaMs) || 0);
    const proximaCartaEn = ahora + restanteMs;
    t.set(refJuego, {
      cartaPausada: false,
      restanteCartaMs: 0,
      proximaCartaEn
    }, { merge: true });
    return { pausada: false, restanteMs, proximaCartaEn };
  });
}
