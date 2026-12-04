# Armería WoW Forever

Visor de personajes de World of Warcraft: Forever al estilo de la Armería: render, equipo con tooltips y exportación a Markdown/JSON.

## Arranque

1. Copia `.env.example` a `.env` y rellena `BLIZZARD_CLIENT_ID` y `BLIZZARD_CLIENT_SECRET` (https://develop.battle.net).
2. `docker compose up --build`
3. Abre http://localhost:3000 e introduce nombre y apellido (por ejemplo, Morwyn Glenwood).

## Desarrollo

- `npm install`, `npm run dev`, `npm test`, `npm run typecheck`
- Caché SQLite en `data/cache.sqlite` (borrarla fuerza a recargar los datos).

## Notas

- La API de Forever no está documentada oficialmente. Desde finales de noviembre de 2026 no devuelve el nivel de objeto, así que el ilvl y los iconos se obtienen de los tooltips de Wowhead.
- Un personaje aparece en la API a partir de nivel 10 y después de cerrar sesión.
