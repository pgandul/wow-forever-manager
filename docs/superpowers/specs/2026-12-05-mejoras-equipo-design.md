# Mejoras de equipo — Diseño

## Objetivo

Sugerir mejoras de equipo para el personaje según su nivel, su especialización y lo que lleva equipado, priorizando las piezas que más niveles van a seguir siendo las mejores de su hueco.

## Decisiones aprobadas

- Pesos de estadísticas **por especialización**, elegidos automáticamente según la spec activa.
- Se sugiere **todo** (botín, fabricación, otros) con etiqueta de origen y filtro en pantalla.
- Se muestran los objetos **equipables ya** y, aparte, los **próximos** (nivel requerido en los 5 niveles siguientes).
- Un objeto deja de "durar" cuando aparece otro **al menos un 10 % mejor**.
- El catálogo se descarga con un **botón en la app**, con progreso y fecha de última descarga.
- Las sugerencias van en una **pestaña "Mejoras"** junto a "Equipo".
- Orígenes: **Botín** (del tooltip), **Fabricable** (recetas de Blizzard, resaltando las que el personaje ya conoce) y **Otro origen** (enlace a Wowhead).

## Fuentes de datos (verificadas el 2026-12-05)

| Dato | Fuente |
|---|---|
| Objetos por nivel | Blizzard `GET /data/wow/search/item?namespace=static-forever-eu&required_level=N&is_equippable=true&orderby=id&_page=P` (máx. 100 por página; nivel 22 → 68 objetos). Da id, nombre (multi-idioma), `level` (ilvl), `required_level`, `inventory_type.type`, `item_class.id`, `item_subclass.id`, `quality.type`. |
| Estadísticas y botín | Tooltip de Wowhead `https://nether.wowhead.com/forever/tooltip/item/{id}` (HTML en inglés). Líneas `+N Stamina`, `N Armor`, `(N damage per second)`, `Equip: …`, `Dropped by: X` + `Drop Chance: N%`, `<Random enchantment>`. |
| Recetas | Blizzard `profession/index` → `profession/{id}` (`skill_tiers`) → `profession/{id}/skill-tier/{tier}` (categorías → recetas) → `recipe/{id}` (`crafted_item.id`, `reagents`). |
| Recetas conocidas | Blizzard `profile/wow/character/{slug}/professions` (`primaries`/`secondaries` → `tiers[].known_recipes[].id`). |
| Especialización activa | Blizzard `profile/wow/character/{slug}/specializations` → grupo `is_active` → `specializations[0].specialization.id`. |

IDs de especialización de Forever: Guerrero 26 Armas, 256 Furia, 257 Protección · Paladín 594 Sagrado, 267 Protección, 184 Reprensión · Cazador 50 Bestias, 163 Puntería, 51 Supervivencia · Pícaro 253 Asesinato, 38 Combate, 39 Sutileza · Sacerdote 613 Disciplina, 56 Sagrado, 78 Sombras · Chamán 375 Elemental, 373 Mejora, 374 Restauración · Mago 237 Arcano, 8 Fuego, 6 Escarcha · Brujo 355 Aflicción, 354 Demonología, 593 Destrucción · Druida 574 Equilibrio, 134 Feral, 573 Restauración.

## Arquitectura

```
lib/catalog/
  tooltipStats.ts   parseItemStats(tooltipHtml) → ItemStats + DropSource | null  (puro)
  store.ts          tablas SQLite del catálogo (data/catalog.sqlite): items, recipes, meta
  download.ts       descarga completa con progreso (Blizzard search + tooltips + recetas)
  job.ts            un único trabajo de descarga en memoria del servidor (estado/progreso)
lib/upgrades/
  weights.ts        pesos por especialización (curados)
  proficiency.ts    armaduras y armas permitidas por clase y nivel
  score.ts          scoreItem(stats, weights) (puro)
  engine.ts         computeUpgrades(input) → sugerencias por hueco (puro)
  service.ts        junta personaje + spec + profesiones + catálogo → engine
app/api/catalog/route.ts                 GET estado · POST iniciar descarga
app/api/character/[slug]/upgrades/route.ts  GET sugerencias
components/UpgradesPanel.tsx, CatalogStatus.tsx, UpgradeCard.tsx; pestañas en Armory.tsx
```

