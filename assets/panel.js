/* ============================================================
   Lotería 2 · panel de configuración
   Invitados, encargado, ajustes y juego nuevo. Sin controles en vivo.
   ============================================================ */

let store = null;
let juego = null;
let gente = {};
let genteListo = false;
let juegoListo = false;
let ajustesCargados = false;
let ocupado = false;

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const NOMBRE_FASE = {
  [FASES.ENTRADA]: "Entrada abierta",
  [FASES.TABLAS]: "Compra de tablas",
  [FASES.MODOS]: "Eligiendo modos",
  [FASES.CUENTA]: "Cuenta regresiva",
  [FASES.JUEGO]: "Partida en curso",
  [FASES.TERMINADA]: "Ronda terminada"
};

function urlEntrada() {
  return new URL("index.html", location.href).href;
}

function avisoEn(id, texto, tipo = "") {
  const caja = document.getElementById(id);
  if (!caja) return;
  if (!texto) {
    caja.hidden = true;
    caja.textContent = "";
    return;
  }
  caja.hidden = false;
  caja.textContent = texto;
  caja.dataset.tipo = tipo;
  clearTimeout(avisoEn._t);
  avisoEn._t = setTimeout(() => { caja.hidden = true; }, 5000);
}

function ordenarGente() {
  return Object.entries(gente || {})
    .map(([id, g]) => ({ id, ...g }))
    .sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", { sensitivity: "base" }));
}

function faseActual() {
  return (juego && juego.fase) || FASES.ENTRADA;
}

function listo() {
  return !!(store && juego);
}

function puedeEditarGente() {
  return listo() && !ocupado && (faseActual() === FASES.ENTRADA || faseActual() === FASES.TERMINADA);
}

function adminActual() {
  const id = juego && juego.adminId;
  return id && gente[id] ? { id, ...gente[id] } : null;
}

function idUnico(nombre, mapa = gente) {
  const base = claveNombre(nombre);
  let id = base;
  let n = 2;
  while (mapa[id]) id = `${base}-${n++}`;
  return id;
}

/* ---------- ajustes: carga inicial de controles ---------- */

function cargarAjustes(forzar = false) {
  if (!juego) return;
  if (ajustesCargados && !forzar) return;
  const p = porcentajesBaseDe(juego);
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  set("precioTabla", precioTablaDe(juego));
  ORDEN_MODOS.forEach((id) => set("pct" + id.charAt(0).toUpperCase() + id.slice(1), p[id] != null ? p[id] : 0));
  set("pctAbsoluto", p.absoluto != null ? p.absoluto : 0);
  set("modoCarta", juego.modoCarta === "tiempo" ? "tiempo" : "manual");
  set("segundosCarta", segundosDeCarta(juego));
  set("rimasVersion", Number(juego.rimasVersion) === 1 ? "1" : "2");
  set("vozTele", juego.voz === "masculina" ? "masculina" : "femenina");
  const selRev = $("#reversoCarta");
  if (selRev && !selRev.dataset.listo) {
    selRev.innerHTML = REVERSOS.map((r) => `<option value="${r.id}">${r.nombre}</option>`).join("");
    selRev.dataset.listo = "1";
  }
  set("reversoCarta", String(Number(juego.reverso) || AJUSTES_POR_DEFECTO.reverso));
  ajustesCargados = true;
}

/* ---------- pintar ---------- */

function pintarInvitados(puedeGente) {
  const lista = $("#listaInvitados");
  if (!lista) return;
  const todos = ordenarGente();
  const encargadoId = juego && juego.adminId;
  lista.innerHTML = todos.length
    ? todos.map((g) => {
      const marcas = [];
      if (g.id === encargadoId) marcas.push("Encargado");
      if (g.entro) marcas.push("Ya entró");
      return `
        <li class="gente-item">
          <div class="gente-datos">
            <b>${esc(g.nombre)}</b>
            <small>${fmtNum(g.saldo)} SC · premios ${fmtNum(g.premios)} SC${marcas.length ? " · " + marcas.join(" · ") : ""}</small>
          </div>
          <button class="btn peligro btn-chico" type="button" data-quitar="${esc(g.id)}" ${puedeGente ? "" : "disabled"}>Quitar</button>
        </li>`;
    }).join("")
    : `<li class="vacio">Todavía no hay invitados. Agrega el primero.</li>`;
}

