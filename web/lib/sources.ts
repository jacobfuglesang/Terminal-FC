// Katalog over datakildene. Nøkkelen er navnet innsamlingen bruker i source_status (se collectors/run.py, JOBS).
// Kvalitet: A = offisiell kilde, B = kjent medie eller dataleverandør, C = annenhånd, "–" = KI eller intern jobb.

export type Freq = "kvarter" | "time" | "daglig" | "morgen" | "ukentlig" | "intern";

export type SourceInfo = {
  label: string; // navnet i source_status
  name: string; // vist navn
  group: string;
  what: string;
  quality: "A" | "B" | "C" | "–";
  freq: Freq;
  used: string;
  weak?: string;
  pack?: "shipping"; // hoppes over når sektorpakken er av
};

export const GROUPS = ["Kurser og nøkkeltall", "Selskap", "Nyheter", "KI", "Shipping", "Intern"] as const;

export const FREQ_TEXT: Record<Freq, string> = {
  kvarter: "Hvert 15. min i børstiden",
  time: "Hver time i børstiden",
  daglig: "Daglig",
  morgen: "Hver morgen",
  ukentlig: "Ukentlig",
  intern: "Ved behov",
};

export const SOURCES: SourceInfo[] = [
  { label: "Yahoo Finance (kurser og fraktfutures)", name: "Yahoo Finance", group: "Kurser og nøkkeltall", what: "Kurser, indekser, råvarer og valuta", quality: "B", freq: "kvarter", used: "Oversikt · Selskap · Portefølje", weak: "Uoffisiell · forsinket" },
  { label: "Yahoo Finance (konsensus, utbytte og nøkkeltall)", name: "Yahoo Finance", group: "Kurser og nøkkeltall", what: "Konsensus, kursmål, anbefalinger, innsidehandel og rapportdatoer", quality: "B", freq: "daglig", used: "Selskap · Kalender", weak: "Uoffisiell" },
  { label: "Verdensindekser, valuta og råvarer (Yahoo Finance)", name: "Yahoo Finance – verden", group: "Kurser og nøkkeltall", what: "Børsindekser, valutakurser og råvarer med historikk", quality: "B", freq: "kvarter", used: "WEI · FXC · CMDTY · GP", weak: "Uoffisiell · forsinket" },
  { label: "Renter, land, kalender og odds", name: "Renter og land", group: "Kurser og nøkkeltall", what: "Norges Bank, US Treasury, ESB, BIS, IMF, SSB, BLS og renteodds", quality: "A", freq: "time", used: "YCRV · BTMM · ECST · ECO · WIRP", weak: "Odds er ikke offisielle" },
  { label: "Innsidehandel (lest fra Newsweb)", name: "Innsidehandel", group: "Selskap", what: "Hvem, kjøp eller salg, antall og kurs, lest ut av børsmeldingene", quality: "A", freq: "kvarter", used: "INNS · Varsler", weak: "Leses med regler · kan ha hull" },
  { label: "Aksjespillet (kurser, historikk og børsmeldinger)", name: "Aksjespillet – kurser", group: "Kurser og nøkkeltall", what: "Oslo-aksjer, utbytte, splitt og styringsrente fra Yahoo, Newsweb og Norges Bank", quality: "B", freq: "kvarter", used: "Aksjespillet", weak: "Uoffisiell · forsinket" },
  { label: "Aksjespillet (regnskap og nøkkeltall)", name: "Aksjespillet – regnskap", group: "Kurser og nøkkeltall", what: "Års- og kvartalsregnskap for Oslo-aksjene", quality: "B", freq: "daglig", used: "Aksjespillet", weak: "Uoffisiell · kan ha hull" },
  { label: "Oslo Børs Newsweb (børsmeldinger)", name: "Oslo Børs Newsweb", group: "Selskap", what: "Børsmeldinger og innsidehandel", quality: "A", freq: "kvarter", used: "Selskap · Varsler · Kalender" },
  { label: "Finanstilsynet (short)", name: "Finanstilsynet", group: "Selskap", what: "Shortposisjoner", quality: "A", freq: "daglig", used: "Selskap · Oversikt" },
  { label: "Verdens- og finansnyheter", name: "Verden og finans", group: "Nyheter", what: "Google News, BBC, CNBC, Federal Reserve og ECB", quality: "B", freq: "time", used: "Nyheter", weak: "Google News gir bare lenker" },
  { label: "Nyheter (RSS)", name: "Shippingnyheter", group: "Nyheter", what: "Splash247, gCaptain, Maritime Executive, TradeWinds, DN, E24 m.fl.", quality: "B", freq: "kvarter", used: "Nyheter · Oversikt" , pack: "shipping" },
  { label: "Fraktrater (Drewry, SCFI, BDI, EIA)", name: "Fraktrater og oljelagre", group: "Shipping", what: "Drewry, SCFI, Baltic Dry og EIA", quality: "B", freq: "daglig", used: "Frakt · Råvarer", weak: "Baltic Dry er annenhånd" , pack: "shipping" },
  { label: "Bunkerpriser (BunkerEx via Hellenic Shipping News)", name: "Bunkerpriser", group: "Shipping", what: "Drivstoffpriser i store havner", quality: "C", freq: "daglig", used: "Bunkers", weak: "Annenhånd" , pack: "shipping" },
  { label: "IMF PortWatch (sund)", name: "IMF PortWatch – sund", group: "Shipping", what: "Skip gjennom viktige sund", quality: "A", freq: "daglig", used: "Trafikk · Oversikt", weak: "Noen dagers forsinkelse" , pack: "shipping" },
  { label: "IMF PortWatch (havner)", name: "IMF PortWatch – havner", group: "Shipping", what: "Aktivitet i store havner", quality: "A", freq: "daglig", used: "Trafikk" , pack: "shipping" },
  { label: "aisstream.io (skip i nøkkelområder)", name: "aisstream.io", group: "Shipping", what: "Skipsposisjoner i nøkkelområder", quality: "B", freq: "time", used: "Trafikk · Kart" , pack: "shipping" },
  { label: "Vær (GDACS stormer, Panamakanalen)", name: "GDACS og Panamakanalen", group: "Shipping", what: "Stormer og vannstand i kanalen", quality: "A", freq: "time", used: "Vær" , pack: "shipping" },
  { label: "KI-selskapssider (watchlist og portefølje)", name: "KI-selskapssider", group: "KI", what: "Sider for aksjene dine, med nyhetsoverskrifter fra Google News", quality: "–", freq: "kvarter", used: "Aksjesider · Watchlist · Oversikt", weak: "Kan ta feil" },
  { label: "KI-porteføljeoppsummering", name: "Porteføljeoppsummering", group: "KI", what: "Hva som skjer med porteføljen, risiko og felles drivere", quality: "–", freq: "kvarter", used: "Portefølje · Oversikt", weak: "Kan ta feil" },
  { label: "KI-analytiker (morgenrapport)", name: "Morgenrapport", group: "KI", what: "KI skriver dagens rapport ut fra dataene", quality: "–", freq: "morgen", used: "Morgenrapport · Oversikt", weak: "Kan ta feil" },
  { label: "KI-rapportleser (kvartalsrapporter)", name: "Rapportleser", group: "KI", what: "KI leser kvartalsrapporter", quality: "–", freq: "kvarter", used: "Kvartalsrapporter · Bookinger", weak: "Kan ta feil" , pack: "shipping" },
  { label: "KI-meglerrapporter (ukentlige)", name: "Meglerrapporter", group: "KI", what: "KI leser ukentlige meglerrapporter", quality: "–", freq: "time", used: "Meglerrapporter", weak: "Kan ta feil" , pack: "shipping" },
  { label: "Varsler", name: "Varsler", group: "Intern", what: "Lager varsler fra dataene over", quality: "–", freq: "kvarter", used: "Varsler · Oversikt" },
  { label: "Lagring (databasestørrelse)", name: "Lagring", group: "Intern", what: "Måler hvor full databasen er", quality: "–", freq: "daglig", used: "Datakilder" },
  { label: "Kunnskapsbank (lokal KI)", name: "Kunnskapsbank", group: "Intern", what: "Lørdagslesing av fagstoff", quality: "–", freq: "ukentlig", used: "Kunnskapsbank" },
  { label: "Eksport av datagrunnlag til Claude", name: "Eksport", group: "Intern", what: "Datagrunnlag til lørdagsresearch", quality: "–", freq: "ukentlig", used: "Kunnskapsbank" },
];

