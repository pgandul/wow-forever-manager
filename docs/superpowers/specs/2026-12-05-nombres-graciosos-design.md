# Nombres graciosos en el buscador — Diseño

## Objetivo

Los placeholders de los campos Nombre y Apellido del buscador dejan de ser fijos ("Morwyn" / "Glenwood") y muestran una pareja aleatoria de una lista curada de juegos de palabras en español (p. ej. "Aitor Tilla", "Yonoe Sido").

## Comportamiento

- Se usan como **placeholder** (texto gris), no como valor: los campos siguen vacíos y al hacer clic se escribe directamente.
- Primer render (servidor y cliente): placeholders "Nombre" y "Apellido".
- Al montar el componente en el navegador se elige una pareja al azar y se pone como placeholder (en `useEffect`, para evitar diferencias de hidratación entre servidor y cliente).
- Una pareja nueva por cada carga de página; no cambia al escribir ni al buscar.
- La validación (`toSlug`) y el mensaje de error no cambian.

## Datos: `lib/funnyNames.ts`

```ts
export type FunnyName = { name: string; surname: string };
export const FUNNY_NAMES: readonly FunnyName[];
export function pickFunnyName(random: () => number = Math.random): FunnyName;
```

`pickFunnyName` devuelve `FUNNY_NAMES[Math.floor(random() * FUNNY_NAMES.length)]`.

Reglas de la lista: cada parte cumple `^[A-Za-z]{2,12}$` (solo letras ASCII, sin tildes, de 2 a 12 caracteres; así cualquier placeholder es un nombre válido para la app) y no hay parejas duplicadas.

Lista aprobada (48):

Yoquito Caca, Aitor Tilla, Elem Panao, Nolo Sabo, Ana Tomia, Elvis Cocho, Yonoe Sido, Armando Bronca, Mary Posa, Aitor Pedo, Elena Nito, Tela Marinera, Elsa Capunta, Paco Merte, Nomeda Lagana, Susana Oria, Elmer Luzo, Ines Table, Yonose Nada, Lola Mento, Elti Buron, Alex Cremento, Encarna Vales, Ayque Ver, Mario Neta, Elpa Yaso, Mery Enda, Yame Voy, Esteban Dido, Elma Rrano, Armando Paredes, Paca Garte, Tequi Ero, Ester Colero, Elcho Rizo, Aquiles Bailo, Zoila Vaca, Nimeva Nimeviene, Elsal Chichon, Igor Dito, Ines Perada, Mecago Enlaleche, Lola Vadora, Elvio Lin, Alan Brito, Dolores Fuertes, Ana Conda, Elsa Pato.

## Componente: `components/SearchForm.tsx`

- Estado `placeholder` inicial `{ name: "Nombre", surname: "Apellido" }`.
- `useEffect(() => setPlaceholder(pickFunnyName()), [])`.
- Los inputs usan `placeholder={placeholder.name}` / `placeholder={placeholder.surname}`.

## Tests: `tests/funnyNames.test.ts`

- Todas las partes cumplen `^[A-Za-z]{2,12}$`.
- La lista tiene 48 parejas y ninguna repetida.
- `pickFunnyName(() => 0)` devuelve la primera pareja; `pickFunnyName(() => 0.999)` la última.

## Verificación manual

En el navegador: al recargar cambian los placeholders, no hay avisos de hidratación en la consola y la búsqueda de Morwyn Glenwood sigue funcionando.

## Fuera de alcance

Botón de "otro nombre", rotación automática, cambios en la búsqueda.
