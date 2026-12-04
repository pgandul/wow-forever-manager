# WoW Forever Armería — Fase 1: Visor de personaje y exportación

Fecha: 2026-12-04
Estado: aprobado por el usuario (pendiente de revisión de la spec escrita)

## 1. Objetivo

Aplicación web local (Docker) que muestra un personaje de **World of Warcraft: Forever** al estilo de la Armería oficial: render del personaje, todo el equipo con tooltips detallados y exportación del equipo a Markdown o JSON.

Fuera de alcance en esta fase (fases futuras): sección de mazmorras, recomendaciones de equipo, profesiones, subasta, motor de consejos.

## 2. Contexto técnico verificado (API de WoW: Forever)

La API de Forever no está documentada oficialmente. Comprobado el 2026-12-04 con las credenciales del usuario:

- OAuth client credentials: `POST https://oauth.battle.net/token` (`grant_type=client_credentials`, Basic auth con client id/secret). Token válido ~24 h.
- Región por defecto: **EU** (`https://eu.api.blizzard.com`). El personaje de prueba no existe en US.
- Namespaces: `profile-forever-eu`, `static-forever-eu`, `dynamic-forever-eu`. Locale: `es_ES`.
- **No hay reinos.** El personaje se identifica como `{nombre}-{apellido}` en minúsculas (ej. `morwyn-glenwood`).
- Endpoints usados en esta fase:
  - `GET /profile/wow/character/{slug}` → `name`, `surname`, `level`, `race.name`, `character_class.{id,name}`, `faction.{type,name}`, `guild.name`, `gender`.
  - `GET /profile/wow/character/{slug}/equipment` → `equipped_items[]` con `item.id`, `slot.{type,name}`, `quality.{type,name}`, `name`, `item_class`, `item_subclass`, `inventory_type`, `binding`, `stats[]`, `armor`, `durability`, `requirements`, `spells`, `description`, `set`, etc.
  - `GET /profile/wow/character/{slug}/character-media` → `assets[]` con claves `main-raw` (render cuerpo entero sin fondo), `main-sd-raw`, `avatar`, `avatar-sd`.
- Problemas conocidos:
  - Desde el 24/25-nov-2026 la API **no devuelve nivel de objeto** (`level`) en el equipo ni `equipped_item_level` en el perfil.
  - `/data/wow/item/{id}` da 404 para ~50 % de los objetos. **No se usa.**
  - `character-media` puede dar 404 durante horas en personajes nuevos.
  - Un personaje solo aparece a partir de nivel 10 y tras cerrar sesión.
- **Wowhead tooltips** (accesible por servidor, 200 OK): `GET https://nether.wowhead.com/forever/tooltip/item/{id}` → JSON `{ name, quality, icon, tooltip }`. `tooltip` es HTML con `<!--ilvl-->N` (nivel de objeto). Icono: `https://wow.zamimg.com/images/wow/icons/large/{icon}.jpg`. Las páginas HTML de Wowhead e Icy Veins devuelven 403 a peticiones automáticas y no se usan en esta fase.

## 3. Arquitectura

```
docker compose ─ servicio "app" (Next.js 15, App Router, TypeScript, Node 22, puerto 3000)
                 └ volumen ./data → data/cache.sqlite
```

Módulos:

| Módulo | Responsabilidad | Depende de |
|---|---|---|
| `lib/config.ts` | Lee y valida variables de entorno (`BLIZZARD_CLIENT_ID`, `BLIZZARD_CLIENT_SECRET`, `BLIZZARD_REGION`=eu, `BLIZZARD_LOCALE`=es_ES, `DATA_DIR`=./data) | — |
| `lib/cache.ts` | Caché clave/valor con TTL sobre SQLite (`better-sqlite3`). `get(key)`, `set(key, value, ttlSeconds \| null)` | config |
| `lib/blizzard/client.ts` | Token OAuth (cacheado en memoria hasta 60 s antes de expirar), `fetchJson(path, namespace)`. Errores tipados: `NotFoundError`, `UpstreamError` | config |
| `lib/blizzard/character.ts` | `getProfile(slug)`, `getEquipment(slug)`, `getMedia(slug)`; cacheados 10 min | client, cache |
| `lib/wowhead/tooltip.ts` | `getItemTooltip(id)` → `{ icon, itemLevel \| null }`; caché sin caducidad; fallo → `null` (no rompe la página) | cache |
| `lib/model.ts` | Tipos del dominio (`Character`, `EquippedItem`, `ItemStat`, `SlotType`, `Quality`) y `buildCharacterView(profile, equipment, media, tooltips)` puro | — |
| `lib/export.ts` | `toMarkdown(view)` y `toJson(view)` puros | model |
| `app/api/character/[slug]/route.ts` | Orquesta: perfil + equipo + media + tooltips (en paralelo) → `CharacterView` JSON | todo lo anterior |
| `app/page.tsx` + `components/*` | UI | API interna |

