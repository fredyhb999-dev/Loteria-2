/* ============================================================
   Lotería 2 · tele
   QR de entrada, estado central, carta, rimas, anuncios y ranking.
   ============================================================ */

let store = null;
let juego = null;
let gente = {};
let juegoListo = false;
let genteListo = false;
let cuentaTimer = null;
let avanzandoCuenta = false;
let cartaTimer = null;
let avanzandoCarta = false;
let asegurandoBaraja = false;

let RIMAS = { 1: {}, 2: {} };
let rimasVersion = 2;
let vozPreferida = "femenina";
let reversoActual = 5;
let VOCES = [];
let ultimaCartaClave = "";
let rimaToken = 0;
let audioCtx = null;
let ultimoAnuncioId = "";
let anuncioVigenteId = null;
let reclamosConocidos = new Set();
let reclamosTeleIniciados = false;
let fanfarriaSiguienteEn = 0;
let fuegosRaf = 0;
let fuegosParticulas = [];

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const VOCES_FEMENINAS = ["sabina", "helena", "laura", "dalia", "elvira", "esperanza", "carmen", "monica", "mónica", "paulina", "lupe", "sofia", "sofía", "lucia", "lucía", "camila", "marisol", "angelica", "angélica", "isabela", "ximena", "renata", "valeria", "google español"];
const VOCES_MASCULINAS = ["raul", "raúl", "jorge", "diego", "pablo", "carlos", "juan", "alvaro", "álvaro", "andres", "andrés", "luis", "miguel", "gerardo", "francisco", "javier", "manuel", "pedro", "ricardo", "salvador"];

async function cargarRimas() {
  const leer = async (archivo) => {
    try {
      const r = await fetch(archivo, { cache: "no-store" });
      return r.ok ? await r.json() : {};
    } catch (e) {
      return {};
    }
  };
  const [v1, v2] = await Promise.all([leer("assets/rimas1.json"), leer("assets/rimas2.json")]);
  RIMAS = { 1: v1 || {}, 2: v2 || {} };
}

function rimasActivas() {
  const elegidas = RIMAS[rimasVersion];
  return elegidas && Object.keys(elegidas).length ? elegidas : (RIMAS[1] || {});
}

function cargarVoces() {
  if (!("speechSynthesis" in window)) return;
  try {
    VOCES = speechSynthesis.getVoices() || [];
  } catch (e) {
    VOCES = [];
  }
}

function generoVoz(v) {
  const n = String((v && v.name) || "").toLowerCase();
  if (VOCES_FEMENINAS.some((x) => n.includes(x))) return "femenina";
  if (VOCES_MASCULINAS.some((x) => n.includes(x))) return "masculina";
  return "";
}

function elegirVoz() {
  if (!VOCES.length) cargarVoces();
  const espanolas = VOCES.filter((v) => /^es([-_]|$)/i.test(String(v.lang || "")));
  if (!espanolas.length) return null;
  const esMexico = (v) => /^es[-_]mx/i.test(String(v.lang || ""));
  const porMexico = (lista) =>
    lista.slice().sort((a, b) => (esMexico(b) ? 1 : 0) - (esMexico(a) ? 1 : 0));
  const preferidas = espanolas.filter((v) => generoVoz(v) === vozPreferida);
  return porMexico(preferidas.length ? preferidas : espanolas)[0];
}

function decirRima(n) {
  if (!("speechSynthesis" in window)) return;
  const r = rimasActivas()[String(n).padStart(2, "0")];
  const verso = String((r && r.rima) || "").trim();
  if (!verso) return;
  const nombre = String((r && r.referencia) || "").trim();
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(nombre ? nombre + ". " + verso : verso);
    u.lang = "es-MX";
    u.rate = 0.95;
    const v = elegirVoz();
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (e) {}
}

function aplicarAjustesTele(j) {
  const a = j || {};
  rimasVersion = Number(a.rimasVersion) === 1 ? 1 : 2;
  vozPreferida = a.voz === "masculina" ? "masculina" : "femenina";
  reversoActual = Number(a.reverso) || AJUSTES_POR_DEFECTO.reverso;
  const img = document.querySelector(".baraja-reverso");
  if (img) img.src = archivoReverso(reversoActual);
}

function programarRima(n) {
  const token = ++rimaToken;
  setTimeout(() => {
    if (token === rimaToken) decirRima(n);
  }, 950);
}

