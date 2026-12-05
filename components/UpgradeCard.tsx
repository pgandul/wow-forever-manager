"use client";
import { useEffect, useRef, useState } from "react";
import type { Source, Suggestion } from "@/lib/upgrades/engine";
import WowheadTooltip from "@/components/WowheadTooltip";

function sourceText(s: Source): string {
  if (s.kind === "drop") return `Botín: ${s.npc}${s.chance !== null ? ` (${s.chance.toLocaleString("es-ES")} %)` : ""}`;
  if (s.kind === "craft") return `Fabricable: ${s.profession}${s.known ? " ✓ conocida" : ""}`;
  return "Otro origen";
}

function howToGet(src: Source): string {
  const pct = (c: number | null) => (c !== null ? ` (${c.toLocaleString("es-ES")} %)` : "");
  if (src.kind === "drop") {
    const z = src.zone;
    if (!z) return `Lo suelta ${src.npc}${pct(src.chance)}.`;
    const details = [z.type?.toLowerCase(), z.location, z.levels ? `niveles ${z.levels}` : null].filter(Boolean).join(" · ");
    return `Lo suelta ${src.npc}${pct(src.chance)} en ${z.name}${details ? ` — ${details}` : ""}.`;
  }
  if (src.kind === "craft") {
    const mats = src.reagents.map((r) => `${r.quantity}× ${r.name}`).join(", ");
    return `Se fabrica con ${src.profession}${mats ? `: ${mats}` : ""} · ${src.known ? "ya conoces la receta" : "receta no aprendida"}.`;
  }
  return "Origen no disponible (misión, vendedor o botín del mundo) — consúltalo en Wowhead.";
}

export default function UpgradeCard({ s }: { s: Suggestion }) {
  const q = `var(--q-${s.quality.toLowerCase()}, #fff)`;
  const [tip, setTip] = useState<{ x: number; y: number; pinned: boolean } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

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

  const togglePin = (x: number, y: number) =>
    setTip((t) => (t?.pinned ? null : { x, y, pinned: true }));

  return (
    <>
      <div
        ref={ref}
        className="upgrade-card"
        style={{ ["--q" as string]: q }}
        tabIndex={0}
        role="button"
        aria-label={`Ver detalles de ${s.name}`}
        onMouseEnter={(e) => setTip((t) => (t?.pinned ? t : { x: e.clientX, y: e.clientY, pinned: false }))}
        onMouseMove={(e) => setTip((t) => (t && !t.pinned ? { x: e.clientX, y: e.clientY, pinned: false } : t))}
        onMouseLeave={() => setTip((t) => (t?.pinned ? t : null))}
        onFocus={(e) => {
          if (e.target !== e.currentTarget) return;
          const r = e.currentTarget.getBoundingClientRect();
          setTip((t) => t ?? { x: r.right, y: r.top, pinned: false });
        }}
        onBlur={(e) => {
          if (e.target !== e.currentTarget) return;
          setTip((t) => (t?.pinned ? t : null));
        }}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          togglePin(r.left + r.width / 2, r.bottom);
        }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            togglePin(r.left + r.width / 2, r.bottom);
          }
        }}
      >
        <div className="slot-icon">{s.iconUrl ? <img src={s.iconUrl} alt="" width={36} height={36} /> : null}</div>
        <div className="upgrade-body">
          <a className="slot-name" href={s.wowheadUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{s.name}</a>
          <div className="upgrade-meta">
            <span className="upgrade-gain">+{s.gain.toLocaleString("es-ES")} pts</span>
            {" · "}mejor durante {s.duration} {s.duration === 1 ? "nivel" : "niveles"} (hasta el {s.untilLevel})
            {" · "}ilvl {s.itemLevel} · nivel {s.requiredLevel}
          </div>
          <div className="upgrade-sources">
            {s.sources.map((src, i) => (
              <span key={i} className={`source source-${src.kind}${src.kind === "craft" && src.known ? " known" : ""}`}>
                {sourceText(src)}
              </span>
            ))}
            {s.randomEnchant && <span className="source">Variante aleatoria</span>}
          </div>
          <ul className="upgrade-how">
            {s.sources.map((src, i) => <li key={i}>{howToGet(src)}</li>)}
          </ul>
        </div>
      </div>
      {tip && <WowheadTooltip id={s.id} x={tip.x} y={tip.y} wowheadUrl={s.wowheadUrl} />}
    </>
  );
}
