/* ============================================================
   Lotería 2 · jugador y control del encargado
   Entrada, compra de tablas, modos, cuenta, juego, reclamos y cierre.
   ============================================================ */

const app = document.getElementById("app");

let store = null;
let gente = {};
let misTablas = [];
let juego = null;
let genteListo = false;
let tablerosListo = false;
let juegoListo = false;
let yo = localStorage.getItem("lot2_yo") || null;

let claveTableros = "";
let lecturaEnCurso = "";

let cuentaTimer = null;
let cartaTimerJuego = null;

let seleccionModosUI = null;
let tableroIdx = 0;
let zoomNivel = 0;
const ZOOM_PCT = [100, 150, 225, 325];
let enJuegoActual = false;
let ignorarClick = false;
let suprimirClick = false;
let pressTimer = null;
let swipeStart = null;
let overlayAbiertaEn = 0;
let avisoJuegoTimer = null;

let autoMarca = localStorage.getItem("lot2_auto_marca") === "1";
let autoOcupado = false;
let autoPendiente = false;
let autoReclamoTimer = null;
let toquesNombre = 0;
let toquesNombreTimer = null;

const AUTO_RECLAMO_ESPERA_MS = 3000;

const ui = { ocupado: false, error: "" };

function claveTableroDe(j) {
  return `${Number(j && j.creada) || 0}:${yo || ""}:${Number(j && j.ronda) || 1}`;
}

function marcaKeyDe(j) {
  return `lot2_marcas_${Number(j && j.creada) || 0}_${yo || ""}_${Number(j && j.ronda) || 1}`;
}

function cantadasDeJuego() {
  return new Set((Array.isArray(juego && juego.cantadas) ? juego.cantadas : []).map(Number));
}

function leerMarcasGuardadas() {
  try {
    const raw = localStorage.getItem(marcaKeyDe(juego));
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return obj && typeof obj === "object" ? obj : null;
  } catch (e) {
    return null;
  }
}

function guardarMarcasLocales() {
  if (!juego) return;
  try {
    const obj = {};
    for (const t of misTablas) obj[t.seq] = (t.marcas || []).map(Boolean);
    localStorage.setItem(marcaKeyDe(juego), JSON.stringify(obj));
  } catch (e) {}
}

function normalizarTablasDoc(doc, ronda) {
  if (!doc || !Array.isArray(doc.tablas)) return [];
  const guardadas = leerMarcasGuardadas();
  const baseId = idTablero(yo, ronda);
  const lista = doc.tablas
    .filter((t) => t && Array.isArray(t.celdas))
    .slice()
    .sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
  return lista.map((t, i) => {
    const seq = Number(t.seq) || (i + 1);
    const celdas = t.celdas.map(Number);
    const guardada = guardadas && Array.isArray(guardadas[seq]) ? guardadas[seq] : null;
    let marcas;
    if (guardada && guardada.length === celdas.length) marcas = guardada.map(Boolean);
    else if (Array.isArray(t.marcas) && t.marcas.length === celdas.length) marcas = t.marcas.map(Boolean);
    else marcas = Array(celdas.length).fill(false);
    return {
      id: `${baseId}#${seq}`,
      seq,
      celdas,
      precio: Number(t.precio) || 0,
      compradaEn: Number(t.compradaEn) || 0,
      marcas
    };
  });
}

function asegurarTablero(j) {
  if (!j || !yo || !store) return;
  const clave = claveTableroDe(j);
  if (claveTableros && claveTableros !== clave) {
    claveTableros = "";
    misTablas = [];
  }
  if (lecturaEnCurso && lecturaEnCurso !== clave) lecturaEnCurso = "";
  const g = gente[yo];
  const fase = j.fase;
  const necesitaLeer = !!(g && g.entro && !g.fuera && !j.juegoTerminado &&
    [FASES.TABLAS, FASES.MODOS, FASES.CUENTA, FASES.JUEGO].includes(fase));
  if (!necesitaLeer) {
    lecturaEnCurso = "";
    claveTableros = "";
    if (misTablas.length) misTablas = [];
    tablerosListo = true;
    return;
  }
  if (claveTableros === clave || lecturaEnCurso === clave) return;
  const rn = Number(j.ronda) || 1;
  lecturaEnCurso = clave;
  tablerosListo = false;
  misTablas = [];
  store.getTablero(yo, rn).then((doc) => {
    if (lecturaEnCurso !== clave) return;
    lecturaEnCurso = "";
    claveTableros = clave;
    misTablas = normalizarTablasDoc(doc, rn);
    tablerosListo = true;
    pintar();
    autoIntentar();
  }).catch(() => {
    if (lecturaEnCurso !== clave) return;
    lecturaEnCurso = "";
    claveTableros = clave;
    misTablas = [];
    tablerosListo = true;
    pintar();
  });
}

function rondaN() {
  return Number(juego && juego.ronda) || 1;
}

function faseActual() {
  return (juego && juego.fase) || FASES.ENTRADA;
}

function esEncargado() {
  return !!(juego && juego.adminId && juego.adminId === yo && gente && gente[yo]);
}

function textoFase(fase, g) {
  if (g && g.fuera) return "Fuera de la ronda.";
  if (g && g.listo && fase === FASES.TABLAS) return "Estás listo. Esperando a los demás.";
  return {
    [FASES.ENTRADA]: "Ya estás dentro. Esperando a que el encargado cierre la entrada.",
    [FASES.TABLAS]: "Compra tus tablas y marca que estás listo.",
    [FASES.MODOS]: "El encargado está eligiendo los modos de la ronda.",
    [FASES.CUENTA]: "La partida está por comenzar.",
    [FASES.JUEGO]: "La partida está en curso.",
    [FASES.TERMINADA]: "La ronda terminó."
  }[fase] || "Cargando la ronda…";
}

function avisoJuego(texto) {
  const el = document.getElementById("avisoJuego");
  if (!el) return;
  el.textContent = texto;
  el.hidden = false;
  clearTimeout(avisoJuegoTimer);
  avisoJuegoTimer = setTimeout(() => { el.hidden = true; }, 3000);
}

/* ---------- tablas de solo lectura ---------- */

function tablerosHtml(misTableros) {
  if (!misTableros.length) {
    return `<div class="placeholder">Todavía no tienes tablas. Compra la primera.</div>`;
  }
  return `<div class="tableros">${misTableros.map((t, i) => `
    <article class="tablero">
      <div class="tablero-cab"><span>Tabla ${i + 1}</span><small>${(t.celdas || []).length} cartas</small></div>
      <div class="tablero-grid">
        ${(t.celdas || []).map((n) => `<div class="celda"><img src="${archivoCarta(n)}" alt="" loading="lazy"></div>`).join("")}
      </div>
    </article>`).join("")}</div>`;
}

/* ---------- tablero interactivo ---------- */