function activarSonido() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    const u = new SpeechSynthesisUtterance("Sonido activado.");
    u.lang = "es-MX";
    const v = elegirVoz();
    if (v) u.voice = v;
    speechSynthesis.speak(u);
    const b = document.getElementById("btnSonido");
    if (b) {
      b.textContent = "Sonido activado";
      b.disabled = true;
    }
  } catch (e) {}
}

function sonarFanfarria() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const ctx = audioCtx;
    if (ctx.state === "suspended") ctx.resume();
    const ahora = ctx.currentTime;
    const inicio = Math.max(ahora, fanfarriaSiguienteEn);
    const notas = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notas.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      const t = inicio + i * 0.16;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.34);
    });
    fanfarriaSiguienteEn = inicio + notas.length * 0.16 + 0.12;
  } catch (e) {}
}

function procesarReclamosTele() {
  const a = juego && juego.anuncio;
  const idAnuncio = a ? String(a.id || "") : "";
  if (idAnuncio !== anuncioVigenteId) {
    anuncioVigenteId = idAnuncio;
    reclamosConocidos = new Set();
  }
  const reclamos = (a && Array.isArray(a.reclamos)) ? a.reclamos : [];
  for (const x of reclamos) {
    if (!x) continue;
    const clave = x.id
      ? String(x.id)
      : `${x.boardId || ""}|${x.dueno || ""}|${x.en || ""}|${x.absoluto ? "A" : ""}|${(x.modos || []).join(",")}`;
    if (reclamosConocidos.has(clave)) continue;
    reclamosConocidos.add(clave);
    if (!reclamosTeleIniciados) continue;
    sonarFanfarria();
  }
  reclamosTeleIniciados = true;
}

function iniciarFuegos(duracion = 4500) {
  const canvas = document.getElementById("fuegos");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  cancelAnimationFrame(fuegosRaf);
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  fuegosParticulas = [];
  const colores = ["#f0cf8b", "#d8a84e", "#ff7a59", "#9be3c2", "#fff4d6"];
  const crear = (x, y) => {
    const n = 26 + Math.floor(Math.random() * 18);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const vel = 1.5 + Math.random() * 3.6;
      fuegosParticulas.push({
        x, y,
        vx: Math.cos(ang) * vel,
        vy: Math.sin(ang) * vel,
        vida: 1,
        color: colores[Math.floor(Math.random() * colores.length)]
      });
    }
  };
  const fin = Date.now() + duracion;
  let ultimoBum = 0;
  const bucle = () => {
    const now = Date.now();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (now < fin && now - ultimoBum > 320) {
      ultimoBum = now;
      crear(canvas.width * (0.2 + Math.random() * 0.6), canvas.height * (0.15 + Math.random() * 0.35));
    }
    fuegosParticulas = fuegosParticulas.filter((p) => p.vida > 0.02);
    for (const p of fuegosParticulas) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.03;
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.vida *= 0.985;
      ctx.globalAlpha = Math.max(0, p.vida);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (now < fin || fuegosParticulas.length) {
      fuegosRaf = requestAnimationFrame(bucle);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };
  bucle();
}

function faseTele() {
  return (juego && juego.fase) || FASES.ENTRADA;
}

function sinPartidaTele() {
  return !!(juego && (juego.fase === FASES.TERMINADA || juego.juegoTerminado || juego.terminada));
}

function anuncioVisible() {
  const a = juego && juego.anuncio;
  if (!a || a.oculto) return false;
  const res = resumenAnuncio(juego);
  return !!(res && (a.abierto || (res.absoluto && !a.abierto)));
}

function rankingVisible() {
  return !!(juego && juego.mostrarRanking && juego.fase === FASES.TERMINADA);
}

/* ---------- piezas de la tele ---------- */

function pintarModosTele() {
  const caja = document.getElementById("teleModos");
  const cont = document.getElementById("modosTele");
  if (!caja || !cont) return;
  const fase = faseTele();
  if (!juego || fase === FASES.ENTRADA || sinPartidaTele()) {
    caja.hidden = true;
    return;
  }
  caja.hidden = false;
  cont.innerHTML = resumenModosHtml(juego, {
    fase,
    pendiente: fase === FASES.TABLAS
      ? "Los modos se definen cuando todos estén listos."
      : "El encargado está eligiendo los modos."
  });
}

