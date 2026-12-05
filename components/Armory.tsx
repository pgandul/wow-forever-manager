"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CharacterView } from "@/lib/model";
import { isValidSlug } from "@/lib/slug";
import { addRecent, loadRecent, saveRecent, safeLocalStorage, type RecentEntry } from "@/lib/recent";
import SearchForm from "@/components/SearchForm";
import RecentChips from "@/components/RecentChips";
import CharacterHeader from "@/components/CharacterHeader";
import PaperDoll, { PaperDollSkeleton } from "@/components/PaperDoll";
import ExportModal from "@/components/ExportModal";
import UpgradesPanel from "@/components/UpgradesPanel";

type State =
  | { kind: "idle" }
  | { kind: "loading"; slug: string }
  | { kind: "ready"; view: CharacterView }
  | { kind: "error"; slug: string; reason: "not_found" | "upstream" | "other" };

function displayName(slug: string): string {
  return slug.split("-").map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
}

export default function Armory() {
  const router = useRouter();
  const params = useSearchParams();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [recent, setRecent] = useState<RecentEntry[]>([]);
  const [exporting, setExporting] = useState(false);
  const [tab, setTab] = useState<"equipo" | "mejoras">("equipo");
  const requestId = useRef(0);

  useEffect(() => setRecent(loadRecent(safeLocalStorage())), []);

  const load = useCallback(
    async (slug: string) => {
      const id = ++requestId.current;
      setState({ kind: "loading", slug });
      setTab("equipo");
      if (params.get("c") !== slug) router.replace(`/?c=${encodeURIComponent(slug)}`, { scroll: false });
      try {
        const res = await fetch(`/api/character/${encodeURIComponent(slug)}`);
        if (id !== requestId.current) return;
        if (!res.ok) {
          const reason = res.status === 404 ? "not_found" : res.status === 502 ? "upstream" : "other";
          setState({ kind: "error", slug, reason });
          return;
        }
        const view = (await res.json()) as CharacterView;
        setState({ kind: "ready", view });
        setRecent((prev) => {
          const next = addRecent(prev, {
            slug: view.slug, name: view.name, surname: view.surname, className: view.className, classId: view.classId,
          });
          saveRecent(safeLocalStorage(), next);
          return next;
        });
      } catch {
        if (id === requestId.current) setState({ kind: "error", slug, reason: "upstream" });
      }
    },
    [params, router],
  );

  const initial = params.get("c")?.toLowerCase() ?? null;
  useEffect(() => {
    if (initial && isValidSlug(initial) && state.kind === "idle") load(initial);
  }, [initial, load, state.kind]);

  return (
    <>
      <div className="topbar">
        <div className="brand">
          WoW Forever<span>Armería</span>
        </div>
        <SearchForm onSubmit={load} busy={state.kind === "loading"} />
      </div>
      <RecentChips items={recent} onSelect={load} />
      <main>
        {state.kind === "idle" && (
          <div className="state panel">
            <h2>Busca a tu personaje</h2>
            <p>Introduce nombre y apellido (en Forever no hay reinos) y pulsa Cargar.</p>
          </div>
        )}
        {state.kind === "loading" && <PaperDollSkeleton />}
        {state.kind === "error" && (
          <div className="state error panel">
            {state.reason === "not_found" ? (
              <>
                <h2>No encontramos a {displayName(state.slug)}</h2>
                <p>Recuerda que un personaje aparece en la API a partir de nivel 10 y después de cerrar sesión.</p>
              </>
            ) : state.reason === "other" ? (
              <>
                <h2>Algo ha fallado al cargar el personaje</h2>
                <button className="btn-ghost" type="button" onClick={() => load(state.slug)}>Reintentar</button>
              </>
            ) : (
              <>
                <h2>La API de Blizzard no responde ahora mismo</h2>
                <button className="btn-ghost" type="button" onClick={() => load(state.slug)}>Reintentar</button>
              </>
            )}
          </div>
        )}
        {state.kind === "ready" && (
          <>
            <CharacterHeader view={state.view}>
              <nav className="tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === "equipo"} className={tab === "equipo" ? "active" : ""}
                  onClick={() => setTab("equipo")}>Equipo</button>
                <button type="button" role="tab" aria-selected={tab === "mejoras"} className={tab === "mejoras" ? "active" : ""}
                  onClick={() => setTab("mejoras")}>Mejoras</button>
              </nav>
            </CharacterHeader>
            {tab === "equipo" ? (
              <PaperDoll view={state.view} onExport={() => setExporting(true)} />
            ) : (
              <UpgradesPanel slug={state.view.slug} />
            )}
            {exporting && <ExportModal view={state.view} onClose={() => setExporting(false)} />}
          </>
        )}
      </main>
    </>
  );
}