function juegoTableroHtml(misTableros, rn, fueraHtml) {
  if (!misTableros.length) {
    return `
      <section class="panel">
        <p class="kicker">Ronda ${rn}</p>
        <h1>Sin tablas</h1>
        <p class="micro">No tienes tablas en esta ronda.</p>
        ${fueraHtml}
      </section>`;
  }
  if (tableroIdx >= misTableros.length) tableroIdx = 0;
  if (tableroIdx < 0) tableroIdx = misTableros.length - 1;

  const t = misTableros[tableroIdx];
  const marcas = Array.isArray(t.marcas) ? t.marcas : [];
  const pct = ZOOM_PCT[zoomNivel];
  const celdas = (t.celdas || []).map((n, i) => `
    <div class="celda ${marcas[i] ? "marcada" : ""}" data-celda="${i}">
      <img src="${archivoCarta(n)}" alt="" loading="lazy">
      <span class="marca" aria-hidden="true">✓</span>
    </div>`).join("");
  const puntos = misTableros.map((_, i) => `
    <button class="punto ${i === tableroIdx ? "on" : ""}" type="button" data-accion="tablero" data-idx="${i}" aria-label="Tabla ${i + 1}"></button>`).join("");

  const a = juego && juego.anuncio;
  const abierto = !!(a && a.abierto);
  const yaReclamo = abierto && (a.reclamos || []).some((x) => x.boardId === t.id);
  const modosRonda = (juego && juego.modos) || {};
  const activosRonda = modosActivosDe(juego);
  const ganados = Object.keys(modosRonda).filter((k) => modosRonda[k] && activosRonda.includes(k));
  const ganadosHtml = ganados.length
    ? `<p class="micro">Ya ganados: ${ganados.map(etiquetaModo).join(", ")}.</p>`
    : "";
  const banner = abierto
    ? `<div class="aviso-panel" data-tipo="ok">Hay un reclamo de Lotería. Puedes seguir marcando y reclamar con otra tabla; el encargado cerrará el reclamo para pagar.</div>`
    : "";
  const boton = yaReclamo
    ? `<button class="btn fantasma btn-ancho" type="button" disabled>Reclamo registrado con esta tabla</button>`
    : `<button class="btn oro btn-ancho" type="button" data-accion="loteria" ${ui.ocupado ? "disabled" : ""}>Lotería</button>`;
  const pista = abierto
    ? "Sigue marcando si lo necesitas. El encargado cerrará el reclamo cuando terminen de reclamar."
    : "Mantén una carta 3 segundos para verla completa. Con el zoom al 100 %, desliza para cambiar de tabla.";

  return `
    <section class="panel juego-panel">
      <div class="juego-cab">
        <div>
          <p class="kicker">Ronda ${rn}</p>
          <h1>Tabla ${tableroIdx + 1} <em>de ${misTableros.length}</em></h1>
        </div>
        <button class="btn fantasma btn-chico" type="button" data-accion="zoom">Zoom ${pct}%</button>
      </div>
      ${banner}
      <div class="zoom-marco">
        <div class="zoom-lienzo" style="width:${pct}%">
          <div class="tablero-grid juego-grid">${celdas}</div>
        </div>
      </div>
      <div class="juego-pie">
        <button class="btn btn-chico" type="button" data-accion="tablero-prev" ${misTableros.length < 2 ? "disabled" : ""}>←</button>
        <div class="puntos">${puntos}</div>
        <button class="btn btn-chico" type="button" data-accion="tablero-next" ${misTableros.length < 2 ? "disabled" : ""}>→</button>
      </div>
      <p class="micro">${pista}</p>
      ${boton}
      ${ganadosHtml}
      ${fueraHtml}
    </section>`;
}

function cambiarTablero(delta) {
  const lista = misTablas;
  if (lista.length < 2) return;
  tableroIdx = (tableroIdx + delta + lista.length) % lista.length;
  zoomNivel = 0;
  pintar();
}

/* ---------- marcas locales ---------- */

function contarAdelantos(lista, cantadas) {
  let total = 0;
  for (const t of lista) {
    const celdas = Array.isArray(t.celdas) ? t.celdas : [];
    const marcas = Array.isArray(t.marcas) ? t.marcas : [];
    for (let i = 0; i < celdas.length; i++) {
      if (marcas[i] && !cantadas.has(Number(celdas[i]))) total += 1;
    }
  }
  return total;
}

function toggleMarca(celda) {
  if (!enJuegoActual) return;
  const idx = Number(celda.dataset.celda);
  const t = misTablas[tableroIdx];
  if (!t || !Array.isArray(t.celdas) || idx < 0 || idx >= t.celdas.length) return;
  const cantadas = cantadasDeJuego();
  const marcas = Array.isArray(t.marcas) ? t.marcas.slice() : Array(t.celdas.length).fill(false);
  const marcando = !marcas[idx];
  if (marcando && !cantadas.has(Number(t.celdas[idx])) && contarAdelantos(misTablas, cantadas) >= 3) {
    avisoJuego("Esa carta no ha salido.");
    return;
  }
  marcas[idx] = !marcas[idx];
  t.marcas = marcas;
  guardarMarcasLocales();
  pintar();
}

/* ---------- toque especial de Fredy: marcar y reclamar solo ---------- */

function esFredy() {
  const g = gente && gente[yo];
  return !!g && String(g.nombre || "").trim().toLowerCase() === "fredy";
}

function tocarNombre() {
  if (!esFredy()) return;
  toquesNombre += 1;
  clearTimeout(toquesNombreTimer);
  toquesNombreTimer = setTimeout(() => { toquesNombre = 0; }, 2000);
  if (toquesNombre >= 5) {
    toquesNombre = 0;
    clearTimeout(toquesNombreTimer);
    alternarAutoMarca();
  }
}

function alternarAutoMarca() {
  autoMarca = !autoMarca;
  localStorage.setItem("lot2_auto_marca", autoMarca ? "1" : "0");
  avisoJuego(autoMarca ? "Activado" : "Desactivado");
  if (autoMarca) autoIntentar();
  else cancelarAutoReclamo();
}

function tablasEfectivas() {
  const cantadas = cantadasDeJuego();
  return misTablas.map((t) => {
    const celdas = Array.isArray(t.celdas) ? t.celdas : [];
    const marcas = Array.isArray(t.marcas) ? t.marcas.slice() : Array(celdas.length).fill(false);
    for (let i = 0; i < celdas.length; i++) {
      if (cantadas.has(Number(celdas[i]))) marcas[i] = true;
    }
    return { ...t, marcas };
  });
}

function marcasPayload(lista) {
  return (lista || []).map((t) => {
    const celdas = Array.isArray(t.celdas) ? t.celdas : [];
    return celdas.map((_, i) => !!(t.marcas && t.marcas[i]));
  });
}

function autoMarcarLocal() {
  if (!juego || juego.fase !== FASES.JUEGO || juego.terminada) return false;
  const cantadas = cantadasDeJuego();
  let cambio = false;
  for (const t of misTablas) {
    const celdas = Array.isArray(t.celdas) ? t.celdas : [];
    if (!Array.isArray(t.marcas)) t.marcas = Array(celdas.length).fill(false);
    for (let k = 0; k < celdas.length; k++) {
      if (!t.marcas[k] && cantadas.has(Number(celdas[k]))) {
        t.marcas[k] = true;
        cambio = true;
      }
    }
  }
  if (cambio) guardarMarcasLocales();
  return cambio;
}

