// Nøkkeltall for selskapssiden og kjøpskortet. Alt regnes ut her fra regnskapet og kursen, så formelen alltid kan vises.
// Tallene får aldri grønn eller rød farge: farger leses som kjøps- og salgssignal.

export type Periode = { end: string; v: Record<string, number> };
export type Est = { avg?: number | null; low?: number | null; high?: number | null; numberOfAnalysts?: number | null; growth?: number | null; currency?: string };
export type Fund = {
  hentet?: string; info?: Record<string, string | number | null>; eps?: Record<string, Est>; omsetning?: Record<string, Est>;
  rapportdatoer?: { dato: string; ventet: number | null; faktisk: number | null; avvik: number | null }[];
  innsidere?: { dato: string; navn: string; rolle: string; tekst: string; aksjer: number | null; verdi: number | null }[];
};
export type Grunnlag = { symbol: string; navn: string; sektor: string | null; bransje: string | null; kurs: number | null; fund: Fund | null; ar: Periode[]; kv: Periode[]; fx: number | null; utbytte12: number | null; splitt: boolean; turnover: number | null };

export type Gruppe = "verdsettelse" | "vekst" | "lonnsomhet" | "kontant" | "balanse" | "aksjonar";
export const GRUPPER: { id: Gruppe; navn: string }[] = [
  { id: "verdsettelse", navn: "Verdsettelse" }, { id: "vekst", navn: "Vekst" }, { id: "lonnsomhet", navn: "Lønnsomhet" },
  { id: "kontant", navn: "Kontantstrøm" }, { id: "balanse", navn: "Balanse og gjeld" }, { id: "aksjonar", navn: "Aksjonærer" },
];
export type Enhet = "x" | "%" | "kr" | "mrd" | "mrdkr" | "ant" | "valaksje";
export type Tall = { id: string; navn: string; gruppe: Gruppe; enhet: Enhet; v: number | null; formel: string; les: string; kap: string; hist: { p: string; v: number }[]; bank?: "bare" | "ikke" };

export const n = (p: Periode | undefined, k: string): number | null => (p && Number.isFinite(p.v[k]) ? p.v[k] : null);
export const div = (a: number | null, b: number | null, m = 1): number | null => (a === null || b === null || b === 0 ? null : (a / b) * m);
export const first = (...x: (number | null)[]) => x.find((y) => y !== null) ?? null;
const days = (a: string, b: string) => Math.abs(Date.parse(b) - Date.parse(a)) / 864e5;

export const ebit = (p?: Periode) => first(n(p, "OperatingIncome"), n(p, "EBIT"));
export const ebitda = (p?: Periode) => {
  const e = ebit(p), d = n(p, "ReconciledDepreciation");
  return first(e !== null && d !== null ? e + Math.abs(d) : null, n(p, "EBITDA"));
};
export const netto = (p?: Periode) => first(n(p, "NetIncomeCommonStockholders"), n(p, "NetIncome"));
export const cfo = (p?: Periode) => n(p, "OperatingCashFlow");
export const fcf = (p?: Periode) => {
  const a = cfo(p), c = n(p, "CapitalExpenditure");
  return first(a !== null && c !== null ? a - Math.abs(c) : null, n(p, "FreeCashFlow"));
};
export const kontanter = (p?: Periode) => first(n(p, "CashCashEquivalentsAndShortTermInvestments"), n(p, "CashAndCashEquivalents"));
export const nettogjeld = (p?: Periode) => { const g = n(p, "TotalDebt"), c = kontanter(p); return g !== null && c !== null ? g - c : n(p, "NetDebt"); };
export const ek = (p?: Periode) => n(p, "StockholdersEquity");
const skattesats = (p?: Periode) => { const t = n(p, "TaxProvision"), b = n(p, "PretaxIncome"); const s = t !== null && b !== null && b > 0 ? t / b : n(p, "TaxRateForCalcs"); return s === null ? null : Math.min(0.8, Math.max(0, s)); };
const FLYT = ["TotalRevenue", "GrossProfit", "OperatingIncome", "EBIT", "EBITDA", "ReconciledDepreciation", "InterestExpense", "NetInterestIncome", "PretaxIncome", "TaxProvision", "NetIncome",
  "NetIncomeCommonStockholders", "TotalUnusualItems", "DilutedEPS", "BasicEPS", "OperatingCashFlow", "CapitalExpenditure", "FreeCashFlow", "CashDividendsPaid", "RepurchaseOfCapitalStock", "DepreciationAndAmortization",
  "CostOfRevenue", "SellingGeneralAndAdministration", "ResearchAndDevelopment", "StockBasedCompensation", "CommonStockDividendPaid", "IssuanceOfCapitalStock", "ChangeInWorkingCapital", "InvestingCashFlow", "FinancingCashFlow",
  "NetBusinessPurchaseAndSale", "PurchaseOfBusiness", "NetIssuancePaymentsOfDebt", "NetCommonStockIssuance", "NormalizedEBITDA", "NormalizedIncome"];

/** Siste tolv måneder: summerer kvartaler (eller halvår) som til sammen dekker ett år. Ellers siste årsregnskap. */
export function siste12(ar: Periode[], kv: Periode[]): { p: Periode | null; kilde: "12m" | "år" | null } {
  const q = [...kv].filter((x) => n(x, "TotalRevenue") !== null || netto(x) !== null).sort((a, b) => (a.end < b.end ? 1 : -1));
  const y = [...ar].sort((a, b) => (a.end < b.end ? 1 : -1));
  if (q.length >= 2) {
    let span = 0;
    const used: Periode[] = [], hopp: number[] = [];
    for (let i = 0; i < q.length && span < 340; i++) {
      const len = i + 1 < q.length ? days(q[i + 1].end, q[i].end) : used.length ? span / used.length : 91;
      if (len > 200) break;
      used.push(q[i]);
      hopp.push(len);
      span += len;
    }
    // Mangler et kvartal i rekken, er noen hopp dobbelt så lange. Da ville summen blitt for lav, så årsregnskapet brukes i stedet
    if (span > 340 && span < 400 && Math.max(...hopp) - Math.min(...hopp) < 40) {
      const v: Record<string, number> = { ...q[0].v };
      for (const k of FLYT) {
        const xs = used.map((u) => u.v[k]);
        if (xs.every((x) => Number.isFinite(x))) v[k] = xs.reduce((a, b) => a + b, 0); else delete v[k];
      }
      // Er årsregnskapet nyere eller like nytt, er det tryggere enn summen av kvartaler
      if (!y[0] || y[0].end < q[0].end) return { p: { end: q[0].end, v: fyll(v, y[0]) }, kilde: "12m" };
    }
  }
  return y[0] ? { p: y[0], kilde: "år" } : { p: null, kilde: null };
}
/** Balanseposter som mangler i kvartalet, hentes fra siste årsregnskap (aldri resultat- og kontantstrømposter). */
function fyll(v: Record<string, number>, y?: Periode): Record<string, number> {
  if (!y) return v;
  const out = { ...v };
  for (const [k, x] of Object.entries(y.v)) if (!(k in out) && !FLYT.includes(k)) out[k] = x;
  return out;
}