Los secretos solo existen en el servidor (`.env`, excluido de git). El navegador nunca llama a Blizzard directamente.

### Validación del slug

Nombre y apellido: se recortan, se pasan a minúsculas y se validan con `^\p{L}{2,12}$` (letras Unicode). El slug es `nombre-apellido`. Entrada inválida → error de formulario, sin petición.

## 4. Modelo de datos (`CharacterView`)

```ts
type Quality = "POOR" | "COMMON" | "UNCOMMON" | "RARE" | "EPIC" | "LEGENDARY" | "ARTIFACT" | "HEIRLOOM";

interface CharacterView {
  slug: string;
  name: string; surname: string;
  level: number;
  race: string; className: string; classId: number;
  faction: "ALLIANCE" | "HORDE" | string; factionName: string;
  guild: string | null;
  renderUrl: string | null;   // main-raw
  avatarUrl: string | null;
  averageItemLevel: number | null; // media de ilvl de los objetos con ilvl conocido, excluyendo camisa y tabardo; 1 decimal
  items: EquippedItem[];
}

interface EquippedItem {
  slot: string;            // slot.type de Blizzard (HEAD, NECK, ..., MAIN_HAND, OFF_HAND, RANGED)
  slotName: string;        // slot.name localizado
  id: number;
  name: string;
  quality: Quality; qualityName: string;
  itemLevel: number | null;      // de Wowhead
  iconUrl: string | null;        // de Wowhead
  binding: string | null;        // binding.name
  itemClass: string | null; itemSubclass: string | null; inventoryType: string | null;
  armor: number | null;
  weapon: { damage: string; speed: string; dps: string } | null; // display_string de Blizzard
  stats: { type: string; name: string; value: number; display: string }[];
  spells: string[];              // descripciones de efectos ("Equipar: ...")
  durability: string | null;     // display_string
  requiredLevel: string | null;  // display_string
  description: string | null;
  setName: string | null;
  wowheadUrl: string;            // https://www.wowhead.com/forever/item={id}
}
```

El mapeo lee campos opcionales de forma defensiva: un campo ausente → `null` o `[]`, nunca una excepción.

## 5. Interfaz

### Layout (escritorio)

- **Cabecera**: logo de texto "WoW Forever · Armería", formulario con Nombre + Apellido + botón "Cargar" y, debajo, chips de **recientes**.
- **Bloque del personaje**: nombre grande, línea "Nivel N · Raza · Clase · ‹Hermandad› · Facción" (clase coloreada con su color oficial de clase).
- **Paper doll**: columna izquierda (Cabeza, Cuello, Hombros, Espalda, Pecho, Camisa, Tabardo, Muñecas), render en el centro, columna derecha (Manos, Cintura, Piernas, Pies, Anillo 1, Anillo 2, Abalorio 1, Abalorio 2), fila inferior (Mano principal, Mano secundaria, A distancia/Reliquia). Los huecos sin objeto se ven vacíos en silueta.
- Cada hueco: icono 48 px con borde del color de calidad + nombre (color de calidad) + "ilvl N". En la columna derecha el texto va a la izquierda del icono (espejo, como la Armería).
- **ilvl medio** y botón **"Exportar equipo"** bajo el paper doll.
- **Móvil** (< 768 px): render arriba y huecos en una sola columna; tooltip al tocar y cierre al tocar fuera.

### Tooltip

Estilo del juego: fondo `rgba(4,8,30,.95)`, borde gris azulado de 1 px, esquinas redondeadas pequeñas. Contenido en orden: nombre (color de calidad), "Nivel de objeto N", ligado, fila hueco/tipo (izquierda/derecha), armadura, daño/velocidad/DPS, estadísticas (verdes si son secundarias o de efecto), durabilidad, nivel requerido, efectos en verde, descripción en dorado, conjunto y enlace "Ver en Wowhead". Se posiciona junto al cursor sin salirse de la ventana.

Colores de calidad: POOR `#9d9d9d`, COMMON `#ffffff`, UNCOMMON `#1eff00`, RARE `#0070dd`, EPIC `#a335ee`, LEGENDARY `#ff8000`, ARTIFACT `#e6cc80`, HEIRLOOM `#00ccff`.

### Recientes