async function autoReclamar() {
  if (!autoMarca || !esFredy()) return;
  if (!juego || juego.fase !== FASES.JUEGO || juego.terminada) return;
  const lista = tablasEfectivas();
  if (!lista.length) return;
  const anuncio = juego.anuncio;
  const abierto = !!(anuncio && anuncio.abierto);
  const modosGanados = juego.modos || {};
  const activos = modosActivosDe(juego);
  let primero = null;
  for (const t of lista) {
    const previo = abierto ? (anuncio.reclamos || []).find((x) => x.boardId === t.id) : null;
    if (previo && previo.absoluto) continue;
    const analisis = analizarTablero(t, juego.cantadas);
    if (abierto && anuncio.absoluto && !analisis.absoluto) continue;
    const yaReclamados = previo ? (previo.modos || []) : [];
    const disponibles = analisis.modos.filter((m) => activos.includes(m) && !modosGanados[m] && !yaReclamados.includes(m));
    if (!analisis.absoluto && !disponibles.length) continue;
    try {
      const res = await reclamarLoteria(store, { guestId: yo, seq: t.seq, marcas: marcasPayload(lista) });
      if (res && res.claim && !primero) primero = res.claim;
    } catch (e) {
      /* Si el reclamo no procede, se reintenta con la siguiente carta. */
    }
  }
  if (primero) mostrarReclamo(primero);
}

function hayReclamoDisponible() {
  if (!juego || juego.fase !== FASES.JUEGO || juego.terminada) return false;
  const lista = tablasEfectivas();
  if (!lista.length) return false;
  const anuncio = juego.anuncio;
  const abierto = !!(anuncio && anuncio.abierto);
  const modosGanados = juego.modos || {};
  const activos = modosActivosDe(juego);
  for (const t of lista) {
    const previo = abierto ? (anuncio.reclamos || []).find((x) => x.boardId === t.id) : null;
    if (previo && previo.absoluto) continue;
    const analisis = analizarTablero(t, juego.cantadas);
    if (abierto && anuncio.absoluto && !analisis.absoluto) continue;
    const yaReclamados = previo ? (previo.modos || []) : [];
    const disponibles = analisis.modos.filter((m) => activos.includes(m) && !modosGanados[m] && !yaReclamados.includes(m));
    if (analisis.absoluto || disponibles.length) return true;
  }
  return false;
}

function cancelarAutoReclamo() {
  if (autoReclamoTimer) {
    clearTimeout(autoReclamoTimer);
    autoReclamoTimer = null;
  }
}

function ejecutarAutoReclamo() {
  autoReclamoTimer = null;
  if (!autoMarca || !esFredy()) return;
  if (!juego || juego.fase !== FASES.JUEGO || juego.terminada) return;
  if (autoOcupado) {
    autoReclamoTimer = setTimeout(ejecutarAutoReclamo, 200);
    return;
  }
  autoOcupado = true;
  autoPendiente = false;
  (async () => {
    try {
      await autoReclamar();
    } catch (e) {
      /* El automático no interrumpe la partida si algo falla. */
    } finally {
      autoOcupado = false;
      if (autoPendiente) autoIntentar();
    }
  })();
}

function programarAutoReclamo() {
  if (!hayReclamoDisponible()) {
    cancelarAutoReclamo();
    return;
  }
  if (autoReclamoTimer) return;
  autoReclamoTimer = setTimeout(ejecutarAutoReclamo, AUTO_RECLAMO_ESPERA_MS);
}

function autoIntentar() {
  if (!autoMarca || !esFredy() || !store || !juego || !tablerosListo) return;
  if (juego.fase !== FASES.JUEGO || juego.terminada) return;
  const cambio = autoMarcarLocal();
  if (cambio) pintar();
  if (autoOcupado) {
    autoPendiente = true;
    return;
  }
  programarAutoReclamo();
}

function abrirCartaCompleta(src) {
  const overlay = document.getElementById("cartaCompleta");
  const img = document.getElementById("cartaCompletaImg");
  if (!overlay || !img) return;
  img.src = src;
  overlay.hidden = false;
  overlayAbiertaEn = Date.now();
}

/* ---------- reclamos y modales ---------- */

function motivoRechazoReclamo(t) {
  if (!juego || juego.fase !== FASES.JUEGO) return "La ronda no está en juego.";
  if (juego.terminada) return "La ronda ya terminó.";
  const g = gente[yo];
  if (!g || !g.entro) return "No estás dentro de esta ronda.";
  if (g.fuera) return "Estás fuera de la ronda.";
  const baraja = Array.isArray(juego.baraja) ? juego.baraja : [];
  const vista = juego.vista != null ? Number(juego.vista) : -1;
  const carta = vista >= 0 && vista < baraja.length ? baraja[vista] : null;
  if (carta == null) return "Todavía no hay una carta cantada.";
  const analisis = analizarTablero(t, juego.cantadas);
  const modosGanados = juego.modos || {};
  const activos = modosActivosDe(juego);
  const disponibles = analisis.modos.filter((m) => activos.includes(m) && !modosGanados[m]);
  if (!analisis.absoluto && !disponibles.length) return motivoReclamo(analisis, modosGanados, activos);
  const a = juego.anuncio;
  const abierto = !!(a && a.abierto);
  if (abierto && a.absoluto && !analisis.absoluto) return "La Llena se impuso en esta carta.";
  const previo = abierto ? (a.reclamos || []).find((x) => x.boardId === t.id) : null;
  if (previo) {
    if (previo.absoluto) return "Ya reclamaste con esta tabla.";
    if (!analisis.absoluto) {
      const previos = previo.modos || [];
      const agregados = disponibles.filter((m) => !previos.includes(m));
      if (!agregados.length) return "Ya reclamaste con esta tabla.";
    }
  }
  return "";
}

async function reclamar() {
  if (!enJuegoActual) return;
  const lista = misTablas;
  const t = lista[tableroIdx];
  if (!t) return;
  let res = null;
  await accion(async () => {
    const motivo = motivoRechazoReclamo(t);
    if (motivo) throw new Error(motivo);
    res = await reclamarLoteria(store, { guestId: yo, seq: t.seq, marcas: marcasPayload(lista) });
  });
  if (res && res.claim) mostrarReclamo(res.claim);
  else if (ui.error) avisoJuego(ui.error);
}

function mostrarReclamo(claim) {
  const modal = document.getElementById("modalGane");
  const titulo = document.getElementById("ganeTitulo");
  const texto = document.getElementById("ganeTexto");
  if (!modal || !titulo || !texto) return;
  const modos = (claim.modos || []).map(etiquetaModo).join(" + ");
  titulo.textContent = claim.absoluto ? "¡Llena!" : "¡Lotería!";
  texto.textContent = claim.absoluto
    ? "Completaste la Llena. Esperando que el encargado cierre el reclamo para el monto."
    : `${modos ? modos + ". " : ""}Reclamo válido. Esperando que el encargado cierre el reclamo para el monto.`;
  modal.hidden = false;
  const ok = document.getElementById("ganeOk");
  if (ok) ok.onclick = () => { modal.hidden = true; };
}

