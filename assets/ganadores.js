/* ============================================================
   Lotería 2 · ganadores y premios
   Verificación de Lotería, reclamos, empates y pagos.
   ============================================================ */

const ORDEN_PAGO = ["linea", "esquina", "tache", "marco"];

const NOMBRES_MODO = {
  linea: "Chorro",
  esquina: "Esquina",
  tache: "Tache",
  marco: "Marco",
  absoluto: "Llena"
};

function etiquetaModo(id) {
  return NOMBRES_MODO[id] || id;
}

function unicosPorDueno(lista) {
  const vistos = new Set();
  const salida = [];
  for (const x of lista || []) {
    if (!x || !x.dueno || vistos.has(x.dueno)) continue;
    vistos.add(x.dueno);
    salida.push(x);
  }
  return salida;
}

function patronCumplido(tablero, patron, setCantadas) {
  const marcas = tablero && Array.isArray(tablero.marcas) ? tablero.marcas : [];
  const celdas = tablero && Array.isArray(tablero.celdas) ? tablero.celdas : [];
  let marcadas = true;
  let cantadas = true;
  for (const idx of patron) {
    if (!marcas[idx]) marcadas = false;
    if (!setCantadas.has(Number(celdas[idx]))) cantadas = false;
  }
  return { ok: marcadas && cantadas, marcadas, cantadas };
}

function analizarTablero(tablero, cantadas) {
  const set = new Set((cantadas || []).map(Number));
  const detalle = {};
  const modos = [];

  for (const modo of ORDEN_PAGO) {
    let ok = false;
    let marcadas = false;
    for (const patron of patronesDe(modo)) {
      const r = patronCumplido(tablero, patron, set);
      if (r.marcadas) marcadas = true;
      if (r.ok) { ok = true; break; }
    }
    detalle[modo] = { ok, marcadas };
    if (ok) modos.push(modo);
  }

  const completa = patronCumplido(tablero, PATRONES.completa[0], set);
  detalle.absoluto = { ok: completa.ok, marcadas: completa.marcadas };
  return { modos, absoluto: completa.ok, detalle };
}

function motivoReclamo(analisis, modosGanados, activos) {
  if (analisis.absoluto) return "";
  const listaActivos = Array.isArray(activos) ? activos : ORDEN_MODOS;
  const ganados = modosGanados || {};
  const cumplidos = analisis.modos || [];
  const cumplidosActivos = cumplidos.filter((m) => listaActivos.includes(m));
  const disponibles = cumplidosActivos.filter((m) => !ganados[m]);
  if (disponibles.length) return "";
  if (cumplidosActivos.length) return "Los modos que cumples ya se ganaron en esta ronda.";
  const inactivos = cumplidos.filter((m) => !listaActivos.includes(m));
  if (inactivos.length) {
    return inactivos.length === 1
      ? "Ese modo no se juega en esta ronda."
      : "Esos modos no se juegan en esta ronda.";
  }
  const conMarcas = ORDEN_PAGO.filter((m) => analisis.detalle[m] && analisis.detalle[m].marcadas);
  if (conMarcas.length) return "Tienes cartas marcadas que todavía no han salido.";
  return "Todavía no se cumple ningún modo. Revisa tus marcas.";
}

/* ---------- reclamar Lotería ---------- */

function validarMarcasReclamo(tablas, marcas, cantadas, seqReclamada) {
  if (!Array.isArray(marcas) || marcas.length < tablas.length) {
    throw new Error("Falta la información de tus marcas.");
  }
  const setCantadas = new Set((cantadas || []).map(Number));
  let adelantos = 0;
  let reclamada = null;
  for (let i = 0; i < tablas.length; i++) {
    const t = tablas[i] || {};
    const celdas = Array.isArray(t.celdas) ? t.celdas : [];
    const m = marcas[i];
    if (!Array.isArray(m) || m.length !== celdas.length || m.some((v) => typeof v !== "boolean")) {
      throw new Error("Las marcas de tus tablas no son válidas.");
    }
    for (let k = 0; k < celdas.length; k++) {
      if (m[k] && !setCantadas.has(Number(celdas[k]))) adelantos += 1;
    }
    if (Number(t.seq) === Number(seqReclamada)) reclamada = { ...t, marcas: m };
  }
  if (adelantos > 3) throw new Error("Solo puedes marcar hasta 3 cartas que no han salido en la ronda.");
  if (!reclamada) throw new Error("No encontramos tu tabla.");
  return reclamada;
}

