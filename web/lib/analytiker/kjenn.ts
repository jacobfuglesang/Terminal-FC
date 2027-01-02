// Finner hvilke selskaper et spørsmål handler om. Ren logikk uten database, så den kan testes for seg.
export type Navn = { symbol: string; name: string };
export const MAKS_SELSKAPER = 3;

const HALE = /(\s+(asa|as|a\/s|plc|ltd\.?|limited|se|inc\.?|corp\.?|corporation|ab|s\.a\.|n\.v\.|holdings?|group|gruppen|company))+\.?$/i;
export const kortNavn = (n: string) => n.replace(/[,]/g, "").replace(/^the\s+/i, "").replace(HALE, "").trim();

// Navn folk bruker i stedet for det fulle selskapsnavnet
const KALLENAVN: Record<string, string[]> = {
  NHY: ["hydro"], KOG: ["kongsberg"], DNB: ["dnb"], VAR: ["vår energi"], SUBC: ["subsea"], STB: ["storebrand"], GJF: ["gjensidige"], YAR: ["yara"],
};
// Ord som alene ikke sier hvilket selskap det er
const VANLIGE = new Set(["sparebank", "sparebanken", "norsk", "norske", "norwegian", "nordic", "bank", "energy", "arctic", "ocean", "kongsberg", "aker", "link", "self", "next", "vekst", "norge", "the", "public", "north", "south", "east", "west"]);
const IKKE_TICKER = new Set(["ROE", "ROA", "ROIC", "ROIIC", "EPS", "EBIT", "FCF", "PEG", "DCF", "ASA", "USA", "EUR", "NOK", "USD", "BNP", "CEO", "CFO", "OSE", "OSEBX", "SBC", "TTM", "ESG"]);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Hele ord, og genitiv teller med: «Telenors», «Yara's»
const ordRe = (s: string, flagg: string) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(s)}(?=(?:['’]?s)?(?![\\p{L}\\p{N}]))`, flagg);

export function finnSelskaper(sporsmal: string, alle: Navn[], maks = MAKS_SELSKAPER): string[] {
  const forste = new Map<string, number>();
  const korte = alle.map((a) => ({ ...a, kort: kortNavn(a.name).toLowerCase(), t: a.symbol.replace(/\.OL$/, "") }));
  for (const a of korte) { const o = a.kort.split(/\s+/)[0]; forste.set(o, (forste.get(o) ?? 0) + 1); }

  type Form = { symbol: string; re: RegExp; len: number };
  const former: Form[] = [];
  for (const a of korte) {
    const navn = new Set<string>([a.kort, ...(KALLENAVN[a.t] ?? [])]);
    const o = a.kort.split(/\s+/)[0];
    if (o.length >= 4 && forste.get(o) === 1 && !VANLIGE.has(o)) navn.add(o);
    for (const n of navn) if (n.length >= 3) former.push({ symbol: a.symbol, re: ordRe(n, "giu"), len: n.length });
    // Ticker bare når den er skrevet med store bokstaver, ellers ville vanlige ord slått ut
    if (a.t.length >= 3 && !IKKE_TICKER.has(a.t)) former.push({ symbol: a.symbol, re: ordRe(a.t, "gu"), len: a.t.length });
  }
  // Lengste navn først, og det som er brukt, strykes, så «Aker BP» ikke også blir til «Aker»
  former.sort((x, y) => y.len - x.len);
  let rest = sporsmal;
  const funn = new Map<string, number>();
  for (const f of former) {
    rest = rest.replace(f.re, (m: string, ...args: unknown[]) => {
      const pos = args[args.length - 2] as number;
      funn.set(f.symbol, Math.min(pos, funn.get(f.symbol) ?? Infinity));
      return "\u0000".repeat(m.length);
    });
  }
  return [...funn].sort((a, b) => a[1] - b[1]).slice(0, maks).map(([s]) => s);
}