function pintarAnuncio() {
  const cont = document.getElementById("anuncioGanador");
  if (!cont) return;
  const a = juego && juego.anuncio;
  const res = a ? resumenAnuncio(juego) : null;
  const visible = !!(a && res && !a.oculto && (a.abierto || (res.absoluto && !a.abierto)));
  cont.hidden = !visible;
  if (!visible) return;

  const kicker = document.getElementById("anuncioKicker");
  const titulo = document.getElementById("anuncioTitulo");
  const detalle = document.getElementById("anuncioDetalle");
  const pie = document.getElementById("anuncioPie");
  if (!kicker || !titulo || !detalle || !pie) return;

  kicker.textContent = res.absoluto
    ? ((res.ganadores || []).length === 1 ? "Ganador de la Llena" : "Ganadores de la Llena")
    : "Lotería";
  titulo.textContent = res.absoluto ? "¡Llena!" : `¡${(res.ganadores || []).length === 1 ? "Ganador" : "Ganadores"}!`;

  const partes = [];
  partes.push(`<p class="anuncio-pozo">Pozo de la ronda: <b>${fmtNum(res.base)} SC</b>${res.abierto ? "" : ` · queda: <b>${fmtNum(res.pozoFinal)} SC</b>`}</p>`);
  for (const d of res.detalle || []) {
    const quienes = (d.ganadores || []).map((g) => `${esc(g.nombre)} <b>${fmtNum(g.total)} SC</b>`).join(" · ");
    partes.push(`<p><span class="modo">${esc(d.nombre)}</span> <span class="pct">${d.porcentaje} %</span> — ${quienes}</p>`);
  }
  if (res.absoluto && (res.ganadores || []).length) {
    const pctAbs = res.modosNuevos && res.modosNuevos.absoluto ? res.modosNuevos.absoluto.porcentaje : "";
    const quienes = res.ganadores.map((g) => `${esc(g.nombre)} <b>${fmtNum(g.total)} SC</b>`).join(" · ");
    partes.push(`<p><span class="modo">Llena</span> ${pctAbs !== "" ? `<span class="pct">${pctAbs} %</span>` : ""} — ${quienes}</p>`);
  }
  if (res.anulados && res.anulados.length) {
    partes.push(`<p class="anulados">La Llena se impuso: ${res.anulados.map((x) => esc(x.nombre)).join(", ")} no cobran su modo.</p>`);
  }
  detalle.innerHTML = partes.join("");
  pie.textContent = res.abierto
    ? "Reclamo en curso. El encargado cerrará el anuncio para pagar."
    : "Pago confirmado.";

  if (a.id !== ultimoAnuncioId) {
    ultimoAnuncioId = a.id;
    iniciarFuegos(4500);
  }
}

function pintarRankingTele() {
  const rankingEl = document.getElementById("rankingTele");
  if (!rankingEl) return;
  const visible = rankingVisible();
  rankingEl.hidden = !visible;
  if (!visible) return;
  const det = document.getElementById("rankingTeleDetalle");
  if (!det) return;
  const lista = rankingDe(gente, true);
  det.innerHTML = lista.length
    ? lista.map((g, i) => `<p class="ranking-tele-fila"><span>${i + 1}</span><b>${esc(g.nombre)}</b><span>${fmtNum(g.premios)} SC <small>· saldo ${fmtNum(g.saldo)} SC</small></span></p>`).join("")
    : `<p class="micro">Nadie ganó premios en este juego.</p>`;
}

function pintarQrTele() {
  const panel = $("#qrPanel");
  if (!panel) return;
  const visible = faseTele() === FASES.ENTRADA;
  panel.hidden = !visible;
  if (!visible) {
    panel.innerHTML = "";
    return;
  }
  const ent = entrados(gente);
  const faltan = pendientesDeEntrada(gente);
  const svg = qrSvg(urlEntrada());
  const lista = (items, vacio) => items.length
    ? items.map((g) => `<li>${esc(g.nombre)}</li>`).join("")
    : `<li class="vacio">${vacio}</li>`;

  panel.innerHTML = `
    <div class="qr-caja">
      <p class="kicker">Entrada</p>
      <h2>Escanea para entrar</h2>
      <div class="qr">${svg || "<p class='micro'>No se pudo dibujar el QR.</p>"}</div>
      <p class="micro qr-url">${esc(urlEntrada())}</p>
    </div>
    <div class="qr-listas">
      <div>
        <h2>Ya entraron <span>${ent.length}</span></h2>
        <ul class="lista-entrada">${lista(ent, "Nadie todavía")}</ul>
      </div>
      <div>
        <h2>Aún no entran <span>${faltan.length}</span></h2>
        <ul class="lista-entrada">${lista(faltan, "Todos adentro")}</ul>
      </div>
    </div>`;
}