function pintarAdmin() {
  const sel = $("#adminSelect");
  const actual = adminActual();
  const todos = ordenarGente();
  const fredy = todos.find((g) => claveNombre(g.nombre) === "fredy");

  if (sel) {
    const prev = sel.value;
    sel.innerHTML = todos.length
      ? todos.map((g) => `<option value="${esc(g.id)}">${esc(g.nombre || g.id)}</option>`).join("")
      : `<option value="">No hay invitados registrados</option>`;
    const elegido = prev && todos.some((g) => g.id === prev)
      ? prev
      : (actual ? actual.id : ((fredy && fredy.id) || (todos[0] && todos[0].id) || ""));
    sel.value = elegido;
    sel.disabled = !listo() || !todos.length;
  }

  const nota = $("#adminActual");
  if (nota) {
    nota.textContent = actual
      ? `Encargado actual: ${actual.nombre}.`
      : "Sin encargado: elige uno para que pueda controlar la partida.";
  }

  const asignar = $("#btnAsignarAdmin");
  if (asignar) {
    const elegido = sel ? sel.value : "";
    const cambio = !!(actual && elegido && elegido !== actual.id);
    asignar.textContent = cambio ? "Transferir encargado" : "Asignar encargado";
    asignar.disabled = !listo() || ocupado || !elegido || !gente[elegido] || !!(actual && elegido === actual.id);
  }
}

function pintarNotas() {
  const modoSel = $("#modoCarta");
  const segsInput = $("#segundosCarta");
  const modo = modoSel ? modoSel.value : "manual";
  if (segsInput) segsInput.disabled = !listo() || ocupado || modo !== "tiempo";
  const segs = segsInput ? (Math.trunc(Number(segsInput.value)) || SEGUNDOS_CARTA_POR_DEFECTO) : SEGUNDOS_CARTA_POR_DEFECTO;
  const notaModo = $("#notaModoCarta");
  if (notaModo) {
    notaModo.textContent = modo === "tiempo"
      ? `Por tiempo: la siguiente carta sale sola cada ${segs} segundos y el encargado puede pausar.`
      : "Manual: el encargado saca cada carta desde su celular.";
  }

  const selV = $("#rimasVersion");
  const selZ = $("#vozTele");
  const v = selV ? selV.value : "2";
  const z = selZ ? selZ.value : "femenina";
  const notaRimas = $("#notaRimasVoz");
  if (notaRimas) notaRimas.textContent = `La tele usa la versión ${v} con voz ${z === "masculina" ? "masculina" : "femenina"}.`;

  const selRev = $("#reversoCarta");
  const guardado = Number(juego && juego.reverso) || AJUSTES_POR_DEFECTO.reverso;
  const elegido = selRev ? (Number(selRev.value) || guardado) : guardado;
  const prev = $("#previewReverso");
  if (prev) prev.src = archivoReverso(elegido);
  const notaRev = $("#notaReverso");
  if (notaRev) {
    notaRev.textContent = elegido === guardado
      ? `La tele usa el Reverso ${guardado}.`
      : `Se usará el Reverso ${elegido} al guardar.`;
  }
}

