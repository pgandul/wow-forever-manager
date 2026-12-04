"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CharacterView } from "@/lib/model";
import { toJson, toMarkdown } from "@/lib/export";

type Format = "markdown" | "json";

export default function ExportModal({ view, onClose }: { view: CharacterView; onClose: () => void }) {
  const [format, setFormat] = useState<Format>("markdown");
  const [copied, setCopied] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const text = useMemo(() => (format === "markdown" ? toMarkdown(view) : toJson(view)), [format, view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    copyRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        areaRef.current?.select();
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
    }
    if (ok) setCopied(true);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal panel" role="dialog" aria-modal="true" aria-labelledby="export-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="export-title">Exportar equipo</h2>
          <button className="modal-close" type="button" aria-label="Cerrar" onClick={onClose}>✕</button>
        </div>
        <div className="format-pick" role="radiogroup" aria-label="Formato">
          <label>
            <input type="radio" name="fmt" checked={format === "markdown"} onChange={() => setFormat("markdown")} /> Markdown
          </label>
          <label>
            <input type="radio" name="fmt" checked={format === "json"} onChange={() => setFormat("json")} /> JSON
          </label>
        </div>
        <textarea ref={areaRef} readOnly value={text} spellCheck={false} aria-label="Resultado de la exportación" />
        <div className="modal-actions">
          {copied && <span className="copied" role="status">¡Copiado!</span>}
          <button ref={copyRef} className="btn" type="button" onClick={copy}>Copiar</button>
        </div>
      </div>
    </div>
  );
}
