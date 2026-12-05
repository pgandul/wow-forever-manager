"use client";
import { useEffect, useRef, useState } from "react";
import type { JobStatus } from "@/lib/catalog/job";

const PHASE: Record<string, string> = { items: "Objetos por nivel", tooltips: "Estadísticas (Wowhead)", recipes: "Recetas" };

export default function CatalogStatus({ onReady }: { onReady: () => void }) {
  const [status, setStatus] = useState<JobStatus | null>(null);
  const wasRunning = useRef(false);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const s = (await (await fetch("/api/catalog")).json()) as JobStatus;
        if (!alive) return;
        setStatus(s);
        if (wasRunning.current && s.state === "idle") onReady();
        wasRunning.current = s.state === "running";
        if (s.state === "running") timer = setTimeout(poll, 2000);
      } catch {
        if (alive) timer = setTimeout(poll, 5000);
      }
    };
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [onReady, status?.state === "running"]); // reinicia el sondeo al empezar una descarga

  async function start() {
    const s = (await (await fetch("/api/catalog", { method: "POST" })).json()) as JobStatus;
    setStatus(s);
  }

  if (!status) return <div className="catalog-status">Comprobando catálogo…</div>;
  if (status.state === "running") {
    const pct = status.total ? Math.round((status.done / status.total) * 100) : 0;
    return (
      <div className="catalog-status">
        <span>Descargando catálogo · {status.phase ? PHASE[status.phase] : "Preparando"} · {status.done}/{status.total}</span>
        <div className="progress"><div style={{ width: `${pct}%` }} /></div>
      </div>
    );
  }
  return (
    <div className="catalog-status">
      {status.downloadedAt ? (
        <span>
          Catálogo del {new Date(status.downloadedAt).toLocaleDateString("es-ES")} · {status.itemCount.toLocaleString("es-ES")} objetos
        </span>
      ) : (
        <span>Para sugerir mejoras hace falta descargar el catálogo de objetos (tarda unos minutos).</span>
      )}
      {status.state === "error" && <span className="form-error">La última descarga falló: {status.error}</span>}
      <button className="btn-ghost" type="button" onClick={start}>
        {status.downloadedAt ? "Actualizar" : "Descargar catálogo"}
      </button>
    </div>
  );
}
