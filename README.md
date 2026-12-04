# Armería WoW Forever

Visor de personajes de World of Warcraft: Forever al estilo de la Armería: render, equipo con tooltips y exportación a Markdown/JSON.

## Arranque

1. Copia `.env.example` a `.env` y rellena `BLIZZARD_CLIENT_ID` y `BLIZZARD_CLIENT_SECRET` (https://develop.battle.net).
2. `docker compose build && docker compose up -d`
3. Abre http://localhost:3000 e introduce nombre y apellido (por ejemplo, Morwyn Glenwood).

## Acceso desde la red local

La app escucha en todas las interfaces, así que puedes abrirla desde el móvil, una tablet u otro ordenador conectado a la misma red.

1. Ejecuta `npm run lan` en este equipo para ver la URL (por ejemplo, `http://192.168.0.37:3000`).
2. Ábrela en el otro dispositivo.

Opciones en `.env`:

- `APP_PORT`: puerto publicado (por defecto `3000`).
- `APP_HOST`: `0.0.0.0` (por defecto) la expone en la red; `127.0.0.1` la limita a este equipo.

Si no carga desde otro dispositivo, revisa que ambos estén en la misma red y que el cortafuegos de macOS permita conexiones entrantes a Docker. Tras cambiar estas opciones, reinicia con `docker compose up -d`. Tras cambiar el código, reconstruye con `docker compose build && docker compose up -d --force-recreate`.

La app no tiene autenticación: cualquiera en tu red podrá consultarla. No la expongas a Internet.

## Desarrollo

- `npm install`, `npm run dev`, `npm test`, `npm run typecheck`
- `npm run dev` y `npm start` también escuchan en la red local (`-H 0.0.0.0`), y el modo desarrollo acepta peticiones desde las IP locales de este equipo y nombres `.local`.
- Caché SQLite en `data/cache.sqlite` (borrarla fuerza a recargar los datos).

## Notas

- La API de Forever no está documentada oficialmente. Desde finales de noviembre de 2026 no devuelve el nivel de objeto, así que el ilvl y los iconos se obtienen de los tooltips de Wowhead.
- Un personaje aparece en la API a partir de nivel 10 y después de cerrar sesión.
