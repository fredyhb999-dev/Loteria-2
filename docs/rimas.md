# Rimas de las cartas

Hay dos versiones, en `assets/`:

- `rimas1.json`: la versión del sistema, la original.
- `rimas2.json`: la versión personal.

Las dos usan el mismo formato. Cada carta tiene una entrada por su número:

```json
"01": { "referencia": "El Cables", "rima": "" }
```

- **`referencia`** es el nombre de la carta. La tele lo dice primero, con una pausa corta antes de la rima.
- **`rima`** es el verso. Continúa la frase como si el nombre de la carta fuera el sujeto: **no escribas «El que» ni «La que»**, ni el nombre de la persona. Cuenta la maña que le dio nombre a la carta y cierra con una exclamación.
- Si `rima` está vacía, la carta se muestra y la tele no dice nada.

## Ejemplo lleno

```json
"01": {
  "referencia": "El Cables",
  "rima": "Tiene cables hasta en la sopa y conexiones por montón; si le pides que te ayude, ¡te conecta hasta el sillón!"
}
```

La tele dice: «El Cables… Tiene cables hasta en la sopa y conexiones por montón; si le pides que te ayude, ¡te conecta hasta el sillón!».

## Cuál versión y qué voz

Se elige **solo en el panel**, en la sección «Rimas y voz». Se guarda en la base y la tele cambia sola, sin recargar.

- Por defecto: **versión 2** y **voz femenina**.
- Si la versión elegida no carga, la tele usa la 1.
- Si el equipo de la tele no tiene una voz de ese tipo en español, usa otra voz en español.

## Cómo se escucha

La tele lee la rima después de voltear la carta. Antes hay que oprimir **Activar sonido** una vez.

- Si el encargado pasa a otra carta, la rima anterior se corta.
- Si hay un ganador, primero va la fanfarria.
- Si la rima de una carta está vacía, la carta se muestra y no se dice nada.

## Después de cambiarlas

1. Guarda el archivo que corresponda.
2. Sube el cambio con `git push`.
3. Recarga la tele publicada.