/** Bransjer der resultatet følger en råvarepris eller konjunkturen. Der sier ett år lite. */
// Noen få selskaper har en bransje hos Yahoo som skjuler at de lever av laks, olje eller skip. Samme liste ligger i collectors/spill.py.
export const SYKLISK_EKSTRA = ["MOWI", "SALM", "LSG", "AUSS", "BAKKA", "GSF", "MAS", "SALME", "ANDF", "IFISH", "PROXI", "NTS", "AKER", "SNI", "ODF", "WWI", "WWIB", "BELCO", "HAUTO", "WAWI", "CADLR", "NAS", "DOFG", "SEA1", "REACH", "OTL", "AKAST", "AKSO", "SOFF", "EIOF"];
export const erSyklisk = (g: { symbol?: string; sektor: string | null; bransje: string | null }) => /energy|marine|materials|shipping|oil|metal|chemical|farm|alumin|steel|paper|airline/i.test(`${g.sektor} ${g.bransje}`) || (!!g.symbol && SYKLISK_EKSTRA.includes(g.symbol.replace(/\.OL$/, "")));
export const erBank = (g: Pick<Grunnlag, "sektor" | "bransje">) => g.sektor === "Financial Services" && /bank|insur|capital markets|asset|credit|financial/i.test(g.bransje ?? "bank");

export type Basis = {
  aksjer: number | null; mcapNok: number | null; mcap: number | null; ev: number | null; p: Periode | null; kilde: "12m" | "år" | null; bank: boolean;
  eps: number | null; epsNeste: number | null; epsValuta: string; netto: number | null; ebitda: number | null; fcf: number | null; bvps: number | null; omsetning: number | null; ebitMargin: number | null; roe: number | null; skatt: number | null; ngEbitda: number | null; valuta: string;
};

export function basis(g: Grunnlag): Basis {
  const i = g.fund?.info ?? {};
  const { p, kilde } = siste12(g.ar, g.kv);
  const valuta = String(i.financialCurrency ?? i.currency ?? "NOK");
  const fx = g.fx;
  const aksjer = first(typeof i.sharesOutstanding === "number" ? i.sharesOutstanding : null, n(p ?? undefined, "OrdinarySharesNumber"), n(p ?? undefined, "DilutedAverageShares"));
  const mcapNok = g.kurs !== null && aksjer ? g.kurs * aksjer : null;
  const mcap = mcapNok !== null && fx ? mcapNok / fx : null;
  const ng = nettogjeld(p ?? undefined), mi = n(p ?? undefined, "MinorityInterest") ?? 0;
  const est = g.fund?.eps?.["+1y"], est0 = g.fund?.eps?.["0y"];
  const e = p && aksjer ? div(netto(p), aksjer) : null;
  const nok = (cur?: string) => (cur && cur !== "nan" && cur !== "None" ? cur : valuta);
  return {
    aksjer, mcapNok, mcap, ev: mcap !== null && ng !== null ? mcap + ng + mi : null, p, kilde, bank: erBank(g), eps: e,
    epsNeste: first(est?.avg ?? null, est0?.avg ?? null), epsValuta: nok((est?.avg != null ? est : est0)?.currency),
    netto: ng, ebitda: ebitda(p ?? undefined), fcf: fcf(p ?? undefined), bvps: div(ek(p ?? undefined), aksjer), omsetning: n(p ?? undefined, "TotalRevenue"),
    ebitMargin: div(ebit(p ?? undefined), n(p ?? undefined, "TotalRevenue"), 100), roe: roe(p ?? undefined, forrige(g.ar, p)), skatt: skattesats(p ?? undefined) === null ? null : skattesats(p ?? undefined)! * 100,
    ngEbitda: div(ng, ebitda(p ?? undefined)), valuta,
  };
}
export const forrige = (ar: Periode[], p: Periode | null) => (p ? [...ar].sort((a, b) => (a.end < b.end ? 1 : -1)).find((x) => days(x.end, p.end) > 300) : undefined);
const snitt = (a: number | null, b: number | null) => (a !== null && b !== null ? (a + b) / 2 : a);
export const roe = (p?: Periode, f?: Periode) => { const e = snitt(ek(p), ek(f)); return e !== null && e > 0 ? div(netto(p), e, 100) : null; };
export const investert = (x?: Periode) => { const e = first(n(x, "TotalEquityGrossMinorityInterest"), ek(x)), g = nettogjeld(x); return e !== null && g !== null ? e + g : null; };
/** Investert kapital slik Compounding Quality regner den: alle eiendeler minus kortsiktig gjeld uten rente. */
export const kapitalCQ = (x?: Periode) => { const ta = n(x, "TotalAssets"), kg = n(x, "CurrentLiabilities"); return ta !== null && kg !== null ? ta - Math.max(0, kg - (n(x, "CurrentDebt") ?? 0)) : null; };
/** Avkastning på investert kapital. Mangler balansen delingen i kortsiktig og langsiktig, brukes egenkapital pluss netto gjeld. */
export const roic = (p?: Periode, f?: Periode) => {
  const k = kapitalCQ(p) !== null ? snitt(kapitalCQ(p), kapitalCQ(f)) : snitt(investert(p), investert(f)), e = ebit(p), s = skattesats(p);
  return k !== null && k > 0 && e !== null ? (e * (1 - (s ?? 0.22)) / k) * 100 : null;
};

