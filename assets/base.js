/* ============================================================
   Lotería 2 · arranque de la base
   Conecta con Firestore, crea juego/principal si falta y avisa
   a la página cuando todo está listo.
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
        juego = await store.getJuego();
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
