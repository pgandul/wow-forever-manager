const PART_RE = /^\p{L}{2,12}$/u;
const SLUG_RE = /^\p{Ll}{2,12}-\p{Ll}{2,12}$/u;

export function normalizeNamePart(s: string): string | null {
  const t = s.trim().toLowerCase();
  return PART_RE.test(t) ? t : null;
}

export function toSlug(name: string, surname: string): string | null {
  const n = normalizeNamePart(name);
  const s = normalizeNamePart(surname);
  return n && s ? `${n}-${s}` : null;
}

export function isValidSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}