export const capex = (p?: Periode) => { const v = n(p, "CapitalExpenditure"); return v === null ? null : Math.abs(v); };
export const nopat = (p?: Periode) => { const e = ebit(p); return e === null ? null : e * (1 - (skattesats(p) ?? 0.22)); };
export const utbetalt = (p?: Periode) => { const v = first(n(p, "CashDividendsPaid"), n(p, "CommonStockDividendPaid")); return v === null ? null : Math.abs(v); };
export const tilbakekjop = (p?: Periode) => { const v = n(p, "RepurchaseOfCapitalStock"); return v === null ? null : Math.abs(v); };
export const leverandor = (p?: Periode) => first(n(p, "AccountsPayable"), n(p, "Payables"));
export const epsAv = (p?: Periode) => div(netto(p), first(n(p, "DilutedAverageShares"), n(p, "OrdinarySharesNumber")));
/** ROIC når goodwill og kontanter er trukket fra kapitalen. Ingen av delene trengs for å vokse. */
export const roicUten = (p?: Periode) => { const k = kapitalCQ(p), e = nopat(p); if (k === null || e === null) return null; const u = k - (n(p, "Goodwill") ?? 0) - (kontanter(p) ?? 0); return u > 0 ? (e / u) * 100 : null; };
/** Kapitalen i Greenblatts formel: arbeidskapital uten kontanter og rentebærende gjeld, pluss driftsmidler. */
export const driftskapital = (p?: Periode) => {
  const oa = n(p, "CurrentAssets"), kg = n(p, "CurrentLiabilities"), ppe = n(p, "NetPPE");
  if (oa === null || kg === null || ppe === null) return null;
  return Math.max(0, oa - (kontanter(p) ?? 0) - (kg - (n(p, "CurrentDebt") ?? 0))) + ppe;
};
/** Vekst per år over de siste tre årsregnskapene. null når start eller slutt er negativ. */
export function arligVekst(ar: Periode[], k: (x?: Periode) => number | null): number | null {
  const s = [...ar].sort((x, y) => (x.end < y.end ? -1 : 1)), a = s.at(-1), c = s[s.length - 4] ?? s[0];
  if (!a || !c || a === c) return null;
  const x = k(a), y = k(c), yr = days(c.end, a.end) / 365.25;
  return x !== null && y !== null && x > 0 && y > 0 && yr > 1.5 ? ((x / y) ** (1 / yr) - 1) * 100 : null;
}
/** Avkastning på ny kapital over tre år: endring i driftsresultat etter skatt delt på endring i investert kapital, der kapitalen er forskjøvet ett år. */
export function roiic(ar: Periode[]): number | null {
  const s = [...ar].sort((x, y) => (x.end < y.end ? -1 : 1));
  if (s.length < 4) return null;
  const [k0, p0, k1, p1] = [s[s.length - 4], s[s.length - 3], s[s.length - 2], s[s.length - 1]];
  const kap = kapitalCQ(k1) !== null && kapitalCQ(k0) !== null ? kapitalCQ : investert;
  const dn = nopat(p1), d0 = nopat(p0), i1 = kap(k1), i0 = kap(k0);
  // Bare når kapitalen faktisk har økt noe, ellers blir tallet meningsløst
  if (dn === null || d0 === null || i1 === null || i0 === null || i0 <= 0 || i1 - i0 < i0 * 0.05) return null;
  return ((dn - d0) / (i1 - i0)) * 100;
}

