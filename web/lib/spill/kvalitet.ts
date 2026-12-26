// Kvalitet, sjekklister og den magiske formelen (kapittel 28–33 i kurset). Ideene er fra Compounding Quality, Buffett, Lynch og Greenblatt.
// Kravene er fra Compounding Quality og er de samme for alle selskaper. Et krav er et filter og aldri et råd, så det får ingen grønn eller rød farge.
import { aksjevekst, arligVekst, basis, capex, cfo, div, driftskapital, ebit, ek, epsAv, erBank, erSyklisk, fcf, first, forrige, type Grunnlag, kontanter, n, nb, netto, nettogjeld, type Periode, roe, roic, tilbakekjop, utbetalt } from "./tall";

export type Krav = { id: string; navn: string; verdi: string; krav: string; helst?: string; ok: boolean | null; hvorfor: string; kap: string };
const p1 = (v: number | null) => (v === null || !Number.isFinite(v) ? "–" : `${nb(v, 1)} %`.replace("-", "−"));
const x1 = (v: number | null) => (v === null || !Number.isFinite(v) ? "–" : nb(v, 1).replace("-", "−"));
const sorter = (ar: Periode[]) => [...ar].sort((x, y) => (x.end < y.end ? -1 : 1));
const rad = (id: string, navn: string, v: number | null, vis: string, krav: string, test: (v: number) => boolean, hvorfor: string, kap: string, helst?: string): Krav => ({ id, navn, verdi: v === null || !Number.isFinite(v) ? "–" : vis, krav, helst, ok: v === null || !Number.isFinite(v) ? null : test(v), hvorfor, kap });

