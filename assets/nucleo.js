/* ============================================================
   Lotería 2 · conexión con Firestore
   Proyecto propio: loteria-2. Colecciones: juego, gente y tableros.
   El documento juego/principal guarda la partida y a los invitados;
   tableros guarda un documento por jugador y ronda.
   ============================================================ */

const FBCFG = {
  apiKey: "AIzaSyBJnDyPOOku_ZQf1iwaT82YWfCiSVN-olc",
  authDomain: "loteria-2.firebaseapp.com",
  projectId: "loteria-2",
  storageBucket: "loteria-2.firebasestorage.app",
  messagingSenderId: "187181219986",
  appId: "1:187181219986:web:b9ddb7d999e825a0b8e64b"
};

const COL = {
  juego: "juego",
  gente: "gente",
  tableros: "tableros"
};

function crearStoreFire() {
  if (!window.firebase) throw new Error("Firebase no cargó");
  if (!firebase.apps.length) firebase.initializeApp(FBCFG);
  const db = firebase.firestore();

  const refJuego = () => db.collection(COL.juego).doc("principal");
  const refTablero = (guestId, ronda) => db.collection(COL.tableros).doc(idTablero(guestId, ronda));

  let juegoActual;
  const oyentesJuego = [];
  let escuchaIniciada = false;
  let primeraHecha = false;
  let resolverPrimera;
  let rechazarPrimera;
  const primeraLectura = new Promise((res, rej) => {
    resolverPrimera = res;
    rechazarPrimera = rej;
  });

  function iniciarEscuchaJuego() {
    if (escuchaIniciada) return;
    escuchaIniciada = true;
    refJuego().onSnapshot(
      (d) => {
        juegoActual = d.exists ? { id: d.id, ...d.data() } : null;
        if (!primeraHecha) {
          primeraHecha = true;
          resolverPrimera(true);
        }
        oyentesJuego.slice().forEach((cb) => cb(juegoActual));
      },
      (e) => {
        console.warn("Sin permiso para leer juego/principal", e.code);
        if (!primeraHecha) {
          primeraHecha = true;
          rechazarPrimera(new Error(e.code || "sin-permiso"));
          return;
        }
        oyentesJuego.slice().forEach((cb) => cb(null));
      }
    );
  }

  function escucharJuego(cb) {
    oyentesJuego.push(cb);
    iniciarEscuchaJuego();
    if (juegoActual !== undefined) cb(juegoActual);
  }

  return {
    modo: "firestore",
    db,
    refJuego,
    refTablero,

    async probar() {
      iniciarEscuchaJuego();
      await Promise.race([
        primeraLectura,
        new Promise((_, mal) => setTimeout(() => mal(new Error("tiempo de espera")), 8000))
      ]);
      return true;
    },

    juego: escucharJuego,

    async getJuego(forzar = false) {
      if (!forzar && juegoActual !== undefined) return juegoActual;
      const d = await refJuego().get();
      const valor = d.exists ? { id: d.id, ...d.data() } : null;
      juegoActual = valor;
      return valor;
    },

    setJuego(datos) {
      return refJuego().set(datos, { merge: true });
    },

    async getTablero(guestId, ronda) {
      const d = await refTablero(guestId, ronda).get();
      return d.exists ? { id: d.id, ...d.data() } : null;
    },

    transaccionJuego(fn) {
      const ref = refJuego();
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw new Error("El juego no está listo.");
        return fn({ tx, ref, j: snap.data(), ahora: Date.now() });
      });
    }
  };
}

async function abrirStore() {
  let store;
  try {
    store = crearStoreFire();
  } catch (e) {
    return { error: "sin-firebase", detalle: e.message };
  }

  try {
    await store.probar();
    return store;
  } catch (e) {
    return { error: "sin-permiso", detalle: e.message || "La base de datos no acepta la conexión." };
  }
}

function pintarErrorBase(detalle) {
  const previo = document.querySelector(".aviso-base");
  if (previo) previo.remove();
  const caja = document.createElement("div");
  caja.className = "aviso-base";
  caja.innerHTML =
    "<strong>No hay conexión con la base.</strong> " +
    "<span>" + esc(detalle || "Revisa los permisos de Firestore.") + "</span>";
  const app = document.getElementById("app");
  if (app) app.prepend(caja);
  else document.body.prepend(caja);
}
