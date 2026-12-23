# Lotería 2

Juego familiar de lotería mexicana con cartas personalizadas, SnowCoins y partidas en vivo. El celular del encargado controla la partida y también juega con su propia tabla. No hay apuestas.

## Cómo está armado

- HTML, CSS y JavaScript directos, sin compilación.
- Firebase Firestore del proyecto `loteria-2`: la partida y la lista de invitados viven en `juego/principal`; `tableros` guarda un documento por jugador y ronda. La colección `gente` solo se usa una vez para migrar datos anteriores.
- Las 40 cartas, los fondos, los reversos, el reloj y el icono viven en `assets/`.
- Las rimas de las cartas viven en `assets/rimas1.json` (sistema) y `assets/rimas2.json` (personal).

## Estructura

| Archivo | Para qué sirve |
| --- | --- |
| `index.html` | Entrada de los invitados. |
| `juego.html` | Celular de cada jugador. En el del encargado aparece además el control de la partida. |
| `tele.html` | Pantalla grande conectada por HDMI: QR, estado, cartas, anuncios y ranking. |
| `panel.html` | Panel de configuración en la computadora: invitados, encargado y ajustes. No muestra ni controla la partida en vivo. |
| `assets/nucleo.js` | Conexión con Firestore y escucha compartida de la partida. |
| `assets/datos.js` | Cartas, modos, patrones, reglas base y ayudantes de datos. |
| `assets/base.js` | Arranque, prueba de conexión y migración del modelo anterior. |
| `assets/entrada.js` | Entrada de invitados. |
| `assets/preparacion.js` | Entrada, compra de tablas, listos, modos, cuenta regresiva, baraja y tiempo. (También se carga en la página de entrada para quitar la entrada de una persona.) |
| `assets/ganadores.js` | Verificación de Lotería, reclamos, premios y anuncios. |
| `assets/control.js` | Ranking, terminar ronda, terminar juego, siguiente ronda y juego nuevo. |
| `assets/juego.js` | Pantalla del jugador y control integrado del encargado. |
| `assets/tele.js` | Pantalla grande. |
| `assets/panel.js` | Panel de configuración. |
| `assets/rimas1.json`, `assets/rimas2.json` | Rima de cada carta, en dos versiones. |
| `firestore.rules` | Reglas de Firestore del proyecto. |
| `docs/reglas.md` | Reglas completas del juego. |

## Cómo abrirlo en local

Desde esta carpeta:

```powershell
python -m http.server 8080
```

Después abre `http://localhost:8080/` en el navegador. No abras los archivos con doble clic: el JSON de rimas y Firebase necesitan un servidor.

## Verificación

```powershell
powershell -ExecutionPolicy Bypass -File .\verificar.ps1
```

El comando revisa archivos, las 40 cartas, el JSON de rimas, la sintaxis del JavaScript, el HTML, las reglas de Firestore y que no queden restos de la versión anterior. Debe terminar en «Verificación en verde».

## Publicar y probar

- [Cómo publicar en GitHub Pages](docs/publicar.md).
- [Pruebas con participantes](docs/pruebas.md).
- [Rimas de las cartas](docs/rimas.md).

## Reglas

Las reglas completas están en [`docs/reglas.md`](docs/reglas.md).