async function reclamarLoteria(store, { guestId, seq, marcas }) {
  return store.transaccionJuego(async ({ tx, ref, j, ahora }) => {
    const rondaN = Number(j.ronda) || 1;
    const refTablero = store.refTablero(guestId, rondaN);
    const bSnap = await tx.get(refTablero);
    if (!bSnap.exists) throw new Error("Falta información de la ronda.");
    const b = bSnap.data();
    const g = genteDelJuego(j)[guestId];
    if (!g) throw new Error("Falta información de la ronda.");

    if (j.fase !== FASES.JUEGO) throw new Error("La ronda no está en juego.");
    if (j.terminada) throw new Error("La ronda ya terminó.");
    if (b.dueno !== guestId) throw new Error("Esa tabla no es tuya.");
    if (Number(b.ronda) !== rondaN) throw new Error("La tabla no es de esta ronda.");
    if (!g.entro) throw new Error("No estás dentro de esta ronda.");
    if (g.fuera) throw new Error("Estás fuera de la ronda.");

    const tablas = Array.isArray(b.tablas) ? b.tablas : [];
    const tabla = validarMarcasReclamo(tablas, marcas, j.cantadas, seq);

    const carta = j.baraja && j.vista != null ? j.baraja[j.vista] : null;
    if (carta == null) throw new Error("Todavía no hay una carta cantada.");

    const analisis = analizarTablero(tabla, j.cantadas);
    const modosGanados = j.modos || {};
    const activos = modosActivosDe(j);
    const disponibles = analisis.modos.filter((m) => activos.includes(m) && !modosGanados[m]);
    if (!analisis.absoluto && !disponibles.length) {
      throw new Error(motivoReclamo(analisis, modosGanados, activos));
    }

    const anuncio = j.anuncio || null;
    if (anuncio && anuncio.abierto && anuncio.absoluto && !analisis.absoluto) {
      throw new Error("La Llena se impuso en esta carta.");
    }

    const claim = {
      id: "rl-" + ahora.toString(36) + "-" + Math.random().toString(36).slice(2, 6),
      boardId: `${idTablero(guestId, rondaN)}#${Number(seq)}`,
      seq: Number(seq),
      dueno: guestId,
      nombre: g.nombre || "Invitado",
      modos: analisis.absoluto ? [] : disponibles,
      absoluto: !!analisis.absoluto,
      carta: Number(carta),
      en: ahora
    };

    const base = anuncio && anuncio.abierto
      ? anuncio
      : {
        id: "an-" + ahora.toString(36) + "-" + Math.random().toString(36).slice(2, 6),
        abierto: true,
        carta: Number(carta),
        creada: ahora,
        absoluto: false,
        reclamos: [],
        pozoBase: pozoOriginalDeRonda(j)
      };

    const reclamos = [...(base.reclamos || [])];
    const previoIdx = reclamos.findIndex((x) => x.boardId === claim.boardId);
    if (previoIdx >= 0) {
      const previo = reclamos[previoIdx];
      if (previo.absoluto) throw new Error("Ya reclamaste con esta tabla.");
      if (claim.absoluto) {
        reclamos[previoIdx] = {
          ...previo,
          id: claim.id,
          modos: [],
          absoluto: true,
          carta: claim.carta,
          en: claim.en
        };
      } else {
        const previos = previo.modos || [];
        const agregados = claim.modos.filter((m) => !previos.includes(m));
        if (!agregados.length) throw new Error("Ya reclamaste con esta tabla.");
        reclamos[previoIdx] = {
          ...previo,
          id: claim.id,
          modos: [...previos, ...agregados],
          carta: claim.carta,
          en: claim.en
        };
      }
    } else {
      reclamos.push(claim);
    }

    const nuevo = {
      ...base,
      abierto: true,
      absoluto: !!base.absoluto || !!claim.absoluto,
      reclamos
    };

    guardarJuegoEnTx(tx, ref, j, {
      anuncio: nuevo,
      pozoBase: Number(nuevo.pozoBase) || 0
    });

    return { anuncio: nuevo, claim };
  });
}

/* ---------- cálculo de premios ---------- */

