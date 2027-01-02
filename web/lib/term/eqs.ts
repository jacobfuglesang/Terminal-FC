// Filteret i aksjesøket: «ROIC > 15 og P/E < 20 og sektor = energi». Ren logikk, så den kan testes for seg.
export type Felt = { id: string; navn: string; alias: string[]; enhet: "%" | "x" | "mrd" | "dager" | "kr"; gruppe: string };
// id-ene er de samme som i lib/spill/tall.ts, pluss kursendringer og størrelse
export const FELT: Felt[] = [
  { id: "mcap", navn: "Markedsverdi", alias: ["markedsverdi", "børsverdi", "størrelse", "mcap"], enhet: "mrd", gruppe: "Pris" },
  { id: "pe", navn: "P/E", alias: ["p/e", "pe"], enhet: "x", gruppe: "Pris" },
  { id: "pef", navn: "P/E, ventet", alias: ["ventet p/e", "ventet pe", "pef", "p/e ventet"], enhet: "x", gruppe: "Pris" },
  { id: "evebitda", navn: "EV/EBITDA", alias: ["ev/ebitda", "evebitda"], enhet: "x", gruppe: "Pris" },
  { id: "pb", navn: "P/B", alias: ["p/b", "pb"], enhet: "x", gruppe: "Pris" },
  { id: "ps", navn: "P/S", alias: ["p/s", "ps"], enhet: "x", gruppe: "Pris" },
  { id: "fcfy", navn: "FCF-avkastning", alias: ["fcf-avkastning", "fcf yield", "fcfy"], enhet: "%", gruppe: "Pris" },
  { id: "ey", navn: "EBIT/EV", alias: ["ebit/ev", "ey"], enhet: "%", gruppe: "Pris" },
  { id: "peg", navn: "PEG", alias: ["peg"], enhet: "x", gruppe: "Pris" },
  { id: "omsv", navn: "Omsetningsvekst", alias: ["omsetningsvekst", "salgsvekst", "omsv"], enhet: "%", gruppe: "Vekst" },
  { id: "omsc", navn: "Omsetningsvekst, 3 år", alias: ["omsetningsvekst 3 år", "vekst", "omsc"], enhet: "%", gruppe: "Vekst" },
  { id: "epsc", navn: "Vekst i resultat per aksje, 3 år", alias: ["eps-vekst", "epsvekst", "eps vekst", "epsc"], enhet: "%", gruppe: "Vekst" },
  { id: "brutto", navn: "Bruttomargin", alias: ["bruttomargin"], enhet: "%", gruppe: "Lønnsomhet" },
  { id: "ebitm", navn: "EBIT-margin", alias: ["ebit-margin", "ebitmargin", "driftsmargin", "margin"], enhet: "%", gruppe: "Lønnsomhet" },
  { id: "nettom", navn: "Nettomargin", alias: ["nettomargin"], enhet: "%", gruppe: "Lønnsomhet" },
  { id: "roic", navn: "ROIC", alias: ["roic"], enhet: "%", gruppe: "Lønnsomhet" },
  { id: "roe", navn: "ROE", alias: ["roe", "egenkapitalavkastning"], enhet: "%", gruppe: "Lønnsomhet" },
  { id: "roa", navn: "ROA", alias: ["roa"], enhet: "%", gruppe: "Lønnsomhet" },
  { id: "fcfm", navn: "FCF-margin", alias: ["fcf-margin", "fcfmargin"], enhet: "%", gruppe: "Kontanter" },
  { id: "konv", navn: "FCF av resultatet", alias: ["kontantkonvertering", "konvertering", "konv"], enhet: "%", gruppe: "Kontanter" },
  { id: "capexoms", navn: "Investeringer av omsetningen", alias: ["capex", "capex/omsetning"], enhet: "%", gruppe: "Kontanter" },
  { id: "ngebitda", navn: "Netto gjeld / EBITDA", alias: ["netto gjeld/ebitda", "nettogjeld/ebitda", "gjeld/ebitda", "ng/ebitda"], enhet: "x", gruppe: "Gjeld" },
  { id: "ekandel", navn: "Egenkapitalandel", alias: ["egenkapitalandel", "ek-andel"], enhet: "%", gruppe: "Gjeld" },
  { id: "de", navn: "Gjeld mot egenkapital", alias: ["gjeld/egenkapital", "gjeldsgrad", "d/e"], enhet: "%", gruppe: "Gjeld" },
  { id: "lg1", navn: "Likviditetsgrad 1", alias: ["likviditetsgrad", "likviditetsgrad 1"], enhet: "x", gruppe: "Gjeld" },
  { id: "dy", navn: "Utbytteavkastning", alias: ["utbytte", "utbytteavkastning", "direkteavkastning", "yield"], enhet: "%", gruppe: "Eierne" },
  { id: "payout", navn: "Utbyttegrad", alias: ["utbyttegrad", "utbytteandel", "payout"], enhet: "%", gruppe: "Eierne" },
  { id: "d1", navn: "I dag", alias: ["i dag", "dag", "endring"], enhet: "%", gruppe: "Kurs" },
  { id: "m1", navn: "1 måned", alias: ["1 måned", "måned", "1m"], enhet: "%", gruppe: "Kurs" },
  { id: "y1", navn: "1 år", alias: ["1 år", "år", "1å"], enhet: "%", gruppe: "Kurs" },
];
export type Ledd = { felt: string; op: "<" | ">" | "<=" | ">=" | "="; v: number } | { tekst: "sektor" | "bransje"; v: string; ikke: boolean };
/** Grupper med «eller» mellom seg. Alle leddene i en gruppe må stemme. */
export type Filter = Ledd[][];

