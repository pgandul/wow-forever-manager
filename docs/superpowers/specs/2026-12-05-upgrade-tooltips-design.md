# Tooltips y "cómo conseguirlo" en Mejoras — Diseño

## Objetivo

En la pestaña Mejoras:
1. Al pasar el ratón por una sugerencia (o tocarla en el móvil) aparece un tooltip con todos los datos del objeto, como en la ficha del personaje.
2. Cada sugerencia explica brevemente cómo conseguirla.

Rama: `feature/upgrade-tooltips`, que sale de `feature/mejoras` (la PR #1 aún no está fusionada). Ramas, commits, PRs y texto del código en inglés; la interfaz sigue en español.

## Decisiones aprobadas

- El tooltip sale de Wowhead **en español** (`?locale=6`). Se pide al pasar el ratón por primera vez y se guarda en caché para siempre.
- Botín: una **lista curada de mazmorras y bandas** (id de zona y nombres de los bosses en inglés, que es como vienen en los tooltips). Los datos de cada zona en español se piden a Wowhead durante la descarga del catálogo.
- Misiones: no hay fuente automática, así que se quedan como "Otro origen" con enlace a Wowhead hasta la fase de mazmorras.

## Datos verificados (2026-12-05)

- `https://nether.wowhead.com/forever/tooltip/item/{id}?locale=6` devuelve `{ name, quality, icon, tooltip }` con el HTML en español. Fixtures: `tests/fixtures/tooltips-es/{6460,250521,289296,3108,9769,2446}.json`.
- `https://nether.wowhead.com/forever/tooltip/zone/{id}?locale=6` devuelve `{ name, tooltip }`. El tooltip trae "Nivel 17-27" (puede faltar o ser "Nivel 60"), "Tipo: Mazmorra|Banda|Zona", "Territorio: Horda|Alianza|En disputa" y, opcionalmente, "Lugar: Los Baldíos". Fixture: `tests/fixtures/wowhead/zone-718-es.json`.
- El botín del tooltip solo da el **nombre** del PNJ ("Dropped by: Lord Cobrahn"), no su id. Por eso no hay datos automáticos de élite ni nivel del PNJ, y tampoco se muestran.
- Ids de zona comprobados contra Wowhead:

| Id | Zona | Id | Zona |
|---|---|---|---|
| 2437 | Sima Ígnea | 1176 | Zul'Farrak |
| 718 | Cuevas de los Lamentos | 2100 | Maraudon |
| 1581 | Las Minas de la Muerte | 1477 | El Templo de Atal'Hakkar |
| 209 | Castillo de Colmillo Oscuro | 1584 | Profundidades de Roca Negra |
| 719 | Cavernas de Brazanegra | 1583 | Cumbre de Roca Negra |
| 717 | Las Mazmorras | 2557 | La Masacre |
| 721 | Gnomeregan | 2057 | Scholomance |
| 491 | Horado Rajacieno | 2017 | Stratholme |
| 796 | Monasterio Escarlata | 2717 | Núcleo de Magma |
| 722 | Zahúrda Rajacieno | 2159 | Guarida de Onyxia |
| 1337 | Uldaman | 2677 | Guarida de Alanegra |
| 1977 | Zul'Gurub | 3429 | Ruinas de Ahn'Qiraj |
| 3428 | Ahn'Qiraj | 3456 | Naxxramas |

## Componentes

### 1. Conversión del tooltip a líneas — `lib/wowhead/tooltipLines.ts` (puro)

`tooltipLines(html: string): TooltipLine[]`, donde `TooltipLine = { left: string; right?: string; tone: "q0".."q7" | "green" | "gold" | "dim" | "normal" }`.

- Se quitan los comentarios HTML.
- Las monedas `<span class="money{gold|silver|copper}">N</span>` pasan a `No`, `Np` y `Nc`.
- Las tablas de dos columnas (`<table width="100%"><tr><td>A</td><th>B</th></tr></table>`) se convierten en una sola línea con `left` y `right`. Si B queda vacío, se omite `right`.
- El resto se divide en `<br>`, antes de cada `<div` y en `</div>`, `</td>` y `</table>`. A cada trozo se le quitan las etiquetas, se decodifican las entidades (`&lt; &gt; &amp; &nbsp; &quot; &#39;`), se normalizan los espacios y se descarta si queda vacío.
- El tono se decide en este orden:
  - `<b class="qN">` (el nombre) → `qN`;
  - `class="q2"` → `green`;
  - `whtt-droppedby` o `whtt-dropchance` → `gold`;
  - `whtt-sellprice` → `dim`;
  - en otro caso → `normal`.
- El cliente nunca recibe HTML, solo texto plano estructurado.

Salida esperada para 6460 (Garra de Cobrahn):
- "Garra de Cobrahn" (q3)
- "Nivel de objeto 22"
- "Se liga al recogerlo"
- "Cintura" | "Malla"
- "107 armadura"
- "+7 fuerza"
- "+3 agilidad"
- "Durabilidad 35 / 35"
- "Necesitas ser de nivel 17"
- "Precio de venta: 6p 77c" (dim)
- "Botín de: Lord Cobrahn" (gold)
- "Probabilidad de Botín: 30.43%" (gold)

### 2. API del tooltip — `GET /api/item/[id]/tooltip`

- Si `id` no es un entero positivo de hasta 7 dígitos, devuelve `400 { error: "invalid_id" }`.
- Pide el tooltip a Wowhead en español (con el `fetchTooltipJson` existente, ampliado con un parámetro de locale) y devuelve `200 { id, lines }`.
- Usa la caché `cache.sqlite` con la clave `wh:tt-es:v1:{id}`, sin caducidad. Si `tooltipLines` cambia, se sube la versión de la clave. Solo se guardan los éxitos.
- Si Wowhead falla o la respuesta no trae tooltip, devuelve `502 { error: "upstream" }`.

### 3. Lista curada de mazmorras — `lib/dungeons/dungeons.ts`

`DUNGEONS: { zoneId: number; bosses: string[] }[]` con las 26 zonas de la tabla. Los nombres de los bosses van en inglés, tal como salen en "Dropped by" (por ejemplo, Cuevas de los Lamentos: Lady Anacondra, Lord Cobrahn, Kresh, Lord Pythas, Skum, Lord Serpentis, Verdan the Everliving, Mutanus the Devourer, Deviate Faerie Dragon). Un test comprueba que no hay ids ni bosses duplicados.

### 4. Zonas en el catálogo

- `lib/wowhead/zone.ts`: `parseZoneTooltip(json)` devuelve `ZoneInfo { id, name, type, levels, territory, location }`. `levels`, `territory` y `location` pueden ser `null`.
- La descarga del catálogo añade una fase `zones`: un tooltip de zona por cada entrada de `DUNGEONS`, con como mucho 4 peticiones a la vez. Si una zona falla, se registra y se omite.
- Store: nueva tabla `zones(id PK, name, type, levels, territory, location)`. `replaceAll(items, recipes, zones, downloadedAt)` y `zones(): Map<number, ZoneInfo>`. La tabla se crea si no existe. Los catálogos antiguos simplemente no tienen zonas hasta que se vuelvan a descargar.

### 5. Orígenes más ricos (motor y servicio)

- `Source` drop: `{ kind: "drop"; npc; chance; zone: ZoneInfo | null }`. El servicio construye `bossZones: Map<npc, ZoneInfo>` cruzando `DUNGEONS` con `store.zones()` y se lo pasa al motor.
- `Source` craft: `{ kind: "craft"; profession; known; reagents: { name: string; quantity: number }[] }`. `RecipeInfo` lleva los reactivos de la receta.

### 6. Interfaz

- **Tooltip** (`components/WowheadTooltip.tsx`): mismo comportamiento que `ItemSlot`.
  - Al pasar el ratón sigue al cursor; al hacer clic o tocar queda fijado; se cierra al hacer clic fuera o con Esc.
  - Se renderiza en un portal con la clase `.tooltip` existente.
  - Pide `/api/item/{id}/tooltip` la primera vez y guarda el resultado en memoria (un `Map` por id).
  - Mientras carga muestra "Cargando…"; si falla, "No se pudo cargar el tooltip".
  - Al final, un enlace "Ver en Wowhead".
  - Tonos: `qN` usa `var(--q-*)`, `green` usa `tt-green`, `gold` usa `tt-gold` y `dim` usa `tt-dim`. Las líneas con `right` usan `tt-row`.
- **Tarjeta**: toda la tarjeta activa el tooltip. El nombre sigue siendo un enlace a Wowhead.
- **"Cómo conseguirlo"**: una línea por origen bajo las etiquetas.
  - Botín con zona: "Lo suelta Lord Cobrahn (30,43 %) en Cuevas de los Lamentos — mazmorra · Los Baldíos · niveles 17-27".
  - Botín sin zona: "Lo suelta Lord Cobrahn (30,43 %)".
  - Fabricación: "Se fabrica con Costura: 3× Paño de seda, 1× Hilo fino", seguido de "· ya conoces la receta" o "· receta no aprendida".
  - Otro: "Origen no disponible (misión, vendedor o botín del mundo) — consúltalo en Wowhead".

## Errores

- Si falla un tooltip de zona durante la descarga, se registra y se continúa.
- Si falla el tooltip de un objeto en la interfaz, se muestra el mensaje de error dentro del tooltip. Los errores no se guardan en memoria, así que se reintenta al volver a pasar el ratón.

## Tests

- `tooltipLines`: los fixtures en español 6460, 289296 (dos columnas para daño y velocidad, "Clases: Sacerdote" en línea propia, líneas verdes de Equipar y Uso), 3108 y 9769 (nombre q2, `<Encantamiento aleatorio>` verde).
- `parseZoneTooltip`: 718 da "Cuevas de los Lamentos", Mazmorra, "17-27", Horda, "Los Baldíos"; una banda sin "Lugar" y una zona sin "Nivel" (fixture en línea).
- `DUNGEONS`: sin ids ni bosses duplicados, y los 26 ids de la tabla.
- Descarga: la fase `zones` guarda las zonas y un fallo no aborta.
- Store: round-trip de zonas y `replaceAll` con zonas.
- Motor: el botín lleva su zona cuando el PNJ está en `bossZones`, y la fabricación lleva sus reactivos.
- Servicio: `bossZones` se construye a partir del store.
- Ruta del tooltip: 400 con id inválido, 200 con las líneas (fetch simulado) y 502 si falla.

## Fuera de alcance

- Misiones: dónde empiezan, objetivos y recompensas (fase de mazmorras).
- Quién enseña o vende cada receta.
- Élite y nivel del PNJ (no tenemos su id).
- Nombre del PNJ en español en "cómo conseguirlo": el catálogo guarda el nombre en inglés (es la clave del cruce con `DUNGEONS`), mientras que el tooltip lo muestra en español (por ejemplo, "Scorn" frente a "Desdén").
- Traducir al inglés el texto del código existente.