function pintarEstadoTele() {
  const app = $("#app");
  if (!app) return;
  if (!juego || !juegoListo) {
    app.innerHTML = "";
    return;
  }
  const fase = faseTele();
  const rn = Number(juego.ronda) || 1;
  const resumen = resumenListos(gente, rn);
  const listosN = resumen.jugadores.filter((x) => x.listo).length;
  let html = "";

  if (fase === FASES.ENTRADA) {
    html = `
      <div class="tele-estado">
        <p class="kicker">Ronda ${rn}</p>
        <h2>Entrada abierta</h2>
        <p class="micro">Escanea el QR para entrar. La entrada se cierra cuando el encargado diga «Ya están todos».</p>
      </div>`;
  } else if (fase === FASES.TABLAS) {
    html = `
      <div class="tele-estado">
        <p class="kicker">Ronda ${rn}</p>
        <h2>Compren sus tablas</h2>
        <p class="micro">Cada quien compra en su celular y marca «Ya terminé de comprar; estoy listo».</p>
        <p class="tele-estado-dato">Listos: <b>${listosN} de ${resumen.jugadores.length}</b> · Pozo: <b>${fmtNum(juego.pozo)} SC</b></p>
      </div>`;
  } else if (fase === FASES.MODOS) {
    html = `
      <div class="tele-estado">
        <p class="kicker">Ronda ${rn}</p>
        <h2>Eligiendo modos</h2>
        <p class="micro">El encargado está decidiendo qué se juega esta ronda.</p>
      </div>`;
  } else if (fase === FASES.JUEGO) {
    const vista = juego.vista != null ? Number(juego.vista) : -1;
    if (vista < 0) {
      html = `
        <div class="tele-estado">
          <p class="kicker">Ronda ${rn}</p>
          <h2>Preparados…</h2>
          <p class="micro">Va la primera carta.</p>
        </div>`;
    }
  } else if (fase === FASES.TERMINADA) {
    if (!anuncioVisible() && !rankingVisible()) {
      html = `
        <div class="tele-estado">
          <p class="kicker">Ronda ${rn}</p>
          <h2>${juego.juegoTerminado ? "Juego terminado" : "Ronda terminada"}</h2>
          <p class="micro">${juego.juegoTerminado ? "Gracias por jugar." : "El encargado decidirá si hay otra ronda."}</p>
        </div>`;
    }
  }
  app.innerHTML = html;
}

/* ---------- pantalla completa y QR ---------- */

function pantallaCompletaActiva() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}

function pintarBotonPantallaCompleta() {
  const b = document.getElementById("btnPantallaCompleta");
  if (!b) return;
  const activa = pantallaCompletaActiva();
  b.setAttribute("aria-pressed", activa ? "true" : "false");
  b.setAttribute("aria-label", activa ? "Salir de pantalla completa" : "Pantalla completa");
  const texto = b.querySelector(".pantalla-texto");
  if (texto) texto.textContent = activa ? "Salir de pantalla completa" : "Pantalla completa";
}

async function alternarPantallaCompleta() {
  try {
    if (pantallaCompletaActiva()) {
      const salir = document.exitFullscreen || document.webkitExitFullscreen;
      if (salir) await salir.call(document);
    } else {
      const raiz = document.documentElement;
      const entrar = raiz.requestFullscreen || raiz.webkitRequestFullscreen;
      if (entrar) await entrar.call(raiz);
    }
  } catch (e) {}
  pintarBotonPantallaCompleta();
}

const btnSonido = document.getElementById("btnSonido");
if (btnSonido) btnSonido.addEventListener("click", activarSonido);

const btnPantallaCompleta = document.getElementById("btnPantallaCompleta");
if (btnPantallaCompleta) {
  const raiz = document.documentElement;
  if (raiz.requestFullscreen || raiz.webkitRequestFullscreen) {
    btnPantallaCompleta.hidden = false;
    btnPantallaCompleta.addEventListener("click", alternarPantallaCompleta);
    document.addEventListener("fullscreenchange", pintarBotonPantallaCompleta);
    document.addEventListener("webkitfullscreenchange", pintarBotonPantallaCompleta);
    pintarBotonPantallaCompleta();
  }
}

