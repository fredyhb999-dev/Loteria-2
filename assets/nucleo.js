/* ============================================================
   Lotería 2 · conexión con Firestore
   Proyecto propio: loteria-2. Tres colecciones: juego, gente y tableros.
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

  const leerJuego = (cb) =>
    refJuego().onSnapshot(
      (d) => cb(d.exists ? { id: d.id, ...d.data() } : null),
      (e) => {
        console.warn("Sin permiso para leer juego/principal", e.code);
        cb(null);
      }
    );

  const leerGente = (cb) =>
    db.collection(COL.gente).onSnapshot(
      (snap) => {
        const datos = {};
        snap.forEach((d) => { datos[d.id] = { id: d.id, ...d.data() }; });
        cb(datos);
      },
      (e) => {
        console.warn("Sin permiso para leer gente", e.code);
        cb({});
      }
    );

  const leerTablerosDe = (dueno, cb) =>
    db.collection(COL.tableros).where("dueno", "==", dueno).onSnapshot(
      (snap) => {
        const datos = {};
        snap.forEach((d) => { datos[d.id] = { id: d.id, ...d.data() }; });
        cb(datos);
      },
      (e) => {
        console.warn("Sin permiso para leer tableros propios", e.code);
        cb({});
      }
    );

  const borrarConsulta = async (consulta) => {
    const snap = await consulta.get();
    if (!snap.size) return 0;
    const batch = db.batch();
    snap.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    return snap.size;
  };

  return {
    modo: "firestore",
    db,

    async probar() {
      await refJuego().get();
      return true;
    },

    juego: leerJuego,
    gente: leerGente,
    tablerosDe: leerTablerosDe,

    async getJuego() {
      const d = await refJuego().get();
      return d.exists ? { id: d.id, ...d.data() } : null;
    },

    setJuego(datos) {
      return refJuego().set(datos, { merge: true });
    },

    async getGente(id) {
      const d = await db.collection(COL.gente).doc(id).get();
      return d.exists ? { id: d.id, ...d.data() } : null;
    },

    setGente(id, datos) {
      return db.collection(COL.gente).doc(id).set(datos, { merge: true });
    },

    borrarGente(id) {
      return db.collection(COL.gente).doc(id).delete();
    },

    borrarTablerosDe(dueno) {
      return borrarConsulta(db.collection(COL.tableros).where("dueno", "==", dueno));
    },

    borrarTodosTableros() {
      return borrarConsulta(db.collection(COL.tableros));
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
    await Promise.race([
      store.probar(),
      new Promise((_, mal) => setTimeout(() => mal(new Error("tiempo de espera")), 8000))
    ]);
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
