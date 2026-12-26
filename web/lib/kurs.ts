import fs from "node:fs";
import path from "node:path";
import katex from "katex";
import { marked } from "marked";
import { sql } from "@/lib/db";

// Nettkurset «Aksjeanalyse fra grunnen» (/kurs). Teksten er den samme som analytikeren bruker (content/aksjekurs.md),
// quizene ligger i content/kursquiz.json. Fremdriften lagres i databasen, så den følger deg mellom PC og mobil.

export type Chapter = { id: string; label: string; title: string; part: string; md: string; quiz: boolean; heads: { id: string; title: string }[] };
export type Course = { chapters: Chapter[]; order: string[]; parts: { title: string; ids: string[] }[]; intro: Chapter | null; appendix: Chapter[] };
export type Question = { q: string; options: string[]; why: string }; // options[0] er riktig svar i fila; rekkefølgen stokkes før visning
export const PASS = 4; // av 5 riktige

export const slug = (s: string) => s.toLowerCase().replace(/[^a-zæøå0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

let cache: Course | null = null;

/** Leser kurset og deler det i kapitler (##) under delene (#). Kapitler med bokstav får id som «9a». */
export function course(): Course {
  if (cache) return cache;
  const md = fs.readFileSync(path.join(process.cwd(), "content", "aksjekurs.md"), "utf8");
  const quiz = quizzes();
  const chapters: Chapter[] = [];
  const parts: Course["parts"] = [];
  let part = "";
  let cur: Chapter | null = null;
  const push = () => { if (cur) { cur.md = cur.md.trim(); chapters.push(cur); } };
  for (const line of md.split("\n")) {
    const h1 = /^# (.+)$/.exec(line);
    const h2 = /^## (.+)$/.exec(line);
    const h3 = /^### (.+)$/.exec(line);
    if (h1) {
      push(); cur = null;
      part = h1[1].trim();
      if (/^Del /.test(part)) parts.push({ title: part, ids: [] });
      continue;
    }
    if (h2) {
      push();
      const t = h2[1].trim();
      const m = /^Kapittel (\d+[A-Z]?): (.+)$/.exec(t);
      const id = m ? m[1].toLowerCase() : slug(t);
      cur = { id, label: m ? `Kapittel ${m[1]}` : t, title: m ? m[2] : t, part, md: "", quiz: !!(m && quiz[id]), heads: [] };
      if (m && parts.length) parts[parts.length - 1].ids.push(id);
      continue;
    }
    if (!cur) continue;
    if (h3) cur.heads.push({ id: slug(h3[1]), title: h3[1].trim() });
    cur.md += line + "\n";
  }
  push();
  const order = parts.flatMap((p) => p.ids);
  cache = {
    chapters, order, parts,
    intro: chapters.find((c) => c.id === "om-kurset") ?? null,
    appendix: chapters.filter((c) => c.part === "Vedlegg"),
  };
  return cache;
}

export const chapter = (id: string) => course().chapters.find((c) => c.id === id) ?? null;

let qcache: Record<string, Question[]> | null = null;
export function quizzes(): Record<string, Question[]> {
  if (qcache) return qcache;
  try {
    qcache = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "kursquiz.json"), "utf8"));
  } catch {
    qcache = {};
  }
  return qcache!;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Gjør kapitlets markdown om til HTML: tabeller, formler (KaTeX) og fasit som kan foldes ut. Teksten er vår egen, fra repoet. */
