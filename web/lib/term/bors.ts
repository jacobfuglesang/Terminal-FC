// Åpningstider og helligdager på børsene. Ren logikk, så den kan testes for seg.
// Helligdagene er sjekket mot børsenes egne kalendere 2. januar 2027, og gjelder bare 2027. For de asiatiske børsene er bare de vanlige åpningstidene lagt inn.

export type Bors = {
  id: string; navn: string; land: string; sone: string;
  /** Vanlige handelstider i lokal tid, én eller flere økter */
  okter: [string, string][];
  /** Stengt hele dagen (MM-DD) */
  fri?: string[];
  /** Halv dag: MM-DD til stengetid */
  halv?: Record<string, string>;
  /** Indeksene som hører til */
  indekser: string[];
  url?: string;
};
export const AAR = 2027;
export const BORSER: Bors[] = [
  { id: "OSE", navn: "Oslo Børs", land: "Norge", sone: "Europe/Oslo", okter: [["09:00", "16:20"]], indekser: ["OSEBX.OL"], url: "https://www.euronext.com/en/trade/trading-hours-holidays",
    fri: ["01-01", "03-25", "03-26", "03-29", "05-06", "05-17", "12-24", "12-31"], halv: { "03-24": "13:10" } },
  { id: "STO", navn: "Stockholm", land: "Sverige", sone: "Europe/Stockholm", okter: [["09:00", "17:30"]], indekser: ["^OMX"], fri: ["01-01", "01-06", "03-26", "03-29", "05-06", "06-25", "12-24", "12-31"],
    halv: { "01-05": "13:00", "03-25": "13:00", "04-30": "13:00", "05-05": "13:00", "11-05": "13:00" } },
  { id: "CPH", navn: "København", land: "Danmark", sone: "Europe/Copenhagen", okter: [["09:00", "17:00"]], indekser: ["^OMXC25"], fri: ["01-01", "03-25", "03-26", "03-29", "05-06", "05-07", "05-17", "12-24", "12-31"] },
  { id: "LSE", navn: "London", land: "Storbritannia", sone: "Europe/London", okter: [["08:00", "16:30"]], indekser: ["^FTSE"], fri: ["01-01", "03-26", "03-29", "05-03", "05-31", "08-30", "12-27", "12-28"], halv: { "12-24": "12:30", "12-31": "12:30" } },
  { id: "XET", navn: "Frankfurt (Xetra)", land: "Tyskland", sone: "Europe/Berlin", okter: [["09:00", "17:30"]], indekser: ["^GDAXI", "^STOXX50E"], fri: ["01-01", "03-26", "03-29", "12-24", "12-31"] },
  { id: "PAR", navn: "Paris", land: "Frankrike", sone: "Europe/Paris", okter: [["09:00", "17:30"]], indekser: ["^FCHI"], fri: ["01-01", "03-26", "03-29"], halv: { "12-24": "14:05", "12-31": "14:05" } },
  { id: "NYSE", navn: "New York (NYSE og Nasdaq)", land: "USA", sone: "America/New_York", okter: [["09:30", "16:00"]], indekser: ["^GSPC", "^NDX", "^DJI", "^RUT", "^VIX"], url: "https://www.nyse.com/markets/hours-calendars",
    fri: ["01-01", "01-18", "02-15", "03-26", "05-31", "06-18", "07-05", "09-06", "11-25", "12-24"], halv: { "11-26": "13:00" } },
  { id: "TYO", navn: "Tokyo", land: "Japan", sone: "Asia/Tokyo", okter: [["09:00", "11:30"], ["12:30", "15:30"]], indekser: ["^N225"] },
  { id: "HKG", navn: "Hongkong", land: "Hongkong", sone: "Asia/Hong_Kong", okter: [["09:30", "12:00"], ["13:00", "16:00"]], indekser: ["^HSI"] },
  { id: "SHA", navn: "Shanghai", land: "Kina", sone: "Asia/Shanghai", okter: [["09:30", "11:30"], ["13:00", "15:00"]], indekser: ["000001.SS"] },
  { id: "SEO", navn: "Seoul", land: "Sør-Korea", sone: "Asia/Seoul", okter: [["09:00", "15:30"]], indekser: ["^KS11"] },
  { id: "BOM", navn: "Mumbai", land: "India", sone: "Asia/Kolkata", okter: [["09:15", "15:30"]], indekser: ["^NSEI"] },
  { id: "SYD", navn: "Sydney", land: "Australia", sone: "Australia/Sydney", okter: [["10:00", "16:00"]], indekser: ["^AXJO"] },
];

