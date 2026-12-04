"use client";
import { useEffect, useRef, useState } from "react";
import type { EquippedItem } from "@/lib/model";
import type { SlotDef } from "@/lib/slots";
import ItemTooltip from "@/components/ItemTooltip";

interface Props {
  def: SlotDef;
  item: EquippedItem | undefined;
  side: "left" | "right" | "bottom";
}

export default function ItemSlot({ def, item, side }: Props) {
  const [tip, setTip] = useState<{ x: number; y: number; pinned: boolean } | null>(null);
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!tip?.pinned) return;
    const close = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Element;
      if (target.closest?.(".tooltip")) return;
      if (ref.current && !ref.current.contains(target)) setTip(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTip(null);
    };
    document.addEventListener("click", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", close);
      document.removeEventListener("touchstart", close);
    };
  }, [tip?.pinned]);

  const classes = ["slot", side === "right" ? "right" : "", item ? "has-item" : "empty"].join(" ");

  if (!item) {
    return (
      <div className={classes} aria-label={`${def.label}: vacío`}>
        <div className="slot-icon" />
        <div className="slot-text">
          <div className="slot-meta">{def.label}</div>
        </div>
      </div>
    );
  }

  const q = `var(--q-${item.quality.toLowerCase()}, #fff)`;

  return (
    <>
    <button
      ref={ref}
      type="button"
      className={classes}
      style={{ ["--q" as string]: q }}
      aria-label={`${def.label}: ${item.name}`}
      onMouseEnter={(e) => setTip((t) => (t?.pinned ? t : { x: e.clientX, y: e.clientY, pinned: false }))}
      onMouseMove={(e) => setTip((t) => (t && !t.pinned ? { x: e.clientX, y: e.clientY, pinned: false } : t))}
      onMouseLeave={() => setTip((t) => (t?.pinned ? t : null))}
      onFocus={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = ref.current?.getBoundingClientRect();
        if (r) setTip({ x: r.right, y: r.top, pinned: false });
      }}
      onBlur={(e) => {
        if (e.target !== e.currentTarget) return;
        setTip((t) => (t?.pinned ? t : null));
      }}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setTip((t) => (t?.pinned ? null : { x: r.left + r.width / 2, y: r.bottom, pinned: true }));
      }}
    >
      <div className="slot-icon" style={item.iconUrl ? { backgroundImage: `url(${item.iconUrl})` } : undefined}>
        {item.iconUrl ? null : "?"}
      </div>
      <div className="slot-text">
        <div className="slot-name">{item.name}</div>
        <div className="slot-meta">
          {def.label} · ilvl {item.itemLevel ?? "—"}
        </div>
      </div>
    </button>
    {tip && <ItemTooltip item={item} x={tip.x} y={tip.y} />}
    </>
  );
}