### Estadísticas (`tooltipStats.ts`)

`ItemStats` con claves numéricas (0 si no aparece): `str, agi, sta, int, spi, armor, dps, ap, spellPower, healing, arcane, fire, frost, nature, shadow, holy, crit, hit, spellCrit, spellHit, mp5, defense, block`.

Reglas de parseo (sobre el texto del tooltip con las etiquetas quitadas):
- `+N Strength|Agility|Stamina|Intellect|Spirit` → atributos.
- `N Armor` (base) y `+N Armor` (bonus) → `armor` (suma).
- `(N damage per second)` → `dps`. `N Block` → `block`.
- `Equip: Increases damage and healing done by magical spells and effects by up to N` → `spellPower`.
- `Equip: Increases healing done by up to N and damage done by up to M for all magical spells and effects.` → `healing += N - M`, `spellPower += M`.
- `Equip: Increases damage done by {Arcane|Fire|Frost|Nature|Shadow|Holy} spells and effects by up to N` → escuela.
- `Equip: Increases healing done by spells and effects by up to N` → `healing`.
- `Equip: +N Attack Power` → `ap`. `Equip: Improves your chance to hit by N%` → `hit`; `… critical strike by N%` → `crit`; `… with spells by N%` → `spellHit`/`spellCrit`. `Equip: Restores N mana per 5 sec` → `mp5`. `Equip: Increased Defense +N` → `defense`.
- Las líneas no reconocidas se ignoran.
- `Dropped by: X` + `Drop Chance: N%` → `drop: { npc: X, chance: N }`.
- `<Random enchantment>` → `randomEnchant: true`.

Los objetos equipados también se puntúan con su tooltip de Wowhead, para que la comparación use el mismo parser.

### Catálogo (`store.ts`, `download.ts`, `job.ts`)

Base de datos separada `data/catalog.sqlite` (no se sube al repo):
- `items(id PK, name_es, name_en, item_level, required_level, inventory_type, item_class, item_subclass, quality, icon, stats_json, drop_npc, drop_chance, random_enchant)`
- `recipes(recipe_id PK, profession_id, profession_name, item_id, reagents_json)`
- `meta(key PK, value)`: `downloaded_at` (ISO) y `item_count`.

Descarga:
1. Para cada nivel requerido del 1 al 60: la búsqueda de Blizzard, paginada hasta `pageCount`. Se descartan los objetos `POOR`, los `inventory_type` `BODY`, `TABARD`, `BAG` y `AMMO`, y los no equipables.
2. Para cada objeto, el tooltip de Wowhead (como mucho 4 peticiones a la vez). El catálogo guarda su propia copia; la caché de tooltips existente no se modifica. Si un tooltip falla, el objeto se guarda sin estadísticas y queda fuera de las sugerencias.
3. Para cada profesión principal de fabricación (Herrería, Peletería, Sastrería, Ingeniería, Alquimia, Encantamiento): skill tiers → recetas → `recipe/{id}`. Solo se guardan las recetas cuyo `crafted_item.id` está en `items`.
4. Escritura en una transacción al final: el catálogo anterior sigue disponible hasta que la descarga nueva termina.

El trabajo se ejecuta en el proceso del servidor y no permite descargas simultáneas: si ya hay una en curso, un `POST` devuelve el estado actual. El progreso se expone como `{ state: "idle"|"running"|"error", phase: "items"|"tooltips"|"recipes", done, total, downloadedAt, itemCount, error? }`.

### Puntuación (`weights.ts`, `score.ts`)

`score = Σ peso[stat] × stats[stat]`. Las escuelas de hechizo solo cuentan si la spec tiene peso para esa escuela. Pesos (aproximación propia para subir de nivel; se ajustan en el archivo):

