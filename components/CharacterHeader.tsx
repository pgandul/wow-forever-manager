import type { ReactNode } from "react";
import type { CharacterView } from "@/lib/model";
import { classColor } from "@/lib/classColors";

export default function CharacterHeader({ view, children }: { view: CharacterView; children?: ReactNode }) {
  return (
    <header className="char-header">
      <h1>{view.name} {view.surname}</h1>
      <p>
        Nivel {view.level} · {view.race} ·{" "}
        <span style={{ color: classColor(view.classId), fontWeight: 600 }}>{view.className}</span>
        {view.guild ? <> · &lsaquo;{view.guild}&rsaquo;</> : null} · {view.factionName}
      </p>
      {children}
    </header>
  );
}
