// Leser det du skriver på kommandolinjen. Ren logikk uten database og nettleser, så den kan testes for seg.
import { erPanel, finnKmd, type Kmd, KOMMANDOER } from "./kommandoer";
import type { Instrument, SkjermT } from "./typer";

export type Treff =
  | { t: "panel"; k: string; s?: string; a?: string }
  | { t: "selskap"; s: string }
  | { t: "side"; href: string; navn: string }
  | { t: "skjerm"; id: string; navn: string }
  | { t: "csv" }
  | { t: "feil"; tekst: string };
export type Forslag = { kode: string; navn: string; om: string; kjor: string };
type Ctx = { inst: Instrument[]; skjermer?: Pick<SkjermT, "id" | "navn">[] };

const GYLDIG = /^[A-Z0-9][A-Z0-9.\-^=]{0,19}$/;
const nor = (x: string) => x.toUpperCase().replace(/[^A-ZÆØÅ0-9.\-^=& ]/g, "").trim();
const TILLEGG = /\s+(ASA|AS|PLC|LTD|LIMITED|SE|INC|CORP|AB|HOLDINGS?|GROUP|GRUPPEN|BANK)\.?$/;
const kort = (n: string) => { let x = nor(n), f = ""; while (f !== x) { f = x; x = x.replace(TILLEGG, "").trim(); } return x; };

// Ord folk bruker i stedet for koden
const KALLENAVN: Record<string, string> = { OLJE: "BRENT", OLJEPRIS: "BRENT", GASS: "TTF", DOLLAR: "USDNOK", EURO: "EURNOK", PUND: "GBPNOK", "S&P": "SPX", "S&P 500": "SPX", "SP500": "SPX", NASDAQ: "NDX", "DOW": "DJI", "OSLO BØRS": "OSEBX", HYDRO: "NHY", KONGSBERG: "KOG" };

