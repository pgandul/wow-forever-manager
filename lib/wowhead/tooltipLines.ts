export type TooltipTone = "q0" | "q1" | "q2" | "q3" | "q4" | "q5" | "q6" | "q7" | "green" | "gold" | "dim" | "normal";
export interface TooltipLine { left: string; right?: string; tone: TooltipTone }

const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&nbsp;": " ", "&quot;": '"', "&#39;": "'" };
const COIN: Record<string, string> = { gold: "o", silver: "p", copper: "c" };
const ROW_START = "\u0001";
const ROW_SPLIT = "\u0002";

const decode = (s: string) => s.replace(/&(lt|gt|amp|nbsp|quot|#39);/g, (m) => ENTITIES[m]);
const clean = (s: string) => decode(s.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();

function toneOf(html: string): TooltipTone {
  const name = html.match(/<b class="q(\d)"/);
  if (name) return `q${name[1]}` as TooltipTone;
  if (/class="q2"/.test(html)) return "green";
  if (/whtt-(droppedby|dropchance)/.test(html)) return "gold";
  if (/whtt-sellprice/.test(html)) return "dim";
  return "normal";
}

/** Converts Wowhead tooltip HTML into plain structured lines (no markup ever leaves this function). */
export function tooltipLines(html: string): TooltipLine[] {
  const s = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<span class="money(gold|silver|copper)">(\d+)<\/span>/g, (_, k: string, n: string) => `${n}${COIN[k]}`)
    .replace(
      /<table width="100%"><tr>\s*<td>([\s\S]*?)<\/td>\s*<th>([\s\S]*?)<\/th>\s*<\/tr><\/table>/g,
      (_, a: string, b: string) => `${ROW_START}${a}${ROW_SPLIT}${b}${ROW_START}`,
    );
  const lines: TooltipLine[] = [];
  for (const raw of s.split(/(\u0001[^\u0001]*\u0001)|<br\s*\/?>|(?=<div\b)|<\/div>|<\/td>|<\/table>/)) {
    if (!raw) continue;
    if (raw.startsWith(ROW_START)) {
      const [a, b = ""] = raw.slice(1, -1).split(ROW_SPLIT);
      const right = clean(b);
      lines.push(right ? { left: clean(a), right, tone: "normal" } : { left: clean(a), tone: "normal" });
      continue;
    }
    const text = clean(raw);
    if (text) lines.push({ left: text, tone: toneOf(raw) });
  }
  return lines;
}
