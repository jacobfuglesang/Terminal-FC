// Skjermene slik de ser ut første gang. Hver skjerm starter med få paneler, og du legger til resten selv.
import { erPanel, finnKmd } from "./kommandoer";
import type { Bredde, Oppsett, PanelT, SkjermT } from "./typer";

const p = (id: string, k: string, b: Bredde, x: Partial<PanelT> = {}): PanelT => ({ id, k, b, ...x });

export function standard(shipping = true): SkjermT[] {
  return [
    { id: "marked", navn: "Marked", paneler: [p("a", "WEI", 6), p("b", "MON", 6), p("c", "GP", 8, { s: "OSEBX.OL" }), p("d", "IMAP", 4), p("e", "MOST", 6), p("f", "N", 6)] },
    { id: "selskap", navn: "Selskap", sym: "EQNR.OL", paneler: [p("a", "DES", 4, { s: "*" }), p("b", "GP", 8, { s: "*" }), p("c", "FA", 6, { s: "*" }), p("d", "INNS", 6, { s: "*" }), p("e", "RAPP", 6, { s: "*" }), p("f", "CF", 6, { s: "*" })] },
    { id: "makro", navn: "Makro", paneler: [p("a", "YCRV", 6), p("b", "ECO", 6), p("c", "BTMM", 6), p("d", "WIRP", 6), p("e", "ECST", 6), p("f", "FXC", 6)] },
    ...(shipping ? [{ id: "shipping", navn: "Shipping", paneler: [p("a", "FRAKT", 6), p("b", "TRAF", 6), p("c", "RED", 12), p("d", "BUNK", 6), p("e", "N", 6, { fane: "shipping" })] }] : []),
    { id: "mine", navn: "Mine aksjer", paneler: [p("a", "PORT", 6), p("b", "ALRT", 6), p("c", "MON", 6), p("d", "INNS", 6), p("e", "ECO", 6, { fane: "mine" }), p("f", "CF", 6)] },
    { id: "ki", navn: "KI og nyheter", paneler: [p("a", "KI", 6), p("b", "N", 6), p("c", "BRIEF", 6), p("d", "KUNN", 6)] },
    { id: "laer", navn: "Lær", paneler: [p("a", "KURSET", 6), p("b", "EQS", 6), p("c", "HJELP", 12)] },
  ];
}

export const MAKS_PANELER = 20;
export const MAKS_SKJERMER = 16;
const BREDDER = [4, 6, 8, 12];
const tekst = (x: unknown, n: number) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : undefined);

/** Vasker et lagret oppsett, så en gammel eller ødelagt lagring aldri kan stoppe terminalen. */
export function vask(x: unknown, shipping = true): Oppsett {
  const std = standard(shipping);
  const inn = (x as Oppsett | null)?.skjermer;
  if (!Array.isArray(inn)) return { v: 1, skjermer: std };
  const ut: SkjermT[] = [];
  for (const s of inn.slice(0, MAKS_SKJERMER)) {
    const id = tekst(s?.id, 40), navn = tekst(s?.navn, 30);
    if (!id || !navn || ut.some((o) => o.id === id) || !Array.isArray(s.paneler)) continue;
    const brukt = new Set<string>();
    const paneler: PanelT[] = [];
    for (const q of s.paneler.slice(0, MAKS_PANELER)) {
      const k = typeof q?.k === "string" ? finnKmd(q.k) : null, pid = tekst(q?.id, 20);
      if (!k || !erPanel(k) || !pid || brukt.has(pid)) continue;
      brukt.add(pid);
      const v = q.v && typeof q.v === "object" ? Object.fromEntries(Object.entries(q.v).filter(([a, b]) => a.length < 20 && (typeof b === "boolean" || (typeof b === "string" && b.length < 40))).slice(0, 12)) : undefined;
      paneler.push({ id: pid, k: k.kode, b: (BREDDER.includes(q.b) ? q.b : 6) as Bredde, ...(tekst(q.s, 24) ? { s: tekst(q.s, 24) } : {}), ...(tekst(q.a, 300) ? { a: tekst(q.a, 300) } : {}), ...(tekst(q.fane, 30) ? { fane: tekst(q.fane, 30) } : {}), ...(v ? { v } : {}) });
    }
    ut.push({ id, navn, paneler, ...(tekst(s.sym, 24) ? { sym: tekst(s.sym, 24) } : {}), ...(s.egen ? { egen: true } : {}) });
  }
  // Skjermer som følger med, skal alltid finnes, i den faste rekkefølgen. Egne skjermer ligger sist
  const faste = std.map((s) => { const o = ut.find((y) => y.id === s.id); return o ? { ...o, navn: s.navn, ...(s.sym && !o.sym ? { sym: s.sym } : {}) } : s; });
  return { v: 1, skjermer: [...faste, ...ut.filter((s) => s.egen && !std.some((y) => y.id === s.id))] };
}
