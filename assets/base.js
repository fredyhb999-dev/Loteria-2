/* ============================================================
   Lotería 2 · arranque de la base
   Conecta con Firestore, crea juego/principal si falta, migra
   los datos del modelo anterior y avisa cuando todo está listo.
   ============================================================ */

window.LOT2_LISTO = null;
window.LOT2_ERROR = null;

function cuandoLot2Listo(fn) {
  if (window.LOT2_LISTO) fn(window.LOT2_LISTO);
  else window.addEventListener("lot2-listo", (ev) => fn(ev.detail), { once: true });
}

function cuandoLot2Error(fn) {
  if (window.LOT2_ERROR) fn(window.LOT2_ERROR);
  else window.addEventListener("lot2-error", (ev) => fn(ev.detail), { once: true });
}

/* ---------- migración del modelo anterior (gente y tableros sueltos) ---------- */

async function migrarDatosLegados(store, juego) {
  const db = store.db;
  const rn = Number(juego.ronda) || 1;
  const [genteSnap, tabSnap] = await Promise.all([
    db.collection(COL.gente).get(),
    db.collection(COL.tableros).get()
  ]);

  const gente = {};
  genteSnap.forEach((d) => { gente[d.id] = { ...d.data() }; });

  const boards = [];
  tabSnap.forEach((d) => { boards.push({ id: d.id, ...d.data() }); });
  const tablasPorDueno = {};
  for (const b of boards) {
    if (!b || !b.dueno || !gente[b.dueno]) continue;
    if (Number(b.ronda) !== rn) continue;
    if (!tablasPorDueno[b.dueno]) tablasPorDueno[b.dueno] = [];
    tablasPorDueno[b.dueno].push(b);
  }

  const ahora = Date.now();
  const nuevaGente = {};
  const mapaTableros = {};
  for (const [id, raw] of Object.entries(gente)) {
    const g = { ...raw };
    g.saldo = Number(g.saldo) || 0;
    g.premios = Number(g.premios) || 0;
    g.entro = !!g.entro;
    g.listo = !!g.listo;
    g.fuera = !!g.fuera;
    const lista = tablasPorDueno[id] || [];
    lista.sort((a, b) =>
      (Number(a.compradaEn) || 0) - (Number(b.compradaEn) || 0) ||
      String(a.id).localeCompare(String(b.id))
    );
    g.tablerosRonda = lista.length;
    g.rondaTableros = lista.length ? rn : 0;
    g.aportado = lista.reduce((s, b) => s + (Number(b.precio) || 0), 0);
    nuevaGente[id] = g;
    lista.forEach((b, i) => {
      const seq = i + 1;
      mapaTableros[b.id] = { boardId: `${idTablero(id, rn)}#${seq}`, seq };
    });
  }

  const batch = db.batch();
  const { id: _id, ...baseJuego } = juego;
  const anuncio = baseJuego.anuncio && Array.isArray(baseJuego.anuncio.reclamos)
    ? {
      ...baseJuego.anuncio,
      reclamos: baseJuego.anuncio.reclamos.map((x) => {
        const mapa = x && mapaTableros[x.boardId];
        return mapa ? { ...x, boardId: mapa.boardId, seq: mapa.seq } : x;
      })
    }
    : baseJuego.anuncio;
  batch.set(db.collection(COL.juego).doc("principal"), {
    ...baseJuego,
    modelo: MODELO_DATOS,
    gente: nuevaGente,
    ...(baseJuego.anuncio !== undefined ? { anuncio } : {})
  });

  for (const [id, lista] of Object.entries(tablasPorDueno)) {
    const tablas = lista.map((b, i) => {
      const celdas = Array.isArray(b.celdas) ? b.celdas.map(Number) : [];
      return {
        seq: i + 1,
        celdas,
        marcas: Array.isArray(b.marcas) ? b.marcas.map(Boolean) : Array(celdas.length).fill(false),
        precio: Number(b.precio) || 0,
        compradaEn: Number(b.compradaEn) || 0
      };
    });
    batch.set(db.collection(COL.tableros).doc(idTablero(id, rn)), {
      modelo: MODELO_DATOS,
      dueno: id,
      ronda: rn,
      tablas,
      actualizadaEn: ahora
    });
  }

  genteSnap.forEach((d) => batch.delete(d.ref));
  tabSnap.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return store.getJuego(true);
}

(function () {
  const estados = document.querySelectorAll("[data-estado-base]");

  function pintarEstado(texto, tipo) {
    estados.forEach((el) => {
      el.textContent = texto;
      if (tipo) el.dataset.tipo = tipo;
      else delete el.dataset.tipo;
    });
  }

  function pintarDato(selector, valor) {
    document.querySelectorAll(selector).forEach((el) => { el.textContent = valor; });
  }

  function avisarError(error, detalle) {
    pintarEstado("Sin conexión con la base", "error");
    pintarErrorBase(detalle);
    document.body.dataset.base = "error";
    window.LOT2_ERROR = { error, detalle };
    window.dispatchEvent(new CustomEvent("lot2-error", { detail: window.LOT2_ERROR }));
  }

  (async function () {
    pintarEstado("Conectando con la base…");
    const store = await abrirStore();

    if (!store || store.error) {
      avisarError((store && store.error) || "sin-conexion", store && store.detalle);
      return;
    }

    window.LOT2_STORE = store;

    try {
      let juego = await store.getJuego();
      if (!juego) {
        await store.setJuego(juegoInicial());
        juego = await store.getJuego(true);
      } else if (Number(juego.modelo || 0) < MODELO_DATOS) {
        juego = await migrarDatosLegados(store, juego);
      }

      pintarEstado("Base conectada", "ok");
      pintarDato("[data-proyecto]", FBCFG.projectId);
      document.body.dataset.base = "ok";

      window.LOT2_LISTO = { store, juego };
      window.dispatchEvent(new CustomEvent("lot2-listo", { detail: window.LOT2_LISTO }));
    } catch (e) {
      avisarError("sin-escritura", e.message);
    }
  })();
})();
