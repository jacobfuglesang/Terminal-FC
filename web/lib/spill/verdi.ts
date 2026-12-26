// Verdsettelsesmodellene i kjøpskortet. Alle beløp er i selskapets regnskapsvaluta, og svaret er kroner per aksje.
// Brukes både i nettleseren (mens du skriver) og på serveren (når kortet leveres), så tallene alltid er like.

export type Metode = "pe" | "evebitda" | "dcf" | "bank" | "utvidet";
export const METODER: { id: Metode; navn: string; kort: string; kap: string; niva: number }[] = [
  { id: "pe", navn: "P/E", kort: "Resultat per aksje × multippel. Enkel og god for stabile selskaper med overskudd.", kap: "22", niva: 1 },
  { id: "evebitda", navn: "EV/EBITDA", kort: "Verdien av hele driften, minus gjeld. God når gjelden varierer mellom selskapene.", kap: "22", niva: 1 },
  { id: "dcf", navn: "Kontantstrøm (DCF)", kort: "Dagens verdi av framtidig fri kontantstrøm. Ti år, der veksten gradvis faller til langsiktig nivå.", kap: "18", niva: 1 },
  { id: "bank", navn: "Bank: P/B fra ROE", kort: "For banker og forsikring. Høyere egenkapitalavkastning enn avkastningskravet gir P/B over 1.", kap: "21a", niva: 1 },
  { id: "utvidet", navn: "Utvidet DCF", kort: "Bygger kontantstrømmen fra omsetning, margin og reinvestering, som i kapittel 18 og 23A.", kap: "23a", niva: 2 },
];

export type Scenario = { vekst?: number; multippel?: number; tall?: number; margin?: number; roe?: number };
export type Felles = {
  metode: Metode; krav: number; langsiktig: number; netto: number; aksjer: number; fx: number;
  start: number; // fri kontantstrøm (dcf), omsetning (utvidet), bokført verdi per aksje (bank)
  marginNa?: number; skatt?: number; salgKapital?: number;
};

const ok = (v: number | undefined | null): v is number => typeof v === "number" && Number.isFinite(v);

/** Nåverdi av ti år med kontantstrøm: vekst g i fem år, som så faller jevnt til langsiktig vekst, pluss sluttverdi. */
export function dcfDrift(start: number, g: number, r: number, gT: number): { verdi: number; sluttandel: number; cf: number[] } | null {
  if (!ok(start) || !ok(g) || !ok(r) || !ok(gT) || r <= gT) return null;
  let cf = start, pv = 0;
  const path: number[] = [];
  for (let t = 1; t <= 10; t++) {
    const gt = t <= 5 ? g : g + ((gT - g) * (t - 5)) / 5;
    cf *= 1 + gt / 100;
    path.push(cf);
    pv += cf / (1 + r / 100) ** t;
  }
  const tv = (cf * (1 + gT / 100)) / ((r - gT) / 100) / (1 + r / 100) ** 10;
  return { verdi: pv + tv, sluttandel: pv + tv ? (tv / (pv + tv)) * 100 : 0, cf: path };
}

/** Utvidet DCF: omsetning → driftsresultat → skatt → reinvestering. Etter år 10 tjener nye investeringer bare avkastningskravet. */
export function utvidetDrift(f: Felles, vekst: number, margin: number): { verdi: number; sluttandel: number; cf: number[] } | null {
  const { start: rev0, krav: r, langsiktig: gT, marginNa, skatt, salgKapital } = f;
  if (![rev0, r, gT, marginNa, skatt, salgKapital, vekst, margin].every(ok) || r <= gT || !salgKapital) return null;
  let rev = rev0, pv = 0;
  const path: number[] = [];
  let nopat = 0;
  for (let t = 1; t <= 10; t++) {
    const g = t <= 5 ? vekst : vekst + ((gT - vekst) * (t - 5)) / 5;
    const ny = rev * (1 + g / 100);
    const m = t >= 5 ? margin : marginNa! + ((margin - marginNa!) * t) / 5;
    nopat = ny * (m / 100) * (1 - skatt! / 100);
    const reinv = Math.max(0, ny - rev) / salgKapital!;
    rev = ny;
    path.push(nopat - reinv);
    pv += (nopat - reinv) / (1 + r / 100) ** t;
  }
  const nT = nopat * (1 + gT / 100);
  const tv = (nT * (1 - gT / r)) / ((r - gT) / 100) / (1 + r / 100) ** 10; // ROIC = krav i evigheten
  return { verdi: pv + tv, sluttandel: pv + tv ? (tv / (pv + tv)) * 100 : 0, cf: path };
}