Se guardan en `localStorage` (`wowf.recent`): lista de `{ slug, name, surname, className, classId }`, máximo 3, sin duplicados, el más reciente primero. Se añade un personaje solo tras cargarlo con éxito. Toda lectura y escritura va en try/catch, y si falla no hay recientes, pero la app funciona. Un clic en un chip carga ese personaje. La URL refleja el personaje (`/?c=morwyn-glenwood`) para poder recargar o compartir.

### Exportar

Botón → panel modal con:
- Radio **Markdown** / **JSON** (por defecto Markdown).
- `<textarea readonly>` monoespaciado con el resultado, que se regenera al cambiar de formato.
- Botón **"Copiar"** (`navigator.clipboard.writeText`, con fallback a seleccionar + `document.execCommand('copy')`). Feedback "¡Copiado!" durante 2 s.
- Cerrar con ✕, Esc o clic fuera.

**Formato Markdown:**

```md
# Morwyn Glenwood — Nivel 25 Humano Mago
Hermandad: La Mancomunidad · Facción: Alianza · ilvl medio: 21.4

| Hueco | Objeto | Calidad | ilvl | Estadísticas |
|---|---|---|---|---|
| Cuello | [Collera de hechicero](https://www.wowhead.com/forever/item=273457) | Raro | 22 | +2 Intelecto, +2 Espíritu |
```

**Formato JSON:** `{ character: { name, surname, level, race, class, faction, guild, averageItemLevel }, items: [{ slot, slotName, id, name, quality, itemLevel, stats: [{ name, value }], armor, weapon, spells, wowheadUrl }] }`, indentado a 2 espacios.

### Estados

- **Cargando**: esqueleto del paper doll con shimmer.
- **No encontrado** (404): "No encontramos a *Nombre Apellido* en EU. Recuerda que un personaje aparece en la API a partir de nivel 10 y después de cerrar sesión."
- **Error de Blizzard** (5xx o red): "La API de Blizzard no responde ahora mismo" + botón Reintentar.
- **Sin render**: silueta genérica sobre el fondo, con el resto de la página normal.
- **Sin datos de Wowhead** para un objeto: el icono pasa a ser un marcador de signo de interrogación y el ilvl "—". El objeto sigue visible.

### Estética

Inspirada en la web oficial de WoW: Forever (se revisará con el navegador durante la implementación para ajustar la paleta):
- Fondo casi negro (`#0b0b0f`) con viñeteado y textura sutil, y paneles con borde dorado tenue.
- Acento dorado (`#f8b700` para botones, `#c9a45c` para bordes y títulos).
- Títulos en **Cinzel** (Google Fonts) y texto en **Open Sans**.
- Botones primarios dorados con texto oscuro, esquinas casi rectas y brillo al pasar el ratón.
- Variables CSS en `:root`. Solo tema oscuro (como la web oficial).

## 6. Docker

- `Dockerfile` multi-stage (`node:22-alpine`, build de Next.js en modo `standalone`) con las dependencias nativas que necesita `better-sqlite3`.
- `docker-compose.yml`: servicio `app`, puerto `3000:3000`, `env_file: .env`, volumen `./data:/app/data`, `restart: unless-stopped`.
- `.env.example` con las claves vacías. `.env` real con las credenciales del usuario, en `.gitignore`.
- Arranque: `docker compose up --build` → http://localhost:3000.

## 7. Testing

- **Vitest** para unitarios:
  - `buildCharacterView`: mapeo completo con un fixture real de Morwyn (guardado en `tests/fixtures/`), campos ausentes, cálculo del ilvl medio (excluye camisa y tabardo, y los null).
  - Parser de tooltip de Wowhead: extrae `ilvl` e `icon`, y devuelve `null` si el HTML es inesperado.
  - `toMarkdown` / `toJson`: salida exacta contra snapshot.
  - Validación del slug (acentos, espacios, mayúsculas, longitud).
  - Caché: TTL y expiración.
- **Verificación manual final**: `docker compose up`, cargar Morwyn Glenwood en el navegador, comprobar render, tooltips, recientes, exportación en ambos formatos y el botón de copiar.

## 8. Criterios de aceptación

1. `docker compose up --build` arranca la app en http://localhost:3000 sin pasos extra salvo crear `.env`.
2. Al introducir "Morwyn" + "Glenwood" se ven el render, los datos del personaje y todos los objetos equipados en su hueco, con icono, color de calidad e ilvl.
3. Pasar el ratón por un objeto muestra el tooltip con el estilo del juego y todos los datos disponibles.
4. Los últimos 3 personajes cargados aparecen como chips y se pueden seleccionar, y persisten al recargar.
5. "Exportar equipo" muestra Markdown o JSON según la selección, y "Copiar" lo deja en el portapapeles.
6. Un personaje inexistente muestra el mensaje de no encontrado sin romper la página.
7. Los tests de Vitest pasan.
