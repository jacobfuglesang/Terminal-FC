// Setter opp nøkkeltallene for opptil tre selskaper som en kort tabell til KI-en. Tallene regnes med samme kode som i aksjespillet.
import { basis, GRUPPER, type Grunnlag, nokkeltall, varseltegn, vis } from "../spill/tall";

export type Selskap = { g: Grunnlag; kurs: { price: number; prev: number | null; time: string | null } | null; oppdatert: string | null };
export type Brukt = { ticker: string; navn: string; kurs: string; regnskap: string };

const HISTORIKK: [string, string][] = [["roic", "ROIC"], ["ebitm", "EBIT-margin"], ["roe", "ROE"], ["ngebitda", "Netto gjeld / EBITDA"], ["fcf", "Fri kontantstrøm"]];
const tid = (t: string | null) => (t ? new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(t)) : "ukjent tid");
const tick = (s: string) => s.replace(/\.OL$/, "");

export function lagTabell(selskaper: Selskap[]): { tekst: string; brukt: Brukt[] } {
  const S = selskaper.map((s) => {
    const b = basis(s.g);
    const valuta = b.valuta;
    const tall = nokkeltall(s.g);
    const endring = s.kurs && s.kurs.prev ? (s.kurs.price / s.kurs.prev - 1) * 100 : null;
    const kurs = s.kurs ? `${vis(s.kurs.price, "kr")} (${tid(s.kurs.time)})${endring === null ? "" : `, ${endring > 0 ? "+" : ""}${vis(endring, "%")} den dagen`}` : "mangler";
    const regnskap = b.p ? `${b.kilde === "12m" ? "siste 12 måneder til" : "årsregnskap til"} ${b.p.end}, i ${valuta}` : "mangler";
    return { ...s, b, valuta, tall, t: tick(s.g.symbol), kursTekst: kurs, regnskap };
  });
  const linjer: string[] = [];
  for (const s of S) linjer.push(`${s.t} = ${s.g.navn}${s.g.bransje ? ` (${s.g.bransje})` : ""}. Kurs ${s.kursTekst}. Regnskap: ${s.regnskap}.`);
  linjer.push("", `Nøkkeltall | ${S.map((s) => s.t).join(" | ")}`);

  const ids = [...new Map(S.flatMap((s) => s.tall.map((t) => [t.id, t] as const))).values()];
  const mangler: string[] = [];
  for (const gr of GRUPPER) {
    linjer.push(`[${gr.navn}]`);
    for (const m of ids.filter((t) => t.gruppe === gr.id)) {
      const v = S.map((s) => { const x = s.tall.find((t) => t.id === m.id); return vis(x?.v ?? null, m.enhet, s.valuta); });
      if (v.every((x) => x === "–")) mangler.push(m.navn); else linjer.push(`${m.navn} | ${v.join(" | ")}`);
    }
  }
  if (mangler.length) linjer.push(`Mangler for alle: ${mangler.join(", ")}.`);

  const hist: string[] = [];
  for (const [id, navn] of HISTORIKK) {
    for (const s of S) {
      const x = s.tall.find((t) => t.id === id);
      if (x && x.hist.length > 1) hist.push(`${navn} ${s.t}: ${x.hist.slice(-4).map((h) => `${h.p}: ${vis(h.v, x.enhet, s.valuta)}`).join(", ")}`);
    }
  }
  if (hist.length) linjer.push("", "Utvikling per år:", ...hist);

  for (const s of S) {
    const v = varseltegn(s.g).filter((x) => x.status === "se");
    linjer.push(`Varseltegn ${s.t}: ${v.length ? v.map((x) => x.tekst.replace(/\s*[^.?!]*\?$/, "")).join(" ") : "ingen slo ut"}`);
  }
  return { tekst: linjer.join("\n"), brukt: S.map((s) => ({ ticker: s.t, navn: s.g.navn, kurs: s.kursTekst, regnskap: s.regnskap })) };
}

/** Fyller bakgrunnen i prioritert rekkefølge til taket er nådd, så forespørselen holder seg under grensen hos Groq. */
export function pakk(deler: { tekst: string; maks: number }[], tak: number): string {
  const ut: string[] = [];
  let igjen = tak;
  for (const d of deler) {
    if (!d.tekst || igjen < 200) continue;
    const plass = Math.min(d.maks, igjen);
    let t = d.tekst;
    if (t.length > plass) { t = t.slice(0, plass); const i = t.lastIndexOf("\n"); if (i > plass * 0.5) t = t.slice(0, i); }
    ut.push(t);
    igjen -= t.length + 1;
  }
  return ut.join("\n");
}
