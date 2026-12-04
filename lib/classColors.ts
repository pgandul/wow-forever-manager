const CLASS_COLORS: Record<number, string> = {
  1: "#c69b6d", // Guerrero
  2: "#f48cba", // Paladín
  3: "#aad372", // Cazador
  4: "#fff468", // Pícaro
  5: "#ffffff", // Sacerdote
  6: "#c41e3a", // Caballero de la Muerte
  7: "#0070dd", // Chamán
  8: "#3fc7eb", // Mago
  9: "#8788ee", // Brujo
  11: "#ff7c0a", // Druida
};

export function classColor(classId: number): string {
  return CLASS_COLORS[classId] ?? "#ffffff";
}