/** De fjorten kravene til kvalitet, like for alle. Tall som ikke finnes for et selskap, står som ukjent og teller ikke med. */
export function kvalitet(g: Grunnlag): Krav[] {
  const b = basis(g), p = b.p ?? undefined, ar = sorter(g.ar), f = forrige(ar, b.p), siste = ar.slice(-4), bank = erBank(g);
  const oms = n(p, "TotalRevenue"), vekst = (k: (x?: Periode) => number | null) => arligVekst(ar, k);
  // Banker har ikke bruttomargin, investert kapital eller fri kontantstrøm i vanlig forstand
  const ib = (v: number | null) => (bank ? null : v);
  const aarlig = bank ? [] : ar.slice(1).map((x, i) => roic(x, ar[i])).filter((v): v is number => v !== null).slice(-4);
  // Antall aksjer per år over tid, så én enkelt emisjon ikke avgjør alene
  const nye = g.splitt ? [] : ar.slice(1).map((x, i) => aksjevekst(x, ar[i])).filter((v): v is number => v !== null).slice(-3);
  const utv = nye.length ? nye.reduce((a, v) => a + v, 0) / nye.length : null;
  const gm = ib(div(n(p, "GrossProfit"), oms, 100)), r = ib(roic(p, f)), re = roe(p, f), fm = ib(div(fcf(p), oms, 100)), co = ib(div(capex(p), oms, 100)), cc = ib((cfo(p) ?? 0) > 0 ? div(capex(p), cfo(p), 100) : null);
  const ov = vekst((x) => n(x, "TotalRevenue")), eps = vekst(epsAv);
  const par = siste.filter((x) => fcf(x) !== null && netto(x) !== null), sn = par.reduce((s, x) => s + netto(x)!, 0), konv = ib(par.length >= 2 && sn > 0 ? (par.reduce((s, x) => s + fcf(x)!, 0) / sn) * 100 : null);
  const ng = ib(nettogjeld(p)), rk = n(p, "InterestExpense"), utenGjeld = ng !== null && ng <= 0, de = (ek(p) ?? 0) > 0 ? div(n(p, "TotalDebt"), ek(p), 100) : null;
  const rd = ib(ebit(p) !== null && rk ? ebit(p)! / Math.abs(rk) : null), nf = ng === null ? null : utenGjeld ? 0 : (fcf(p) ?? 0) > 0 ? ng / fcf(p)! : 999;
  return [
    rad("gm", "Bruttomargin", gm, p1(gm), "Over 40 %", (v) => v > 40, "Høy og stabil bruttomargin tyder på at selskapet kan bestemme prisen.", "28"),
    rad("roic", "Avkastning på kapitalen (ROIC)", r, p1(r), "Over 15 %", (v) => v > 15, "Viser hvor godt ledelsen bruker pengene.", "13", "20 %"),
    rad("roicar", "ROIC år for år", aarlig.length >= 3 ? aarlig.filter((x) => x > 10).length : null, `${aarlig.filter((x) => x > 10).length} av ${aarlig.length} år`, "Over 10 % hvert år", (k) => k === aarlig.length, "Høy og stabil ROIC er det beste tegnet på en vollgrav.", "28"),
    rad("roe", "Egenkapitalavkastning (ROE)", re, p1(re), "Over 15 %", (v) => v > 15, "Hva eierne tjener på pengene sine i selskapet. Mye gjeld kan blåse den opp.", "9", "20 %"),
    rad("fcfm", "FCF-margin", fm, p1(fm), "Over 10 %", (v) => v > 10, "Hvor mye av hver krone i salg som blir til penger.", "8", "15–20 %"),
    rad("konv", `Fri kontantstrøm av resultatet, ${par.length} år`, konv, p1(konv), "Over 80 %", (v) => v > 80, "Viser om resultatet er ekte penger.", "8", "90 %"),
    rad("capexoms", "Investeringer av omsetningen", co, p1(co), "Under 5 %", (v) => v < 5, "Lite kapitalbehov gir mer til eierne.", "30"),
    rad("capexcfo", "Investeringer av kontantstrømmen", cc, p1(cc), "Under 25 %", (v) => v < 25, "Hvor mye av pengene som må tilbake i driften.", "30", "15 %"),
    rad("oms", "Vekst i omsetning per år, 3 år", ov, p1(ov), "Over 5 %", (v) => v > 5, "Av egen kraft, ikke gjennom oppkjøp. Sjekk det i rapporten.", "28", "7 %"),
    rad("eps", "Vekst i resultat per aksje per år, 3 år", eps, p1(eps), "Over 7 %", (v) => v > 7, "Det som driver kursen over lang tid.", "28"),
    rad("rente", "Rentedekning", utenGjeld ? 999 : rd, utenGjeld ? "Netto kontanter" : `${x1(rd)} ganger`, "Over 10 ganger", (v) => v > 10, "Hvor mange ganger driftsresultatet dekker rentene.", "14", "15 ganger"),
    rad("gjeld", "Netto gjeld mot fri kontantstrøm", nf, utenGjeld ? "Netto kontanter" : nf === 999 ? "Negativ kontantstrøm" : `${x1(nf)} år`, "Under 4 år", (v) => v < 4, "Hvor lang tid det tar å bli gjeldfri.", "14"),
    rad("de", "Gjeld mot egenkapital", de, p1(de), "Under 80 %", (v) => v < 80, "Lav gjeld gjør at selskapet tåler dårlige år.", "14"),
    rad("aksjer", "Antall aksjer", utv, `${p1(utv)} i året`, "Øker ikke mer enn 0,5 % i året", (v) => v <= 0.5, "Nye aksjer gjør din andel mindre. Går antallet ned, får du mer av selskapet uten å gjøre noe.", "29"),
  ];
}
export const telling = (k: Krav[]) => ({ ok: k.filter((x) => x.ok === true).length, av: k.filter((x) => x.ok !== null).length });
/** Oppfyller minst to av tre krav, og har tall nok til å si noe. */
export const erKvalitet = (t: { ok: number; av: number }) => t.av >= 5 && t.ok / t.av >= 2 / 3 - 1e-9;