function pintar() {
  if (!genteListo || !juegoListo) return;
  const todos = ordenarGente();
  const entradosN = todos.filter((g) => g.entro).length;
  const ronda = Number(juego && juego.ronda) || 1;
  const fase = faseActual();

  $$("[data-total]").forEach((el) => { el.textContent = todos.length; });
  $$("[data-entro]").forEach((el) => { el.textContent = entradosN; });
  $$("[data-ronda]").forEach((el) => { el.textContent = ronda; });
  const estadoEl = $("#estadoPanel");
  if (estadoEl) estadoEl.textContent = `Estado actual: ronda ${ronda} · ${NOMBRE_FASE[fase] || fase}.`;

  const puedeGente = puedeEditarGente();
  const notaInv = $("#notaInvitados");
  if (notaInv) {
    notaInv.textContent = puedeGente
      ? "Puedes agregar o quitar invitados. Al quitar a alguien también se borran sus tablas."
      : "Los invitados solo se pueden agregar o quitar en la entrada o cuando la ronda terminó.";
  }

  pintarInvitados(puedeGente);
  const form = $("#formInvitado");
  if (form) {
    form.querySelectorAll("input, button").forEach((el) => { el.disabled = !puedeGente; });
  }
  const vaciar = $("#btnVaciar");
  if (vaciar) vaciar.disabled = !puedeGente || !todos.length;

  pintarAdmin();

  const habilitado = listo() && !ocupado && (fase === FASES.ENTRADA || fase === FASES.TERMINADA);
  ["precioTabla", "pctLinea", "pctEsquina", "pctTache", "pctMarco", "pctAbsoluto", "btnGuardarPrecio", "btnGuardarPct"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.disabled = !habilitado;
  });
  const notaAjustes = $("#notaAjustes");
  if (notaAjustes) {
    notaAjustes.textContent = habilitado
      ? "El precio y los porcentajes se aplican a la próxima ronda."
      : "El precio y los porcentajes solo se pueden cambiar en la entrada o cuando la ronda terminó.";
  }

  ["modoCarta", "segundosCarta", "btnGuardarModoCarta", "rimasVersion", "vozTele", "btnGuardarRimasVoz", "reversoCarta", "btnGuardarReverso"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.disabled = !listo() || ocupado;
  });
  const btnNuevo = $("#btnComenzarJuego");
  if (btnNuevo) btnNuevo.disabled = !listo() || ocupado;
  pintarNotas();
}

/* ---------- acciones: invitados ---------- */

async function agregarInvitado(e) {
  e.preventDefault();
  if (!puedeEditarGente()) return;
  const input = $("#nombreInvitado");
  const nombre = String(input && input.value || "").trim().replace(/\s+/g, " ");
  if (!nombre) {
    avisoEn("avisoPanel", "Escribe el nombre del invitado.", "error");
    return;
  }
  const dup = ordenarGente().find((g) => claveNombre(g.nombre) === claveNombre(nombre));
  if (dup) {
    avisoEn("avisoPanel", "Ya existe un invitado con ese nombre.", "error");
    return;
  }
  ocupado = true;
  pintar();
  try {
    const r = await store.transaccionJuego(async ({ tx, ref, j, ahora }) => {
      const fase = j.fase || FASES.ENTRADA;
      if (fase !== FASES.ENTRADA && fase !== FASES.TERMINADA) {
        throw new Error("Los invitados solo se pueden agregar en la entrada o cuando la ronda terminó.");
      }
      const actual = genteDelJuego(j);
      const existe = Object.values(actual).some((g) => claveNombre(g.nombre) === claveNombre(nombre));
      if (existe) throw new Error("Ya existe un invitado con ese nombre.");
      const id = idUnico(nombre, actual);
      const genteNueva = {
        ...actual,
        [id]: {
          nombre,
          saldo: saldoInicialDe(j),
          premios: 0,
          entro: false,
          listo: false,
          fuera: false,
          tablerosRonda: 0,
          rondaTableros: 0,
          aportado: 0,
          creado: ahora
        }
      };
      const datos = { gente: genteNueva };
      if (!j.adminId && claveNombre(nombre) === "fredy") {
        datos.adminId = id;
        datos.adminEn = ahora;
      }
      guardarJuegoEnTx(tx, ref, j, datos);
      return { id, nombre };
    });
    if (input) input.value = "";
    avisoEn("avisoPanel", `${r.nombre} se agregó a la lista.`, "ok");
  } catch (err) {
    avisoEn("avisoPanel", err.message || "No se pudo agregar.", "error");
  }
  ocupado = false;
  pintar();
}