| Spec | Pesos |
|---|---|
| Guerrero Armas/Furia | str 1, agi 0.6, sta 0.5, dps 3, ap 0.5, crit 8, hit 8, armor 0.02 |
| Guerrero Protección | sta 1, str 0.6, agi 0.5, armor 0.1, defense 1, block 0.3, dps 1 |
| Paladín Sagrado | int 1, spi 0.5, sta 0.5, healing 0.7, spellPower 0.8, mp5 1.5, spellCrit 6, armor 0.02 |
| Paladín Protección | sta 1, str 0.7, int 0.3, armor 0.08, defense 1, block 0.3, spellPower 0.4, dps 1 |
| Paladín Reprensión | str 1, sta 0.5, agi 0.4, int 0.3, dps 3, ap 0.5, crit 8, hit 8, armor 0.02 |
| Cazador (las 3) | agi 1, sta 0.5, int 0.3, ap 0.5, crit 8, hit 8, dps 2 (solo arma a distancia), armor 0.02 |
| Pícaro (las 3) | agi 1, str 0.4, sta 0.5, dps 3, ap 0.5, crit 8, hit 8, armor 0.02 |
| Sacerdote Disciplina/Sagrado | int 1, spi 0.9, sta 0.5, healing 0.7, spellPower 0.8, mp5 1.5, spellCrit 6 |
| Sacerdote Sombras | spi 1, int 0.8, sta 0.6, spellPower 1, shadow 0.9, spellHit 6, spellCrit 4 |
| Chamán Elemental | int 1, sta 0.5, spi 0.4, spellPower 1, nature 0.8, fire 0.5, mp5 1, spellCrit 6, spellHit 6, armor 0.02 |
| Chamán Mejora | str 1, agi 0.7, sta 0.5, int 0.3, dps 3, ap 0.5, crit 8, hit 8, armor 0.02 |
| Chamán Restauración | int 1, spi 0.5, sta 0.5, healing 0.7, spellPower 0.8, mp5 1.5, spellCrit 6, armor 0.02 |
| Mago Arcano | int 1, sta 0.6, spi 0.5, spellPower 1, arcane 0.9, spellCrit 6, spellHit 6, mp5 1 |
| Mago Fuego | int 1, sta 0.6, spi 0.5, spellPower 1, fire 0.9, spellCrit 6, spellHit 6, mp5 1 |
| Mago Escarcha | int 1, sta 0.6, spi 0.5, spellPower 1, frost 0.9, spellCrit 6, spellHit 6, mp5 1 |
| Brujo Aflicción/Demonología | sta 0.9, int 0.8, spi 0.5, spellPower 1, shadow 0.9, spellHit 6, spellCrit 4 |
| Brujo Destrucción | sta 0.9, int 0.8, spi 0.5, spellPower 1, fire 0.8, shadow 0.6, spellCrit 6, spellHit 6 |
| Druida Equilibrio | int 1, spi 0.5, sta 0.5, spellPower 1, nature 0.8, arcane 0.8, spellCrit 6, spellHit 6, armor 0.02 |
| Druida Feral | agi 1, str 1, sta 0.7, armor 0.03, ap 0.5, crit 8, hit 8 |
| Druida Restauración | int 1, spi 0.6, sta 0.5, healing 0.7, spellPower 0.8, mp5 1.5, spellCrit 6 |

Si la spec no se puede obtener o no está en la tabla, se usa la primera spec de la clase en esta tabla y la pantalla lo indica ("Pesos de Armas (spec no detectada)").

Para objetos con `<Random enchantment>` no se conoce la variante, así que su puntuación es la de sus estadísticas fijas y la tarjeta lo marca ("Variante aleatoria"). Puntuar la mejor variante posible requeriría la tabla de sufijos, que ninguna fuente accesible ofrece.

### Competencias (`proficiency.ts`)

Armadura (`item_class` 4, subclases 1 Tela, 2 Cuero, 3 Malla, 4 Placas, 6 Escudo; 0 Misceláneo, que incluye cuellos, anillos, abalorios, sostenidos en mano secundaria y capas, lo pueden llevar todos):
- Tela: todas las clases. Cuero: todas menos Mago, Sacerdote y Brujo. Malla: Guerrero, Paladín, Cazador y Chamán (Cazador y Chamán desde nivel 40). Placas: Guerrero y Paladín desde nivel 40. Escudo: Guerrero, Paladín y Chamán.

