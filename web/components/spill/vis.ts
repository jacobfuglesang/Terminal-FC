// Tallformat for spillet (brukes både på serveren og i nettleseren)
export const nf = (v: number | null | undefined, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : new Intl.NumberFormat("nb-NO", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v).replace("-", "−"));
export const kr = (v: number | null | undefined, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : `${nf(v, d)} kr`);
export const kurs = (v: number | null | undefined) => (v === null || v === undefined ? "–" : nf(v, Math.abs(v) >= 1000 ? 0 : Math.abs(v) < 1 ? 3 : 2));
export const prosent = (v: number | null | undefined, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : `${nf(v, d)}\u00a0%`);
export const endring = (v: number | null | undefined, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : `${v > 0 ? "+" : ""}${nf(v, d)} %`);
export const pp = (v: number | null | undefined, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : `${v > 0 ? "+" : ""}${nf(v, d)}`);
const D = (o: Intl.DateTimeFormatOptions, t: string) => new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", ...o }).format(new Date(t.length === 10 ? `${t}T12:00:00Z` : t));
export const dato = (t: string | null | undefined, ar = false) => (t ? D({ day: "numeric", month: "short", ...(ar ? { year: "numeric" } : {}) }, t) : "–");
export const datoTid = (t: string | null | undefined) => (t ? D({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }, t) : "–");
export const sektorNavn = (s: string | null | undefined) => ({ "Financial Services": "Finans", Energy: "Energi", "Consumer Defensive": "Mat og dagligvarer", "Consumer Cyclical": "Forbruksvarer", Industrials: "Industri", "Basic Materials": "Råvarer", Technology: "Teknologi", "Communication Services": "Kommunikasjon", Healthcare: "Helse", "Real Estate": "Eiendom", Utilities: "Kraft" }[s ?? ""] ?? s ?? "Ukjent sektor");
const BR: Record<string, string> = {
  "Oil & Gas Integrated": "Olje og gass", "Oil & Gas E&P": "Oljeproduksjon", "Oil & Gas Equipment & Services": "Oljeservice", "Oil & Gas Midstream": "Gass- og oljefrakt", "Oil & Gas Drilling": "Oljeboring", "Marine Shipping": "Shipping", "Farm Products": "Sjømat og landbruk",
  "Banks - Regional": "Bank", "Banks - Diversified": "Bank", "Insurance - Property & Casualty": "Forsikring", "Insurance - Diversified": "Forsikring", "Insurance - Life": "Livsforsikring", "Asset Management": "Kapitalforvaltning", "Capital Markets": "Verdipapirer", "Aerospace & Defense": "Forsvar og romfart",
  Aluminum: "Aluminium", "Agricultural Inputs": "Gjødsel", "Specialty Chemicals": "Kjemi", "Packaged Foods": "Matvarer", "Telecom Services": "Telekom", Semiconductors: "Halvledere", "Software - Application": "Programvare", "Software - Infrastructure": "Programvare", Airlines: "Flyselskap", "Engineering & Construction": "Entreprenør",
  "Specialty Industrial Machinery": "Maskinindustri", "Utilities - Renewable": "Fornybar energi", "Real Estate Services": "Eiendom", "Internet Content & Information": "Nettjenester", "Pollution & Treatment Controls": "Miljøteknologi", "Information Technology Services": "IT-tjenester", "Electronic Components": "Elektronikk", "Specialty Retail": "Butikkjeder", "Discount Stores": "Lavpriskjeder", Conglomerates: "Konglomerat", "Electrical Equipment & Parts": "Elektrisk utstyr", "Real Estate - Diversified": "Eiendom", "Real Estate - Development": "Eiendomsutvikling", "Integrated Freight & Logistics": "Logistikk",
};
export const bransjeNavn = (s: string | null | undefined) => BR[s ?? ""] ?? s ?? "";
export const FARGE = { meg: "#3987e5", indeks: "#d95926" };
