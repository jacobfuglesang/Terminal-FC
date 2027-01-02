// Alle kommandoene i terminalen. Ren liste uten database, så den kan brukes både i nettleseren og på serveren.
import type { Bredde } from "./typer";

export type Gruppe = "Marked" | "Selskap" | "Makro" | "Shipping" | "Mine" | "KI og nyheter" | "Lær" | "Sider" | "System";
export type Kmd = {
  kode: string; navn: string; om: string; gruppe: Gruppe;
  /** Norske ord og andre navn som også virker */
  alias: string[];
  /** Trenger et selskap eller et instrument */
  sym?: "må" | "kan";
  /** Åpner en egen side i stedet for et panel */
  side?: string;
  /** Det som står etter kommandoen, er fri tekst (søk, filter, land) */
  tekst?: string;
  b?: Bredde;
  pakke?: "shipping";
  eks?: string;
};

export const KOMMANDOER: Kmd[] = [
  // Marked
  { kode: "WEI", navn: "Verdensindekser", om: "Børsindekser i verden, med åpen eller stengt børs", gruppe: "Marked", alias: ["INDEKS", "INDEKSER", "BØRSER", "VERDEN"], b: 6 },
  { kode: "MON", navn: "Watchlist", om: "Aksjene du følger og eier", gruppe: "Marked", alias: ["WATCHLIST", "WL", "FØLGER", "AKSJER"], b: 6 },
  { kode: "GP", navn: "Kursgraf", om: "Lys, volum, snitt, Bollinger, RSI og MACD", gruppe: "Marked", alias: ["GRAF", "KURSGRAF", "CHART", "KURS"], sym: "må", b: 8, eks: "EQNR GP" },
  { kode: "HP", navn: "Historiske kurser", om: "Kursene dag for dag", gruppe: "Marked", alias: ["HISTORIKK", "HISTORISK", "DAGSKURSER"], sym: "må", b: 6, eks: "DNB HP" },
  { kode: "MOST", navn: "Mest omsatt", om: "Mest omsatt, dagens vinnere og tapere på Oslo Børs", gruppe: "Marked", alias: ["VINNERE", "TAPERE", "OMSATT", "MOVERS"], b: 6 },
  { kode: "IMAP", navn: "Varmekart", om: "Oslo Børs, aksjene dine eller rederiene", gruppe: "Marked", alias: ["VARMEKART", "HEATMAP"], b: 4 },
  { kode: "FXC", navn: "Valuta", om: "Valutakurser og omregner", gruppe: "Marked", alias: ["VALUTA", "FX", "DOLLAR", "EURO", "KRONE", "KRONEKURS", "OMREGNER"], b: 6 },
  { kode: "CMDTY", navn: "Råvarer", om: "Olje, gass, metaller og korn", gruppe: "Marked", alias: ["RÅVARER", "RÅVARE", "OLJE", "GASS", "METALLER", "OLJEPRIS"], b: 6 },
  { kode: "EQS", navn: "Aksjesøk", om: "Finn Oslo-aksjer med et filter på nøkkeltall", gruppe: "Marked", alias: ["SCREENER", "FILTER", "AKSJESØK"], tekst: "filter", b: 12, eks: "EQS ROIC > 15 og P/E < 20" },
  { kode: "COMP", navn: "Sammenlign", om: "Flere aksjer i én graf, med svingninger, største fall, beta og samvariasjon", gruppe: "Marked", alias: ["SAMMENLIGN", "SAMMENLIGNING"], sym: "kan", b: 8, eks: "COMP EQNR DNB TEL" },
  { kode: "HOURS", navn: "Åpningstider", om: "Hvilke børser er åpne, og når har de fri", gruppe: "Marked", alias: ["ÅPNINGSTIDER", "HELLIGDAGER", "STENGT", "ÅPENT"], b: 6 },
  // Selskap
  { kode: "DES", navn: "Om selskapet", om: "Kurs, hva selskapet gjør og de viktigste tallene", gruppe: "Selskap", alias: ["SELSKAP", "OM", "PROFIL"], sym: "må", b: 4, eks: "MOWI DES" },
  { kode: "FA", navn: "Nøkkeltall", om: "Alle nøkkeltallene, mot sektoren og tidligere år", gruppe: "Selskap", alias: ["NØKKELTALL", "TALL", "REGNSKAP"], sym: "må", b: 6, eks: "TEL FA" },
  { kode: "RAPP", navn: "Kvartalsrapporter", om: "Rapportene, ventet og faktisk resultat, og hva kursen gjorde", gruppe: "Selskap", alias: ["RAPPORT", "RAPPORTER", "KVARTAL", "KVARTALSRAPPORT"], sym: "kan", b: 6, eks: "NHY RAPP" },
  { kode: "CF", navn: "Børsmeldinger", om: "Meldinger fra Oslo Børs Newsweb", gruppe: "Selskap", alias: ["MELDINGER", "BØRSMELDING", "BØRSMELDINGER", "NEWSWEB"], sym: "kan", b: 6 },
  { kode: "INNS", navn: "Innsidehandel", om: "Hvem har kjøpt og solgt, antall og kurs", gruppe: "Selskap", alias: ["INNSIDE", "INNSIDEHANDEL", "INNSIDERE", "INSIDER"], sym: "kan", b: 6, eks: "ORK INNS" },
  { kode: "SI", navn: "Short", om: "Hvor mye som er lånt og solgt for å tjene på fall", gruppe: "Selskap", alias: ["SHORT", "SHORTANDEL"], sym: "kan", b: 6 },
  { kode: "CN", navn: "Selskapsnyheter", om: "Nyheter om ett selskap", gruppe: "Selskap", alias: ["SELSKAPSNYTT"], sym: "må", b: 6 },
  // Makro
  { kode: "YCRV", navn: "Rentekurver", om: "Statsrenter i Norge, USA og euroområdet", gruppe: "Makro", alias: ["RENTE", "RENTER", "RENTEKURVE", "RENTEKURVER", "STATSRENTE"], b: 6 },
  { kode: "BTMM", navn: "Styringsrenter", om: "Styringsrenten i Norge og nesten 40 andre land og områder", gruppe: "Makro", alias: ["STYRINGSRENTE", "STYRINGSRENTER", "SENTRALBANK", "RENTER I VERDEN"], b: 6 },
  { kode: "WIRP", navn: "Odds for renten i USA", om: "Hva markedet tror om de neste rentemøtene", gruppe: "Makro", alias: ["RENTEODDS", "FED", "ODDS"], b: 6 },
  { kode: "ECST", navn: "Land", om: "Vekst, inflasjon, ledighet og gjeld i et land", gruppe: "Makro", alias: ["LAND", "BNP", "INFLASJON", "LEDIGHET", "ØKONOMI"], tekst: "land", b: 6, eks: "ECST Norge" },
  { kode: "ECO", navn: "Kalender", om: "Rentemøter, inflasjon, jobbtall, rapporter og utbytte", gruppe: "Makro", alias: ["KALENDER", "KAL", "RENTEMØTE", "JOBBTALL", "UTBYTTE"], b: 6 },
  // Shipping
  { kode: "FRAKT", navn: "Fraktrater", om: "Tank, tørrbulk og container", gruppe: "Shipping", alias: ["FRAKTRATER", "BDI", "RATER"], b: 6, pakke: "shipping" },
  { kode: "TRAF", navn: "Skipstrafikk", om: "Skip gjennom de viktigste sundene", gruppe: "Shipping", alias: ["TRAFIKK", "SKIPSTRAFIKK", "HORMUZ", "SUEZ", "PANAMA"], b: 6, pakke: "shipping" },
  { kode: "BUNK", navn: "Bunkers", om: "Drivstoffpriser i store havner", gruppe: "Shipping", alias: ["BUNKERS", "DRIVSTOFF"], b: 6, pakke: "shipping" },
  { kode: "RED", navn: "Rederiene", om: "Kurs, utbytte og short for rederiene", gruppe: "Shipping", alias: ["REDERIER", "REDERIENE", "REDERI"], b: 12, pakke: "shipping" },
  // Mine
  { kode: "PORT", navn: "Portefølje", om: "Fordeling og avkastning i prosent", gruppe: "Mine", alias: ["PORTEFØLJE", "PF"], b: 6 },
  { kode: "ALRT", navn: "Varsler", om: "Lag egne varsler på kurs og prosent", gruppe: "Mine", alias: ["VARSEL", "VARSLER", "ALARM"], sym: "kan", b: 6, eks: "ALRT EQNR" },
  // KI og nyheter
  { kode: "N", navn: "Nyheter", om: "Det viktigste fra verden, finans og shipping", gruppe: "KI og nyheter", alias: ["NYHETER", "NYTT", "NEWS", "TOP"], tekst: "søk", b: 6, eks: "N olje" },
  { kode: "KI", navn: "Spør KI", om: "Still analytikeren et spørsmål", gruppe: "KI og nyheter", alias: ["SPØR", "ASK", "AI", "ANALYTIKER"], tekst: "spørsmål", b: 6, eks: "KI Hva er forskjellen på P/E og EV/EBITDA?" },
  { kode: "BRIEF", navn: "Morgenrapport", om: "Dagens rapport skrevet av KI", gruppe: "KI og nyheter", alias: ["MORGENRAPPORT", "MORGEN", "RAPPORT I DAG"], b: 6 },
  { kode: "KUNN", navn: "Kunnskapsbank", om: "Søk i det KI-en har lest", gruppe: "KI og nyheter", alias: ["KUNNSKAP", "KUNNSKAPSBANK", "WIKI"], tekst: "søk", b: 6, eks: "KUNN fri kontantstrøm" },
  // Lær
  { kode: "KURSET", navn: "Aksjekurset", om: "Hvor langt du er kommet, og neste kapittel", gruppe: "Lær", alias: ["AKSJEKURS", "AKSJEKURSET", "LÆR", "KAPITTEL"], b: 6 },
  { kode: "SPILL", navn: "Aksjespillet", om: "Åpne papirkontoen", gruppe: "Lær", alias: ["AKSJESPILL", "AKSJESPILLET", "PAPIRKONTO"], side: "/spill" },
  // System
  { kode: "HJELP", navn: "Hjelp", om: "Alle kommandoer og hurtigtaster", gruppe: "System", alias: ["HELP", "KOMMANDOER", "?"], b: 12 },
  { kode: "SRC", navn: "Datakilder", om: "Hvor tallene kommer fra, og om hentingen virker", gruppe: "System", alias: ["KILDER", "DATAKILDER", "STATUS"], b: 6 },
  { kode: "CSV", navn: "Last ned tall", om: "Laster ned tallene i det panelet du brukte sist", gruppe: "System", alias: ["EXCEL", "LASTNED", "EKSPORT"] },
  // Sidene fra før
  { kode: "KART", navn: "Trafikk og kart", om: "Kartet med skipene, sundene og havnene", gruppe: "Sider", alias: ["SKIPSKART", "AIS"], side: "/trafikk", pakke: "shipping" },
  { kode: "VÆR", navn: "Vær og sesong", om: "Stormer, Panamakanalen og sesongmønstre", gruppe: "Sider", alias: ["VAER", "STORM", "SESONG"], side: "/vaer", pakke: "shipping" },
  { kode: "BOOK", navn: "Bookinger og inntjening", om: "Hvor mye av neste kvartal som er booket", gruppe: "Sider", alias: ["BOOKING", "BOOKINGER"], side: "/bookinger", pakke: "shipping" },
  { kode: "MEGL", navn: "Meglerrapporter", om: "Ukentlige rapporter fra meglerhus", gruppe: "Sider", alias: ["MEGLER", "MEGLERRAPPORT", "MEGLERRAPPORTER"], side: "/meglerrapporter", pakke: "shipping" },
  { kode: "FUND", navn: "Fundament: shippingtrading", om: "Fast grunnlag om trading i shipping", gruppe: "Sider", alias: ["FUNDAMENT"], side: "/fundament", pakke: "shipping" },
  { kode: "SAMF", navn: "Samfunnssituasjon", om: "Ukens rapport om verden og økonomien", gruppe: "Sider", alias: ["SAMFUNN"], side: "/samfunn" },
  { kode: "NOTAT", navn: "Notater", om: "Notatene dine i mapper", gruppe: "Sider", alias: ["NOTATER", "NOTE"], side: "/notater" },
  { kode: "RISK", navn: "Porteføljesiden", om: "Handler, risiko, felles drivere og stresstest", gruppe: "Sider", alias: ["RISIKO", "STRESSTEST", "HANDLER"], side: "/portefolje" },
  { kode: "KMD", navn: "Kommandosenteret", om: "Startsiden med stemme", gruppe: "Sider", alias: ["KOMMANDO", "KOMMANDOSENTER", "STEMME"], side: "/kommando" },
  { kode: "LES", navn: "Les aksjekurset", om: "Nettkurset «Aksjeanalyse fra grunnen»", gruppe: "Sider", alias: ["NETTKURS"], side: "/kurs" },
  { kode: "GAMMEL", navn: "Gammel forside", om: "Oversikten slik den var før", gruppe: "Sider", alias: ["OVERSIKT"], side: "/oversikt" },
  { kode: "INNST", navn: "Innstillinger", om: "Utseende og sektorpakker", gruppe: "Sider", alias: ["INNSTILLINGER", "OPPSETT"], side: "/innstillinger" },
];

export const GRUPPER: Gruppe[] = ["Marked", "Selskap", "Makro", "Shipping", "Mine", "KI og nyheter", "Lær", "Sider", "System"];
const KART = new Map<string, Kmd>();
for (const k of KOMMANDOER) for (const x of [k.kode, ...k.alias]) if (!KART.has(x)) KART.set(x, k);
/** Finner kommandoen for en kode eller et norsk ord, uansett store og små bokstaver. */
export const finnKmd = (x: string): Kmd | null => KART.get(x.trim().toUpperCase()) ?? null;
/** De som åpner et panel */
export const erPanel = (k: Kmd) => !k.side && k.kode !== "CSV";