Armas (`item_class` 2): subclases según la tabla clásica:

| Clase | Subclases permitidas |
|---|---|
| Guerrero | 0 hacha 1M, 1 hacha 2M, 4 maza 1M, 5 maza 2M, 6 arma de asta, 7 espada 1M, 8 espada 2M, 10 bastón, 13 puño, 15 daga, 2 arco, 3 arma de fuego, 18 ballesta, 16 arrojadiza |
| Paladín | 0, 1, 4, 5, 6, 7, 8 |
| Cazador | 0, 1, 6, 7, 8, 10, 13, 15, 2, 3, 18, 16 |
| Pícaro | 4, 7, 13, 15, 2, 3, 18, 16 |
| Sacerdote | 4, 10, 15, 19 varita |
| Chamán | 0, 1, 4, 5, 10, 13, 15 |
| Mago | 7, 10, 15, 19 |
| Brujo | 7, 10, 15, 19 |
| Druida | 4, 5, 6, 10, 13, 15 |

Las reliquias (`RELIC`) quedan fuera.

### Motor (`engine.ts`)

Entrada: nivel `L`, clase, pesos, objetos equipados con sus estadísticas, catálogo filtrado por competencia y recetas conocidas. Puro y determinista.

Grupos de hueco (inventory types del catálogo → hueco del personaje):
- HEAD, NECK, SHOULDER, BACK (`CLOAK`), CHEST (`CHEST`, `ROBE`), WRIST, HANDS (`HAND`), WAIST, LEGS, FEET.
- FINGER (`FINGER`) contra el peor de FINGER_1/FINGER_2. TRINKET (`TRINKET`) contra el peor de TRINKET_1/TRINKET_2. Un hueco vacío puntúa 0.
- MAIN_HAND: `WEAPON`, `WEAPONMAINHAND`, `TWOHWEAPON`. Un candidato a dos manos se compara con la suma de MAIN_HAND y OFF_HAND equipados. Uno de una mano, solo con MAIN_HAND; si lo equipado es a dos manos, con esa arma.
- OFF_HAND: `SHIELD`, `HOLDABLE`, `WEAPONOFFHAND` y `WEAPON` (este último solo para las clases que pueden llevar dos armas: Guerrero, Pícaro, Cazador y Chamán de Mejora). Si lo equipado en MAIN_HAND es a dos manos, este hueco no tiene sugerencias.
- RANGED: `RANGED`, `RANGEDRIGHT`, `THROWN`.

Para cada grupo de hueco y cada nivel `n` de `L` a 60, `best(n)` es la puntuación máxima entre los candidatos con `required_level ≤ n`.

Duración de un candidato `i`, con `start = max(L, req_i)`: `end` es el primer nivel `n > start` en el que `best(n) ≥ 1.10 × score_i`, o 61 si no existe. Entonces `duración = end − start` (niveles en los que es la mejor opción) y la tarjeta muestra "mejor durante N niveles (hasta el nivel end − 1)". Si `best(start) ≥ 1.10 × score_i`, la duración es 0.

Sugerencias "ya" (`req ≤ L`): solo candidatos con `score > score_equipado` y duración ≥ 1. Se ordenan por duración (de mayor a menor), luego ganancia y luego id. Como mucho 3 por hueco.

Sugerencias "próximas" (`L < req ≤ L + 5`): solo candidatos con `score > max(score_equipado, mejor_score_ya)` y duración ≥ 1, mismo orden. Como mucho 2 por hueco.

Cada sugerencia lleva: id, nombre (es), icono, calidad, ilvl, nivel requerido, puntuación, ganancia (`score − score_equipado`, con 1 decimal), duración, nivel hasta el que dura, origen y `wowheadUrl`.

Origen, por orden de preferencia:
- `drop` si tiene `drop_npc`.
- `craft` si hay receta, con `{ profession, known: boolean }`.
- `other` en el resto de casos.

Si un objeto tiene botín y receta, se muestran ambos.

### API

