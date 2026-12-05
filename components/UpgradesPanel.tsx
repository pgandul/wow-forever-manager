"use client";
import { useCallback, useEffect, useState } from "react";
import type { UpgradesView } from "@/lib/upgrades/service";
import type { Source, Suggestion } from "@/lib/upgrades/engine";
import CatalogStatus from "@/components/CatalogStatus";
import UpgradeCard from "@/components/UpgradeCard";

type Kind = Source["kind"];
const KINDS: { kind: Kind; label: string }[] = [
  { kind: "drop", label: "Botín" }, { kind: "craft", label: "Fabricable" }, { kind: "other", label: "Otro" },
];

type State = { kind: "loading" } | { kind: "missing" } | { kind: "error" } | { kind: "ready"; view: UpgradesView };

export default function UpgradesPanel({ slug }: { slug: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [filter, setFilter] = useState<Set<Kind>>(new Set(["drop", "craft", "other"]));

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const res = await fetch(`/api/character/${encodeURIComponent(slug)}/upgrades`);
      if (res.status === 409) return setState({ kind: "missing" });
      if (!res.ok) return setState({ kind: "error" });
      setState({ kind: "ready", view: (await res.json()) as UpgradesView });
    } catch {
      setState({ kind: "error" });
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  const visible = (list: Suggestion[]) => list.filter((s) => s.sources.some((src) => filter.has(src.kind)));
  const toggle = (k: Kind) =>
    setFilter((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k); else next.add(k);
      return next;
    });

  return (
    <section className="panel upgrades">
      <CatalogStatus onReady={load} />
      {state.kind === "loading" && <p className="upgrades-note">Calculando mejoras…</p>}
      {state.kind === "missing" && <p className="upgrades-note">Descarga el catálogo para ver las sugerencias.</p>}
      {state.kind === "error" && (
        <p className="upgrades-note">
          No se pudieron calcular las mejoras. <button className="btn-ghost" type="button" onClick={load}>Reintentar</button>
        </p>
      )}
      {state.kind === "ready" && (
        <>
          <div className="upgrades-head">
            <span>
              Pesos: {state.view.spec.name}
              {!state.view.spec.detected && " (spec no detectada)"}
            </span>
            <div className="upgrades-filter" role="group" aria-label="Filtrar por origen">
              {KINDS.map(({ kind, label }) => (
                <button key={kind} type="button" className={`chip${filter.has(kind) ? " active" : ""}`}
                  aria-pressed={filter.has(kind)} onClick={() => toggle(kind)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {state.view.slots.map((slot) => {
            const now = visible(slot.now);
            const soon = visible(slot.soon);
            return (
              <div key={slot.slot} className="upgrade-slot">
                <h3>
                  {slot.label}
                  <span className="upgrade-equipped">{slot.equipped ? slot.equipped.name : "(vacío)"}</span>
                </h3>
                {now.length ? now.map((s) => <UpgradeCard key={s.id} s={s} />) : (
                  <p className="upgrade-none">{slot.now.length ? "Ocultas por el filtro" : "✓ Sin mejoras ahora"}</p>
                )}
                {soon.length > 0 && (
                  <div className="upgrade-soon">
                    <div className="upgrade-soon-level">Próximos</div>
                    {soon.map((s) => (
                      <div key={s.id}>
                        <div className="upgrade-soon-level">Nivel {s.requiredLevel}</div>
                        <UpgradeCard s={s} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