async function quitarInvitado(id) {
  if (!puedeEditarGente()) return;
  const g = gente[id];
  if (!g) return;
  if (!confirm(`¿Quitar a ${g.nombre} de la lista? También se borran sus tablas.`)) return;
  ocupado = true;
  pintar();
  try {
    await store.transaccionJuego(async ({ tx, ref, j, ahora }) => {
      const fase = j.fase || FASES.ENTRADA;
      if (fase !== FASES.ENTRADA && fase !== FASES.TERMINADA) {
        throw new Error("Los invitados solo se pueden quitar en la entrada o cuando la ronda terminó.");
      }
      const mapa = { ...genteDelJuego(j) };
      const actual = mapa[id];
      if (!actual) return false;
      delete mapa[id];
      const rn = Number(j.ronda) || 1;
      if (fase !== FASES.TERMINADA && Number(actual.rondaTableros) === rn && (Number(actual.tablerosRonda) || 0) > 0) {
        tx.delete(store.refTablero(id, rn));
      }
      const datos = { gente: mapa };
      if (j.adminId === id) {
        datos.adminId = null;
        datos.adminEn = ahora;
      }
      guardarJuegoEnTx(tx, ref, j, datos);
      return true;
    });
    avisoEn("avisoPanel", `${g.nombre} salió de la lista.`, "ok");
  } catch (err) {
    avisoEn("avisoPanel", err.message || "No se pudo quitar.", "error");
  }
  ocupado = false;
  pintar();
}

async function vaciarLista() {
  if (!puedeEditarGente()) return;
  const ids = Object.keys(gente || {});
  if (!ids.length) return;
  if (!confirm("¿Vaciar la lista de invitados? Se borrarán todos los invitados y sus tablas.")) return;
  ocupado = true;
  pintar();
  try {
    await store.transaccionJuego(async ({ tx, ref, j, ahora }) => {
      const fase = j.fase || FASES.ENTRADA;
      if (fase !== FASES.ENTRADA && fase !== FASES.TERMINADA) {
        throw new Error("Los invitados solo se pueden quitar en la entrada o cuando la ronda terminó.");
      }
      const mapa = genteDelJuego(j);
      if (!Object.keys(mapa).length) return false;
      const rn = Number(j.ronda) || 1;
      if (fase !== FASES.TERMINADA) {
        for (const [id, g] of Object.entries(mapa)) {
          if (Number(g.rondaTableros) === rn && (Number(g.tablerosRonda) || 0) > 0) {
            tx.delete(store.refTablero(id, rn));
          }
        }
      }
      const datos = { gente: {} };
      if (j.adminId) {
        datos.adminId = null;
        datos.adminEn = ahora;
      }
      guardarJuegoEnTx(tx, ref, j, datos);
      return true;
    });
    avisoEn("avisoPanel", "La lista quedó vacía.", "ok");
  } catch (err) {
    avisoEn("avisoPanel", err.message || "No se pudo vaciar la lista.", "error");
  }
  ocupado = false;
  pintar();
}

/* ---------- acciones: encargado ---------- */

async function asignarEncargado() {
  if (!listo() || ocupado) return;
  const sel = $("#adminSelect");
  const id = sel && sel.value;
  if (!id || !gente[id]) return;
  const actual = juego.adminId;
  if (actual && actual !== id && !confirm(`¿Transferir el encargado a ${gente[id].nombre}?`)) return;
  ocupado = true;
  pintar();
  try {
    await store.transaccionJuego(async ({ tx, ref, j, ahora }) => {
      if (!genteDelJuego(j)[id]) throw new Error("Ese invitado ya no está en la lista.");
      guardarJuegoEnTx(tx, ref, j, { adminId: id, adminEn: ahora });
    });
    avisoEn("avisoPanel", `Encargado: ${gente[id].nombre}.`, "ok");
  } catch (err) {
    avisoEn("avisoPanel", err.message || "No se pudo asignar.", "error");
  }
  ocupado = false;
  pintar();
}

/* ---------- acciones: ajustes ---------- */

async function guardarPrecio() {
  if (!listo() || ocupado) return;
  const n = Math.trunc(Number($("#precioTabla").value));
  if (!Number.isFinite(n) || n < 0) {
    avisoEn("avisoAjustes", "Escribe un precio válido.", "error");
    return;
  }
  ocupado = true;
  pintar();
  try {
    await store.setJuego({ precioTabla: n });
    avisoEn("avisoAjustes", `Precio de la tabla: ${fmtNum(n)} SC.`, "ok");
  } catch (err) {
    avisoEn("avisoAjustes", err.message || "No se pudo guardar el precio.", "error");
  }
  ocupado = false;
  pintar();
}