- `GET /api/catalog` → estado del trabajo (ver arriba) + `downloadedAt`/`itemCount` del catálogo guardado.
- `POST /api/catalog` → inicia la descarga si no hay una en curso. Devuelve el estado con `202`.
- `GET /api/character/[slug]/upgrades` → `{ spec: { id, name, detected: boolean }, level, slots: [{ slot, label, equipped: { id, name, score } | null, now: Suggestion[], soon: Suggestion[] }] }`. Si no hay catálogo, devuelve `409 { error: "catalog_missing" }`. Los slugs inválidos, los personajes inexistentes y los fallos de Blizzard se gestionan como en `/api/character/[slug]`.

### Pantalla

- Pestañas **Equipo | Mejoras** bajo la cabecera del personaje. Equipo es la vista actual.
- **Mejoras**:
  - Cabecera con la especialización usada para los pesos ("Pesos: Mago Escarcha").
  - Bloque de catálogo:
    - Sin catálogo: "Descargar catálogo".
    - Con catálogo: "Catálogo del 05/12/2026 · 4.012 objetos · Actualizar".
    - Durante la descarga: barra de progreso con fase y `done/total`, consultando el estado cada 2 s. Al terminar se recargan las sugerencias.
  - Filtro de origen (chips seleccionables): Botín, Fabricable, Otro. Todos activos por defecto.
  - Lista de huecos en el orden de `SLOT_ORDER`, sin camisa ni tabardo. Para cada hueco:
    - Lo equipado y, debajo, las tarjetas "ya".
    - Una tarjeta muestra: icono, nombre con color de calidad (enlace a Wowhead), `+ganancia pts`, "mejor durante N niveles (hasta X)", origen ("Botín: Lord Cobrahn (30 %)", "Fabricable: Sastrería ✓ conocida", "Otro origen") y la marca "Variante aleatoria" si aplica.
    - Después, "Próximos" con su nivel ("Nivel 30").
    - Si no hay sugerencias: "✓ Sin mejoras ahora".
- Textos en español y estilo visual actual (tarjetas #1d1d1d, botones teal).

## Errores

- Si un tooltip o una receta falla durante la descarga, se registra y se continúa. Si falla la búsqueda de Blizzard o el token, la descarga se aborta, el estado pasa a `error` con mensaje y el catálogo anterior se conserva.
- Si una página de búsqueda llega con `resultCountCapped` (más de 1.000 resultados), se registra un aviso y se continúa (no se espera con el filtro por nivel).
- Si fallan las profesiones del personaje, todas las recetas se tratan como desconocidas. Si falla la especialización, se usa la spec por defecto y se marca `detected: false`.

## Tests

- `tooltipStats`: fixtures reales (Cobrahn's Grasp con botín, Lesser Wizard's Robe con poder de hechizos, Acolyte's Silvered Chain Shirt con sanación/daño, Silky Gown con escuela de escarcha, Greenweave Branch con encantamiento aleatorio, un arma con DPS, un escudo con bloqueo y una línea desconocida).
- `score`: suma ponderada, escuelas que no cuentan sin peso.
- `proficiency`: Mago sin cuero, Cazador malla antes y después de 40, Pícaro sin bastón.
- `engine`: duración con el umbral del 10 %, el caso de duración 0, el orden por duración y ganancia, anillos contra el peor equipado, dos manos contra MH+OH, sin OFF_HAND cuando se lleva dos manos, próximos solo si superan a lo disponible ya, los límites de 3 y 2, y los orígenes drop, craft conocido y other.
- `download`: con `fetch` simulado (paginación, filtrado de calidad e inventory type, fallo de tooltip que no aborta, fallo de búsqueda que aborta y conserva el catálogo anterior).
- Rutas API: 409 sin catálogo, 202 al iniciar y no permite dos descargas a la vez.

## Fuera de alcance

- Nombre de la mazmorra del botín (fase de mazmorras).
- Orígenes de misión y vendedor.
- Pesos editables desde la pantalla.
- Recompensas por facción.
- Encantamientos recomendados.
- Comparar con el inventario o el banco (la API no los da).