/** Punktene i Buffett-listen som kan regnes ut fra regnskapet (kapittel 32). */
export function buffett(g: Grunnlag): Krav[] {
  if (erBank(g)) return [];
  const b = basis(g), p = b.p ?? undefined, ar = sorter(g.ar), bf = n(p, "GrossProfit"), bp = bf !== null && bf > 0 ? bf : null;
  const sga = div(n(p, "SellingGeneralAndAdministration"), bp, 100), fou = div(n(p, "ResearchAndDevelopment"), bp, 100), avs = div(n(p, "ReconciledDepreciation"), bp, 100), e = ebit(p);
  const rente = e !== null && e > 0 && n(p, "InterestExpense") !== null ? (Math.abs(n(p, "InterestExpense")!) / e) * 100 : null, fs = n(p, "PretaxIncome"), sk = n(p, "TaxProvision"), skatt = fs !== null && fs > 0 && sk !== null ? (sk / fs) * 100 : null;
  const nm = div(netto(p), n(p, "TotalRevenue"), 100), gjeld = n(p, "TotalDebt"), kont = kontanter(p), lg = ek(p) !== null && ek(p)! > 0 ? div(n(p, "TotalLiabilitiesNetMinorityInterest"), ek(p)) : null;
  const stig = (k: (x?: Periode) => number | null) => { const v = ar.map((x) => k(x)).filter((x): x is number => x !== null); return v.length >= 3 ? { opp: v.slice(1).filter((x, i) => x > v[i]).length, av: v.length - 1 } : null; };
  const es = stig(epsAv), re = stig((x) => n(x, "RetainedEarnings")), pref = first(n(p, "PreferredStockEquity"), n(p, "PreferredStock")), tk = ar.slice(-4).map((x) => tilbakekjop(x)).filter((x): x is number => x !== null && x > 0).length;
  const ci = (netto(p) ?? 0) > 0 ? div(capex(p), netto(p), 100) : null, gm = div(bf, n(p, "TotalRevenue"), 100);
  const olje = /oil & gas (e&p|integrated)/i.test(g.bransje ?? "");
  return [
    rad("gm", "Bruttomargin", gm, p1(gm), "Over 40 %", (v) => v > 40, "Prisingsmakt.", "32"),
    rad("sga", "Salg og administrasjon av bruttofortjenesten", sga, p1(sga), "Under 30 %", (v) => v < 30, "Det skal ikke koste mye å holde på kundene. Mangler ofte i norske regnskaper, som deler kostnadene på en annen måte.", "32"),
    rad("fou", "Forskning av bruttofortjenesten", fou, p1(fou), "Under 30 %", (v) => v < 30, "Fortrinnet skal ikke måtte finnes opp på nytt hele tiden.", "32"),
    rad("avs", "Avskrivninger av bruttofortjenesten", avs, p1(avs), "Under 10 %", (v) => v < 10, "Lite kapitalbehov.", "32"),
    rad("rente", "Rentekostnader av driftsresultatet", rente, p1(rente), "Under 15 %", (v) => v < 15, "Lite gjeld.", "32"),
    rad("skatt", "Skatt av resultatet før skatt", skatt, p1(skatt), olje ? "Nær 78 %" : "Nær 22 %", (v) => (olje ? v >= 60 && v <= 90 : v >= 15 && v <= 30), "Betaler selskapet vanlig skatt, er resultatet oftere ekte. Rederier under tonnasjeskatt betaler nesten ingenting.", "32"),
    rad("nm", "Nettomargin", nm, p1(nm), "Over 20 %", (v) => v > 20, "Varig fortrinn.", "32"),
    rad("eps", "Resultat per aksje stiger", es?.opp ?? null, `${es?.opp} av ${es?.av} år`, "Hvert år", (v) => v === es!.av, "Eierne skal få del i veksten.", "32"),
    rad("kont", "Kontanter mot gjeld", gjeld !== null && kont !== null ? kont - gjeld : null, gjeld ? `${p1(((kont ?? 0) / gjeld) * 100)} av gjelden` : "Ingen gjeld", "Mer kontanter enn gjeld", (v) => v >= 0, "Motstandskraft i dårlige tider.", "32"),
    rad("lg", "Samlet gjeld mot egenkapitalen", lg, x1(lg), "Under 0,8", (v) => v < 0.8, "Soliditet. All gjeld teller, også til leverandører.", "32"),
    rad("pref", "Preferanseaksjer", pref ?? (ek(p) !== null && g.fund ? 0 : null), pref ? "Finnes" : "Ingen registrert", "Ingen", (v) => v === 0, "Ingen skal stå foran deg i køen.", "32"),
    rad("re", "Opptjent egenkapital vokser", re?.opp ?? null, `${re?.opp} av ${re?.av} år`, "Hvert år", (v) => v === re!.av, "Overskuddet blir værende og brukes.", "32"),
    rad("tk", "Har kjøpt egne aksjer", ar.some((x) => cfo(x) !== null) ? tk : null, `${tk} av ${Math.min(4, ar.length)} år`, "Minst ett år", (v) => v > 0, "Selskapet deler med eierne når aksjen er billig. Sjekk hva det betalte.", "32"),
    rad("ci", "Investeringer av resultatet", ci, p1(ci), "Under 25 %", (v) => v < 25, "Pengene skal ikke måtte tilbake i driften.", "32"),
  ];
}