function mostrarGaneSiToca() {
  const a = juego && juego.anuncio;
  if (!a || a.abierto || !a.resultado) return;
  const clave = `${a.id}:${a.resultado.cerradaEn || ""}`;
  if (localStorage.getItem("lot2_gane") === clave) return;
  const ganador = (a.resultado.ganadores || []).find((x) => x.id === yo);
  const anulado = (a.resultado.anulados || []).find((x) => x.id === yo);
  if (!ganador && !anulado) return;
  const modal = document.getElementById("modalGane");
  const titulo = document.getElementById("ganeTitulo");
  const texto = document.getElementById("ganeTexto");
  if (!modal || !titulo || !texto) return;

  if (ganador) {
    const modos = (ganador.modos || []).map(etiquetaModo).join(" + ");
    titulo.textContent = ganador.absoluto ? "¡Ganaste la Llena!" : "¡Ganaste!";
    texto.textContent = `${modos ? modos + ". " : ""}Recibiste ${fmtNum(ganador.total)} SC.${ganador.absoluto ? " La ronda terminó." : " Tu tabla sigue en juego."}`;
  } else {
    const modos = (anulado.modos || []).map(etiquetaModo).join(" + ");
    titulo.textContent = "La Llena se impuso";
    texto.textContent = `${modos ? "Tu reclamo de " + modos + " no se pagó. " : ""}Alguien completó la Llena en esa carta.`;
  }

  modal.hidden = false;
  const ok = document.getElementById("ganeOk");
  if (ok) {
    ok.onclick = () => {
      localStorage.setItem("lot2_gane", clave);
      modal.hidden = true;
    };
  }
}

function confirmar(titulo, texto, onOk) {
  const modal = document.getElementById("modal");
  if (!modal) return;
  document.getElementById("modalTitulo").textContent = titulo;
  document.getElementById("modalTexto").textContent = texto;
  modal.hidden = false;
  const ok = document.getElementById("modalOk");
  const cancel = document.getElementById("modalCancelar");
  const cerrar = () => {
    modal.hidden = true;
    ok.onclick = null;
    cancel.onclick = null;
  };
  ok.onclick = () => { cerrar(); onOk(); };
  cancel.onclick = cerrar;
}

async function accion(fn) {
  if (ui.ocupado) return;
  ui.ocupado = true;
  ui.error = "";
  pintar();
  try {
    await fn();
  } catch (e) {
    ui.error = e.message || "No se pudo completar la acción.";
  }
  ui.ocupado = false;
  pintar();
}

/* ---------- acciones del jugador ---------- */

async function comprar() {
  await accion(async () => {
    const res = await comprarTabla(store, { guestId: yo, celdas: repartirTabla() });
    const tabla = res.tabla;
    const celdas = Array.isArray(tabla.celdas) ? tabla.celdas.map(Number) : [];
    misTablas = [...misTablas, {
      id: `${res.boardId}#${Number(tabla.seq)}`,
      seq: Number(tabla.seq),
      celdas,
      precio: Number(tabla.precio) || 0,
      compradaEn: Number(tabla.compradaEn) || 0,
      marcas: Array(celdas.length).fill(false)
    }];
    claveTableros = claveTableroDe(juego);
    tablerosListo = true;
  });
}

function pedirListo() {
  confirmar(
    "¿Ya terminaste de comprar?",
    "Ya no podrás comprar más tablas en esta ronda. La partida empieza cuando todos los que están dentro estén listos.",
    () => accion(() => marcarListo(store, { guestId: yo }))
  );
}

function pedirNoJuego() {
  confirmar(
    "No jugar esta ronda",
    "No jugarás esta ronda y no se te devuelve el dinero de tus tablas.",
    () => accion(() => salirDeRonda(store, { guestId: yo, motivo: "no-juego" }))
  );
}

/* ---------- acciones del encargado ---------- */

function pedirCerrarEntrada() {
  confirmar(
    "¿Ya están todos?",
    "Se cerrará la entrada. Solo jugarán los que ya entraron; los demás quedarán fuera de esta ronda.",
    () => accion(() => cerrarEntrada(store, { guestId: yo }))
  );
}

function pedirTerminarRonda() {
  confirmar(
    "Terminar ronda",
    "Se termina la ronda ahora. Lo que quede del pozo se devuelve a quienes compraron tablas y se borran las tablas.",
    () => accion(() => terminarRonda(store, { guestId: yo, motivo: "manual" }))
  );
}

function pedirCerrarReclamo() {
  confirmar(
    "Cerrar reclamo y pagar",
    "Se pagarán los premios a los ganadores y se cerrará el reclamo.",
    () => accion(() => cerrarAnuncio(store, { guestId: yo }))
  );
}

function pedirBarajar() {
  confirmar(
    "¿Volver a barajar?",
    "Se revolverán las 40 cartas y empezará un ciclo nuevo. Las marcas y los premios ya ganados se conservan.",
    () => accion(() => volverABarajear(store))
  );
}

function pedirSiguienteRonda() {
  const siguiente = rondaN() + 1;
  confirmar(
    `Siguiente ronda (${siguiente})`,
    `Se borrarán las tablas y todos volverán a la entrada para la ronda ${siguiente}. Los ajustes y el encargado se conservan.`,
    () => accion(() => nuevaRonda(store, { guestId: yo }))
  );
}

function pedirTerminarJuego() {
  confirmar(
    "Terminar juego",
    "Se terminará la ronda actual, se mostrará el ranking final en la tele y ya no se jugarán más rondas. Podrás iniciar un juego nuevo desde este celular o desde el panel.",
    () => accion(() => terminarJuego(store, { guestId: yo }))
  );
}

function pedirJuegoNuevo() {
  confirmar(
    "¿Comenzar un juego nuevo?",
    "Se borrarán todas las tablas y se reiniciarán los saldos y premios.",
    () => {
      confirmar(
        "¿Seguro?",
        `Se devuelve el saldo de todos a ${fmtNum(saldoInicialDe(juego))} SC y se borran los premios. La ronda vuelve a 1 y la entrada se abre de nuevo.`,
        () => accion(async () => {
          await comenzarJuego(store, { guestId: yo });
          tableroIdx = 0;
          zoomNivel = 0;
        })
      );
    }
  );
}

function leerSeleccionModosUI() {
  return Array.from(document.querySelectorAll("#modosOpciones input[type=checkbox]:checked"))
    .map((el) => el.value);
}

function pintarResumenModosUI() {
  const caja = document.getElementById("modosResumen");
  if (!caja || !juego) return;
  const sel = leerSeleccionModosUI();
  const filas = montosDeModos(porcentajesBaseDe(juego), sel, Number(juego.pozo) || 0);
  caja.innerHTML = filas.map((f) => filaModoHtml(f)).join("");
  const ayuda = document.getElementById("modosAyuda");
  if (ayuda) {
    ayuda.textContent = sel.length
      ? "La Llena siempre se juega y absorbe el redondeo. Al confirmar empieza la cuenta regresiva."
      : "No marcaste ningún modo: esta ronda se juega solo por la Llena. Al confirmar empieza la cuenta regresiva.";
  }
}

async function confirmarModosUI() {
  if (!store || !yo || !juego) return;
  seleccionModosUI = normalizarModos(leerSeleccionModosUI());
  await accion(async () => {
    await confirmarModos(store, { guestId: yo, modos: seleccionModosUI });
  });
}

/* ---------- panel de control del encargado ---------- */

function resumenReclamosHtml(anuncio) {
  const reclamos = (anuncio && anuncio.reclamos) || [];
  if (!reclamos.length) return "";
  return `<ul class="control-reclamos">${reclamos.map((x) => {
    const modos = x.absoluto ? "Llena" : (x.modos || []).map(etiquetaModo).join(" + ");
    return `<li><b>${esc(x.nombre || "Invitado")}</b>: ${esc(modos || "Sin modo")} (carta ${Number(x.carta) || "—"})</li>`;
  }).join("")}</ul>`;
}

