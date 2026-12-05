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