/** Tallene Lynch så etter hos raske voksere. */
export function lynch(g: Grunnlag, tall: Record<string, number | null>): Krav[] {
  const t = (id: string) => tall[id] ?? null;
  return [
    rad("pe", "P/E", t("pe"), x1(t("pe")), "Under 25", (v) => v < 25, "Prisen skal ikke forutsette mirakler.", "32"),
    rad("pef", "P/E på neste års resultat", t("pef"), x1(t("pef")), "Under 15", (v) => v < 15, "Bygger på analytikernes anslag, som ofte er for høye.", "32"),
    ...(erBank(g) ? [] : [rad("de", "Gjeld mot egenkapital", t("de"), p1(t("de")), "Under 35 %", (v) => v < 35, "Lite gjeld gjør at selskapet overlever dårlige år.", "32")]),
    rad("epsc", "Vekst i resultat per aksje, 3 år", t("epsc"), p1(t("epsc")), "Over 15 %", (v) => v > 15, "Veksten er motoren. Over 50 % varer sjelden.", "32"),
    rad("peg", "PEG", t("peg"), x1(t("peg")), "Under 1,2", (v) => v < 1.2, "Prisen målt mot veksten.", "31"),
    rad("mcap", "Markedsverdi", t("mcap"), t("mcap") === null ? "–" : `${nb(t("mcap")! / 1e9, 1)} mrd. kr`, "Under ca. 50 mrd. kr", (v) => v < 50e9, "Små selskaper har lettere for å doble seg. Grensen er 5 milliarder dollar i heftet.", "32"),
  ];
}

export type Magisk = { rang: number; av: number; ey: number; roc: number; rEy: number; rRoc: number };
/** Greenblatts formel på alle selskapene i spillet: plassen på pris pluss plassen på kapitalavkastning. Finans, eiendom, kraft og selskaper med driftsunderskudd er ikke med. */
export function magisk(alle: Grunnlag[]): Record<string, Magisk> {
  const r = alle.filter((g) => !erBank(g) && !/Financial Services|Utilities|Real Estate/.test(g.sektor ?? "")).map((g) => {
    const b = basis(g), p = b.p ?? undefined, e = ebit(p), k = driftskapital(p);
    return { s: g.symbol, ey: e !== null && e > 0 && b.ev !== null && b.ev > 0 ? (e / b.ev) * 100 : null, roc: e !== null && k !== null && k > 0 ? (e / k) * 100 : null };
  }).filter((x): x is { s: string; ey: number; roc: number } => x.ey !== null && x.roc !== null);
  const plass = (k: "ey" | "roc") => Object.fromEntries([...r].sort((a, b) => b[k] - a[k]).map((x, i) => [x.s, i + 1]));
  const a = plass("ey"), c = plass("roc");
  return Object.fromEntries([...r].sort((x, y) => a[x.s] + c[x.s] - a[y.s] - c[y.s] || y.ey - x.ey).map((x, i) => [x.s, { rang: i + 1, av: r.length, ey: x.ey, roc: x.roc, rEy: a[x.s], rRoc: c[x.s] }]));
}
export const MAGISK_TOPP = 30;

