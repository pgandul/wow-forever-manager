"use client";
import { useState, type FormEvent } from "react";
import { toSlug } from "@/lib/slug";

export default function SearchForm({ onSubmit, busy }: { onSubmit: (slug: string) => void; busy: boolean }) {
  const [name, setName] = useState("");
  const [surname, setSurname] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const slug = toSlug(name, surname);
    if (!slug) {
      setError("Nombre y apellido: solo letras, entre 2 y 12 caracteres cada uno.");
      return;
    }
    setError(null);
    onSubmit(slug);
  }

  return (
    <form className="search" onSubmit={submit} noValidate>
      <label>
        Nombre
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder="Morwyn" />
      </label>
      <label>
        Apellido
        <input value={surname} onChange={(e) => setSurname(e.target.value)} autoComplete="off" placeholder="Glenwood" />
      </label>
      <button className="btn" type="submit" disabled={busy}>Cargar</button>
      {error && <div className="form-error" role="alert">{error}</div>}
    </form>
  );
}