/** Finner instrumentet du mener: nøyaktig kode først, så navn som begynner likt, og til slutt navn som inneholder ordet. */
export function finnInstrument(x: string, inst: Instrument[]): Instrument | null {
  const q = nor(x.replace(/\//g, ""));
  if (!q) return null;
  if (KALLENAVN[q]) { const k = inst.find((i) => i.kode === KALLENAVN[q]); if (k) return k; }
  const kode = inst.filter((i) => i.kode.toUpperCase() === q || i.s === q || i.s === `${q}.OL`);
  if (kode.length) return kode.find((i) => i.type === "aksje" && i.s.endsWith(".OL")) ?? kode[0];
  const navn = inst.find((i) => nor(i.navn) === q || kort(i.navn) === q);
  if (navn) return navn;
  if (q.length < 3) return null;
  const starter = inst.filter((i) => nor(i.navn).startsWith(q));
  if (starter.length) return starter.sort((a, b) => Number(!!b.mine) - Number(!!a.mine) || a.navn.length - b.navn.length)[0];
  return q.length >= 4 ? inst.find((i) => nor(i.navn).split(/[ .\-]+/).includes(q)) ?? null : null;
}
/** Et instrument vi kjenner, eller koden slik den er skrevet hvis den ser ut som en ticker (for eksempel AAPL). */
const tilSymbol = (x: string, inst: Instrument[], raa: boolean): string | null => {
  const i = finnInstrument(x, inst);
  if (i) return i.s;
  const u = x.trim().toUpperCase();
  return raa && GYLDIG.test(u) && /[A-Z]/.test(u) && u.length <= 12 ? u : null;
};

export function tolk(inn: string, ctx: Ctx): Treff {
  const t = inn.trim().replace(/^\/+/, "").replace(/\s+/g, " ");
  if (!t) return { t: "feil", tekst: "Skriv en kommando, for eksempel EQNR GP." };
  // «Kurs» alene betyr aksjekurset, mens «EQNR kurs» betyr kursgrafen
  const hele = finnKmd(t.toUpperCase() === "KURS" ? "KURSET" : t);
  const ord = t.split(" ");
  const sk = ctx.skjermer?.find((s) => s.navn.toUpperCase() === t.toUpperCase());
  // «Selskap», «Makro» og «Shipping» er skjermer. Koder som WEI går alltid foran
  if (sk && !(hele && hele.kode === t.toUpperCase())) return { t: "skjerm", id: sk.id, navn: sk.navn };

  const ferdig = (k: Kmd, rest: string): Treff => {
    if (k.kode === "CSV") return { t: "csv" };
    if (k.side) return { t: "side", href: k.side, navn: k.navn };
    if (k.tekst) return { t: "panel", k: k.kode, a: rest || undefined };
    if (k.kode === "COMP") {
      const biter = rest.split(/[\s,;]+/).filter(Boolean), s: string[] = [], ukjent: string[] = [];
      for (const b of biter) { const x = tilSymbol(b, ctx.inst, true); if (x) { if (!s.includes(x)) s.push(x); } else ukjent.push(b); }
      if (ukjent.length) return { t: "feil", tekst: `Fant ikke ${ukjent.join(", ")}.` };
      return { t: "panel", k: "COMP", a: s.slice(0, 6).join(",") || undefined };
    }
    if (k.sym) {
      if (!rest) return { t: "panel", k: k.kode };
      const s = tilSymbol(rest, ctx.inst, true);
      return s ? { t: "panel", k: k.kode, s } : { t: "feil", tekst: `Fant ikke «${rest}». Prøv tickeren, for eksempel EQNR.` };
    }
    return { t: "panel", k: k.kode };
  };

  if (hele) return ferdig(hele, "");
  // «GP EQNR», «EQS ROIC > 15», «ECST Norge». Er første ord både et selskap og et norsk ord, vinner selskapet når siste ord er en kode
  const forste = finnKmd(ord[0]), siste = finnKmd(ord[ord.length - 1]);
  const foran = ord.slice(0, -1).join(" ");
  if (siste && (siste.sym || siste.kode === "ECST") && (!forste || ord[ord.length - 1].toUpperCase() === siste.kode) && !(forste?.tekst && forste.kode === ord[0].toUpperCase())) {
    if (siste.kode === "ECST" || siste.kode === "COMP" || tilSymbol(foran, ctx.inst, !forste)) return ferdig(siste, foran);
  }
  if (forste) return ferdig(forste, ord.slice(1).join(" "));
  const s = tilSymbol(t, ctx.inst, ord.length === 1);
  if (s) return { t: "selskap", s };
  return { t: "feil", tekst: `Kjenner ikke «${t}». Skriv HJELP for å se alle kommandoene.` };
}

/** Forslag mens du skriver. */
export function foresla(inn: string, ctx: Ctx, maks = 8): Forslag[] {
  const t = inn.trim().replace(/^\/+/, "");
  const ut: Forslag[] = [], sett = new Set<string>();
  const legg = (f: Forslag) => { if (!sett.has(f.kjor) && ut.length < maks) { sett.add(f.kjor); ut.push(f); } };
  const q = t.toUpperCase(), ord = t.split(/\s+/);
  if (!t) {
    for (const i of ctx.inst.filter((x) => x.mine).slice(0, 2)) legg({ kode: i.kode, navn: i.navn, om: "Åpne selskapet", kjor: i.kode });
    for (const k of ["WEI", "MON", "ECO", "YCRV", "EQS", "HJELP"]) { const x = finnKmd(k)!; legg({ kode: x.kode, navn: x.navn, om: x.om, kjor: x.kode }); }
    return ut;
  }
  // «EQNR g…»: selskapet er kjent, så vi foreslår hva du kan se om det
  if (ord.length > 1) {
    const foran = ord.slice(0, -1).join(" "), bak = ord[ord.length - 1].toUpperCase();
    const i = finnKmd(ord[0])?.tekst ? null : finnInstrument(foran, ctx.inst);
    if (i) {
      for (const k of KOMMANDOER) if (k.sym && erPanel(k) && k.kode !== "COMP" && (i.type === "aksje" || ["GP", "HP", "ALRT"].includes(k.kode)) && [k.kode, ...k.alias, k.navn.toUpperCase()].some((x) => x.startsWith(bak)))
        legg({ kode: `${i.kode} ${k.kode}`, navn: k.navn, om: i.navn, kjor: `${i.kode} ${k.kode}` });
      if (ut.length) return ut;
    }
  }
  const k0 = finnKmd(ord[0]);
  if (k0 && ord.length > 1) {
    const rest = ord.slice(1).join(" ");
    if (k0.sym) for (const i of sok(rest, ctx.inst, maks)) legg({ kode: `${k0.kode} ${i.kode}`, navn: i.navn, om: k0.navn, kjor: `${i.kode} ${k0.kode}` });
    else legg({ kode: k0.kode, navn: k0.navn, om: rest, kjor: `${k0.kode} ${rest}` });
    return ut;
  }
  const visK = (k: Kmd) => legg({ kode: k.kode, navn: k.navn, om: k.om, kjor: k.kode });
  for (const k of KOMMANDOER) if (k.kode === q) visK(k);
  for (const i of sok(t, ctx.inst, 4)) legg({ kode: i.kode, navn: i.navn, om: i.type === "aksje" ? "Åpne selskapet" : "Åpne kursgrafen", kjor: i.kode });
  for (const k of KOMMANDOER) if ([k.kode, ...k.alias].some((x) => x === q)) visK(k);
  for (const k of KOMMANDOER) if ([k.kode, ...k.alias, k.navn.toUpperCase()].some((x) => x.startsWith(q))) visK(k);
  if (q.length >= 4) for (const k of KOMMANDOER) if (k.om.toUpperCase().includes(q)) visK(k);
  for (const s of ctx.skjermer ?? []) if (s.navn.toUpperCase().startsWith(q)) legg({ kode: "SKJERM", navn: s.navn, om: "Bytt skjerm", kjor: s.navn });
  return ut;
}

function sok(x: string, inst: Instrument[], maks: number): Instrument[] {
  const q = nor(x.replace(/\//g, ""));
  if (!q) return [];
  const p = (i: Instrument) => {
    const k = i.kode.toUpperCase(), n = nor(i.navn);
    const r = k === q ? 0 : k.startsWith(q) ? 1 : n.startsWith(q) ? 2 : q.length >= 3 && n.includes(` ${q}`) ? 3 : 9;
    return r === 9 ? 9 : r - (i.mine ? 0.5 : 0);
  };
  return inst.map((i) => ({ i, r: p(i) })).filter((o) => o.r < 9).sort((a, b) => a.r - b.r || a.i.kode.length - b.i.kode.length).slice(0, maks).map((o) => o.i);
}