export function render(md: string): string {
  const math: string[] = [];
  let src = md.replace(/```latex\n([\s\S]*?)```/g, (_, tex: string) => {
    let html: string;
    try {
      html = katex.renderToString(tex.trim(), { displayMode: true, throwOnError: false, output: "html" });
    } catch {
      html = `<pre>${esc(tex)}</pre>`;
    }
    math.push(`<div class="k-math">${html}</div>`);
    return `\n\nKMATH${math.length - 1}KMATH\n\n`;
  });
  // Tall skal ikke brytes over to linjer på mobil: «3 650», «40 %»
  src = src.replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u00a0").replace(/(\d) (?=%)/g, "$1\u00a0");
  // Fasit: fra «**Fasit:**» til neste avsnitt som starter med fet tekst eller en overskrift
  const fasit: string[] = [];
  src = src.replace(/\*\*Fasit:\*\*\n([\s\S]*?)(?=\n\*\*[^\n]|\n#{1,3} |$)/g, (_, body: string) => {
    const inner = body.split("\n").map((l) => l.replace(/^ {2}/, "")).join("\n").trim();
    fasit.push(`<details class="k-fasit"><summary>Vis fasit</summary>${marked.parse(inner, { async: false }) as string}</details>`);
    return `\n\nKFASIT${fasit.length - 1}KFASIT\n\n`;
  });
  let html = marked.parse(src, { async: false, gfm: true }) as string;
  html = html.replace(/<h3>(.*?)<\/h3>/g, (_, t: string) => `<h3 id="${slug(t.replace(/<[^>]+>/g, "").replace(/&[a-z]+;/g, ""))}">${t}</h3>`);
  html = html.replace(/<p>KMATH(\d+)KMATH<\/p>/g, (_, i: string) => math[Number(i)]).replace(/KMATH(\d+)KMATH/g, (_, i: string) => math[Number(i)]);
  html = html.replace(/<p>KFASIT(\d+)KFASIT<\/p>/g, (_, i: string) => fasit[Number(i)]).replace(/KFASIT(\d+)KFASIT/g, (_, i: string) => fasit[Number(i)]);
  html = html.replace(/<table>/g, '<div class="k-table"><table>').replace(/<\/table>/g, "</table></div>");
  return html;
}

// ---------- Fremdrift ----------
export type Progress = { id: string; opened: string | null; readPct: number; passed: string | null; best: number; attempts: number; lastScore: number | null; scroll: number };

let ready = false;
export async function kdb() {
  const q = sql();
  if (!ready) {
    await q`CREATE TABLE IF NOT EXISTS kurs_progress (id TEXT PRIMARY KEY, opened_at TIMESTAMPTZ, read_pct REAL NOT NULL DEFAULT 0,
      scroll REAL NOT NULL DEFAULT 0, passed_at TIMESTAMPTZ, best INT NOT NULL DEFAULT 0, attempts INT NOT NULL DEFAULT 0, last_score INT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
    ready = true;
  }
  return q;
}

export async function progress(): Promise<Record<string, Progress>> {
  try {
    const q = await kdb();
    const rows = (await q`SELECT * FROM kurs_progress`) as Record<string, unknown>[];
    return Object.fromEntries(rows.map((r) => [String(r.id), {
      id: String(r.id), opened: r.opened_at ? new Date(String(r.opened_at)).toISOString() : null, readPct: Number(r.read_pct ?? 0),
      passed: r.passed_at ? new Date(String(r.passed_at)).toISOString() : null, best: Number(r.best ?? 0), attempts: Number(r.attempts ?? 0),
      lastScore: r.last_score === null || r.last_score === undefined ? null : Number(r.last_score), scroll: Number(r.scroll ?? 0),
    } satisfies Progress]));
  } catch {
    return {};
  }
}

/** Sist åpnede kapittel (for «Fortsett der du slapp»). */
export async function lastOpened(): Promise<{ id: string; readPct: number } | null> {
  try {
    const q = await kdb();
    const [r] = (await q`SELECT id, read_pct FROM kurs_progress WHERE opened_at IS NOT NULL ORDER BY updated_at DESC LIMIT 1`) as Record<string, unknown>[];
    return r ? { id: String(r.id), readPct: Number(r.read_pct ?? 0) } : null;
  } catch {
    return null;
  }
}

/** Et kapittel er åpent når det forrige er bestått. Første kapittel, «Om kurset» og vedleggene er alltid åpne. */
export function unlocked(id: string, prog: Record<string, Progress>): boolean {
  const { order } = course();
  const i = order.indexOf(id);
  if (i <= 0) return true;
  return !!prog[order[i - 1]]?.passed;
}

/** Stokker svaralternativene likt for samme kapittel og forsøk, uten å sende med hvilket som er riktig. */
export function shuffled(id: string, seed: number): { q: string; options: string[] }[] {
  const qs = quizzes()[id] ?? [];
  let s = seed * 9301 + id.length * 49297 + id.charCodeAt(0);
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return qs.map((x) => {
    const o = [...x.options];
    for (let i = o.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [o[i], o[j]] = [o[j], o[i]];
    }
    return { q: x.q, options: o };
  });
}
