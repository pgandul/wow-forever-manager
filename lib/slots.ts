export interface SlotDef {
  type: string;
  label: string;
}

export const LEFT_SLOTS: SlotDef[] = [
  { type: "HEAD", label: "Cabeza" },
  { type: "NECK", label: "Cuello" },
  { type: "SHOULDER", label: "Hombros" },
  { type: "BACK", label: "Espalda" },
  { type: "CHEST", label: "Pecho" },
  { type: "SHIRT", label: "Camisa" },
  { type: "TABARD", label: "Tabardo" },
  { type: "WRIST", label: "Muñecas" },
];

export const RIGHT_SLOTS: SlotDef[] = [
  { type: "HANDS", label: "Manos" },
  { type: "WAIST", label: "Cintura" },
  { type: "LEGS", label: "Piernas" },
  { type: "FEET", label: "Pies" },
  { type: "FINGER_1", label: "Anillo" },
  { type: "FINGER_2", label: "Anillo" },
  { type: "TRINKET_1", label: "Abalorio" },
  { type: "TRINKET_2", label: "Abalorio" },
];

export const BOTTOM_SLOTS: SlotDef[] = [
  { type: "MAIN_HAND", label: "Mano principal" },
  { type: "OFF_HAND", label: "Mano secundaria" },
  { type: "RANGED", label: "A distancia" },
];

export const SLOT_ORDER: string[] = [...LEFT_SLOTS, ...RIGHT_SLOTS, ...BOTTOM_SLOTS].map((s) => s.type);