const delt = new Map<string, Intl.DateTimeFormat>();
function lokal(d: Date, sone: string): { dag: string; kl: string; uke: number } {
  let f = delt.get(sone);
  if (!f) delt.set(sone, (f = new Intl.DateTimeFormat("sv-SE", { timeZone: sone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })));
  const [dag, kl] = f.format(d).split(" ");
  return { dag, kl, uke: new Date(`${dag}T12:00:00Z`).getUTCDay() };
}
/** Tidspunktet (UTC) for et lokalt klokkeslett */
export function tidspunkt(dag: string, kl: string, sone: string): Date {
  let t = Date.parse(`${dag}T${kl}:00Z`);
  for (let i = 0; i < 2; i++) { const l = lokal(new Date(t), sone); t += Date.parse(`${dag}T${kl}:00Z`) - Date.parse(`${l.dag}T${l.kl}:00Z`); }
  return new Date(t);
}
/** Øktene en bestemt dag. Tom liste når børsen er stengt. */
export function okter(b: Bors, dag: string): { okter: [string, string][]; hvorfor: "helg" | "helligdag" | null; halv: boolean } {
  const uke = new Date(`${dag}T12:00:00Z`).getUTCDay(), md = dag.slice(5), iAar = dag.startsWith(String(AAR));
  if (uke === 0 || uke === 6) return { okter: [], hvorfor: "helg", halv: false };
  if (iAar && b.fri?.includes(md)) return { okter: [], hvorfor: "helligdag", halv: false };
  const h = iAar ? b.halv?.[md] : undefined;
  return h ? { okter: b.okter.filter((o) => o[0] < h).map((o) => [o[0], o[1] < h ? o[1] : h] as [string, string]), hvorfor: null, halv: true } : { okter: b.okter, hvorfor: null, halv: false };
}
export type Status = { apen: boolean; tekst: string; neste: Date | null; stenger: Date | null };
const pluss = (dag: string, n: number) => new Date(Date.parse(`${dag}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export function status(b: Bors, naa = new Date()): Status {
  const l = lokal(naa, b.sone), i = okter(b, l.dag);
  for (const [fra, til] of i.okter) if (l.kl >= fra && l.kl < til) return { apen: true, tekst: i.halv ? "åpen, halv dag" : "åpen", neste: null, stenger: tidspunkt(l.dag, til, b.sone) };
  const senere = i.okter.find((o) => o[0] > l.kl);
  if (senere) return { apen: false, tekst: i.okter[0] === senere ? "åpner i dag" : "pause", neste: tidspunkt(l.dag, senere[0], b.sone), stenger: null };
  for (let n = 1; n < 12; n++) {
    const d = pluss(l.dag, n), o = okter(b, d);
    if (o.okter.length) return { apen: false, tekst: i.hvorfor ? `stengt, ${i.hvorfor}` : "stengt", neste: tidspunkt(d, o.okter[0][0], b.sone), stenger: null };
  }
  return { apen: false, tekst: "stengt", neste: null, stenger: null };
}
/** Neste hele fridag (ikke helg) fra og med i dag */
export function nesteFri(b: Bors, naa = new Date()): string | null {
  const l = lokal(naa, b.sone);
  return (b.fri ?? []).map((x) => `${AAR}-${x}`).filter((d) => d >= l.dag && ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())).sort()[0] ?? null;
}
export const borsFor = (symbol: string) => BORSER.find((b) => b.indekser.includes(symbol)) ?? (symbol.endsWith(".OL") ? BORSER[0] : symbol.endsWith(".ST") ? BORSER[1] : symbol.endsWith(".CO") ? BORSER[2] : symbol.endsWith(".L") ? BORSER[3] : symbol.endsWith(".DE") ? BORSER[4] : symbol.endsWith(".PA") ? BORSER[5] : !/[.=^]/.test(symbol) ? BORSER[6] : null);
/** Er Oslo Børs åpen nå? */
export const osloStatus = (naa = new Date()) => status(BORSER[0], naa);