/** Verdi per aksje i kroner for ett scenario. null når noe mangler. */
export function verdi(f: Felles, s: Scenario): number | null {
  if (!ok(f.aksjer) || f.aksjer <= 0 || !ok(f.fx)) return null;
  if (f.metode === "pe") return ok(s.tall) && ok(s.multippel) ? s.tall * s.multippel * f.fx : null;
  if (f.metode === "evebitda") return ok(s.tall) && ok(s.multippel) && ok(f.netto) ? ((s.tall * s.multippel - f.netto) / f.aksjer) * f.fx : null;
  if (f.metode === "bank") {
    if (!ok(s.roe) || !ok(f.krav) || !ok(f.langsiktig) || !ok(f.start) || f.krav <= f.langsiktig) return null;
    return Math.max(0, (s.roe - f.langsiktig) / (f.krav - f.langsiktig)) * f.start * f.fx;
  }
  if (!ok(f.netto)) return null;
  const d = f.metode === "dcf" ? dcfDrift(f.start, s.vekst as number, f.krav, f.langsiktig) : ok(s.vekst) && ok(s.margin) ? utvidetDrift(f, s.vekst, s.margin) : null;
  return d ? ((d.verdi - f.netto) / f.aksjer) * f.fx : null;
}

/** Hvor stor del av driftsverdien som kommer etter år 10 (bare for DCF). */
export function sluttandel(f: Felles, s: Scenario): number | null {
  const d = f.metode === "dcf" ? dcfDrift(f.start, s.vekst as number, f.krav, f.langsiktig) : f.metode === "utvidet" && ok(s.vekst) && ok(s.margin) ? utvidetDrift(f, s.vekst, s.margin) : null;
  return d ? d.sluttandel : null;
}

export type Navn = "svak" | "normal" | "sterk";
export type Verdsettelse = Felles & { scenarier: Record<Navn, Scenario>; vekter: Record<Navn, number> };
export type Resultat = { per: Record<Navn, number | null>; snitt: number | null; margin: number | null; oppside: number | null };

/** Vektet verdi og sikkerhetsmargin: hvor mange prosent kursen ligger under verdien. */
export function resultat(v: Verdsettelse, kurs: number | null): Resultat {
  const per = { svak: verdi(v, v.scenarier.svak), normal: verdi(v, v.scenarier.normal), sterk: verdi(v, v.scenarier.sterk) };
  const w = v.vekter.svak + v.vekter.normal + v.vekter.sterk;
  const alle = per.svak !== null && per.normal !== null && per.sterk !== null && w > 0;
  // Aksjonærer kan ikke tape mer enn innsatsen, så negativ verdi teller som null
  const snitt = alle ? (Math.max(0, per.svak!) * v.vekter.svak + Math.max(0, per.normal!) * v.vekter.normal + Math.max(0, per.sterk!) * v.vekter.sterk) / w : null;
  return { per, snitt, margin: snitt && kurs ? (1 - kurs / snitt) * 100 : null, oppside: snitt !== null && kurs ? (snitt / kurs - 1) * 100 : null };
}

/** Omvendt DCF: hvilken årlig vekst de neste fem årene må til for at dagens kurs skal være riktig? */
export function omvendt(p: { fcf: number; krav: number; langsiktig: number; netto: number; aksjer: number; fx: number; kurs: number }): number | null {
  if (!(p.fcf > 0) || !(p.aksjer > 0) || !(p.fx > 0) || p.krav <= p.langsiktig) return null;
  const mal = (p.kurs / p.fx) * p.aksjer + p.netto;
  const f = (g: number) => dcfDrift(p.fcf, g, p.krav, p.langsiktig)!.verdi - mal;
  let lo = -40, hi = 80;
  if (f(lo) > 0 || f(hi) < 0) return null;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
