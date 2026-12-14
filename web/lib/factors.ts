// Faktorene stresstesten i porteføljen bruker (egen fil, så både server og nettleser kan lese dem).
// group "shipping" vises bare når sektorpakken Shipping er på.
export type Factor = { sym: string; label: string; short: string; group: "marked" | "shipping" };

export const FACTORS: Factor[] = [
  { sym: "OSEBX.OL", label: "Oslo Børs (OSEBX)", short: "OSEBX", group: "marked" },
  { sym: "^GSPC", label: "S&P 500 (USA)", short: "S&P 500", group: "marked" },
  { sym: "^TNX", label: "USA 10 år rente", short: "USA-rente", group: "marked" },
  { sym: "NOK=X", label: "USD/NOK (opp = svakere krone)", short: "USD/NOK", group: "marked" },
  { sym: "BZ=F", label: "Brent", short: "Brent", group: "marked" },
  { sym: "TTF=F", label: "Gass Europa (TTF)", short: "Gass TTF", group: "marked" },
  { sym: "GC=F", label: "Gull", short: "Gull", group: "marked" },
  { sym: "BWET", label: "Tankfrakt (BWET, VLCC-futures)", short: "Tankfrakt", group: "shipping" },
  { sym: "BDRY", label: "Tørrbulkfrakt (BDRY, futures)", short: "Tørrbulk", group: "shipping" },
  { sym: "TIO=F", label: "Jernmalm", short: "Jernmalm", group: "shipping" },
];

// Ferdige scenarier (prosent endring i faktorene). Bare utgangspunkt: du kan justere alle tallene selv.
export const PRESETS: { name: string; shocks: Record<string, number>; group: "marked" | "shipping" }[] = [
  { name: "Børsfall", shocks: { "OSEBX.OL": -10, "^GSPC": -10 }, group: "marked" },
  { name: "Global resesjon", shocks: { "OSEBX.OL": -15, "^GSPC": -15, "BZ=F": -25, "NOK=X": 8, "^TNX": -15 }, group: "marked" },
  { name: "Renten opp", shocks: { "^TNX": 15 }, group: "marked" },
  { name: "Oljesjokk", shocks: { "BZ=F": 25, "TTF=F": 20 }, group: "marked" },
  { name: "Sterk krone", shocks: { "NOK=X": -8 }, group: "marked" },
  { name: "Gull opp", shocks: { "GC=F": 10 }, group: "marked" },
  { name: "Hormuz stenges", shocks: { "BZ=F": 25, BWET: 40, "OSEBX.OL": -5, "NOK=X": 3 }, group: "shipping" },
  { name: "Tankrally", shocks: { BWET: 30 }, group: "shipping" },
  { name: "Tørrbulkfall", shocks: { BDRY: -25, "TIO=F": -15 }, group: "shipping" },
];
