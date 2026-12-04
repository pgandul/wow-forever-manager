"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { EquippedItem } from "@/lib/model";

export default function ItemTooltip({ item, x, y }: { item: EquippedItem; x: number; y: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; visible: boolean }>({ left: x + 16, top: y + 16, visible: false });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = x + 16;
    let top = y + 16;
    if (left + w > window.innerWidth - 8) left = x - w - 16;
    if (left < 8) left = 8;
    if (top + h > window.innerHeight - 8) top = Math.max(8, window.innerHeight - h - 8);
    setPos({ left, top, visible: true });
  }, [x, y]);

  const color = `var(--q-${item.quality.toLowerCase()}, #fff)`;

  return createPortal(
    <div
      ref={ref}
      className="tooltip"
      role="tooltip"
      style={{ left: pos.left, top: pos.top, visibility: pos.visible ? "visible" : "hidden" }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="tt-name" style={{ color }}>{item.name}</div>
      {item.itemLevel !== null && <div className="tt-ilvl">Nivel de objeto {item.itemLevel}</div>}
      {item.binding && <div>{item.binding}</div>}
      <div className="tt-row">
        <span>{item.inventoryType ?? item.slotName}</span>
        <span>{item.itemSubclass ?? ""}</span>
      </div>
      {item.weapon && (
        <>
          <div className="tt-row">
            <span>{item.weapon.damage}</span>
            <span>{item.weapon.speed}</span>
          </div>
          <div>{item.weapon.dps}</div>
        </>
      )}
      {item.armor && <div>{item.armor}</div>}
      {item.stats.map((s) => (
        <div key={s.type + s.display} style={{ color: s.color }}>{s.display}</div>
      ))}
      {item.durability && <div>{item.durability}</div>}
      {item.requiredLevel && <div>{item.requiredLevel}</div>}
      {item.spells.map((sp) => (
        <div key={sp} className="tt-green">{sp}</div>
      ))}
      {item.description && <div className="tt-gold">&ldquo;{item.description}&rdquo;</div>}
      {item.setName && <div className="tt-gold">{item.setName}</div>}
      <a href={item.wowheadUrl} target="_blank" rel="noopener noreferrer">Ver en Wowhead ↗</a>
    </div>,
    document.body,
  );
}