async function guardarPorcentajes() {
  if (!listo() || ocupado) return;
  const val = (id) => Math.trunc(Number($(id).value));
  const p = {
    linea: val("#pctLinea"),
    esquina: val("#pctEsquina"),
    tache: val("#pctTache"),
    marco: val("#pctMarco"),
    absoluto: val("#pctAbsoluto")
  };
  if (Object.values(p).some((n) => !Number.isFinite(n) || n < 0)) {
    avisoEn("avisoAjustes", "Escribe porcentajes enteros mayores o iguales a 0.", "error");
    return;
  }
  const v = validarPorcentajes(p);
  if (!v.ok) {
    avisoEn("avisoAjustes", "Los cuatro modos más la Llena deben sumar 100 % y cada modo debe valer menos que la Llena.", "error");
    return;
  }
  ocupado = true;
  pintar();
  try {
    await store.setJuego({ porcentajes: p });
    avisoEn("avisoAjustes", "Porcentajes guardados.", "ok");
  } catch (err) {
    avisoEn("avisoAjustes", err.message || "No se pudieron guardar los porcentajes.", "error");
  }
  ocupado = false;
  pintar();
}

async function guardarModo() {
  if (!listo() || ocupado) return;
  const modo = $("#modoCarta").value === "tiempo" ? "tiempo" : "manual";
  const segs = Math.trunc(Number($("#segundosCarta").value));
  if (modo === "tiempo" && (!Number.isFinite(segs) || segs < SEGUNDOS_CARTA_MIN || segs > SEGUNDOS_CARTA_MAX)) {
    avisoEn("avisoAjustes", `Elige de ${SEGUNDOS_CARTA_MIN} a ${SEGUNDOS_CARTA_MAX} segundos.`, "error");
    return;
  }
  ocupado = true;
  pintar();
  try {
    const r = await guardarModoCarta(store, { modo, segundos: segs });
    if ($("#segundosCarta")) $("#segundosCarta").value = r.segundos;
    avisoEn("avisoAjustes", r.modo === "tiempo"
      ? `Paso por tiempo: una carta cada ${r.segundos} segundos.`
      : "Paso manual guardado.", "ok");
  } catch (err) {
    avisoEn("avisoAjustes", err.message || "No se pudo guardar el paso de cartas.", "error");
  }
  ocupado = false;
  pintar();
}

async function guardarRimasVoz() {
  if (!listo() || ocupado) return;
  const version = Number($("#rimasVersion").value);
  const voz = $("#vozTele").value;
  if (version !== 1 && version !== 2) {
    avisoEn("avisoAjustes", "Elige una versión de rimas.", "error");
    return;
  }
  if (voz !== "femenina" && voz !== "masculina") {
    avisoEn("avisoAjustes", "Elige una voz para la tele.", "error");
    return;
  }
  ocupado = true;
  pintar();
  try {
    await store.setJuego({ rimasVersion: version, voz });
    avisoEn("avisoAjustes", `La tele usará la versión ${version} con voz ${voz === "masculina" ? "masculina" : "femenina"}.`, "ok");
  } catch (err) {
    avisoEn("avisoAjustes", err.message || "No se pudo guardar.", "error");
  }
  ocupado = false;
  pintar();
}

async function guardarReverso() {
  if (!listo() || ocupado) return;
  const rev = Number($("#reversoCarta").value);
  if (!REVERSOS.some((r) => r.id === rev)) {
    avisoEn("avisoAjustes", "Elige un reverso válido.", "error");
    return;
  }
  ocupado = true;
  pintar();
  try {
    await store.setJuego({ reverso: rev });
    avisoEn("avisoAjustes", `La tele usará el Reverso ${rev}.`, "ok");
  } catch (err) {
    avisoEn("avisoAjustes", err.message || "No se pudo guardar el reverso.", "error");
  }
  ocupado = false;
  pintar();
}

/* ---------- acciones: juego nuevo y enlace ---------- */

async function nuevaPartida() {
  if (!listo() || ocupado) return;
  if (!confirm("¿Comenzar un juego nuevo? Se borrarán todas las tablas y se reiniciarán los saldos y premios.")) return;
  if (!confirm(`Se devuelve el saldo de todos a ${fmtNum(saldoInicialDe(juego))} SC y se borran los premios. ¿Seguro?`)) return;
  ocupado = true;
  pintar();
  try {
    await comenzarJuego(store);
    cargarAjustes(true);
    avisoEn("avisoNueva", "Juego nuevo listo. Todos vuelven a la entrada.", "ok");
  } catch (err) {
    avisoEn("avisoNueva", err.message || "No se pudo reiniciar el juego.", "error");
  }
  ocupado = false;
  pintar();
}

