import fs from "node:fs";
import path from "node:path";

// Aksjekurset «Aksjeanalyse fra grunnen» (web/content/aksjekurs.md): fast kunnskapsgrunnlag om aksjeanalyse og verdsettelse.
// Ligger i repoet, så det slettes aldri. Analytikeren henter de delene som passer spørsmålet.
// Samme tekst ligger også i kunnskapsbanken som notater av typen «kurs» (kb-inbox/2026-12-20-aksjekurs.json).
export type Chunk = { title: string; text: string; lower: string };

let cache: Chunk[] | null = null;

/** Deler kurset i biter: én per ###-avsnitt, med kapittelnavnet foran (innledningen til et kapittel er egen bit). */
export function chunks(): Chunk[] {
  if (cache) return cache;
  let md = "";
  try {
    md = fs.readFileSync(path.join(process.cwd(), "content", "aksjekurs.md"), "utf8");
  } catch {
    return (cache = []);
  }
  const out: Chunk[] = [];
  let chap = "";
  let sub = "";
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join("\n").trim();
    if (chap && text.length > 40) {
      const title = sub ? `${chap} – ${sub}` : chap;
      out.push({ title, text, lower: `${title}\n${text}`.toLowerCase() });
    }
    buf = [];
  };
  for (const line of md.split("\n")) {
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      flush();
      if (h[1].length <= 2) {
        chap = h[1].length === 2 ? h[2].trim() : "";
        sub = "";
      } else sub = h[2].trim();
      continue;
    }
    buf.push(line);
  }
  flush();
  return (cache = out);
}

// Vanlige spørreord og ord som står nesten overalt i kurset, og derfor ikke sier noe om hva spørsmålet handler om
const STOP = new Set(("hvordan hvorfor hvilke hvilken hvilket hvor hva når skal kunne være blir bli gjør gjøre denne dette disse " +
  "der som med for til fra over under etter mellom eller ikke også mest mer mindre bare noen noe alle andre selv sitt sine " +
  "aksje aksjer aksjen selskap selskapet selskaper kurs kursen verdi verdien hei takk forklar forklare fortell regner regne regnes ut").split(/\s+/));

// Forkortelser og vanlige ord som kurset ofte skriver på en annen måte
const SYN: Record<string, string[]> = {
  wacc: ["kapitalkostnad", "diskonteringsrente"], capm: ["egenkapitalkostnad", "beta"], dcf: ["nåverdi", "kontantstrøm"],
  fcff: ["fri kontantstrøm"], erp: ["risikopremie"], ddm: ["utbyttemodellen"], roic: ["avkastning på investert kapital"],
  renten: ["rente"], rentene: ["rente"], utbytte: ["utbytte"], emisjon: ["emisjon"],
};

/** Kursdelene som passer best til spørsmålet, innenfor et tegnbudsjett. Tom streng når ingenting passer. */
export function courseSections(query: string, budget = 4500): { text: string; titles: string[] } {
  const all = chunks();
  const base = (query.toLowerCase().match(/[a-zæøå0-9/-]{3,}/g) ?? []).filter((w) => !STOP.has(w));
  const words = [...new Set(base.flatMap((w) => [w, ...(SYN[w] ?? [])]))];
  if (!all.length || !words.length) return { text: "", titles: [] };
  // Sjeldne ord teller mer enn vanlige (et ord som «wacc» sier mer enn «regner»)
  const idf = new Map(words.map((w) => [w, Math.log((all.length + 1) / (all.filter((c) => c.lower.includes(w)).length + 1))]));
  const scored = all
    .map((c) => {
      const t = c.title.toLowerCase();
      let s = 0;
      for (const w of words) {
        const n = c.lower.split(w).length - 1;
        s += ((t.includes(w) ? 4 : 0) + Math.min(4, n) + Math.min(2, (n * 1000) / c.lower.length)) * (idf.get(w) ?? 0);
      }
      return { c, s };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  let text = "";
  const titles: string[] = [];
  for (const { c } of scored) {
    const block = `### ${c.title}\n${c.text}\n\n`;
    if (text.length + block.length > budget) {
      if (!titles.length) {
        text += block.slice(0, budget);
        titles.push(c.title);
      }
      if (text.length > budget * 0.7) break;
      continue;
    }
    text += block;
    titles.push(c.title);
  }
  return { text: text.trim(), titles };
}
