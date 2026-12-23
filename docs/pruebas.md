# Pruebas con participantes

Esta prueba se hace en vivo con 5 celulares y la pantalla grande. Primero se revisa lo automático con `verificar.ps1`; lo de aquí solo se puede comprobar con personas y con la cuenta real de Firebase.

## Antes de empezar

1. Abre el panel en la computadora y registra a 5 invitados (por ejemplo: Ana, Beto, Carla, Diego y Fredy). Deja a Fredy como encargado.
2. Abre la tele en la pantalla grande desde la dirección publicada, oprime **Activar sonido** y **Pantalla completa**.
3. En los 5 celulares escanea el QR de la tele y entra con tu nombre. Fredy también entra desde su celular: su control aparece dentro de la misma pantalla de juego.

## Recorrido de una ronda

1. **Entrada.** La tele debe mostrar el QR, la lista de los que ya entraron y la de los que faltan. Cuando los 5 estén dentro, Fredy oprime **Ya están todos** y confirma. Si un sexto invitado registrado escanea el QR después, debe ver que la entrada ya cerró y no debe poder entrar.

2. **Tablas y listos.** Cada quien compra al menos una tabla y revisa que su saldo baje y que el pozo suba en la tele. Una persona oprime **No juego** para probar que queda fuera sin bloquear a los demás. Los que siguen oprimen **Ya terminé de comprar; estoy listo**; al último, la pantalla debe pasar sola a la elección de modos.

3. **Modos y cuenta.** En el celular de Fredy aparece el selector de modos. Marca algunos (o ninguno) y revisa los porcentajes y montos que se muestran. Al confirmar debe empezar la cuenta de 5 segundos en la tele y en los celulares, y luego salir la primera carta sola.

4. **Juego manual.** Fredy saca varias cartas. Revisa la animación, la rima y la voz en la tele. Prueba **← Carta anterior** y **Siguiente carta →**. En un celular, marca cartas, prueba mantener una carta 3 segundos, el zoom y el deslizamiento entre tablas. Intenta marcar 4 cartas que no han salido: la cuarta debe avisar «Esa carta no ha salido» y no marcarse. Recarga el celular en plena partida y revisa que tus marcas siguen ahí.

5. **Reclamo.** Antes de completar un modo, oprime **Lotería** para ver que lo rechaza. Cuando alguien complete un modo activo, que lo reclame: debe aparecer el anuncio en la tele, sonar la fanfarria y verse el aviso en su celular. Si otra persona también completa un modo, que lo reclame: debe sonar otra vez la fanfarria. Repite con un tercer reclamo y, si se puede, con una Llena mientras el anuncio siga abierto; la tele debe sonar en cada uno y no debe sonar al recargarla por reclamos ya existentes. Fredy oprime **Cerrar reclamo y pagar**: revisa que los saldos y premios suban, que el modo quede como pagado y que la siguiente carta se pueda sacar.

6. **Paso por tiempo.** En el panel cambia a **Por tiempo** con 10 o 15 segundos. La siguiente carta debe salir sola y la tele debe mostrar la cuenta. Prueba **Pausar carta** y **Reanudar carta**. Con un reclamo abierto, el reloj debe esperar; al cerrarlo, la siguiente carta debe salir enseguida.

7. **Cierre de ronda.** Fredy oprime **Terminar ronda** y confirma. Revisa que el pozo que quedaba se reparta entre quienes compraron tablas, que las tablas se borren, que la tele quede limpia y que cada celular muestre el resultado. En el celular de Fredy deben aparecer **Mostrar ranking en la tele**, **Siguiente ronda**, **Terminar juego** y, si hay anuncio de Llena, **Quitar anuncio de la tele**. El botón **Comenzar juego nuevo** debe estar visible en todas las fases del control del encargado.

8. **Siguiente ronda.** Fredy oprime **Siguiente ronda**. Todos deben volver a la pantalla de entrada, la tele debe mostrar otra vez el QR y el número de ronda debe subir. Los saldos, premios, ajustes y encargado se conservan; las tablas ya no están.

9. **Juego nuevo.** En el panel o en el celular del encargado oprime **Comenzar juego nuevo** y confirma las dos veces. Todos deben volver al saldo inicial, con premios en 0, ronda 1 y la entrada abierta.

## Prueba opcional del toque de Fredy

En el celular de Fredy, toca su nombre en el saludo cinco veces seguidas. Debe aparecer «Activado». Cuando salga una carta que esté en sus tablas, debe marcarse sola; si completa un modo activo o la Llena, debe reclamar solo unos 3 segundos después, no al instante. Cinco toques más lo desactivan y aparece «Desactivado».

## Prueba opcional de baraja agotada y Llena

Si quieres ver los finales sin esperar a que salga solo:

1. En modo manual, saca las 40 cartas sin cerrar ningún reclamo de Llena. Al agotarse la baraja, Fredy debe ver **Volver a barajar**. Al oprimirlo, las cartas se revuelven y las marcas se conservan.
2. Cuando alguien complete las 16 casillas de una tabla, que oprima **Lotería**. La tele debe anunciar la Llena con fuegos y fanfarria. Al cerrar el reclamo, la ronda termina, se paga el resto del pozo y Fredy puede quitar el anuncio o pasar a la siguiente ronda.

## Qué revisar en Firebase

En la consola de Firebase del proyecto `loteria-2`, entra a **Firestore** y luego a **Uso**:

- Solo deben existir documentos en `juego` (el documento `principal`) y `tableros` (uno por jugador y ronda mientras hay tablas). La colección `gente` queda vacía después de migrar y ya no se usa.
- No debe haber documentos de apuestas ni de otros servicios.
- Para 20 rondas con 8 jugadores en 8 celulares, las lecturas deben quedar alrededor de 20,000 a 22,000 (cuota gratuita diaria: 50,000), las escrituras muy por debajo de 6,000 (cuota: 20,000) y los borrados alrededor de 160 (cuota: 20,000).
