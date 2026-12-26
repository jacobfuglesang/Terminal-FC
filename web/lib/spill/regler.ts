// Reglene i aksjespillet samlet på ett sted. Alt annet i spillet leser herfra, også regelsiden.

export const START_KONTANTER = 1_000_000;
export const MAKS_VEKT = 10; // % av kontoen i én aksje når du kjøper. Compounding Quality starter med 3–6 %, og lar vinnere vokse forbi 10 % av seg selv
export const KURTASJE_PCT = 0.049; // Nordnet Normal
export const KURTASJE_MIN = 79;
export const LIKVIDITET_PCT = 5; // en ordre kan være høyst så mye av normal dagsomsetning
export const LIKVIDITET_GULV = 25_000; // kr, så små ordre alltid går
export const RENTE_FRADRAG = 1; // kontanter gir styringsrenten minus ett prosentpoeng
export const SESONG_DAGER = 91;
export const VURDER_FRIST = 7; // dager du har på å svare på en vurdering
export const KURSFALL_PCT = 15;
export const FASIT_DAGER = [30, 91, 365] as const;
export const ANSLAG_DAGER = [91, 365] as const;
export const LIMIT_DAGER = 30;
export const GOD_BESLUTNING = 6; // kjøpskort med minst så mange poeng regnes som en god beslutning
export const PROVEFORSOK = 12; // sluttprøven i opplæringen: nok forsøk til at du kan rette hullene og lære av dem
export const KORTFORSOK = 3; // så mange ganger kan ett kort sendes til AI-sensoren

/** Halve spreaden i prosent, etter hvor mye aksjen omsettes for per dag. */
export function spreadPct(turnover: number | null | undefined): number {
  if (!turnover) return 0.4;
  if (turnover >= 100e6) return 0.1;
  if (turnover >= 20e6) return 0.2;
  if (turnover >= 5e6) return 0.4;
  return 0.8;
}

export const kurtasje = (belop: number) => Math.max(KURTASJE_MIN, (belop * KURTASJE_PCT) / 100);

/** Høyeste ordre i kroner ut fra hvor mye aksjen omsettes for. null = ukjent omsetning, ingen grense. */
export const maksOrdre = (turnover: number | null | undefined) => (turnover ? Math.max(LIKVIDITET_GULV, (turnover * LIKVIDITET_PCT) / 100) : null);

export type SesongRegler = { maksKjopPerMnd: number; minMargin: number; maksVekt: number; strategi: string };
export const STANDARD_REGLER: SesongRegler = { maksKjopPerMnd: 4, minMargin: 10, maksVekt: 6, strategi: "" };

export const SALGSGRUNNER = [
  { id: "tese", navn: "Tesen er brutt" },
  { id: "verdi", navn: "Kursen krever urimelig høy vekst" },
  { id: "bedre", navn: "Jeg har et bedre alternativ" },
  { id: "vekt", navn: "Posisjonen er blitt for stor" },
  { id: "annet", navn: "Annet" },
] as const;