export function nokkeltall(g: Grunnlag, closeAt?: (d: string) => number | null): Tall[] {
  const b = basis(g), p = b.p ?? undefined, fx = g.fx;
  const ar = [...g.ar].sort((x, y) => (x.end < y.end ? -1 : 1));
  const f = forrige(ar, b.p);
  const H = (fn: (x: Periode, prev?: Periode) => number | null) => ar.map((x, i) => ({ p: x.end.slice(0, 4), v: fn(x, ar[i - 1]) })).filter((x): x is { p: string; v: number } => x.v !== null && Number.isFinite(x.v));
  // Historiske multipler bare når regnskapet er i kroner og aksjen ikke er splittet, ellers blir de feil
  const multiHist = (fn: (x: Periode, mcap: number) => number | null) => (b.valuta === "NOK" && !g.splitt && closeAt ? H((x) => { const c = closeAt(x.end), s = first(n(x, "OrdinarySharesNumber"), n(x, "DilutedAverageShares")); return c && s ? fn(x, c * s) : null; }) : []);
  const vekst = (k: (x?: Periode) => number | null, a?: Periode, c?: Periode) => { const x = k(a), y = k(c); return x !== null && y !== null && y > 0 ? (x / y - 1) * 100 : null; };
  const kvSame = () => { const q = [...g.kv].sort((x, y) => (x.end < y.end ? 1 : -1)); const l = q[0]; return { l, i: l ? q.find((x) => Math.abs(days(x.end, l.end) - 365) < 25) : undefined }; };
  const kq = kvSame();
  const cagr = (k: (x?: Periode) => number | null) => arligVekst(ar, k);
  const oms = (x?: Periode) => n(x, "TotalRevenue");
  const pos = (v: number | null) => (v !== null && v > 0 ? v : null);
  const utb = g.utbytte12;
  const kjop = tilbakekjop, betalt = utbetalt;
  const lg1 = (x?: Periode) => div(n(x, "CurrentAssets"), pos(n(x, "CurrentLiabilities")));
  const lg2 = (x?: Periode) => { const o = n(x, "CurrentAssets"), l = n(x, "Inventory"); return o === null ? null : div(o - (l ?? 0), pos(n(x, "CurrentLiabilities"))); };
  // Kontantsyklus: bare når alle tre leddene finnes
  const syklus = (x?: Periode) => { const vk = pos(n(x, "CostOfRevenue")), a = div(n(x, "Inventory"), vk, 365), c = div(first(n(x, "AccountsReceivable"), n(x, "Receivables")), pos(oms(x)), 365), d = div(leverandor(x), vk, 365); return a !== null && c !== null && d !== null ? a + c - d : null; };
  const epsc = cagr(epsAv);
  const t: Tall[] = [
    { id: "mcap", navn: "Markedsverdi", gruppe: "verdsettelse", enhet: "mrdkr", v: b.mcapNok, formel: "Kurs × antall aksjer", les: "Det hele selskapet koster på børsen. Selskaper over 50 milliarder regnes som store på Oslo Børs.", kap: "5a", hist: [] },
    { id: "ev", navn: "Selskapsverdi (EV)", gruppe: "verdsettelse", enhet: "mrdkr", v: b.ev !== null && fx ? b.ev * fx : null, formel: "Markedsverdi + netto gjeld + minoritetsinteresser", les: "Det det koster å kjøpe hele driften og overta gjelden. Brukes når du sammenligner selskaper med ulik gjeld.", kap: "20", hist: [], bank: "ikke" },
    { id: "pe", navn: "P/E", gruppe: "verdsettelse", enhet: "x", v: div(b.mcap, pos(netto(p))), formel: "Markedsverdi ÷ resultat siste 12 måneder", les: "Hvor mange års overskudd du betaler for. 10–20 er vanlig, over 30 er dyrt uten sterk vekst, og under 10 er ofte billig av en grunn. Se etter en lavere P/E enn selskapets eget snitt.", kap: "22", hist: multiHist((x, m) => div(m, pos(netto(x)))) },
    { id: "pef", navn: "P/E, ventet", gruppe: "verdsettelse", enhet: "x", v: null, formel: "Kurs ÷ analytikernes anslag på resultat per aksje neste år", les: "Bygger på analytikernes anslag, som ofte er for høye når året begynner.", kap: "10a", hist: [] },
    { id: "evebitda", navn: "EV/EBITDA", gruppe: "verdsettelse", enhet: "x", v: div(b.ev, pos(ebitda(p))), formel: "Selskapsverdi ÷ driftsresultat før avskrivninger", les: "6–12 er vanlig, over 15 er dyrt uten sterk vekst. Lavt i kapitaltunge bransjer, der avskrivningene er en ekte kostnad.", kap: "22", hist: [], bank: "ikke" },
    { id: "pb", navn: "P/B", gruppe: "verdsettelse", enhet: "x", v: div(b.mcap, pos(ek(p))), formel: "Markedsverdi ÷ bokført egenkapital", les: "1–3 er vanlig. Under 1 kan være billig, men betyr ofte at markedet venter svak lønnsomhet. Over 5 krever sterk vekst.", kap: "22", hist: multiHist((x, m) => div(m, pos(ek(x)))) },
    { id: "ps", navn: "P/S", gruppe: "verdsettelse", enhet: "x", v: div(b.mcap, pos(oms(p))), formel: "Markedsverdi ÷ omsetning", les: "1–3 er vanlig, og over 10 er svært dyrt. Brukes når selskapet ikke tjener penger ennå.", kap: "22", hist: multiHist((x, m) => div(m, pos(oms(x)))), bank: "ikke" },
    { id: "fcfy", navn: "Fri kontantstrøm-avkastning", gruppe: "verdsettelse", enhet: "%", v: div(fcf(p), b.mcap, 100), formel: "Fri kontantstrøm ÷ markedsverdi", les: "Hva du får i kontanter av prisen du betaler. Over 5 % er attraktivt, særlig når det er høyere enn selskapets eget snitt.", kap: "18", hist: multiHist((x, m) => div(fcf(x), m, 100)), bank: "ikke" },
    { id: "ey", navn: "Driftsresultat av selskapsverdien", gruppe: "verdsettelse", enhet: "%", v: div(ebit(p), pos(b.ev), 100), formel: "EBIT ÷ selskapsverdi (EV)", les: "Greenblatts mål på om selskapet er billig. Jo høyere, jo mer driftsresultat får du for prisen, gjelden medregnet.", kap: "32", hist: [], bank: "ikke" },
    { id: "peg", navn: "PEG", gruppe: "verdsettelse", enhet: "x", v: epsc !== null && epsc >= 3 && epsc <= 60 ? div(div(b.mcap, pos(netto(p))), epsc) : null, formel: "P/E ÷ årlig vekst i resultat per aksje siste tre år", les: "Lynch mente at rundt 1 er rimelig. Bygger på historisk vekst, og vises bare når veksten er mellom 3 og 60 %.", kap: "31", hist: [] },
    { id: "omsv", navn: "Omsetningsvekst, siste 12 mnd", gruppe: "vekst", enhet: "%", v: vekst(oms, p, f), formel: "(Omsetning siste 12 mnd ÷ året før − 1) × 100", les: "Sammenlign med inflasjonen og konkurrentene. Vekst fra oppkjøp er mindre verdt enn vekst fra kundene.", kap: "9", hist: H((x, y) => vekst(oms, x, y)) },
    { id: "omsk", navn: "Omsetningsvekst, siste kvartal", gruppe: "vekst", enhet: "%", v: vekst(oms, kq.l, kq.i), formel: "Siste kvartal mot samme kvartal i fjor", les: "Viser om veksten øker eller avtar. Mot samme kvartal i fjor, så sesongen ikke lurer deg.", kap: "10a", hist: [] },
    { id: "omsc", navn: "Omsetningsvekst per år, 3 år", gruppe: "vekst", enhet: "%", v: cagr(oms), formel: "Gjennomsnittlig årlig vekst siste tre år", les: "Krav: over 5 %, helst 7 %. Jevner ut gode og dårlige år.", kap: "9", hist: [] },
    { id: "ebitv", navn: "Vekst i driftsresultat (EBIT)", gruppe: "vekst", enhet: "%", v: vekst(ebit, p, f), formel: "(EBIT siste 12 mnd ÷ året før − 1) × 100", les: "Vokser driftsresultatet raskere enn omsetningen, bedrer marginen seg.", kap: "7", hist: H((x, y) => vekst(ebit, x, y)), bank: "ikke" },
    { id: "epsv", navn: "Vekst i resultat per aksje", gruppe: "vekst", enhet: "%", v: vekst((x) => { const s = first(n(x, "DilutedAverageShares"), n(x, "OrdinarySharesNumber")); return div(netto(x), s); }, p, f), formel: "Resultat per aksje mot året før", les: "Det som betyr mest for deg som eier. Kan bli lavere enn resultatveksten hvis selskapet har laget nye aksjer.", kap: "7", hist: H((x, y) => vekst((z) => div(netto(z), n(z, "DilutedAverageShares")), x, y)) },
    { id: "epsc", navn: "Vekst i resultat per aksje per år, 3 år", gruppe: "vekst", enhet: "%", v: epsc, formel: "Gjennomsnittlig årlig vekst siste tre år", les: "Krav: over 7 %. Det som driver kursen over lang tid.", kap: "28", hist: [] },
    { id: "brutto", navn: "Bruttomargin", gruppe: "lonnsomhet", enhet: "%", v: div(n(p, "GrossProfit"), oms(p), 100), formel: "(Omsetning − varekostnad) ÷ omsetning", les: "Krav: over 40 %. Høy og stabil bruttomargin tyder på at selskapet kan bestemme prisen.", kap: "11", hist: H((x) => div(n(x, "GrossProfit"), oms(x), 100)), bank: "ikke" },
    { id: "ebitm", navn: "EBIT-margin", gruppe: "lonnsomhet", enhet: "%", v: b.ebitMargin, formel: "Driftsresultat ÷ omsetning", les: "Hvor mye som er igjen av hver krone etter driftskostnadene. Gode selskaper holder den stabil også i dårlige år.", kap: "9", hist: H((x) => div(ebit(x), oms(x), 100)), bank: "ikke" },
    { id: "nettom", navn: "Nettomargin", gruppe: "lonnsomhet", enhet: "%", v: div(netto(p), oms(p), 100), formel: "Resultat ÷ omsetning", les: "Etter renter og skatt. Buffett-listen vil ha over 20 %. Kan svinge mye på grunn av engangsposter.", kap: "9", hist: H((x) => div(netto(x), oms(x), 100)) },
    { id: "roe", navn: "Egenkapitalavkastning (ROE)", gruppe: "lonnsomhet", enhet: "%", v: b.roe, formel: "Resultat ÷ gjennomsnittlig egenkapital", les: "Krav: over 15 %, helst 20 %. Høy gjeld kan blåse den opp, så se på ROIC også.", kap: "13", hist: H((x, y) => roe(x, y)) },
    { id: "roic", navn: "Avkastning på investert kapital (ROIC)", gruppe: "lonnsomhet", enhet: "%", v: roic(p, f), formel: "EBIT etter skatt ÷ (eiendeler − kortsiktig gjeld uten rente)", les: "Krav: over 15 %, helst 20 %. Må være høyere enn kapitalkostnaden for at vekst skal skape verdi.", kap: "13", hist: H((x, y) => roic(x, y)), bank: "ikke" },
    { id: "roicu", navn: "ROIC uten goodwill og kontanter", gruppe: "lonnsomhet", enhet: "%", v: roicUten(p), formel: "EBIT etter skatt ÷ (investert kapital − goodwill − kontanter)", les: "Viser hvor god selve driften er, og hvor lite ny kapital veksten krever. Blir alltid høyere enn vanlig ROIC.", kap: "13", hist: H((x) => roicUten(x)), bank: "ikke" },
    { id: "roa", navn: "Avkastning på eiendelene (ROA)", gruppe: "lonnsomhet", enhet: "%", v: div(netto(p), pos(n(p, "TotalAssets")), 100), formel: "Resultat ÷ eiendeler", les: "Over 5 % er bra. Banker ligger normalt rundt 1 %, fordi de har svært store balanser.", kap: "30", hist: H((x) => div(netto(x), pos(n(x, "TotalAssets")), 100)) },
    { id: "roiic", navn: "Avkastning på ny kapital (ROIIC)", gruppe: "lonnsomhet", enhet: "%", v: roiic(ar), formel: "Endring i EBIT etter skatt ÷ endring i investert kapital, over tre år", les: "Hva de siste investeringene har gitt. Lavere enn ROIC betyr at ny kapital brukes dårligere enn den gamle.", kap: "29", hist: [], bank: "ikke" },
    { id: "roc", navn: "Kapitalavkastning (Greenblatt)", gruppe: "lonnsomhet", enhet: "%", v: div(ebit(p), pos(driftskapital(p)), 100), formel: "EBIT ÷ (netto arbeidskapital + driftsmidler)", les: "Hvor god selve driften er, uten goodwill og skatt. Brukes i den magiske formelen.", kap: "32", hist: H((x) => div(ebit(x), pos(driftskapital(x)), 100)), bank: "ikke" },
    { id: "cfoa", navn: "Kontantstrøm fra drift", gruppe: "kontant", enhet: "mrd", v: cfo(p), formel: "Penger inn minus penger ut i den daglige driften", les: "Vanskeligere å pynte på enn resultatet. Bør følge resultatet over tid.", kap: "8", hist: H((x) => cfo(x)), bank: "ikke" },
    { id: "capex", navn: "Investeringer (capex)", gruppe: "kontant", enhet: "mrd", v: n(p, "CapitalExpenditure") === null ? null : Math.abs(n(p, "CapitalExpenditure")!), formel: "Kjøp av maskiner, bygg og utstyr", les: "Høye tall kan bety vekst, eller at det er dyrt bare å holde driften i gang.", kap: "13", hist: H((x) => (n(x, "CapitalExpenditure") === null ? null : Math.abs(n(x, "CapitalExpenditure")!))), bank: "ikke" },
    { id: "fcf", navn: "Fri kontantstrøm", gruppe: "kontant", enhet: "mrd", v: fcf(p), formel: "Kontantstrøm fra drift − investeringer", les: "Det som er igjen til vekst, gjeld, oppkjøp, utbytte og tilbakekjøp. Etter IFRS 16 er avdrag på leie ofte ikke trukket fra, så tallet er for høyt for selskaper som leier mye.", kap: "18", hist: H((x) => fcf(x)), bank: "ikke" },
    { id: "konv", navn: "Fri kontantstrøm delt på resultat", gruppe: "kontant", enhet: "%", v: (netto(p) ?? 0) > 0 ? div(fcf(p), netto(p), 100) : null, formel: "Fri kontantstrøm ÷ resultat", les: "Krav: over 80 %, helst 90 %. Resultatet er en mening, kontantene er fakta. Er forskjellen stor, må du finne ut hvorfor.", kap: "9a", hist: H((x) => ((netto(x) ?? 0) > 0 ? div(fcf(x), netto(x), 100) : null)), bank: "ikke" },
    { id: "fcfm", navn: "FCF-margin", gruppe: "kontant", enhet: "%", v: div(fcf(p), pos(oms(p)), 100), formel: "Fri kontantstrøm ÷ omsetning", les: "Krav: over 10 %, helst 15–20 %. Hvor mye av salget som blir til penger.", kap: "30", hist: H((x) => div(fcf(x), pos(oms(x)), 100)), bank: "ikke" },
    { id: "capexoms", navn: "Investeringer av omsetningen", gruppe: "kontant", enhet: "%", v: div(capex(p), pos(oms(p)), 100), formel: "Capex ÷ omsetning", les: "Krav: under 5 %. Lite kapitalbehov gir mer til eierne.", kap: "30", hist: H((x) => div(capex(x), pos(oms(x)), 100)), bank: "ikke" },
    { id: "capexcfo", navn: "Investeringer av kontantstrømmen", gruppe: "kontant", enhet: "%", v: div(capex(p), pos(cfo(p)), 100), formel: "Capex ÷ kontantstrøm fra drift", les: "Krav: under 25 %, helst 15 %. Hvor mye av pengene som må tilbake i driften.", kap: "30", hist: H((x) => div(capex(x), pos(cfo(x)), 100)), bank: "ikke" },
    { id: "sbc", navn: "Aksjer til ansatte av kontantstrømmen", gruppe: "kontant", enhet: "%", v: div(n(p, "StockBasedCompensation"), pos(cfo(p)), 100), formel: "Aksjebasert lønn ÷ kontantstrøm fra drift", les: "Lønn som ikke er trukket fra i kontantstrømmen. Er tallet høyt, må du trekke den fra selv.", kap: "9", hist: H((x) => div(n(x, "StockBasedCompensation"), pos(cfo(x)), 100)), bank: "ikke" },
    { id: "ccc", navn: "Kontantsyklus, dager", gruppe: "kontant", enhet: "ant", v: syklus(p), formel: "Lagerdager + kundedager − leverandørdager", les: "Dager fra selskapet betaler for varene, til kunden har betalt. Negativt er bra: da finansierer leverandørene driften.", kap: "30", hist: H((x) => syklus(x)), bank: "ikke" },
    { id: "ng", navn: "Netto gjeld", gruppe: "balanse", enhet: "mrd", v: b.netto, formel: "Rentebærende gjeld og leie − kontanter og plasseringer", les: "Negativt tall betyr at selskapet har mer kontanter enn gjeld.", kap: "14", hist: H((x) => nettogjeld(x)), bank: "ikke" },
    { id: "ngebitda", navn: "Netto gjeld / EBITDA", gruppe: "balanse", enhet: "x", v: (ebitda(p) ?? 0) > 0 ? b.ngEbitda : null, formel: "Netto gjeld ÷ EBITDA", les: "Omtrent hvor mange år det tar å betale ned gjelden. Rundt 2,5 eller lavere er sunt, over 4 er høyt.", kap: "14", hist: H((x) => ((ebitda(x) ?? 0) > 0 ? div(nettogjeld(x), ebitda(x)) : null)), bank: "ikke" },
    { id: "ekandel", navn: "Egenkapitalandel", gruppe: "balanse", enhet: "%", v: div(first(n(p, "TotalEquityGrossMinorityInterest"), ek(p)), n(p, "TotalAssets"), 100), formel: "Egenkapital ÷ totalkapital", les: "50 % eller mer er sterkt, og under 30 % kan bety for mye gjeld. Banker ligger normalt på 6–12 %.", kap: "6", hist: H((x) => div(first(n(x, "TotalEquityGrossMinorityInterest"), ek(x)), n(x, "TotalAssets"), 100)) },
    { id: "de", navn: "Gjeld mot egenkapital", gruppe: "balanse", enhet: "%", v: div(n(p, "TotalDebt"), pos(ek(p)), 100), formel: "Rentebærende gjeld og leie ÷ egenkapital", les: "Krav: under 80 %. Over 200 % er et rødt flagg.", kap: "30", hist: H((x) => div(n(x, "TotalDebt"), pos(ek(x)), 100)), bank: "ikke" },
    { id: "ngfcf", navn: "Netto gjeld / fri kontantstrøm", gruppe: "balanse", enhet: "x", v: (fcf(p) ?? 0) > 0 ? div(b.netto, fcf(p)) : null, formel: "Netto gjeld ÷ fri kontantstrøm", les: "Krav: under 4 år. Så lang tid tar det å betale ned gjelden med alt som blir igjen.", kap: "30", hist: H((x) => ((fcf(x) ?? 0) > 0 ? div(nettogjeld(x), fcf(x)) : null)), bank: "ikke" },
    { id: "lg1", navn: "Likviditetsgrad 1", gruppe: "balanse", enhet: "x", v: lg1(p), formel: "Omløpsmidler ÷ kortsiktig gjeld", les: "1,5–2 er sunt. Under 1 er et rødt flagg, og over 3 kan bety at penger ligger ubrukt.", kap: "30", hist: H((x) => lg1(x)), bank: "ikke" },
    { id: "lg2", navn: "Likviditetsgrad 2", gruppe: "balanse", enhet: "x", v: lg2(p), formel: "(Omløpsmidler − varelager) ÷ kortsiktig gjeld", les: "Klarer selskapet regningene uten å selge lageret? 1 eller mer er sterkt.", kap: "30", hist: H((x) => lg2(x)), bank: "ikke" },
    { id: "lg3", navn: "Kontantgrad", gruppe: "balanse", enhet: "x", v: div(kontanter(p), pos(n(p, "CurrentLiabilities"))), formel: "Kontanter ÷ kortsiktig gjeld", les: "0,2–0,5 er vanlig, og under 0,2 er risikabelt. Over 1 er svært trygt, kanskje for forsiktig.", kap: "30", hist: H((x) => div(kontanter(x), pos(n(x, "CurrentLiabilities")))), bank: "ikke" },
    { id: "cfokg", navn: "Kontantstrøm mot kortsiktig gjeld", gruppe: "balanse", enhet: "x", v: div(cfo(p), pos(n(p, "CurrentLiabilities"))), formel: "Kontantstrøm fra drift ÷ kortsiktig gjeld", les: "Over 0,5 er sunt. Under 0,3 må du se nærmere på.", kap: "30", hist: H((x) => div(cfo(x), pos(n(x, "CurrentLiabilities")))), bank: "ikke" },
    { id: "cfogjeld", navn: "Kontantstrøm mot gjeld", gruppe: "balanse", enhet: "x", v: div(cfo(p), pos(n(p, "TotalDebt"))), formel: "Kontantstrøm fra drift ÷ rentebærende gjeld og leie", les: "Over 0,4 er solid, under 0,2 må du se nærmere på. 0,4 betyr at 40 % av gjelden kan betales på ett år.", kap: "30", hist: H((x) => div(cfo(x), pos(n(x, "TotalDebt")))), bank: "ikke" },
    { id: "rente", navn: "Rentedekning", gruppe: "balanse", enhet: "x", v: div(ebit(p), pos(n(p, "InterestExpense") === null ? null : Math.abs(n(p, "InterestExpense")!))), formel: "EBIT ÷ rentekostnader", les: "Krav: over 10. 4 eller mer er sunt, og under 2 er farlig. Hvor mange ganger driftsresultatet dekker rentene.", kap: "14", hist: H((x) => div(ebit(x), pos(n(x, "InterestExpense") === null ? null : Math.abs(n(x, "InterestExpense")!)))), bank: "ikke" },
    { id: "dy", navn: "Utbytteavkastning", gruppe: "aksjonar", enhet: "%", v: utb !== null && g.kurs ? (utb / g.kurs) * 100 : null, formel: "Utbytte siste 12 måneder ÷ kurs", les: "2–5 % er sunt. Over 5 % må sjekkes, for uvanlig høy avkastning betyr ofte at markedet venter kutt.", kap: "15", hist: [] },
    { id: "dps", navn: "Utbytte per aksje, siste 12 mnd", gruppe: "aksjonar", enhet: "kr", v: utb, formel: "Summen av utbyttene med eks-dato siste 12 måneder", les: "I kroner, slik det er registrert på Oslo-aksjen.", kap: "15", hist: [] },
    { id: "samlet", navn: "Utbytte og tilbakekjøp av kursen", gruppe: "aksjonar", enhet: "%", v: betalt(p) === null && kjop(p) === null ? null : div((betalt(p) ?? 0) + (kjop(p) ?? 0), b.mcap, 100), formel: "(Utbytte + tilbakekjøp siste 12 måneder) ÷ markedsverdi", les: "Alt eierne har fått tilbake. Sjekk at antall aksjer faktisk går ned, ellers er tilbakekjøpet lønn til ansatte.", kap: "29", hist: [] },
    { id: "payout", navn: "Utbyttegrad", gruppe: "aksjonar", enhet: "%", v: (netto(p) ?? 0) > 0 ? div(betalt(p), netto(p), 100) : null, formel: "Utbetalt utbytte ÷ resultat", les: "Over 100 % kan ikke vare. 40–70 % er vanlig for modne selskaper.", kap: "15", hist: H((x) => ((netto(x) ?? 0) > 0 ? div(betalt(x), netto(x), 100) : null)) },
    { id: "kjop", navn: "Tilbakekjøp av aksjer", gruppe: "aksjonar", enhet: "mrd", v: kjop(p), formel: "Brukt på å kjøpe egne aksjer siste 12 måneder", les: "Bra når aksjen er billig, dårlig bruk av penger når den er dyr.", kap: "15", hist: H((x) => kjop(x)) },
    { id: "utvann", navn: "Endring i antall aksjer, 1 år", gruppe: "aksjonar", enhet: "%", v: g.splitt ? null : aksjevekst(p, f), formel: "(Antall aksjer nå ÷ for ett år siden − 1) × 100", les: "Positivt tall betyr at din andel er blitt mindre (utvanning).", kap: "12", hist: g.splitt ? [] : H((x, y) => aksjevekst(x, y)) },
  ];
  const pef = t.find((x) => x.id === "pef")!;
  const fxE = b.epsValuta === "NOK" ? 1 : b.epsValuta === b.valuta ? fx : null;
  pef.v = g.kurs !== null && b.epsNeste !== null && b.epsNeste > 0 && fxE ? g.kurs / (b.epsNeste * fxE) : null;
  return t.filter((x) => !(b.bank && x.bank === "ikke"));
}
export const aksjevekst = (x?: Periode, y?: Periode) => { const a = first(n(x, "OrdinarySharesNumber"), n(x, "DilutedAverageShares")), c = first(n(y, "OrdinarySharesNumber"), n(y, "DilutedAverageShares")); return a !== null && c !== null && c > 0 ? (a / c - 1) * 100 : null; };