/** Hvor pengene ble av de siste årene: alt som andel av kontantstrømmen fra driften. */
export type Bruk = { fra: string; til: string; ar: number; cfo: number; ut: { navn: string; v: number; tekst: string }[]; inn: { navn: string; v: number }[] };
export function pengebruk(g: Grunnlag): Bruk | null {
  if (erBank(g)) return null;
  const ar = sorter(g.ar).filter((x) => cfo(x) !== null).slice(-5);
  if (ar.length < 2) return null;
  const sum = (k: (x: Periode) => number | null) => ar.reduce((s, x) => s + (k(x) ?? 0), 0);
  const kjop = -sum((x) => first(n(x, "NetBusinessPurchaseAndSale"), n(x, "PurchaseOfBusiness"))), gjeld = sum((x) => n(x, "NetIssuancePaymentsOfDebt")), nye = sum((x) => { const v = n(x, "IssuanceOfCapitalStock"); return v === null ? null : Math.abs(v); });
  const ut = [
    { navn: "Investeringer (capex)", v: sum(capex), tekst: "Vedlikehold og vekst i egen drift" }, { navn: "Oppkjøp", v: Math.max(0, kjop), tekst: "Kjøp av selskaper, minus salg" },
    { navn: "Nedbetaling av gjeld", v: Math.max(0, -gjeld), tekst: "Avdrag minus nye lån" }, { navn: "Utbytte", v: sum(utbetalt), tekst: "Til alle eierne" }, { navn: "Tilbakekjøp", v: sum(tilbakekjop), tekst: "Til dem som solgte" },
  ].filter((x) => x.v > 0);
  const inn = [{ navn: "Nye lån", v: Math.max(0, gjeld) }, { navn: "Nye aksjer", v: nye }, { navn: "Salg av virksomhet", v: Math.max(0, -kjop) }].filter((x) => x.v > 0);
  return { fra: ar[0].end.slice(0, 4), til: ar.at(-1)!.end.slice(0, 4), ar: ar.length, cfo: sum(cfo), ut, inn };
}

// ---------- Hva slags selskap er det? (Lynch, kapittel 32) ----------
export type Type = "treg" | "solid" | "rask" | "syklisk" | "snu" | "skjult";
export const TYPER: { id: Type; navn: string; kort: string }[] = [
  { id: "treg", navn: "Treg vokser", kort: "Stort og modent. Vokser omtrent som økonomien. Se på utbyttet og prisen." },
  { id: "solid", navn: "Solid kjempe", kort: "Vokser rundt 10 % og tåler nedgang. Se på P/E mot eget snitt." },
  { id: "rask", navn: "Rask vokser", kort: "Vokser 20 % eller mer. Se på gjeld og hvor lenge veksten kan vare." },
  { id: "syklisk", navn: "Syklisk", kort: "Følger økonomien eller en råvarepris. Compounding Quality unngår disse." },
  { id: "snu", navn: "Snuoperasjon", kort: "I trøbbel, men kan komme tilbake. Se på kontanter og plan." },
  { id: "skjult", navn: "Skjult verdi", kort: "Eiendom, kontanter eller rettigheter som ikke synes. Se på hvem som kan få dem ut." },
];
export const typeNavn = (t?: string) => TYPER.find((x) => x.id === t)?.navn ?? "ikke valgt";

/** Forventet årlig avkastning: vekst i resultat per aksje, utbytte og endring i P/E (kapittel 31). */
export function forventet(v: { g: number; peNa: number; peSlutt: number; ar: number; utbytte: number }): { enkel: number; noyaktig: number; prising: number } | null {
  if (![v.g, v.peNa, v.peSlutt, v.ar, v.utbytte].every(Number.isFinite) || v.peNa <= 0 || v.peSlutt <= 0 || v.ar < 1) return null;
  const prising = ((v.peSlutt - v.peNa) / v.peNa / v.ar) * 100;
  return { enkel: v.g + v.utbytte + prising, noyaktig: ((1 + v.g / 100) * (v.peSlutt / v.peNa) ** (1 / v.ar) - 1) * 100 + v.utbytte, prising };
}
/** Veksten du kan regne med: anslaget kuttes med 30 %, fordi analytikere oftest er for optimistiske (kapittel 31). */
export const KUTT = 0.7;
/** Kontantstrømmen til omvendt DCF: uten lønn i aksjer, og med den delen av investeringene som er vekst. */
export function justertFcf(p?: Periode): { fcf: number; sbc: number; vekstcapex: number; justert: number } | null {
  const f = fcf(p);
  if (f === null) return null;
  const sbc = Math.abs(n(p, "StockBasedCompensation") ?? 0), c = capex(p), d = n(p, "ReconciledDepreciation"), vc = c !== null && d !== null ? Math.max(0, c - Math.abs(d)) : 0;
  return { fcf: f, sbc, vekstcapex: vc, justert: f - sbc + vc };
}
export { erSyklisk };
