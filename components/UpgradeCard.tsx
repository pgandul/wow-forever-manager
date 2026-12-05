import type { Source, Suggestion } from "@/lib/upgrades/engine";

function sourceText(s: Source): string {
  if (s.kind === "drop") return `Botín: ${s.npc}${s.chance !== null ? ` (${s.chance.toLocaleString("es-ES")} %)` : ""}`;
  if (s.kind === "craft") return `Fabricable: ${s.profession}${s.known ? " ✓ conocida" : ""}`;
  return "Otro origen";
}

export default function UpgradeCard({ s }: { s: Suggestion }) {
  const q = `var(--q-${s.quality.toLowerCase()}, #fff)`;
  return (
    <div className="upgrade-card" style={{ ["--q" as string]: q }}>
      <div className="slot-icon">{s.iconUrl ? <img src={s.iconUrl} alt="" width={36} height={36} /> : null}</div>
      <div className="upgrade-body">
        <a className="slot-name" href={s.wowheadUrl} target="_blank" rel="noreferrer">{s.name}</a>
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
      </div>
    </div>
  );
}