// ---------- Varseltegn (kapittel 9A) ----------
export type Varsel = { id: string; navn: string; status: "ok" | "se" | "mangler"; tekst: string; kap: string };
const pc = (v: number) => `${v.toFixed(0).replace("-", "−")} %`;

export function varseltegn(g: Grunnlag): Varsel[] {
  const b = basis(g), ar = [...g.ar].sort((x, y) => (x.end < y.end ? -1 : 1)), l = ar.at(-1), f = ar.at(-2);
  const p = b.p ?? undefined;
  const out: Varsel[] = [];
  const add = (id: string, navn: string, kap: string, v: number | null, bad: (v: number) => boolean, ok: (v: number) => string, se: (v: number) => string) =>
    out.push(v === null || !Number.isFinite(v) ? { id, navn, kap, status: "mangler", tekst: "Mangler tall til å sjekke dette." } : bad(v) ? { id, navn, kap, status: "se", tekst: se(v) } : { id, navn, kap, status: "ok", tekst: ok(v) });
  const g2 = (k: (x?: Periode) => number | null) => { const a = k(l), c = k(f); return a !== null && c !== null && c > 0 ? (a / c - 1) * 100 : null; };
  const vo = g2((x) => n(x, "TotalRevenue"));
  if (!b.bank) {
    const siste = ar.slice(-3).filter((x) => cfo(x) !== null && netto(x) !== null);
    const sc = siste.reduce((s, x) => s + cfo(x)!, 0), sn = siste.reduce((s, x) => s + netto(x)!, 0);
    add("kontant", "Resultat uten kontantstrøm", "9a", siste.length >= 2 && sn > 0 ? (sc / sn) * 100 : null, (v) => v < 80,
      (v) => `Kontantstrømmen fra driften er ${pc(v)} av resultatet over ${siste.length} år.`, (v) => `Kontantstrømmen fra driften er bare ${pc(v)} av resultatet over ${siste.length} år. Hvorfor kommer ikke pengene inn?`);
    const vr = g2((x) => first(n(x, "AccountsReceivable"), n(x, "Receivables")));
    add("kunde", "Kundefordringer vokser raskere enn salget", "9a", vr !== null && vo !== null ? vr - vo : null, (v) => v > 10,
      () => `Fordringer ${pc(vr!)}, omsetning ${pc(vo!)} siste år.`, () => `Fordringene endret seg ${pc(vr!)}, omsetningen ${pc(vo!)}. Får selskapet betalt for det det selger?`);
    const vl = g2((x) => n(x, "Inventory"));
    add("lager", "Varelager vokser raskere enn salget", "9a", vl !== null && vo !== null ? vl - vo : null, (v) => v > 10,
      () => `Varelager ${pc(vl!)}, omsetning ${pc(vo!)} siste år.`, () => `Varelageret endret seg ${pc(vl!)}, omsetningen ${pc(vo!)}. Usolgte varer kan bli nedskrivninger.`);
    const e = ebit(l), u = n(l, "TotalUnusualItems");
    add("engang", "Engangsposter", "9", e !== null && u !== null && e !== 0 ? (Math.abs(u) / Math.abs(e)) * 100 : null, (v) => v > 15,
      (v) => `Uvanlige poster tilsvarer ${pc(v)} av driftsresultatet.`, (v) => `Uvanlige poster tilsvarer ${pc(v)} av driftsresultatet. Regn ut et justert resultat.`);
    add("gjeld", "Høy gjeld mot egenkapitalen", "14", (ek(p) ?? 0) > 0 ? div(n(p, "TotalDebt"), ek(p), 100) : ek(p) !== null && (n(p, "TotalDebt") ?? 0) > 0 ? 999 : null, (v) => v > 200,
      (v) => `Gjelden er ${pc(v)} av egenkapitalen.`, (v) => (v === 999 ? "Selskapet har gjeld, men ingen egenkapital igjen." : `Gjelden er ${pc(v)} av egenkapitalen. Over 200 % er et rødt flagg. Sjekk når den forfaller.`));
    const nf = nettogjeld(p), ff = fcf(p);
    add("nedbetaling", "Lang tid å betale ned gjelden", "14", nf === null || ff === null ? null : nf <= 0 ? 0 : ff > 0 ? nf / ff : 999, (v) => v > 8,
      (v) => (v === 0 ? "Selskapet har mer kontanter enn gjeld." : `Netto gjeld er ${v.toFixed(1).replace(".", ",")} års fri kontantstrøm.`), (v) => (v === 999 ? "Selskapet har netto gjeld og ingen fri kontantstrøm å betale den med." : `Det tar ${v.toFixed(0)} år å betale ned gjelden med all fri kontantstrøm. Kravet er under 4.`));
    const rd = n(p, "InterestExpense");
    add("rente", "Lav rentedekning", "14", ebit(p) !== null && rd ? ebit(p)! / Math.abs(rd) : null, (v) => v < 4,
      (v) => `Driftsresultatet dekker rentene ${v.toFixed(1).replace(".", ",")} ganger.`, (v) => `Driftsresultatet dekker rentene bare ${v.toFixed(1).replace(".", ",").replace("-", "−")} ganger. 4 eller mer er sunt, under 2 er farlig.`);
    const cn = ar.slice(-3).map((x) => cfo(x)).filter((x): x is number => x !== null);
    add("drift", "Driften bruker penger", "8", cn.length >= 2 ? cn.filter((x) => x < 0).length : null, (v) => v >= 2,
      (v) => `Kontantstrømmen fra driften var negativ i ${v} av de siste ${cn.length} årene.`, (v) => `Kontantstrømmen fra driften var negativ i ${v} av de siste ${cn.length} årene. Selskapet lever av lån eller nye aksjer.`);
    const neg = ar.slice(-3).map((x) => fcf(x)).filter((x): x is number => x !== null);
    add("fcf", "Negativ fri kontantstrøm", "18", neg.length >= 2 ? neg.filter((x) => x < 0).length : null, (v) => v >= 2,
      (v) => `Negativ i ${v} av de siste ${neg.length} årene.`, (v) => `Negativ i ${v} av de siste ${neg.length} årene. Hvem betaler for veksten?`);
    const lik = div(n(p, "CurrentAssets"), n(p, "CurrentLiabilities"));
    add("likviditet", "Lite penger mot kortsiktig gjeld", "34", lik, (v) => v < 1,
      (v) => `Omløpsmidlene er ${v.toFixed(1).replace(".", ",")} ganger kortsiktig gjeld.`, (v) => `Omløpsmidlene er bare ${v.toFixed(2).replace(".", ",")} ganger kortsiktig gjeld. Hvordan betales regningene det neste året?`);
    const lv = g2((x) => leverandor(x));
    add("leverandor", "Leverandørgjeld vokser raskere enn salget", "34", lv !== null && vo !== null ? lv - vo : null, (v) => v > 20,
      () => `Leverandørgjeld ${pc(lv!)}, omsetning ${pc(vo!)} siste år.`, () => `Leverandørgjelden endret seg ${pc(lv!)}, omsetningen ${pc(vo!)}. Betaler selskapet sent for å holde på pengene?`);
    const vk = g2((x) => { const o = n(x, "TotalRevenue"), i = ebit(x); return o !== null && i !== null ? o - i : null; });
    add("kostnad", "Kostnadene vokser raskere enn salget", "34", vk !== null && vo !== null ? vk - vo : null, (v) => v > 3,
      () => `Driftskostnader ${pc(vk!)}, omsetning ${pc(vo!)} siste år.`, () => `Driftskostnadene endret seg ${pc(vk!)}, omsetningen ${pc(vo!)}. Hva er blitt dyrere?`);
    const mg = ar.slice(-3).map((x) => div(ebit(x), n(x, "TotalRevenue"), 100)).filter((x): x is number => x !== null);
    add("marginfall", "Marginen faller", "34", mg.length === 3 ? (mg[2] < mg[1] && mg[1] < mg[0] ? mg[0] - mg[2] : 0) : null, (v) => v > 2,
      () => `EBIT-marginen gikk fra ${pc(mg[0])} til ${pc(mg[2])} på to år.`, () => `EBIT-marginen har falt to år på rad, fra ${pc(mg[0])} til ${pc(mg[2])}. Er det konkurranse, kostnader eller en syklus?`);
    const sbc = div(n(p, "StockBasedCompensation"), cfo(p), 100);
    if (sbc !== null && (cfo(p) ?? 0) > 0) add("sbc", "Mye lønn i aksjer", "30", sbc, (v) => v > 15,
      (v) => `Aksjer til ansatte er ${pc(v)} av kontantstrømmen fra drift.`, (v) => `Aksjer til ansatte er ${pc(v)} av kontantstrømmen fra drift. Trekk det fra før du verdsetter selskapet.`);
  } else {
    const r = roe(l, f);
    add("roe", "Lav egenkapitalavkastning", "21a", r, (v) => v < 8, (v) => `ROE er ${pc(v)}.`, (v) => `ROE er ${pc(v)}. Det er lavere enn det egenkapitalen koster.`);
    const ea = div(first(n(p, "TotalEquityGrossMinorityInterest"), ek(p)), n(p, "TotalAssets"), 100);
    add("buffer", "Tynn egenkapital", "21a", ea, (v) => v < 5, (v) => `Egenkapitalen er ${v.toFixed(1).replace(".", ",")} % av totalkapitalen.`, (v) => `Egenkapitalen er bare ${v.toFixed(1).replace(".", ",")} % av totalkapitalen. Sjekk kapitaldekningen i kvartalsrapporten.`);
  }
  // Gjelder alle selskaper, også banker
  const om = ar.slice(-4).map((x) => n(x, "TotalRevenue")).filter((x): x is number => x !== null), fall = om.slice(1).filter((x, i) => x < om[i] * 0.99).length;
  add("omsfall", "Omsetningen faller", "34", om.length >= 3 ? fall : null, (v) => v >= 2,
    (v) => `Omsetningen har falt i ${v} av de siste ${om.length - 1} årene.`, (v) => `Omsetningen har falt i ${v} av de siste ${om.length - 1} årene. Er det prisen eller volumet?`);
  const re = ar.slice(-4).map((x) => netto(x)).filter((x): x is number => x !== null), tap = re.slice(-3).filter((x) => x < 0).length, mest = Math.max(...re), minst = Math.min(...re);
  add("tap", "Underskudd", "34", re.length >= 3 ? tap : null, (v) => v >= 2, (v) => `Resultatet var negativt i ${v} av de siste ${Math.min(3, re.length)} årene.`, (v) => `Resultatet var negativt i ${v} av de siste ${Math.min(3, re.length)} årene. Når skal selskapet tjene penger?`);
  add("ujevnt", "Ujevnt resultat", "34", re.length >= 3 && mest > 0 ? (minst <= 0 ? 999 : mest / minst) : null, (v) => v > 3,
    (v) => `Det beste av de siste ${re.length} årene ga ${v.toFixed(1).replace(".", ",")} ganger så mye som det svakeste.`, (v) => (v === 999 ? `Resultatet har vært både positivt og negativt de siste ${re.length} årene. Hva er et normalt år?` : `Det beste av de siste ${re.length} årene ga ${v.toFixed(1).replace(".", ",")} ganger så mye som det svakeste. Hva er et normalt år?`));
  add("utvanning", "Utvanning", "12", g.splitt ? null : aksjevekst(l, f), (v) => v > 3,
    (v) => `Antall aksjer endret seg ${v.toFixed(1).replace(".", ",").replace("-", "−")} % siste år.`, (v) => `Antall aksjer økte ${v.toFixed(1).replace(".", ",")} % siste år. Din andel blir mindre.`);
  const gw = first(n(p, "GoodwillAndOtherIntangibleAssets"), n(p, "Goodwill"));
  if (!b.bank) add("goodwill", "Mye goodwill og andre immaterielle verdier", "34", gw !== null ? div(gw, n(p, "TotalAssets"), 100) : null, (v) => v > 40,
    (v) => `Immaterielle verdier er ${pc(v)} av eiendelene.`, (v) => `Immaterielle verdier er ${pc(v)} av eiendelene. De kan bli skrevet ned hvis oppkjøpene ikke lønner seg.`);
  const bet = first(n(p, "CashDividendsPaid"), n(p, "CommonStockDividendPaid")), kf = b.bank ? netto(p) : fcf(p);
  if (bet) add("utbytte", "Utbytte større enn det selskapet tjener", "15", kf !== null ? (kf > 0 ? (Math.abs(bet) / kf) * 100 : 999) : null, (v) => v > 100,
    (v) => `Utbyttet er ${pc(v)} av ${b.bank ? "resultatet" : "den frie kontantstrømmen"}.`, (v) => (v === 999 ? "Selskapet betaler utbytte selv om den frie kontantstrømmen er negativ." : `Utbyttet er ${pc(v)} av ${b.bank ? "resultatet" : "den frie kontantstrømmen"}.`));
  return out;
}

export const nb = (v: number, d: number) => new Intl.NumberFormat("nb-NO", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
/** Viser et nøkkeltall med riktig enhet. */
export function vis(v: number | null | undefined, e: Enhet, valuta = "NOK"): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "–";
  const big = (x: number, c: string) => (Math.abs(x) >= 1e9 ? `${nb(x / 1e9, Math.abs(x) >= 1e11 ? 0 : 1)} mrd. ${c}` : `${nb(x / 1e6, Math.abs(x) >= 1e8 ? 0 : 1)} mill. ${c}`);
  if (e === "x") return nb(v, Math.abs(v) >= 100 ? 0 : 1);
  if (e === "%") return `${nb(v, 1)} %`;
  if (e === "kr") return `${nb(v, 2)} kr`;
  if (e === "mrdkr") return big(v, "kr");
  if (e === "mrd") return big(v, valuta === "NOK" ? "kr" : valuta);
  return nb(v, 0);
}
export const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