function urlEntrada() {
  return new URL("index.html", location.href).href;
}

function qrSvg(texto) {
  try {
    if (typeof qrcode !== "function") return "";
    const q = qrcode(0, "M");
    q.addData(texto);
    q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  } catch (e) {
    return "";
  }
}

/* ---------- temporizadores ---------- */

function pintarTimerCarta() {
  const el = document.getElementById("cartaTimerTele");
  if (!el) return;
  const activo = !!(juego && juego.modoCarta === "tiempo" && juego.fase === FASES.JUEGO && !juego.terminada);
  el.hidden = !activo;
  if (!activo) return;
  if (juego.anuncio && juego.anuncio.abierto) {
    el.textContent = "Próxima carta en pausa";
    return;
  }
  const baraja = Array.isArray(juego.baraja) ? juego.baraja : [];
  const indice = Number(juego.indice) || 0;
  const vista = juego.vista != null ? Number(juego.vista) : -1;
  if (vista >= 0 && indice >= baraja.length && vista >= indice - 1) {
    el.textContent = "Baraja agotada";
    return;
  }
  if (juego.cartaPausada) {
    const restantePausa = Math.max(0, Math.ceil((Number(juego.restanteCartaMs) || 0) / 1000));
    el.textContent = "Tiempo en pausa" + (restantePausa > 0 ? " · Próxima carta en " + textoTiempo(restantePausa) : "");
    return;
  }
  const restante = Math.max(0, Math.ceil(((Number(juego.proximaCartaEn) || 0) - Date.now()) / 1000));
  el.textContent = restante > 0
    ? "Próxima carta en " + textoTiempo(restante)
    : "Sacando la siguiente carta…";
}

function asegurarBarajaTele() {
  if (asegurandoBaraja || !store || !juego || juego.fase !== FASES.JUEGO) return;
  if (Array.isArray(juego.baraja) && juego.baraja.length === 40) return;
  asegurandoBaraja = true;
  asegurarBaraja(store).catch(() => {}).finally(() => { asegurandoBaraja = false; });
}

function programarTimerCarta() {
  if (cartaTimer) {
    clearInterval(cartaTimer);
    cartaTimer = null;
  }
  pintarTimerCarta();
  if (!juego || juego.modoCarta !== "tiempo" || juego.fase !== FASES.JUEGO) return;
  const tick = () => {
    pintarTimerCarta();
    if (!juego || juego.modoCarta !== "tiempo" || juego.fase !== FASES.JUEGO) return;
    if (juego.anuncio && juego.anuncio.abierto) return;
    if (juego.cartaPausada) return;
    if (avanzandoCarta) return;
    const baraja = Array.isArray(juego.baraja) ? juego.baraja : [];
    const indice = Number(juego.indice) || 0;
    const vista = juego.vista != null ? Number(juego.vista) : -1;
    if (vista >= 0 && indice >= baraja.length && vista >= indice - 1) return;
    const proxima = Number(juego.proximaCartaEn) || 0;
    if (proxima && Date.now() < proxima) return;
    avanzandoCarta = true;
    avanzarPorTiempo(store).catch(() => {}).finally(() => { avanzandoCarta = false; });
  };
  cartaTimer = setInterval(tick, 500);
}