export const WEAKNESSES = [
  { title: "Yahoo Finance er uoffisielt", text: "Pakken yfinance kan slutte å virke uten varsel. Kurser fra Oslo Børs kan være forsinket.", level: "Høy" },
  { title: "Baltic Dry og bunkers er annenhånd", text: "De offisielle tallene koster penger. Terminalen leser dem fra Hellenic Shipping News.", level: "Middels" },
  { title: "Google News gir bare lenker", text: "Det er kilden bak lenken som teller. A/B/C-merket gjelder den.", level: "Lav" },
  { title: "KI kan ta feil", text: "KI-tekstene er sammendrag av dataene over, med dato og kilder. Sjekk tallene før du handler.", level: "Middels" },
] as const;

function osloParts(d: Date) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", weekday: "short", hour: "2-digit", hour12: false }).formatToParts(d);
  return { wd: f.find((p) => p.type === "weekday")?.value ?? "", h: Number(f.find((p) => p.type === "hour")?.value ?? 0) };
}

// Når regnes en kilde som forsinket? Innsamlingen kjører bare i børstiden på hverdager, så nattetid og helg teller ikke.
export function isLate(freq: Freq, lastRun: string | null, now = new Date()): boolean {
  if (!lastRun) return true;
  const ageH = (now.getTime() - new Date(lastRun).getTime()) / 3.6e6;
  const { wd, h } = osloParts(now);
  const weekday = !["Sat", "Sun"].includes(wd);
  const market = weekday && h >= 9 && h <= 17;
  switch (freq) {
    case "kvarter": return market ? ageH > 1.5 : ageH > 72;
    case "time": return market ? ageH > 3 : ageH > 72;
    case "daglig": case "morgen": return wd === "Mon" || !weekday ? ageH > 80 : ageH > 30;
    case "ukentlig": return ageH > 24 * 9;
    default: return false;
  }
}
