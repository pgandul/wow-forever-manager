"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TooltipLine } from "@/lib/wowhead/tooltipLines";

type Loaded = { state: "ok"; lines: TooltipLine[] } | { state: "error" };
const memo = new Map<number, Loaded>();

const QUALITY: Record<string, string> = {
  q0: "poor", q1: "common", q2: "uncommon", q3: "rare", q4: "epic", q5: "legendary", q6: "artifact", q7: "heirloom",
};

function toneClass(tone: TooltipLine["tone"]): { className?: string; color?: string } {
  if (tone in QUALITY) return { className: "tt-name-line", color: `var(--q-${QUALITY[tone]})` };
  if (tone === "green") return { className: "tt-green" };
  if (tone === "gold") return { className: "tt-gold" };
  if (tone === "dim") return { className: "tt-dim" };
  return {};
}

export default function WowheadTooltip({ id, x, y, wowheadUrl }: { id: number; x: number; y: number; wowheadUrl: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<Loaded | null>(memo.get(id) ?? null);
  const [pos, setPos] = useState({ left: x + 16, top: y + 16, visible: false });

  useEffect(() => {
    if (memo.has(id)) { setData(memo.get(id)!); return; }
    let alive = true;
    fetch(`/api/item/${id}/tooltip`)
      .then(async (res) => (res.ok ? ({ state: "ok", lines: (await res.json()).lines } as Loaded) : ({ state: "error" } as Loaded)))
      .catch(() => ({ state: "error" }) as Loaded)
      .then((loaded) => {
        // Only successes are memoised, so a transient failure can be retried on the next hover.
        if (loaded.state === "ok") memo.set(id, loaded);
        if (alive) setData(loaded);
      });
    return () => { alive = false; };
  }, [id]);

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
  }, [x, y, data]);

  return createPortal(
    <div ref={ref} className="tooltip" role="tooltip"
      style={{ left: pos.left, top: pos.top, visibility: pos.visible ? "visible" : "hidden" }}>
      {!data && <div className="tt-dim">Cargando…</div>}
      {data?.state === "error" && <div className="tt-dim">No se pudo cargar el tooltip</div>}
      {data?.state === "ok" &&
        data.lines.map((l, i) => {
          const { className, color } = toneClass(l.tone);
          return l.right ? (
            <div key={i} className={`tt-row ${className ?? ""}`} style={color ? { color } : undefined}>
              <span>{l.left}</span><span>{l.right}</span>
            </div>
          ) : (
            <div key={i} className={className} style={color ? { color } : undefined}>{l.left}</div>
          );
        })}
      <a href={wowheadUrl} target="_blank" rel="noreferrer">Ver en Wowhead</a>
    </div>,
    document.body,
  );
}