function programarCuenta() {
  if (cuentaTimer) {
    clearInterval(cuentaTimer);
    cuentaTimer = null;
  }
  const panel = $("#cuentaPanel");
  if (!panel) return;
  if (!juego || juego.fase !== FASES.CUENTA) {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  const tick = () => {
    const num = $("#cuentaNum");
    if (!num) {
      clearInterval(cuentaTimer);
      cuentaTimer = null;
      return;
    }
    if (!juego || juego.fase !== FASES.CUENTA) return;
    const restante = Math.max(0, Math.ceil(((Number(juego.cuentaHasta) || 0) - Date.now()) / 1000));
    num.textContent = restante;
    if (restante <= 0 && !avanzandoCuenta) {
      avanzandoCuenta = true;
      avanzarCuenta(store).catch(() => {}).finally(() => { avanzandoCuenta = false; });
    }
  };
  tick();
  cuentaTimer = setInterval(tick, 200);
}

/* ---------- pintar ---------- */

function pintar() {
  if (!juegoListo || !genteListo || !juego) return;
  procesarReclamosTele();
  const rn = Number(juego.ronda) || 1;
  const resumen = resumenListos(gente, rn);
  const total = Object.keys(gente || {}).length;
  const entradosN = entrados(gente).length;
  const listosN = resumen.jugadores.filter((x) => x.listo).length;
  const pozo = Number(juego.pozo) || 0;

  $$("[data-invitados]").forEach((el) => { el.textContent = total; });
  $$("[data-entro]").forEach((el) => { el.textContent = entradosN; });
  $$("[data-pozo]").forEach((el) => { el.textContent = fmtNum(pozo) + " SC"; });
  $$("[data-listos]").forEach((el) => { el.textContent = `${listosN}/${resumen.jugadores.length}`; });

  const pieEl = $(".tele-mensajes");
  if (pieEl) pieEl.hidden = sinPartidaTele();

  const fueraEl = $("[data-fuera]");
  if (fueraEl) {
    const nombres = resumen.fuera.map((g) => g.nombre);
    fueraEl.hidden = sinPartidaTele() || !nombres.length;
    fueraEl.textContent = nombres.length ? `Fuera de la ronda: ${nombres.join(", ")}.` : "";
  }

  pintarQrTele();
  pintarRankingTele();

  const cartaViva = $("#cartaViva");
  if (cartaViva) {
    let carta = null;
    let clave = "";
    if (juego.fase === FASES.JUEGO && !juego.terminada) {
      const baraja = Array.isArray(juego.baraja) ? juego.baraja : [];
      const vista = juego.vista != null ? Number(juego.vista) : -1;
      carta = vista >= 0 && vista < baraja.length ? baraja[vista] : null;
      clave = carta != null ? `${rn}:${vista}:${juego.cartaEn || 0}:${carta}` : "";
    }
    if (clave !== ultimaCartaClave) {
      ultimaCartaClave = clave;
      if (carta == null) {
        cartaViva.hidden = true;
        cartaViva.innerHTML = "";
      } else {
        cartaViva.hidden = false;
        cartaViva.innerHTML = `
          <div class="carta-3d entrando">
            <img src="${archivoCarta(carta)}" alt="">
          </div>`;
        programarRima(carta);
      }
    }
  }

  programarCuenta();
  programarTimerCarta();
  asegurarBarajaTele();
  pintarModosTele();
  pintarAnuncio();
  pintarEstadoTele();
}

/* ---------- arranque ---------- */

cargarRimas();
if ("speechSynthesis" in window) {
  cargarVoces();
  try { speechSynthesis.addEventListener("voiceschanged", cargarVoces); } catch (e) {}
}

cuandoLot2Listo((detalle) => {
  store = detalle.store;
  juego = detalle.juego || null;
  juegoListo = !!juego;
  gente = genteDelJuego(juego);
  genteListo = !!juego;
  aplicarAjustesTele(juego);
  store.juego((j) => {
    if (j) {
      juego = j;
      gente = genteDelJuego(j);
    }
    juegoListo = !!juego;
    genteListo = !!juego;
    aplicarAjustesTele(juego);
    pintar();
  });
  pintar();
});

cuandoLot2Error(() => {
  const panel = $("#qrPanel");
  if (panel) {
    panel.hidden = true;
    panel.innerHTML = "";
  }
  const cuenta = $("#cuentaPanel");
  if (cuenta) cuenta.hidden = true;
  if (cuentaTimer) {
    clearInterval(cuentaTimer);
    cuentaTimer = null;
  }
  if (cartaTimer) {
    clearInterval(cartaTimer);
    cartaTimer = null;
  }
  const cartaTimerEl = $("#cartaTimerTele");
  if (cartaTimerEl) cartaTimerEl.hidden = true;
  const carta = $("#cartaViva");
  if (carta) {
    carta.hidden = true;
    carta.innerHTML = "";
  }
  const anuncio = document.getElementById("anuncioGanador");
  if (anuncio) anuncio.hidden = true;
  const ranking = document.getElementById("rankingTele");
  if (ranking) ranking.hidden = true;
  const modos = document.getElementById("teleModos");
  if (modos) modos.hidden = true;
  const app = $("#app");
  if (app) app.innerHTML = "";
});