async function copiarEnlace() {
  const url = urlEntrada();
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
    } else {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    avisoEn("avisoPanel", "Enlace copiado.", "ok");
  } catch (e) {
    avisoEn("avisoPanel", "No se pudo copiar. Copia el enlace manualmente.", "error");
  }
}

/* ---------- eventos ---------- */

const formInvitado = $("#formInvitado");
if (formInvitado) formInvitado.addEventListener("submit", agregarInvitado);

const listaInvitados = $("#listaInvitados");
if (listaInvitados) {
  listaInvitados.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quitar]");
    if (!btn || btn.disabled) return;
    quitarInvitado(btn.dataset.quitar);
  });
}

const btnVaciar = $("#btnVaciar");
if (btnVaciar) btnVaciar.addEventListener("click", vaciarLista);

const btnAsignarAdmin = $("#btnAsignarAdmin");
if (btnAsignarAdmin) btnAsignarAdmin.addEventListener("click", asignarEncargado);

const adminSelect = $("#adminSelect");
if (adminSelect) adminSelect.addEventListener("change", () => pintar());

const btnGuardarPrecio = $("#btnGuardarPrecio");
if (btnGuardarPrecio) btnGuardarPrecio.addEventListener("click", guardarPrecio);

const btnGuardarPct = $("#btnGuardarPct");
if (btnGuardarPct) btnGuardarPct.addEventListener("click", guardarPorcentajes);

const btnGuardarModoCarta = $("#btnGuardarModoCarta");
if (btnGuardarModoCarta) btnGuardarModoCarta.addEventListener("click", guardarModo);

const modoCarta = $("#modoCarta");
if (modoCarta) modoCarta.addEventListener("change", pintarNotas);

const segundosCarta = $("#segundosCarta");
if (segundosCarta) segundosCarta.addEventListener("input", pintarNotas);

const btnGuardarRimasVoz = $("#btnGuardarRimasVoz");
if (btnGuardarRimasVoz) btnGuardarRimasVoz.addEventListener("click", guardarRimasVoz);

const rimasVersion = $("#rimasVersion");
if (rimasVersion) rimasVersion.addEventListener("change", pintarNotas);

const vozTele = $("#vozTele");
if (vozTele) vozTele.addEventListener("change", pintarNotas);

const reversoCarta = $("#reversoCarta");
if (reversoCarta) reversoCarta.addEventListener("change", pintarNotas);

const btnGuardarReverso = $("#btnGuardarReverso");
if (btnGuardarReverso) btnGuardarReverso.addEventListener("click", guardarReverso);

const btnComenzarJuego = $("#btnComenzarJuego");
if (btnComenzarJuego) btnComenzarJuego.addEventListener("click", nuevaPartida);

const btnCopiar = $("#btnCopiar");
if (btnCopiar) btnCopiar.addEventListener("click", copiarEnlace);

/* ---------- arranque ---------- */

cuandoLot2Listo((detalle) => {
  store = detalle.store;
  juego = detalle.juego || null;
  gente = genteDelJuego(juego);
  juegoListo = !!juego;
  genteListo = !!juego;
  const urlEl = $("#urlEntrada");
  if (urlEl) urlEl.textContent = urlEntrada();
  cargarAjustes(true);

  store.juego((j) => {
    if (j) {
      juego = j;
      gente = genteDelJuego(j);
    }
    juegoListo = true;
    genteListo = true;
    cargarAjustes();
    pintar();
  });
  pintar();
});

cuandoLot2Error(() => {
  const estadoEl = $("#estadoPanel");
  if (estadoEl) estadoEl.textContent = "Sin conexión con la base. Revisa los permisos de Firestore.";
  ["#formInvitado", "#btnVaciar", "#adminSelect", "#btnAsignarAdmin", "#btnComenzarJuego", "#btnCopiar"].forEach((sel) => {
    const el = $(sel);
    if (el) el.disabled = true;
  });
});
