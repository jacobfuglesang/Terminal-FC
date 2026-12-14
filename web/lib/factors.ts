// Faktorene stresstesten i porteføljen bruker (egen fil, så både server og nettleser kan lese dem)
export const FACTORS: { sym: string; label: string; short: string }[] = [
  { sym: "BWET", label: "Tankfrakt (BWET, VLCC-futures)", short: "Tankfrakt" },
  { sym: "BDRY", label: "Tørrbulkfrakt (BDRY, futures)", short: "Tørrbulk" },
  { sym: "BZ=F", label: "Brent", short: "Brent" },
  { sym: "NOK=X", label: "USD/NOK (opp = svakere krone)", short: "USD/NOK" },
  { sym: "OSEBX.OL", label: "Oslo Børs (OSEBX)", short: "OSEBX" },
  { sym: "^GSPC", label: "S&P 500 (USA)", short: "S&P 500" },
  { sym: "^TNX", label: "USA 10 år rente", short: "USA-rente" },
  { sym: "TIO=F", label: "Jernmalm", short: "Jernmalm" },
  { sym: "TTF=F", label: "Gass Europa (TTF)", short: "Gass TTF" },
];
