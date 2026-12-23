/* ============================================================
   Lotería 2 · entrada
   El invitado elige su nombre y marca su entrada a la ronda.
   ============================================================ */

let store = null;
let juego = null;
let gente = {};
let genteListo = false;
let juegoListo = false;
let yo = localStorage.getItem("lot2_yo") || null;
let guardando = false;
let errorEntrada = "";

function cont() {
  return document.getElementById("entradaContenido");
}

function urlJuego() {
  return new URL("juego.html", location.href).href;
}

function faseActual() {
  return (juego && juego.fase) || FASES.ENTRADA;
}

function irAlJuego(id) {
  if (!id || !gente[id]) return;
  localStorage.setItem("lot2_yo", id);
  yo = id;
  location.href = urlJuego();
}

function pintar() {
  const caja = cont();
  if (!caja || !genteListo || !juegoListo) return;

  const todos = Object.entries(gente || {})
    .map(([id, g]) => ({ id, ...g }))
    .sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", { sensitivity: "base" }));

  const errorHtml = errorEntrada
    ? `<p class="aviso-panel" data-tipo="error">${esc(errorEntrada)}</p>`
    : "";

  if (!todos.length) {
    caja.innerHTML = `
      <h2>¿Quién eres?</h2>
      <p class="micro">Todavía no hay invitados registrados. Pídele al organizador que te agregue.</p>`;
    return;
  }

  if (faseActual() !== FASES.ENTRADA) {
    const g = yo && gente[yo];
    const dentro = todos.filter((x) => x.entro);
    if (g && g.entro) {
      caja.innerHTML = `
        <h2>Hola, ${esc(g.nombre)}</h2>
        <p class="micro">La entrada ya cerró y tu lugar está guardado.</p>
        <div class="acciones-entrada">
          <a class="btn oro btn-ancho" href="${esc(urlJuego())}">Ir a mi tabla</a>
          <button class="btn fantasma btn-ancho" type="button" id="btnCambiar">No soy yo</button>
        </div>`;
    } else {
      caja.innerHTML = `
        <h2>La entrada ya cerró</h2>
        <p class="micro">${g ? `Hola, ${esc(g.nombre)}. ` : ""}Ya no se puede entrar a esta ronda.</p>
        ${dentro.length ? `
          <p class="micro">Si ya estabas dentro, elige tu nombre para continuar.</p>
          <div class="lista-nombres">
            ${dentro.map((x) => `<button class="btn-nombre" type="button" data-continuar="${esc(x.id)}">${esc(x.nombre)}</button>`).join("")}
          </div>` : ""}
        ${yo ? `<div class="acciones-entrada"><button class="btn fantasma btn-ancho" type="button" id="btnCambiar">No soy yo</button></div>` : ""}`;
    }
    const cambiar = document.getElementById("btnCambiar");
    if (cambiar) cambiar.addEventListener("click", () => {
      localStorage.removeItem("lot2_yo");
      yo = null;
      errorEntrada = "";
      pintar();
    });
    caja.querySelectorAll("[data-continuar]").forEach((btn) => {
      btn.addEventListener("click", () => irAlJuego(btn.dataset.continuar));
    });
    return;
  }

  if (yo && !gente[yo]) {
    localStorage.removeItem("lot2_yo");
    yo = null;
  }

  if (yo && gente[yo]) {
    const g = gente[yo];
    caja.innerHTML = `
      <h2>Hola, ${esc(g.nombre)}</h2>
      <p class="micro">${g.entro ? "Ya estás dentro de la ronda." : "Elige entrar para apartar tu lugar."}</p>
      ${errorHtml}
      <div class="acciones-entrada">
        <button class="btn oro btn-ancho" type="button" id="btnEntrar" ${guardando ? "disabled" : ""}>${guardando ? "Entrando…" : (g.entro ? "Ir a mi tabla" : "Entrar a la partida")}</button>
        <button class="btn fantasma btn-ancho" type="button" id="btnCambiar" ${guardando ? "disabled" : ""}>No soy yo</button>
      </div>`;

    const entrarBtn = document.getElementById("btnEntrar");
    if (entrarBtn) entrarBtn.addEventListener("click", () => {
      if (gente[yo] && gente[yo].entro) irAlJuego(yo);
      else entrar(yo);
    });

    const cambiar = document.getElementById("btnCambiar");
    if (cambiar) cambiar.addEventListener("click", async () => {
      if (guardando) return;
      try {
        await salirDeEntrada(store, { guestId: yo });
      } catch (e) {}
      localStorage.removeItem("lot2_yo");
      yo = null;
      errorEntrada = "";
      pintar();
    });
    return;
  }

  caja.innerHTML = `
    <h2>¿Quién eres?</h2>
    <p class="micro">Elige tu nombre de la lista.</p>
    ${errorHtml}
    <div class="lista-nombres">
      ${todos.map((g) => `<button class="btn-nombre" type="button" data-id="${esc(g.id)}" ${guardando ? "disabled" : ""}>${esc(g.nombre)}${g.entro ? " · ya entró" : ""}</button>`).join("")}
    </div>`;

  caja.querySelectorAll("[data-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      if (gente[id] && gente[id].entro) irAlJuego(id);
      else entrar(id);
    });
  });
}

async function entrar(id) {
  if (guardando || !store || !id) return;
  guardando = true;
  errorEntrada = "";
  pintar();
  try {
    const db = store.db;
    const refJuego = db.collection(COL.juego).doc("principal");
    const refGente = db.collection(COL.gente).doc(id);
    await db.runTransaction(async (t) => {
      const jSnap = await t.get(refJuego);
      const gSnap = await t.get(refGente);
      if (!jSnap.exists) throw new Error("El juego no está listo.");
      if (!gSnap.exists) throw new Error("No encontramos ese nombre en la lista.");
      if (jSnap.data().fase !== FASES.ENTRADA) throw new Error("La entrada ya cerró.");
      t.set(refGente, {
        entro: true,
        entradoEn: Date.now(),
        listo: false,
        fuera: false
      }, { merge: true });
    });
    localStorage.setItem("lot2_yo", id);
    yo = id;
    location.href = urlJuego();
  } catch (e) {
    guardando = false;
    errorEntrada = e.message || "No se pudo entrar. Revisa la conexión.";
    pintar();
  }
}

cuandoLot2Listo((detalle) => {
  store = detalle.store;
  juego = detalle.juego || null;
  juegoListo = true;
  store.juego((j) => {
    juego = j || juego;
    juegoListo = true;
    pintar();
  });
  store.gente((g) => {
    gente = g || {};
    genteListo = true;
    pintar();
  });
  pintar();
});

cuandoLot2Error(() => {
  const caja = cont();
  if (caja) {
    caja.innerHTML = `
      <h2>Sin conexión con la base</h2>
      <p class="micro">Pídele al organizador que revise la conexión.</p>`;
  }
});