function botonJuegoNuevoHtml(ocupado) {
  return `<button class="btn peligro btn-ancho" type="button" data-accion="juego-nuevo" ${ocupado}>Comenzar juego nuevo</button>`;
}

function controlEncargadoHtml({ fase, resumen, fueraHtml }) {
  if (!esEncargado()) return "";
  const ocupado = ui.ocupado ? "disabled" : "";
  const rn = rondaN();

  if (fase === FASES.ENTRADA) {
    const ent = entrados(gente);
    const pend = pendientesDeEntrada(gente);
    return `
      <section class="panel control-encargado">
        <p class="kicker">Control del encargado</p>
        <h2>Entrada</h2>
        <p class="micro">Ya entraron <b>${ent.length}</b>. Cuando estén todos, cierra la entrada. Después ya nadie más puede entrar.</p>
        <div class="chips">${ent.map((x) => `<span class="chip">${esc(x.nombre)}</span>`).join("") || `<span class="micro">Todavía no ha entrado nadie.</span>`}</div>
        ${pend.length ? `<p class="micro">Aún no han entrado: ${pend.map((x) => esc(x.nombre)).join(", ")}. Si cierras ahora, quedarán fuera.</p>` : ""}
        <button class="btn oro btn-ancho" type="button" data-accion="cerrar-entrada" ${ent.length === 0 || ui.ocupado ? "disabled" : ""}>Ya están todos</button>
        ${botonJuegoNuevoHtml(ocupado)}
      </section>`;
  }

  if (fase === FASES.TABLAS) {
    const listos = resumen.jugadores.filter((x) => x.listo);
    const pendientes = resumen.jugadores.filter((x) => !x.listo);
    return `
      <section class="panel control-encargado">
        <p class="kicker">Control del encargado</p>
        <h2>Compra de tablas</h2>
        <p class="micro">La partida empieza sola cuando todos los que están dentro hayan comprado y marcado que están listos.</p>
        <p class="micro">Listos: <b>${listos.length} de ${resumen.jugadores.length}</b>${pendientes.length ? ` · Faltan: ${pendientes.map((x) => esc(x.nombre)).join(", ")}` : ""}</p>
        ${fueraHtml}
        <button class="btn peligro btn-ancho" type="button" data-accion="terminar-ronda" ${ocupado}>Terminar ronda</button>
        ${botonJuegoNuevoHtml(ocupado)}
      </section>`;
  }

  if (fase === FASES.MODOS) {
    const sel = seleccionModosUI === null ? [] : seleccionModosUI;
    return `
      <section class="panel control-encargado">
        <p class="kicker">Control del encargado</p>
        <h2>Modos de la ronda</h2>
        <p class="micro">Marca los modos que se juegan. La Llena siempre se juega y se lleva lo que queda del pozo.</p>
        <div id="modosOpciones" class="modos-opciones">
          ${MODOS.map((m) => `
            <label class="modo-opcion">
              <input type="checkbox" value="${esc(m.id)}" ${sel.includes(m.id) ? "checked" : ""} ${ui.ocupado ? "disabled" : ""}>
              <span class="modo-opcion-texto">
                <b>${esc(m.nombre)}</b>
                <small>${esc(m.detalle)}</small>
              </span>
            </label>`).join("")}
        </div>
        <p class="kicker">Así se reparte el pozo</p>
        <div id="modosResumen" class="modos-caja"></div>
        <p class="micro" id="modosAyuda"></p>
        <button class="btn oro btn-ancho" type="button" data-accion="confirmar-modos" ${ocupado}>Confirmar modos y comenzar</button>
        <button class="btn peligro btn-ancho" type="button" data-accion="terminar-ronda" ${ocupado}>Terminar ronda</button>
        ${botonJuegoNuevoHtml(ocupado)}
      </section>`;
  }

  if (fase === FASES.CUENTA) {
    return `
      <section class="panel control-encargado">
        <p class="kicker">Control del encargado</p>
        <h2>Cuenta regresiva</h2>
        <p class="micro">La partida empieza automáticamente al terminar la cuenta.</p>
        <button class="btn peligro btn-ancho" type="button" data-accion="terminar-ronda" ${ocupado}>Terminar ronda</button>
        ${botonJuegoNuevoHtml(ocupado)}
      </section>`;
  }

  if (fase === FASES.JUEGO) {
    const baraja = Array.isArray(juego.baraja) ? juego.baraja : [];
    const indice = Number(juego.indice) || 0;
    const vista = juego.vista != null ? Number(juego.vista) : -1;
    const agotada = baraja.length === 40 && vista >= 0 && indice >= baraja.length && vista >= indice - 1;
    const anuncio = juego.anuncio;
    const abierto = !!(anuncio && anuncio.abierto);
    const tiempo = juego.modoCarta === "tiempo";
    const pausada = !!juego.cartaPausada;

    const reclamoHtml = abierto ? `
      <div class="control-reclamo">
        <p class="kicker">Reclamo abierto</p>
        ${anuncio.absoluto ? `<p class="micro">La Llena se impuso: los demás reclamos no se pagan.</p>` : ""}
        ${resumenReclamosHtml(anuncio)}
        <button class="btn oro btn-ancho" type="button" data-accion="cerrar-reclamo" ${ocupado}>Cerrar reclamo y pagar</button>
      </div>` : "";

    const botonesCarta = tiempo
      ? `
        <div class="control-botones">
          <button class="btn" type="button" data-accion="pausar-carta" ${ocupado || (abierto && !pausada) ? "disabled" : ""}>${pausada ? "Reanudar carta" : "Pausar carta"}</button>
          <span class="micro" id="ctrlRestante">${pausada ? "Pausado" : "—"}</span>
        </div>
        ${agotada && !abierto ? `<button class="btn oro btn-ancho" type="button" data-accion="barajar" ${ocupado}>Volver a barajar</button>` : ""}
        ${abierto ? `<p class="micro">Al cerrar el reclamo, la siguiente carta saldrá cuando termine el tiempo.</p>` : ""}`
      : `
        <div class="control-botones">
          <button class="btn" type="button" data-accion="carta-anterior" ${vista <= 0 || abierto || ui.ocupado ? "disabled" : ""}>← Carta anterior</button>
          ${agotada
            ? `<button class="btn oro" type="button" data-accion="barajar" ${abierto || ui.ocupado ? "disabled" : ""}>Volver a barajar</button>`
            : `<button class="btn oro" type="button" data-accion="carta-siguiente" ${abierto || ui.ocupado ? "disabled" : ""}>Siguiente carta →</button>`}
        </div>`;

    return `
      <section class="panel control-encargado">
        <p class="kicker">Control del encargado</p>
        <h2>Mesa de control</h2>
        <p class="micro">Cartas cantadas: <b>${Math.max(0, vista + 1)}</b> de ${baraja.length || TOTAL_CARTAS}${agotada ? " · Baraja agotada" : ""} · Modo: <b>${tiempo ? "por tiempo" : "manual"}</b></p>
        ${reclamoHtml}
        ${botonesCarta}
        <button class="btn peligro btn-ancho" type="button" data-accion="terminar-ronda" ${abierto || ui.ocupado ? "disabled" : ""}>Terminar ronda</button>
        ${botonJuegoNuevoHtml(ocupado)}
      </section>`;
  }

  if (fase === FASES.TERMINADA) {
    const a = juego.anuncio;
    const conAnuncioVisible = !!(a && a.resultado && a.resultado.absoluto && !a.oculto);
    return `
      <section class="panel control-encargado">
        <p class="kicker">Control del encargado</p>
        <h2>${juego.juegoTerminado ? "Juego terminado" : `Ronda ${rn} terminada`}</h2>
        ${juego.juegoTerminado ? `<p class="micro">Puedes iniciar un juego nuevo desde este celular o desde el panel para volver a jugar.</p>` : ""}
        ${conAnuncioVisible ? `<button class="btn fantasma btn-ancho" type="button" data-accion="quitar-anuncio" ${ocupado}>Quitar anuncio de la tele</button>` : ""}
        ${!juego.juegoTerminado ? `
          <button class="btn btn-ancho" type="button" data-accion="ranking-toggle" ${ocupado}>${juego.mostrarRanking ? "Ocultar ranking en la tele" : "Mostrar ranking en la tele"}</button>
          <button class="btn oro btn-ancho" type="button" data-accion="siguiente-ronda" ${ocupado}>Siguiente ronda</button>
          <button class="btn peligro btn-ancho" type="button" data-accion="terminar-juego" ${ocupado}>Terminar juego</button>` : ""}
        ${botonJuegoNuevoHtml(ocupado)}
      </section>`;
  }

  return "";
}

