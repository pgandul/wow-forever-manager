"use client";
import type { RecentEntry } from "@/lib/recent";
import { classColor } from "@/lib/classColors";

export default function RecentChips({ items, onSelect }: { items: RecentEntry[]; onSelect: (slug: string) => void }) {
  if (items.length === 0) return null;
  return (
    <nav className="recent" aria-label="Personajes recientes">
      <span>Recientes:</span>
      {items.map((r) => (
        <button key={r.slug} type="button" className="chip" onClick={() => onSelect(r.slug)}>
          <span style={{ color: classColor(r.classId) }}>●</span> {r.name} {r.surname}
        </button>
      ))}
    </nav>
  );
}
