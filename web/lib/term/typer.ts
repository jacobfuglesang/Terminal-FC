// Felles typer for panelene. Svaret fra /api/term/[panel] er en vanlig tabell, så sortering, CSV og «Spør KI» virker likt i alle paneler.

/** tekst, kurs (desimaler fra raden), pst (endring i prosent), tall, dato, tid, graf (liten linje av tall) */
export type Format = "tekst" | "kurs" | "pst" | "tall" | "pros" | "dato" | "tid" | "graf";
export type Kol = {
  k: string; navn: string; f?: Format; d?: number;
  /** Farge etter fortegn. Brukes bare på kursendringer, aldri på nøkkeltall. */
  farge?: boolean;
  /** Skjules på mobil */
  bred?: boolean;
  /** Lang tekst som får brekke over flere linjer */
  lang?: boolean;
  /** Høyrestilt selv om cellen er tekst */
  h?: boolean;
};
export type Celle = string | number | null | number[];
/** _k = kommando når raden trykkes, _h = lenke (intern eller ekstern), _d = desimaler i kursen, _v = uthevet rad, _t = liten tekst under første kolonne */
export type Rad = { _k?: string; _h?: string; _d?: number; _v?: boolean } & Record<string, Celle | boolean | undefined>;
export type Valg = { id: string; navn: string };
export type Svar = {
  tittel: string;
  kol: Kol[];
  rader: Rad[];
  kilde: string;
  kildeUrl?: string;
  /** Når tallene sist ble hentet (ISO) */
  hentet?: string | null;
  /** Kort forklaring eller forbehold under tabellen */
  merk?: string;
  /** Vises når tabellen er tom */
  tom?: string;
  faner?: Valg[];
  fane?: string;
  /** Nedtrekksliste (for eksempel land) */
  liste?: { navn: string; valg: Valg[]; verdi: string };
  /** Lenke til hele siden */
  side?: { href: string; navn: string };
  /** Tall som det egne oppsettet for panelet trenger i tillegg til tabellen */
  ekstra?: unknown;
};

export type Bredde = 4 | 6 | 8 | 12;
/** s er "*" når panelet følger selskapet som er valgt på skjermen */
export type PanelT = { id: string; k: string; s?: string; a?: string; fane?: string; b: Bredde; v?: Record<string, boolean | string> };
export type SkjermT = { id: string; navn: string; paneler: PanelT[]; sym?: string; egen?: boolean };
export type Oppsett = { v: 1; skjermer: SkjermT[] };

export type Instrument = { s: string; kode: string; navn: string; type: "aksje" | "indeks" | "valuta" | "råvare"; mine?: boolean };