/* ---------- cuenta regresiva y tiempo ---------- */

function programarCuenta() {
  if (cuentaTimer) {
    clearInterval(cuentaTimer);
    cuentaTimer = null;
  }
  const num = document.getElementById("cuentaJuego");
  if (!num || !juego || juego.fase !== FASES.CUENTA) return;
  const tick = () => {
    const el = document.getElementById("cuentaJuego");
    if (!el) {
      clearInterval(cuentaTimer);
      cuentaTimer = null;
      return;
    }
    const restante = Math.max(0, Math.ceil(((Number(juego.cuentaHasta) || 0) - Date.now()) / 1000));
    el.textContent = restante;
  };
  tick();
  cuentaTimer = setInterval(tick, 250);
}

function actualizarRestante() {
  const el = document.getElementById("ctrlRestante");
  if (!el || !juego) return;
  if (juego.modoCarta !== "tiempo" || juego.fase !== FASES.JUEGO) return;
  if (juego.cartaPausada) {
    el.textContent = "Pausado";
    return;
  }
  if (juego.anuncio && juego.anuncio.abierto) {
    el.textContent = "Reclamo abierto";
    return;
  }
  const proxima = Number(juego.proximaCartaEn) || 0;
  if (!proxima) {
    el.textContent = "—";
    return;
  }
  const seg = Math.max(0, Math.ceil((proxima - Date.now()) / 1000));
  el.textContent = seg > 0 ? `Próxima carta en ${seg} s` : "Sacando carta…";
}

/* ---------- ranking y resultado ---------- */

function rankingHtml() {
  const lista = rankingDe(gente, true);
  if (!lista.length) return "";
  return `
    <section class="panel">
      <h2>Ranking</h2>
      <div class="ranking-lista">
        ${lista.map((x, i) => `
          <div class="ranking-fila">
            <span>${i + 1}</span>
            <b>${esc(x.nombre)}</b>
            <span>${fmtNum(x.premios)} SC</span>
          </div>`).join("")}
      </div>
    </section>`;
}

function resultadoHtml(rn) {
  const resultado = juego.anuncio && juego.anuncio.resultado;
  const llena = juego.terminadaPor === "llena";
  const titulo = juego.juegoTerminado ? "Juego terminado" : llena ? "¡Llena!" : "Ronda terminada";
  let detalle = "";
  if (llena && resultado) {
    const gs = resultado.ganadores || [];
    detalle = gs.length
      ? `Ganó la Llena: ${gs.map((x) => `${esc(x.nombre)} (${fmtNum(x.total)} SC)`).join(", ")}.`
      : "La ronda terminó con la Llena.";
  } else if (juego.terminadaPor === "terminar-juego") {
    detalle = "El encargado terminó el juego.";
  } else if (juego.terminadaPor === "manual") {
    detalle = "El encargado terminó la ronda antes de tiempo.";
  }
  const dev = Array.isArray(juego.devolucion) && juego.devolucion.length
    ? `<p class="micro">Se devolvió lo que quedaba del pozo: ${juego.devolucion.map((x) => `${esc(x.nombre)} ${fmtNum(x.monto)} SC`).join(", ")}.</p>`
    : "";
  const mio = resultado && (resultado.ganadores || []).find((x) => x.id === yo);
  const mioHtml = mio ? `<p class="aviso-panel" data-tipo="ok">Recibiste ${fmtNum(mio.total)} SC.</p>` : "";
  return `
    <section class="panel">
      <p class="kicker">Ronda ${rn}</p>
      <h1>${titulo}</h1>
      <p class="micro">${detalle}</p>
      ${mioHtml}
      ${dev}
      <p class="micro">${juego.juegoTerminado
        ? "El juego terminó. Consulta el ranking final en la tele."
        : "Mira la tele para ver el resultado. El encargado decidirá si hay otra ronda."}</p>
    </section>`;
}

/* ---------- pintar ---------- */