const OPP = new Map<string, Felt>();
for (const f of FELT) for (const a of [f.id, f.navn.toLowerCase(), ...f.alias]) if (!OPP.has(a)) OPP.set(a, f);
export const finnFelt = (x: string): Felt | null => OPP.get(x.toLowerCase().replace(/\s+/g, " ").replace(/ ?\/ ?/g, "/").trim()) ?? null;

export function lesFilter(t: string): { filter: Filter } | { feil: string } {
  const filter: Filter = [];
  for (const gr of t.split(/\s+(?:eller|or)\s+|\|\|?/i)) {
    const ledd: Ledd[] = [];
    for (const bit of gr.split(/\s+(?:og|and)\s+|&&?|;/i).map((x) => x.trim()).filter(Boolean)) {
      const s = /^(sektor|bransje)\s*(!=|=|er ikke|er|:)\s*(.+)$/i.exec(bit);
      if (s) { ledd.push({ tekst: s[1].toLowerCase() as "sektor", v: s[3].toLowerCase().replace(/["«»]/g, "").trim(), ikke: /!|ikke/i.test(s[2]) }); continue; }
      const m = /^(.+?)\s*(<=|>=|=<|=>|≤|≥|<|>|=|over|under|minst|høyst|maks)\s*([−-]?[\d\s]*[.,]?\d+)\s*(%|mrd\.?|milliarder|x|ganger|kr)?$/i.exec(bit);
      if (!m) return { feil: `Forstår ikke «${bit}». Skriv for eksempel ROIC > 15.` };
      const f = finnFelt(m[1]);
      if (!f) return { feil: `Kjenner ikke nøkkeltallet «${m[1].trim()}».` };
      const o = m[2].toLowerCase();
      const op = ({ "=<": "<=", "≤": "<=", høyst: "<=", maks: "<=", "=>": ">=", "≥": ">=", minst: ">=", over: ">", under: "<" } as Record<string, string>)[o] ?? o;
      ledd.push({ felt: f.id, op: op as "<", v: Number(m[3].replace(/\s/g, "").replace("−", "-").replace(",", ".")) });
    }
    if (!ledd.length) return { feil: "Filteret mangler noe. Skriv for eksempel ROIC > 15 og P/E < 20." };
    filter.push(ledd);
  }
  return { filter };
}

// Sektorene heter engelske navn hos Yahoo
export const SEKTOR: Record<string, string> = {
  "Basic Materials": "Materialer", "Communication Services": "Kommunikasjon", "Consumer Cyclical": "Forbruk, syklisk", "Consumer Defensive": "Dagligvarer", Energy: "Energi", "Financial Services": "Finans",
  Healthcare: "Helse", Industrials: "Industri", "Real Estate": "Eiendom", Technology: "Teknologi", Utilities: "Kraft",
};
export const sektorNavn = (s: string | null) => (s ? SEKTOR[s] ?? s : "–");
const DAGLIG: Record<string, string> = { bank: "finans", forsikring: "finans", olje: "energi", laks: "dagligvarer", tech: "teknologi" };

export type Aksjerad = { tall: Record<string, number | null>; sektor: string | null; bransje: string | null };
/** true, false, eller null når et tall mangler */
export function passer(r: Aksjerad, f: Filter): boolean | null {
  let mangler = false;
  for (const g of f) {
    let ok: boolean | null = true;
    for (const l of g) {
      let x: boolean | null;
      if ("tekst" in l) {
        const sok = [l.v, DAGLIG[l.v]].filter(Boolean), t = l.tekst === "sektor" ? `${r.sektor ?? ""} ${sektorNavn(r.sektor)}` : `${r.bransje ?? ""}`;
        x = sok.some((v) => t.toLowerCase().includes(v)) !== l.ikke;
      } else {
        const v = r.tall[l.felt];
        x = v === null || v === undefined ? null : l.op === "<" ? v < l.v : l.op === ">" ? v > l.v : l.op === "<=" ? v <= l.v : l.op === ">=" ? v >= l.v : Math.abs(v - l.v) < 0.05;
      }
      if (x === false) { ok = false; break; }
      if (x === null) ok = null;
    }
    if (ok) return true;
    if (ok === null) mangler = true;
  }
  return mangler ? null : false;
}
export const brukteFelt = (f: Filter) => [...new Set(f.flat().filter((l): l is Extract<Ledd, { felt: string }> => "felt" in l).map((l) => l.felt))];
export const FILTEREKSEMPLER = ["ROIC > 15 og P/E < 20", "utbytte > 5 og netto gjeld/EBITDA < 2", "sektor = energi og P/E < 10", "EPS-vekst > 7 og EBIT-margin > 15", "markedsverdi > 50"];
