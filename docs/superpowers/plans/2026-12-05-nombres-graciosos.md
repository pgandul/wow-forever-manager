# Nombres graciosos en el buscador — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Los placeholders de Nombre/Apellido muestran una pareja aleatoria de una lista curada de juegos de palabras.

**Architecture:** Lista estática + función pura `pickFunnyName` en `lib/funnyNames.ts`; `SearchForm` elige la pareja en un `useEffect` tras montar (evita mismatch de hidratación).

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript 5.9, vitest 3.

**Spec:** `docs/superpowers/specs/2026-12-05-nombres-graciosos-design.md`

## Global Constraints

- Cada parte cumple `^[A-Za-z]{2,12}$` (sin tildes).
- Exactamente las 48 parejas aprobadas, sin duplicados, en el orden de la spec.
- Placeholder inicial (SSR y primer render cliente): "Nombre" / "Apellido".
- La validación (`toSlug`) y el mensaje de error de `SearchForm` no cambian.
- UI en español. Sin dependencias nuevas.

---

### Task 1: Lista y selección aleatoria

**Files:**
- Create: `lib/funnyNames.ts`
- Test: `tests/funnyNames.test.ts`

**Interfaces:**
- Produces: `type FunnyName = { name: string; surname: string }`, `FUNNY_NAMES: readonly FunnyName[]`, `pickFunnyName(random?: () => number): FunnyName`.

- [ ] **Step 1: Write the failing test** — `tests/funnyNames.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { FUNNY_NAMES, pickFunnyName } from "@/lib/funnyNames";

describe("FUNNY_NAMES", () => {
  it("tiene 48 parejas", () => {
    expect(FUNNY_NAMES).toHaveLength(48);
  });

  it("cada parte son solo letras sin tildes, de 2 a 12", () => {
    for (const { name, surname } of FUNNY_NAMES) {
      expect(name).toMatch(/^[A-Za-z]{2,12}$/);
      expect(surname).toMatch(/^[A-Za-z]{2,12}$/);
    }
  });

  it("no tiene parejas repetidas", () => {
    const keys = FUNNY_NAMES.map((n) => `${n.name} ${n.surname}`.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("pickFunnyName", () => {
  it("usa el generador para elegir la pareja", () => {
    expect(pickFunnyName(() => 0)).toEqual(FUNNY_NAMES[0]);
    expect(pickFunnyName(() => 0.999)).toEqual(FUNNY_NAMES[FUNNY_NAMES.length - 1]);
  });

  it("devuelve una pareja de la lista con Math.random", () => {
    expect(FUNNY_NAMES).toContainEqual(pickFunnyName());
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/funnyNames.test.ts`
Expected: FAIL (no se puede resolver `@/lib/funnyNames`).

- [ ] **Step 3: Write implementation** — `lib/funnyNames.ts`:

```ts
export type FunnyName = { name: string; surname: string };

const LIST = `
Yoquito Caca, Aitor Tilla, Elem Panao, Nolo Sabo, Ana Tomia, Elvis Cocho,
Yonoe Sido, Armando Bronca, Mary Posa, Aitor Pedo, Elena Nito, Tela Marinera,
Elsa Capunta, Paco Merte, Nomeda Lagana, Susana Oria, Elmer Luzo, Ines Table,
Yonose Nada, Lola Mento, Elti Buron, Alex Cremento, Encarna Vales, Ayque Ver,
Mario Neta, Elpa Yaso, Mery Enda, Yame Voy, Esteban Dido, Elma Rrano,
Armando Paredes, Paca Garte, Tequi Ero, Ester Colero, Elcho Rizo, Aquiles Bailo,
Zoila Vaca, Nimeva Nimeviene, Elsal Chichon, Igor Dito, Ines Perada, Mecago Enlaleche,
Lola Vadora, Elvio Lin, Alan Brito, Dolores Fuertes, Ana Conda, Elsa Pato
`;

/** Juegos de palabras en español para los placeholders del buscador. */
export const FUNNY_NAMES: readonly FunnyName[] = LIST.split(",").map((pair) => {
  const [name, surname] = pair.trim().split(/\s+/);
  return { name, surname };
});

export function pickFunnyName(random: () => number = Math.random): FunnyName {
  return FUNNY_NAMES[Math.floor(random() * FUNNY_NAMES.length)];
}
```

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run tests/funnyNames.test.ts && npm run typecheck`
Expected: 5 tests PASS, typecheck sin errores.

- [ ] **Step 5: Commit**

```bash
git add lib/funnyNames.ts tests/funnyNames.test.ts
git commit -m "feat: lista de nombres graciosos y selección aleatoria"
```

---

### Task 2: Placeholders aleatorios en SearchForm

**Files:**
- Modify: `components/SearchForm.tsx`

**Interfaces:**
- Consumes: `pickFunnyName()` de `@/lib/funnyNames`.

- [ ] **Step 1: Modify the component** — cambios en `components/SearchForm.tsx`:

Import:
```ts
import { useEffect, useState, type FormEvent } from "react";
import { toSlug } from "@/lib/slug";
import { pickFunnyName } from "@/lib/funnyNames";
```

Tras el estado `error`:
```ts
  const [placeholder, setPlaceholder] = useState({ name: "Nombre", surname: "Apellido" });

  // Se elige en el cliente tras montar: en el render el servidor y el navegador sacarían parejas distintas.
  useEffect(() => setPlaceholder(pickFunnyName()), []);
```

Inputs: `placeholder="Morwyn"` → `placeholder={placeholder.name}` y `placeholder="Glenwood"` → `placeholder={placeholder.surname}`.

- [ ] **Step 2: Run full suite and typecheck**

Run: `npm test && npm run typecheck`
Expected: todos los tests PASS (55), typecheck sin errores.

- [ ] **Step 3: Verify in browser**

`npm run dev`, abrir http://localhost:3000: los placeholders muestran una pareja de la lista; al recargar cambian (puede repetirse alguna vez); la consola no muestra avisos de hidratación; buscar "Morwyn" / "Glenwood" sigue cargando el personaje; enviar vacío muestra el error de siempre.

- [ ] **Step 4: Commit**

```bash
git add components/SearchForm.tsx
git commit -m "feat: placeholders aleatorios con nombres graciosos en el buscador"
```