function pintar() {
  if (!yo) {
    location.replace("index.html");
    return;
  }
  if (!genteListo || !juegoListo || !tablerosListo || !juego) {
    app.innerHTML = `<section class="panel"><p class="micro">Cargando tu tabla…</p></section>`;
    return;
  }

  const g = gente[yo];
  if (!g) {
    localStorage.removeItem("lot2_yo");
    location.replace("index.html");
    return;
  }

  const rn = rondaN();
  const fase = faseActual();
  if (fase !== FASES.MODOS) seleccionModosUI = null;
  const esAdmin = esEncargado();
  const misTableros = misTablas;
  const precio = precioTablaDe(juego);
  const max = maxTablasDe(juego);
  const saldo = Number(g.saldo) || 0;
  const resumen = resumenListos(gente, rn);

  if (!g.entro) {
    const enEntrada = fase === FASES.ENTRADA;
    app.innerHTML = `
      <section class="panel">
        <p class="kicker">Ronda ${rn}</p>
        <h1>No estás <em>dentro</em></h1>
        <p class="micro">${enEntrada
          ? "Entra desde la página de entrada para apartar tu lugar."
          : "La entrada ya cerró y no alcanzaste a entrar en esta ronda."}</p>
        <div class="acciones-entrada">
          <a class="btn oro btn-ancho" href="index.html">${enEntrada ? "Ir a la entrada" : "Ver la entrada"}</a>
        </div>
      </section>`;
    return;
  }

  enJuegoActual = fase === FASES.JUEGO && !g.fuera && !juego.terminada;
  if (fase === FASES.MODOS && esAdmin && seleccionModosUI === null) {
    seleccionModosUI = normalizarModos(seleccionModos(juego) || []);
  }

  const errorHtml = ui.error ? `<div class="aviso-panel" data-tipo="error">${esc(ui.error)}</div>` : "";
  const fueraNombres = fueraDeRonda(gente).filter((x) => x.id !== yo).map((x) => x.nombre);
  const fueraHtml = fueraNombres.length
    ? `<p class="micro fuera-linea">Fuera de la ronda: ${fueraNombres.map(esc).join(", ")}.</p>`
    : "";

  const entradosN = entrados(gente).length;
  const listosN = resumen.jugadores.filter((x) => x.listo).length;
  const vistaCarta = juego.vista != null ? Number(juego.vista) : -1;
  let fichas = "";
  if (fase === FASES.ENTRADA) {
    fichas = `
      <div class="ficha"><span>Saldo</span><b>${fmtNum(saldo)} SC</b></div>
      <div class="ficha"><span>Ronda</span><b>${rn}</b></div>
      <div class="ficha"><span>Entrados</span><b>${entradosN}</b></div>
      <div class="ficha"><span>Pozo</span><b>${fmtNum(juego.pozo)} SC</b></div>`;
  } else if (fase === FASES.TABLAS) {
    fichas = `
      <div class="ficha"><span>Saldo</span><b>${fmtNum(saldo)} SC</b></div>
      <div class="ficha"><span>Tablas</span><b>${misTableros.length}/${max}</b></div>
      <div class="ficha"><span>Pozo</span><b>${fmtNum(juego.pozo)} SC</b></div>
      <div class="ficha"><span>Listos</span><b>${listosN}/${resumen.jugadores.length}</b></div>`;
  } else if (fase === FASES.JUEGO) {
    fichas = `
      <div class="ficha"><span>Saldo</span><b>${fmtNum(saldo)} SC</b></div>
      <div class="ficha"><span>Tablas</span><b>${misTableros.length}/${max}</b></div>
      <div class="ficha"><span>Pozo</span><b>${fmtNum(juego.pozo)} SC</b></div>
      <div class="ficha"><span>Cartas</span><b>${Math.max(0, vistaCarta + 1)}/40</b></div>`;
  } else if (fase === FASES.TERMINADA) {
    fichas = `
      <div class="ficha"><span>Saldo</span><b>${fmtNum(saldo)} SC</b></div>
      <div class="ficha"><span>Premios</span><b>${fmtNum(g.premios)} SC</b></div>
      <div class="ficha"><span>Pozo</span><b>${fmtNum(juego.pozo)} SC</b></div>
      <div class="ficha"><span>Ronda</span><b>${rn}</b></div>`;
  } else {
    fichas = `
      <div class="ficha"><span>Saldo</span><b>${fmtNum(saldo)} SC</b></div>
      <div class="ficha"><span>Tablas</span><b>${misTableros.length}/${max}</b></div>
      <div class="ficha"><span>Pozo</span><b>${fmtNum(juego.pozo)} SC</b></div>
      <div class="ficha"><span>Ronda</span><b>${rn}</b></div>`;
  }

  const cabecera = `
    <section class="panel prep-cab">
      <h1>Hola, ${esFredy() ? `<em class="nombre-secreto" data-accion="auto-marca">${esc(g.nombre)}</em>` : `<em>${esc(g.nombre)}</em>`}</h1>
      <p class="micro">${esc(textoFase(fase, g))}</p>
      <div class="fichas">${fichas}</div>
      ${errorHtml}
    </section>`;

  const tablerosSeccion = `
    <section class="panel">
      <div class="lista-cabecera">
        <h2>Mis tablas</h2>
        <span class="micro">${misTableros.length}/${max}</span>
      </div>
      ${tablerosHtml(misTableros)}
    </section>`;

  const fueraPanel = `
    <section class="panel out-panel">
      <p class="kicker">Ronda ${rn}</p>
      <h1>Quedaste fuera</h1>
      <p class="micro">${esc(motivoFueraTexto(g))}</p>
      <p class="micro">Puedes seguir el juego desde la tele.</p>
      ${fueraHtml}
    </section>`;

  let vista = "";
  let extra = "";

  if (fase === FASES.ENTRADA) {
    const ent = entrados(gente);
    vista = `
      <section class="panel">
        <p class="kicker">Ronda ${rn}</p>
        <h1>Estás <em>dentro</em></h1>
        <p class="micro">Ya estás en la lista de la ronda. El encargado cerrará la entrada cuando estén todos.</p>
        <div class="chips">${ent.map((x) => `<span class="chip">${esc(x.nombre)}</span>`).join("")}</div>
      </section>`;
  } else if (fase === FASES.TABLAS) {
    if (g.fuera) {
      vista = fueraPanel;
    } else if (g.listo) {
      const listos = resumen.jugadores.filter((x) => x.listo);
      const pendientes = resumen.jugadores.filter((x) => !x.listo);
      vista = `
        <section class="panel">
          <p class="kicker">Ronda ${rn}</p>
          <h1>Estás <em>listo</em></h1>
          <p class="micro">Ya terminaste de comprar. La partida empieza cuando todos los que están dentro estén listos.</p>
          <p class="micro">Listos: <b>${listos.length} de ${resumen.jugadores.length}</b>${pendientes.length ? ` · Faltan: ${pendientes.map((x) => esc(x.nombre)).join(", ")}` : ""}</p>
          ${fueraHtml}
        </section>`;
      extra = tablerosSeccion;
    } else {
      const puedeComprar = misTableros.length < max && saldo >= precio && !ui.ocupado;
      const puedeListo = misTableros.length >= 1 && !ui.ocupado;
      const avisoSaldo = misTableros.length === 0 && saldo < precio
        ? `<p class="micro aviso-saldo">No te alcanza para una tabla. Presiona «No juego» para salir de la ronda.</p>`
        : misTableros.length >= max
          ? `<p class="micro">Ya tienes tus ${max} tablas.</p>`
          : "";
      vista = `
        <section class="panel">
          <p class="kicker">Compra de tablas</p>
          <p class="micro">Tabla: <b>${fmtNum(precio)} SC</b> · Máximo ${max} por persona.</p>
          <div class="prep-acciones">
            <button class="btn ${misTableros.length ? "" : "oro"} btn-ancho" type="button" data-accion="comprar" ${puedeComprar ? "" : "disabled"}>Comprar tabla (${fmtNum(precio)} SC)</button>
            <button class="btn ${misTableros.length ? "oro" : ""} btn-ancho" type="button" data-accion="listo" ${puedeListo ? "" : "disabled"}>Ya terminé de comprar; estoy listo</button>
            <button class="btn fantasma btn-ancho" type="button" data-accion="no-juego" ${ui.ocupado ? "disabled" : ""}>No juego</button>
          </div>
          ${avisoSaldo}
          ${misTableros.length < 1 ? `<p class="micro">Compra al menos una tabla para poder marcar que estás listo.</p>` : ""}
          ${fueraHtml}
        </section>`;
      extra = tablerosSeccion;
    }
  } else if (fase === FASES.MODOS) {
    if (!esAdmin) {
      vista = g.fuera ? fueraPanel : `
        <section class="panel">
          <p class="kicker">Ronda ${rn}</p>
          <h1>Eligiendo <em>modos</em></h1>
          <p class="micro">El encargado está eligiendo qué se juega esta ronda. La Llena siempre se juega.</p>
          ${fueraHtml}
        </section>`;
      if (!g.fuera) extra = tablerosSeccion;
    }
  } else if (fase === FASES.CUENTA) {
    if (g.fuera) {
      vista = fueraPanel;
    } else {
      vista = `
        <section class="panel">
          <p class="kicker">Ronda ${rn}</p>
          <h1>La partida <em>comienza…</em></h1>
          <p class="micro">Mira la tele. Cuenta regresiva: <b id="cuentaJuego" class="cuenta-num">5</b></p>
          ${fueraHtml}
        </section>`;
      extra = tablerosSeccion;
    }
  } else if (fase === FASES.JUEGO) {
    vista = g.fuera ? fueraPanel : juegoTableroHtml(misTableros, rn, fueraHtml);
  } else if (fase === FASES.TERMINADA) {
    vista = resultadoHtml(rn);
    if (juego.mostrarRanking) extra = rankingHtml();
  }

  const control = controlEncargadoHtml({ fase, resumen, fueraHtml });
  const pie = [FASES.ENTRADA, FASES.TERMINADA].includes(fase)
    ? `<p class="pie"><a href="index.html" data-accion="cambiar">No soy yo</a></p>`
    : "";

  const zoomPrevio = document.querySelector(".zoom-marco");
  const scrollPrevio = zoomPrevio ? { left: zoomPrevio.scrollLeft, top: zoomPrevio.scrollTop } : null;
  app.innerHTML = cabecera + vista + control + extra + pie;
  if (scrollPrevio) {
    const z = document.querySelector(".zoom-marco");
    if (z) {
      z.scrollLeft = scrollPrevio.left;
      z.scrollTop = scrollPrevio.top;
    }
  }

  if (fase === FASES.MODOS && esAdmin) pintarResumenModosUI();
  programarCuenta();
  actualizarRestante();
  mostrarGaneSiToca();
}

