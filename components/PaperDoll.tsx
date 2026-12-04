"use client";
import type { CharacterView, EquippedItem } from "@/lib/model";
import { LEFT_SLOTS, RIGHT_SLOTS, BOTTOM_SLOTS } from "@/lib/slots";
import ItemSlot from "@/components/ItemSlot";

export function PaperDollSkeleton() {
  const col = (n: number) => Array.from({ length: n }, (_, i) => <div key={i} className="skeleton skeleton-slot" />);
  return (
    <>
      <div className="header-skeleton" aria-hidden="true">
        <div className="skeleton" />
        <div className="skeleton" />
      </div>
      <section className="panel doll doll-skeleton" aria-busy="true">
        <div className="doll-col">{col(8)}</div>
        <div className="doll-render skeleton" />
        <div className="doll-col">{col(8)}</div>
      </section>
    </>
  );
}

export default function PaperDoll({ view, onExport }: { view: CharacterView; onExport: () => void }) {
  const bySlot = new Map<string, EquippedItem>(view.items.map((i) => [i.slot, i]));
  return (
    <section className="panel">
      <div className="doll">
        <div className="doll-col">
          {LEFT_SLOTS.map((d) => <ItemSlot key={d.type} def={d} item={bySlot.get(d.type)} side="left" />)}
        </div>
        <div className="doll-render">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={view.renderUrl ?? "/silhouette.svg"}
            alt={`${view.name} ${view.surname}`}
            onError={(e) => {
              if (!e.currentTarget.src.endsWith("/silhouette.svg")) e.currentTarget.src = "/silhouette.svg";
            }}
          />
        </div>
        <div className="doll-col">
          {RIGHT_SLOTS.map((d) => <ItemSlot key={d.type} def={d} item={bySlot.get(d.type)} side="right" />)}
        </div>
        <div className="doll-bottom">
          {BOTTOM_SLOTS.map((d) => <ItemSlot key={d.type} def={d} item={bySlot.get(d.type)} side="bottom" />)}
        </div>
      </div>
      <div className="doll-footer">
        <div className="avg-ilvl">ilvl medio: {view.averageItemLevel ?? "—"}</div>
        <button type="button" className="btn" onClick={onExport}>Exportar equipo</button>
      </div>
    </section>
  );
}