function calcularPremios(juego) {
  const a = juego && juego.anuncio;
  if (!a) return null;

  const base = pozoOriginalDeRonda(juego) || Number(a.pozoBase) || 0;
  const pozo = Number(juego.pozo) || 0;
  const porcentajes = porcentajesDeRonda(juego);
  const activos = modosActivosDe(juego);
  const reclamos = a.reclamos || [];
  const modosPrevios = juego.modos || {};

  if (a.absoluto) {
    const absolutos = unicosPorDueno(reclamos.filter((x) => x.absoluto));
    const n = absolutos.length;
    const total = Math.max(0, pozo);
    const share = n ? Math.floor(total / n) : 0;
    const sobra = total - share * n;
    const ganadores = absolutos.map((x, i) => ({
      id: x.dueno,
      nombre: x.nombre,
      total: share + (i < sobra ? 1 : 0),
      modos: ["absoluto"],
      absoluto: true
    }));
    const anulados = unicosPorDueno(reclamos.filter((x) => !x.absoluto))
      .map((x) => ({ id: x.dueno, nombre: x.nombre, modos: x.modos || [] }));
    const modosNuevos = {
      ...modosPrevios,
      absoluto: {
        ganadores: ganadores.map((g) => ({ id: g.id, nombre: g.nombre, total: g.total })),
        premio: total,
        porcentaje: Number(porcentajes.absoluto) || 0
      }
    };
    return {
      id: a.id, abierto: !!a.abierto, absoluto: true,
      base, pozo, pozoFinal: 0,
      ganadores, detalle: [], anulados,
      modosNuevos, terminada: true
    };
  }

  const detalle = [];
  const porDueno = new Map();

  for (const modo of ORDEN_PAGO) {
    if (!activos.includes(modo)) continue;
    const claims = unicosPorDueno(reclamos.filter((x) => (x.modos || []).includes(modo)));
    if (!claims.length || modosPrevios[modo]) continue;
    const porcentaje = Number(porcentajes[modo]) || 0;
    const premio = Math.floor(base * porcentaje / 100);
    const n = claims.length;
    if (premio <= 0 || !n) continue;
    const share = Math.floor(premio / n);
    const sobra = premio - share * n;
    const ganadores = claims.map((x, i) => {
      const monto = share + (i < sobra ? 1 : 0);
      const prev = porDueno.get(x.dueno) || { total: 0, modos: [], nombre: x.nombre };
      prev.total += monto;
      if (!prev.modos.includes(modo)) prev.modos.push(modo);
      porDueno.set(x.dueno, prev);
      return { id: x.dueno, nombre: x.nombre, total: monto };
    });
    detalle.push({ modo, nombre: etiquetaModo(modo), porcentaje, premio, ganadores });
  }

  const pagado = detalle.reduce((s, d) => s + d.premio, 0);
  const pozoFinal = Math.max(0, pozo - pagado);
  const ganadores = Array.from(porDueno.entries()).map(([id, v]) => ({
    id, nombre: v.nombre, total: v.total, modos: v.modos
  }));
  const modosNuevos = { ...modosPrevios };
  for (const d of detalle) {
    modosNuevos[d.modo] = { ganadores: d.ganadores, premio: d.premio, porcentaje: d.porcentaje };
  }

  return {
    id: a.id, abierto: !!a.abierto, absoluto: false,
    base, pozo, pozoFinal,
    ganadores, detalle, anulados: [],
    modosNuevos, terminada: false
  };
}

/* ---------- cerrar el anuncio y pagar ---------- */

async function cerrarAnuncio(store, { guestId }) {
  return store.transaccionJuego(async ({ tx, ref, j, ahora }) => {
    if (j.adminId !== guestId) throw new Error("Solo el encargado puede cerrar el reclamo.");
    if (j.fase !== FASES.JUEGO) throw new Error("La ronda no está en juego.");
    if (!j.anuncio || !j.anuncio.abierto) throw new Error("No hay un reclamo abierto.");

    const res = calcularPremios(j);
    if (!res) throw new Error("No se pudo calcular el premio.");
    const gente = { ...genteDelJuego(j) };
    for (const g of res.ganadores) {
      if (!gente[g.id]) throw new Error("Falta un ganador en la lista.");
    }
    for (const g of res.ganadores) {
      const actual = gente[g.id];
      gente[g.id] = {
        ...actual,
        saldo: (Number(actual.saldo) || 0) + g.total,
        premios: (Number(actual.premios) || 0) + g.total
      };
    }

    const resultado = { ...res, abierto: false, cerradaEn: ahora };
    const anuncio = { ...j.anuncio, abierto: false, resultado };

    if (res.terminada) {
      const rn = Number(j.ronda) || 1;
      for (const id of idsTablerosDeRonda(j)) tx.delete(store.refTablero(id, rn));
      guardarJuegoEnTx(tx, ref, j, {
        fase: FASES.TERMINADA,
        terminada: true,
        terminadaPor: "llena",
        terminadaEn: ahora,
        pozo: 0,
        modos: res.modosNuevos,
        ganadorAbsoluto: res.ganadores,
        anuncio,
        gente
      });
    } else {
      const reinicio = j.modoCarta === "tiempo" && !j.cartaPausada
        ? { proximaCartaEn: ahora }
        : {};
      guardarJuegoEnTx(tx, ref, j, {
        pozo: res.pozoFinal,
        modos: res.modosNuevos,
        anuncio,
        gente,
        ...reinicio
      });
    }

    return { resultado, pozo: res.pozoFinal, modos: res.modosNuevos };
  });
}

async function ocultarAnuncio(store, { guestId }) {
  return store.transaccionJuego(async ({ tx, ref, j }) => {
    if (j.adminId !== guestId) throw new Error("Solo el encargado puede quitar el anuncio.");
    const a = j.anuncio;
    if (!a) throw new Error("No hay un anuncio que quitar.");
    if (a.abierto) throw new Error("Primero cierra el reclamo.");
    if (!a.resultado || !a.resultado.absoluto) throw new Error("No hay un mensaje que quitar.");
    guardarJuegoEnTx(tx, ref, j, { anuncio: { ...a, oculto: true } });
    return true;
  });
}

function resumenAnuncio(juego) {
  const a = juego && juego.anuncio;
  if (!a) return null;
  if (!a.abierto && a.resultado) {
    return { ...a.resultado, abierto: false, id: a.id, carta: a.carta };
  }
  const res = calcularPremios(juego);
  return res ? { ...res, abierto: true, carta: a.carta } : null;
}