/* ---------- eventos ---------- */

app.addEventListener("click", (e) => {
  const celda = e.target.closest(".celda[data-celda]");
  if (celda) {
    if (ignorarClick || suprimirClick) {
      ignorarClick = false;
      suprimirClick = false;
      return;
    }
    if (enJuegoActual) toggleMarca(celda);
    return;
  }

  const el = e.target.closest("[data-accion]");
  if (!el) return;
  const a = el.dataset.accion;
  if (a === "cambiar") {
    e.preventDefault();
    const limpiar = () => {
      localStorage.removeItem("lot2_yo");
      location.href = "index.html";
    };
    if (faseActual() === FASES.ENTRADA) {
      salirDeEntrada(store, { guestId: yo }).catch(() => {}).finally(limpiar);
    } else {
      limpiar();
    }
    return;
  }
  if (a === "auto-marca") {
    tocarNombre();
    return;
  }
  if (el.disabled) return;
  if (a === "comprar") comprar();
  else if (a === "listo") pedirListo();
  else if (a === "no-juego") pedirNoJuego();
  else if (a === "zoom") { zoomNivel = (zoomNivel + 1) % ZOOM_PCT.length; pintar(); }
  else if (a === "tablero") {
    const idx = Number(el.dataset.idx);
    if (Number.isFinite(idx)) {
      tableroIdx = idx;
      zoomNivel = 0;
      pintar();
    }
  }
  else if (a === "tablero-prev") cambiarTablero(-1);
  else if (a === "tablero-next") cambiarTablero(1);
  else if (a === "loteria") reclamar();
  else if (a === "cerrar-entrada") pedirCerrarEntrada();
  else if (a === "terminar-ronda") pedirTerminarRonda();
  else if (a === "confirmar-modos") confirmarModosUI();
  else if (a === "carta-anterior") accion(() => anteriorCarta(store));
  else if (a === "carta-siguiente") accion(() => siguienteCarta(store));
  else if (a === "barajar") pedirBarajar();
  else if (a === "pausar-carta") accion(() => pausarCarta(store, { pausado: !(juego && juego.cartaPausada) }));
  else if (a === "cerrar-reclamo") pedirCerrarReclamo();
  else if (a === "siguiente-ronda") pedirSiguienteRonda();
  else if (a === "ranking-toggle") accion(() => store.setJuego({
    mostrarRanking: !(juego && juego.mostrarRanking),
    rankingActualizado: Date.now()
  }));
  else if (a === "terminar-juego") pedirTerminarJuego();
  else if (a === "quitar-anuncio") accion(() => ocultarAnuncio(store, { guestId: yo }));
  else if (a === "juego-nuevo") pedirJuegoNuevo();
});

app.addEventListener("change", (e) => {
  if (!e.target.closest("#modosOpciones")) return;
  seleccionModosUI = leerSeleccionModosUI();
  pintarResumenModosUI();
});

app.addEventListener("pointerdown", (e) => {
  const celda = e.target.closest(".celda[data-celda]");
  if (!celda || !enJuegoActual || e.button !== 0) return;
  clearTimeout(pressTimer);
  const x = e.clientX;
  const y = e.clientY;
  const mover = (ev) => {
    if (Math.hypot(ev.clientX - x, ev.clientY - y) > 12) {
      clearTimeout(pressTimer);
      pressTimer = null;
      ignorarClick = true;
      setTimeout(() => { ignorarClick = false; }, 400);
    }
  };
  const soltar = () => {
    clearTimeout(pressTimer);
    pressTimer = null;
    document.removeEventListener("pointermove", mover);
    document.removeEventListener("pointerup", soltar);
    document.removeEventListener("pointercancel", soltar);
  };
  document.addEventListener("pointermove", mover);
  document.addEventListener("pointerup", soltar);
  document.addEventListener("pointercancel", soltar);
  pressTimer = setTimeout(() => {
    const img = celda.querySelector("img");
    if (img) {
      abrirCartaCompleta(img.src);
      suprimirClick = true;
    }
  }, 3000);
});

app.addEventListener("touchstart", (e) => {
  if (!enJuegoActual || zoomNivel !== 0) return;
  if (!e.target.closest(".zoom-marco")) return;
  swipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
}, { passive: true });

app.addEventListener("touchend", (e) => {
  if (!swipeStart) return;
  const dx = e.changedTouches[0].clientX - swipeStart.x;
  const dy = e.changedTouches[0].clientY - swipeStart.y;
  swipeStart = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    ignorarClick = true;
    setTimeout(() => { ignorarClick = false; }, 400);
    cambiarTablero(dx < 0 ? 1 : -1);
  }
}, { passive: true });

app.addEventListener("contextmenu", (e) => {
  if (e.target.closest(".celda[data-celda]")) e.preventDefault();
});

const overlayCarta = document.getElementById("cartaCompleta");
if (overlayCarta) {
  overlayCarta.addEventListener("click", () => {
    if (Date.now() - overlayAbiertaEn < 500) return;
    overlayCarta.hidden = true;
    suprimirClick = false;
  });
}

/* ---------- arranque ---------- */

cuandoLot2Listo((detalle) => {
  store = detalle.store;
  juego = detalle.juego || null;
  if (!yo) {
    location.replace("index.html");
    return;
  }
  store.juego((j) => {
    juego = j || juego;
    gente = genteDelJuego(juego);
    juegoListo = !!juego;
    genteListo = !!juego;
    asegurarTablero(juego);
    pintar();
    autoIntentar();
  });

  if (cartaTimerJuego) clearInterval(cartaTimerJuego);
  cartaTimerJuego = setInterval(() => {
    actualizarRestante();
  }, 1000);

  pintar();
});

cuandoLot2Error(() => {
  app.innerHTML = `
    <section class="panel">
      <h1>Sin conexión con la base</h1>
      <p class="micro">Pídele al organizador que revise la conexión.</p>
    </section>`;
  if (cuentaTimer) {
    clearInterval(cuentaTimer);
    cuentaTimer = null;
  }
  if (cartaTimerJuego) {
    clearInterval(cartaTimerJuego);
    cartaTimerJuego = null;
  }
});
