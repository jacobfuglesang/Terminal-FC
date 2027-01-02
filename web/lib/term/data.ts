// Innholdet i panelene. Hver funksjon gir en vanlig tabell (Svar), pluss det grafene trenger i «ekstra».
// Alt her ligger bak innloggingen. Beløp fra porteføljen tas aldri med, bare andeler og prosent.
import { getAnnouncements, getBriefs, getBunkers, getChokepoints, getDaily, getFreight, getFundamentals, getNews, getReports, getRuns24, getShorts, getStatus, getWorldBrief, getWorldNews } from "@/lib/db";
import { change } from "@/lib/calc";
import { fxToNok, getCompanyAI, getCompanyNews, getFollowed, getPacks } from "@/lib/follow";
import { CRED, searchKnowledge } from "@/lib/knowledge";
import { chapter, course, lastOpened, progress, unlocked } from "@/lib/kurs";
import { positions } from "@/lib/pfmath";
import { listTrades } from "@/lib/portfolio";
import { screenRows } from "@/lib/screen";
import { FREQ_TEXT, SOURCES } from "@/lib/sources";
import { iso, json, num, type Row, sdb, tick } from "@/lib/spill/base";
import { grunnlag, selskap, type SelskapData } from "@/lib/spill/selskap";
import { GRUPPER, nokkeltall, type Tall, vis } from "@/lib/spill/tall";
import { COMPANIES, FREIGHT_NAME } from "@/lib/universe";
import { AAR, BORSER, borsFor, nesteFri, okter, status, tidspunkt } from "./bors";
import { brukteFelt, FELT, lesFilter, passer, sektorNavn } from "./eqs";
import { dagAv, dagskurser, DAGER, graf, PERIODER, yahoo } from "./hist";
import { type Bar, type Dagsserie, samvariasjon, statistikk, ukepar } from "./indikatorer";
import type { Instrument, Kol, Rad, Svar, Valg } from "./typer";

export type Inn = { s?: string; a?: string; fane?: string };
type Panel = (i: Inn) => Promise<Svar>;

const YAHOO = { kilde: "Yahoo Finance, forsinket", kildeUrl: "https://finance.yahoo.com/" };
const NEWSWEB = { kilde: "Oslo Børs Newsweb", kildeUrl: "https://newsweb.oslobors.no/" };
const melding = (id: number) => `https://newsweb.oslobors.no/message/${id}`;
const pst = (a: number | null, b: number | null) => (a !== null && b !== null && b !== 0 ? (a / b - 1) * 100 : null);
const iDag = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" });
const siden = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const nyest = (x: (string | null | undefined)[]) => x.filter((y): y is string => !!y).sort().at(-1) ?? null;
const no = (v: number, d = 1) => v.toFixed(d).replace(".", ",").replace("-", "−");
const velg = (f: Valg[], x?: string) => (f.some((y) => y.id === x) ? x! : f[0].id);

// ---------- Instrumenter ----------
/** Alt kommandolinjen kan slå opp: Oslo-aksjene, aksjene dine, rederiene, indekser, valuta og råvarer. */
export async function instrumenter(): Promise<Instrument[]> {
  const q = await sdb();
  const [st, tk, fol, packs] = await Promise.all([
    q`SELECT symbol, name FROM spill_stocks WHERE active ORDER BY turnover DESC NULLS LAST` as unknown as Promise<Row[]>,
    (q`SELECT symbol, kode, navn, gruppe FROM term_kurs ORDER BY rekke` as unknown as Promise<Row[]>).catch(() => [] as Row[]), getFollowed(), getPacks(),
  ]);
  const ut = new Map<string, Instrument>();
  const mine = new Set(fol.map((f) => f.symbol));
  const kode = (s: string) => s.replace(/\.(OL|ST|CO|HE|L|DE|PA|AS|SW|TO)$/, "");
  for (const r of st) ut.set(String(r.symbol), { s: String(r.symbol), kode: kode(String(r.symbol)), navn: String(r.name), type: "aksje", mine: mine.has(String(r.symbol)) });
  for (const f of fol) if (!ut.has(f.symbol)) ut.set(f.symbol, { s: f.symbol, kode: kode(f.symbol), navn: f.name, type: "aksje", mine: true });
  if (packs.shipping) for (const c of COMPANIES) if (!ut.has(c.symbol)) ut.set(c.symbol, { s: c.symbol, kode: c.ticker, navn: c.name, type: "aksje" });
  for (const r of tk) ut.set(String(r.symbol), { s: String(r.symbol), kode: String(r.kode), navn: String(r.navn), type: String(r.gruppe) as Instrument["type"] });
  return [...ut.values()];
}
let navnMinne: { t: number; m: Map<string, Instrument> } | null = null;
async function navneliste() {
  if (!navnMinne || Date.now() - navnMinne.t > 5 * 60e3) navnMinne = { t: Date.now(), m: new Map((await instrumenter()).map((i) => [i.s, i])) };
  return navnMinne.m;
}
const navnPaa = async (s: string) => (await navneliste()).get(s)?.navn ?? tick(s);
const erIndeks = (s: string) => /[\^=]/.test(s) || s === "OSEBX.OL" || s === "000001.SS";

/** Kurs nå og ved fire tidligere datoer for mange aksjer på én gang. */
type Kursrad = { s: string; pris: number | null; d1: number | null; w1: number | null; m1: number | null; aar: number | null; y1: number | null; oms: number | null; tid: string | null };
async function kursrader(symboler: string[]): Promise<Record<string, Kursrad>> {
  if (!symboler.length) return {};
  const q = await sdb();
  const w = siden(7), m = siden(30), y = siden(365), nyttaar = `${Number(iDag().slice(0, 4)) - 1}-12-31`;
  const r = (await q`SELECT x.s, coalesce(k.price, t.pris, o.price)::float AS pris, coalesce(k.prev_close, t.forrige, o.prev_close)::float AS forrige, coalesce(k.market_time, t.tid, o.market_time) AS tid, (k.volume * k.price)::float AS oms,
      coalesce((SELECT close FROM spill_daily d WHERE d.symbol = x.s AND d.day <= ${w} ORDER BY d.day DESC LIMIT 1), (SELECT slutt FROM term_dag d WHERE d.symbol = x.s AND d.dag <= ${w} ORDER BY d.dag DESC LIMIT 1), (SELECT close FROM price_daily d WHERE d.symbol = x.s AND d.day <= ${w} ORDER BY d.day DESC LIMIT 1))::float AS w,
      coalesce((SELECT close FROM spill_daily d WHERE d.symbol = x.s AND d.day <= ${m} ORDER BY d.day DESC LIMIT 1), (SELECT slutt FROM term_dag d WHERE d.symbol = x.s AND d.dag <= ${m} ORDER BY d.dag DESC LIMIT 1), (SELECT close FROM price_daily d WHERE d.symbol = x.s AND d.day <= ${m} ORDER BY d.day DESC LIMIT 1))::float AS m,
      coalesce((SELECT close FROM spill_daily d WHERE d.symbol = x.s AND d.day <= ${nyttaar} ORDER BY d.day DESC LIMIT 1), (SELECT slutt FROM term_dag d WHERE d.symbol = x.s AND d.dag <= ${nyttaar} ORDER BY d.dag DESC LIMIT 1), (SELECT close FROM price_daily d WHERE d.symbol = x.s AND d.day <= ${nyttaar} ORDER BY d.day DESC LIMIT 1))::float AS n,
      coalesce((SELECT close FROM spill_daily d WHERE d.symbol = x.s AND d.day <= ${y} ORDER BY d.day DESC LIMIT 1), (SELECT slutt FROM term_dag d WHERE d.symbol = x.s AND d.dag <= ${y} ORDER BY d.dag DESC LIMIT 1), (SELECT close FROM price_daily d WHERE d.symbol = x.s AND d.day <= ${y} ORDER BY d.day DESC LIMIT 1))::float AS y
    FROM unnest(${symboler}::text[]) AS x(s) LEFT JOIN spill_quotes k ON k.symbol = x.s LEFT JOIN term_kurs t ON t.symbol = x.s LEFT JOIN quotes o ON o.symbol = x.s`) as Row[];
  return Object.fromEntries(r.map((x) => {
    const p = num(x.pris);
    return [String(x.s), { s: String(x.s), pris: p, d1: pst(p, num(x.forrige)), w1: pst(p, num(x.w)), m1: pst(p, num(x.m)), aar: pst(p, num(x.n)), y1: pst(p, num(x.y)), oms: num(x.oms), tid: iso(x.tid) }];
  }));
}
/** Sluttkursene de siste ukene, til de små linjene i tabellene */
async function smaalinjer(symboler: string[], dager = 45): Promise<Record<string, number[]>> {
  const q = await sdb();
  const r = (await q`SELECT symbol, array_agg(slutt::float ORDER BY dag) AS c FROM term_dag WHERE symbol = ANY(${symboler}) AND dag > ${siden(dager)} GROUP BY symbol`) as Row[];
  return Object.fromEntries(r.map((x) => [String(x.symbol), (x.c as unknown[]).map(Number)]));
}
const K = {
  kode: { k: "kode", navn: "Kode" } as Kol, navn: { k: "navn", navn: "Navn", lang: true } as Kol, siste: { k: "siste", navn: "Siste", f: "kurs" } as Kol,
  d1: { k: "d1", navn: "1 dag", f: "pst", d: 2, farge: true } as Kol, w1: { k: "w1", navn: "1 uke", f: "pst", farge: true, bred: true } as Kol, m1: { k: "m1", navn: "1 mnd", f: "pst", farge: true } as Kol,
  aar: { k: "aar", navn: "I år", f: "pst", farge: true, bred: true } as Kol, y1: { k: "y1", navn: "1 år", f: "pst", farge: true, bred: true } as Kol, graf: { k: "graf", navn: "6 uker", f: "graf", bred: true } as Kol,
};

// ---------- Marked ----------
async function termkurser(gruppe: string): Promise<{ rader: Rad[]; hentet: string | null }> {
  const q = await sdb();
  const r = (await q`SELECT symbol, kode, navn, enhet, desimaler, oppdatert FROM term_kurs WHERE gruppe = ${gruppe} ORDER BY rekke`) as Row[];
  const s = r.map((x) => String(x.symbol));
  const [k, l] = await Promise.all([kursrader(s), smaalinjer(s)]);
  return { hentet: nyest(r.map((x) => iso(x.oppdatert))), rader: r.map((x) => { const y = k[String(x.symbol)]; return { _k: `${x.kode} GP`, _d: Number(x.desimaler), _s: String(x.symbol), kode: String(x.kode), navn: String(x.navn), enhet: String(x.enhet ?? ""), siste: y?.pris ?? null, d1: y?.d1 ?? null, w1: y?.w1 ?? null, m1: y?.m1 ?? null, aar: y?.aar ?? null, y1: y?.y1 ?? null, graf: l[String(x.symbol)] ?? null, tid: y?.tid ?? null }; }) };
}
const VENTER = "Tallene hentes ved neste kjøring. Den går hvert 15. minutt i børstiden og om morgenen.";

const WEI: Panel = async () => {
  const { rader, hentet } = await termkurser("indeks");
  for (const r of rader) { const b = borsFor(String(r._s)); const t = b ? status(b) : null; r.bors = !t ? null : t.apen ? "åpen" : /helligdag/.test(t.tekst) ? "fridag" : /helg/.test(t.tekst) ? "helg" : t.tekst === "pause" ? "pause" : "stengt"; }
  return { tittel: "Verdensindekser", kol: [K.kode, K.navn, K.siste, K.d1, { ...K.m1, bred: true }, K.aar, K.graf, { k: "bors", navn: "Børs" }], rader, ...YAHOO, hentet, tom: VENTER, merk: "VIX måler hvor mye uro markedet venter seg, så den stiger ofte når aksjene faller." };
};
const CMDTY: Panel = async () => {
  const { rader, hentet } = await termkurser("råvare");
  return { tittel: "Råvarer", kol: [K.kode, K.navn, K.siste, { k: "enhet", navn: "Enhet", lang: true, bred: true }, K.d1, { ...K.m1, bred: true }, K.aar, K.graf], rader, ...YAHOO, hentet, tom: VENTER, merk: "Prisene er fra terminkontrakten som utløper først. Når kontrakten byttes, kan prisen hoppe uten at markedet har gjort det.", side: { href: "/ravarer", navn: "Råvarer og makro" } };
};
const FXC: Panel = async () => {
  const { rader, hentet } = await termkurser("valuta");
  const k = Object.fromEntries(rader.map((r) => [String(r.kode), r.siste as number | null]));
  const nok: Record<string, number | null> = { NOK: 1, USD: k.USDNOK, EUR: k.EURNOK, GBP: k.GBPNOK, SEK: k.SEKNOK, DKK: k.DKKNOK, CHF: k.CHFNOK, JPY: k.JPYNOK, CAD: k.CADNOK, CNY: k.USDNOK && k.USDCNY ? k.USDNOK / k.USDCNY : null, AUD: k.USDNOK && k.AUDUSD ? k.USDNOK * k.AUDUSD : null };
  return { tittel: "Valuta", kol: [K.kode, { k: "enhet", navn: "Betyr", lang: true }, K.siste, K.d1, { ...K.m1, bred: true }, K.aar, K.graf], rader, ...YAHOO, hentet, tom: VENTER, merk: "Stiger USD/NOK, er kronen blitt svakere mot dollar. Banken din legger på et påslag når du veksler.", ekstra: { nok } };
};

const MON: Panel = async ({ fane }) => {
  const faner = [{ id: "alle", navn: "Alle" }, { id: "eier", navn: "Eier" }, { id: "folger", navn: "Følger" }], f = velg(faner, fane);
  const fol = (await getFollowed()).filter((x) => f === "alle" || x.owned === (f === "eier"));
  const k = await kursrader(fol.map((x) => x.symbol));
  const q = await sdb();
  const fu = fol.length ? ((await q`SELECT symbol, data->'next_report'->>'date' AS d FROM fundamentals WHERE symbol = ANY(${fol.map((x) => x.symbol)})`) as Row[]) : [];
  const rap = Object.fromEntries(fu.map((r) => [String(r.symbol), r.d ? String(r.d).slice(0, 10) : null])), dag = iDag();
  return { tittel: "Watchlist", faner, fane: f, kol: [K.kode, K.navn, K.siste, K.d1, K.w1, K.m1, K.aar, { k: "rap", navn: "Rapport", f: "dato", bred: true }], ...YAHOO, hentet: nyest(Object.values(k).map((x) => x.tid)),
    rader: fol.map((x) => { const y = k[x.symbol]; return { _k: x.symbol, _v: x.owned, kode: tick(x.symbol), navn: x.name, siste: y?.pris ?? null, d1: y?.d1 ?? null, w1: y?.w1 ?? null, m1: y?.m1 ?? null, aar: y?.aar ?? null, rap: rap[x.symbol] && rap[x.symbol]! >= dag ? rap[x.symbol] : null }; }),
    tom: f === "alle" ? "Du følger ingen aksjer ennå. Legg dem til på watchlistsiden." : "Ingen aksjer her ennå.", side: { href: "/watchlist", navn: "Endre watchlisten" }, merk: "Uthevet kode betyr at du eier aksjen. Kursen vises i valutaen aksjen handles i." };
};

const grafsvar = (b: Bar[], intradag: boolean): Rad[] => b.map((x, i) => ({ tid: intradag ? new Date(x[0] * 1000).toISOString() : dagAv(x[0]), aapen: x[1], hoy: x[2], lav: x[3], siste: x[4], d1: i ? pst(x[4], b[i - 1][4]) : null, vol: x[5] })).reverse();
const kursKol = (intradag: boolean): Kol[] => [{ k: "tid", navn: intradag ? "Tid" : "Dato", f: intradag ? "tid" : "dato" }, { k: "aapen", navn: "Åpning", f: "kurs", bred: true }, { k: "hoy", navn: "Høyest", f: "kurs" }, { k: "lav", navn: "Lavest", f: "kurs" }, { k: "siste", navn: "Slutt", f: "kurs" }, { k: "d1", navn: "Endring", f: "pst", d: 2, farge: true }, { k: "vol", navn: "Antall omsatt", f: "tall", d: 0, bred: true }];
const valutaTekst = (v: string) => (v === "GBp" ? "pence" : v);
const desim = (p: number | null) => (p === null ? 2 : Math.abs(p) < 10 ? 3 : Math.abs(p) >= 10000 ? 0 : 2);

const GP: Panel = async ({ s = "OSEBX.OL", fane }) => {
  const faner = [...PERIODER], f = velg(faner, fane ?? "6M");
  const [g, navn] = await Promise.all([graf(s, f), navnPaa(s)]);
  if (!g) return { tittel: `Kursgraf · ${navn}`, faner, fane: f, kol: [], rader: [], ...YAHOO, tom: f === "1D" || f === "1U" ? "Yahoo svarte ikke med dagens kurser. Prøv 1M, eller prøv igjen om litt." : `Fant ingen kurser for ${tick(s)}. Sjekk tickeren, for eksempel EQNR eller AAPL.` };
  const { h, bars, fra, intradag } = g, d = desim(h.pris), vist = bars.slice(fra);
  const rader = grafsvar(vist, intradag).map((r) => ({ ...r, _d: d }));
  return { tittel: `Kursgraf · ${navn === tick(s) ? h.navn : navn}`, faner, fane: f, kol: kursKol(intradag), rader, ...YAHOO, hentet: h.tid,
    merk: f === "5Å" ? "Hvert lys er én uke. Utbytte er ikke lagt til." : intradag ? undefined : "Hvert lys er én dag. Utbytte er ikke lagt til.",
    ekstra: { bars: bars.map((b) => b.map((x) => (x === null ? null : Number(x.toPrecision(8))))), fra, intradag, uke: f === "5Å", pris: h.pris, endring: pst(h.pris, h.forrige), periode: vist.length > 1 ? pst(vist[vist.length - 1][4], vist[0][4]) : null, valuta: erIndeks(s) ? "" : valutaTekst(h.valuta), d, symbol: s } };
};
const HP: Panel = async ({ s = "OSEBX.OL", fane }) => {
  const faner = [{ id: "1M", navn: "1M" }, { id: "6M", navn: "6M" }, { id: "1Å", navn: "1Å" }, { id: "5Å", navn: "5Å" }], f = velg(faner, fane);
  const [h, navn] = await Promise.all([dagskurser(s, DAGER[f] + 7), navnPaa(s)]);
  if (!h?.bars.length) return { tittel: `Historiske kurser · ${navn}`, faner, fane: f, kol: [], rader: [], ...YAHOO, tom: `Fant ingen kurser for ${tick(s)}.` };
  const fra = siden(DAGER[f]), d = desim(h.pris);
  return { tittel: `Historiske kurser · ${navn}`, faner, fane: f, kol: kursKol(false), rader: grafsvar(h.bars, false).filter((r) => String(r.tid) >= fra).map((r) => ({ ...r, _d: d })), ...YAHOO, hentet: h.tid, merk: `Kurser i ${erIndeks(s) ? "poeng" : valutaTekst(h.valuta) || "lokal valuta"}, justert for splitt, men ikke for utbytte.` };
};

async function osloAksjer() {
  const q = await sdb();
  const r = (await q`SELECT s.symbol, s.name, s.sector, s.industry, s.mcap, k.price, k.prev_close, k.volume, k.market_time FROM spill_stocks s JOIN spill_quotes k USING (symbol) WHERE s.active AND k.price > 0`) as Row[];
  return r.map((x) => ({ s: String(x.symbol), navn: String(x.name), sektor: x.sector ? String(x.sector) : null, bransje: x.industry ? String(x.industry) : null, mcap: num(x.mcap), pris: Number(x.price), d1: pst(num(x.price), num(x.prev_close)), oms: (num(x.volume) ?? 0) * Number(x.price), tid: iso(x.market_time) }));
}
const MOST: Panel = async ({ fane }) => {
  const faner = [{ id: "oms", navn: "Mest omsatt" }, { id: "opp", navn: "Vinnere" }, { id: "ned", navn: "Tapere" }], f = velg(faner, fane);
  const a = await osloAksjer(), dag = nyest(a.map((x) => x.tid));
  // En aksje som ikke er handlet samme dag som de andre, har gammel endring
  const ferske = a.filter((x) => x.tid && dag && x.tid.slice(0, 10) === dag.slice(0, 10));
  const r = (f === "oms" ? [...ferske].sort((x, y) => y.oms - x.oms) : ferske.filter((x) => x.d1 !== null && (f === "opp" ? x.d1 > 0 : x.d1 < 0)).sort((x, y) => (f === "opp" ? y.d1! - x.d1! : x.d1! - y.d1!))).slice(0, 15);
  return { tittel: "Oslo Børs", faner, fane: f, kol: [K.kode, K.navn, K.siste, K.d1, { k: "oms", navn: "Omsatt, mill. kr", f: "tall", d: 0 }], rader: r.map((x) => ({ _k: x.s, kode: tick(x.s), navn: x.navn, siste: x.pris, d1: x.d1, oms: x.oms / 1e6 })), ...YAHOO, hentet: dag, tom: VENTER,
    merk: `Gjelder ${a.length} Oslo-aksjer, de samme som i aksjespillet. Små aksjer kan stige eller falle mye på få handler.` };
};
const IMAP: Panel = async ({ fane, a }) => {
  const packs = await getPacks();
  const faner = [{ id: "oslo", navn: "Oslo Børs" }, { id: "mine", navn: "Mine" }, ...(packs.shipping ? [{ id: "red", navn: "Rederier" }] : [])], f = velg(faner, fane);
  const per = [{ id: "d1", navn: "1 dag" }, { id: "w1", navn: "1 uke" }, { id: "m1", navn: "1 måned" }, { id: "aar", navn: "I år" }], p = velg(per, a) as "d1";
  const oslo = await osloAksjer(), cap = Object.fromEntries(oslo.map((x) => [x.s, x.mcap]));
  let liste: { s: string; navn: string; mcap: number | null }[];
  if (f === "oslo") liste = oslo.map((x) => ({ s: x.s, navn: x.navn, mcap: x.mcap })).sort((x, y) => (y.mcap ?? 0) - (x.mcap ?? 0)).slice(0, 60);
  else {
    const l = f === "mine" ? (await getFollowed()).map((x) => ({ s: x.symbol, navn: x.name, cur: x.currency })) : COMPANIES.map((c) => ({ s: c.symbol, navn: c.name, cur: "NOK" }));
    const q = await sdb();
    const [fu, qs] = await Promise.all([q`SELECT symbol, data->'info'->>'marketCap' AS c, data->'info'->>'currency' AS v FROM fundamentals WHERE symbol = ANY(${l.map((x) => x.s)})` as unknown as Promise<Row[]>, q`SELECT symbol, price FROM quotes WHERE symbol LIKE '%NOK=X'` as unknown as Promise<Row[]>]);
    const fx = Object.fromEntries(qs.map((r) => [String(r.symbol), num(r.price)])), m = Object.fromEntries(fu.map((r) => { const c = num(r.c), v = fxToNok(r.v ? String(r.v) : "NOK", fx); return [String(r.symbol), c && v ? c * v : null]; }));
    liste = l.map((x) => ({ s: x.s, navn: x.navn, mcap: cap[x.s] ?? m[x.s] ?? null }));
  }
  const k = await kursrader(liste.map((x) => x.s));
  const caps = liste.map((x) => x.mcap ?? 0).filter((x) => x > 0), minst = caps.length ? Math.min(...caps) * 0.6 : 1;
  const rader: Rad[] = liste.map((x) => ({ _k: x.s, kode: tick(x.s), navn: x.navn, endring: k[x.s]?.[p] ?? null, mcap: x.mcap ? x.mcap / 1e9 : null }));
  return { tittel: "Varmekart", faner, fane: f, liste: { navn: "Periode", valg: per, verdi: p }, kol: [K.kode, K.navn, { k: "endring", navn: per.find((x) => x.id === p)!.navn, f: "pst", farge: true }, { k: "mcap", navn: "Børsverdi, mrd. kr", f: "tall", d: 1 }], rader, ...YAHOO, hentet: nyest(Object.values(k).map((x) => x.tid)),
    tom: f === "mine" ? "Du følger ingen aksjer ennå." : VENTER, merk: f === "oslo" ? `Viser de ${liste.length} største av Oslo-aksjene i terminalen. Størrelsen er børsverdien.` : "Størrelsen er børsverdien.",
    ekstra: { skala: { d1: 3, w1: 6, m1: 12, aar: 25 }[p], felt: liste.map((x) => ({ id: x.s, ticker: tick(x.s), name: x.navn, size: x.mcap || minst, change: k[x.s]?.[p] ?? null })) } };
};
const HOURS: Panel = async () => {
  const naa = new Date();
  const kl = (d: Date | null) => { if (!d) return "–"; const o = { timeZone: "Europe/Oslo" } as const, t = d.toLocaleTimeString("nb-NO", { ...o, hour: "2-digit", minute: "2-digit" }); return d.toLocaleDateString("sv-SE", o) === iDag() ? t : `${d.toLocaleDateString("nb-NO", { ...o, weekday: "long" })} ${t}`; };
  const dag = iDag(), hm = (k: string, sone: string) => tidspunkt(dag, k, sone).toLocaleTimeString("nb-NO", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit" });
  return { tittel: "Åpningstider", kol: [{ k: "navn", navn: "Børs", lang: true }, { k: "status", navn: "Nå", lang: true }, { k: "neste", navn: "Åpner eller stenger" }, { k: "vanlig", navn: "Vanlig dag", bred: true }, { k: "fri", navn: "Neste fridag", f: "dato" }],
    rader: BORSER.map((b) => { const s = status(b, naa), o = okter({ ...b, fri: [], halv: {} }, "2027-01-05").okter; return { _v: s.apen, navn: b.navn, status: s.tekst, neste: s.apen ? `stenger ${kl(s.stenger)}` : `åpner ${kl(s.neste)}`, vanlig: `${hm(o[0][0], b.sone)}–${hm(o[o.length - 1][1], b.sone)}`, fri: nesteFri(b, naa) }; }),
    kilde: "Børsenes egne kalendere", kildeUrl: BORSER[0].url, hentet: null, merk: `Alle klokkeslett er norsk tid. Fridagene gjelder ${AAR} og er sjekket for Europa og USA. For Asia er bare de vanlige åpningstidene lagt inn.` };
};

// ---------- Sammenligning ----------
const COMP: Panel = async ({ a, fane }) => {
  const faner = [{ id: "6M", navn: "6M" }, { id: "1Å", navn: "1Å" }, { id: "3Å", navn: "3Å" }, { id: "5Å", navn: "5Å" }], f = velg(faner, fane ?? "1Å");
  let valgt = (a ?? "").split(",").map((x) => x.trim().toUpperCase()).filter((x) => /^[A-Z0-9^][A-Z0-9.\-^=]{0,19}$/.test(x)).slice(0, 6);
  const egne = valgt.length > 0;
  if (!egne) { const fol = (await getFollowed()).slice(0, 3).map((x) => x.symbol); valgt = [...(fol.length >= 2 ? fol : ["EQNR.OL", "DNB.OL", "TEL.OL"]), "OSEBX.OL"]; }
  const dager = DAGER[f], navn = await navneliste();
  const [hs, ix] = await Promise.all([Promise.all(valgt.map((s) => dagskurser(s, dager + 7))), dagskurser("OSEBX.OL", dager + 7)]);
  const fra0 = siden(dager), ser = (h: Awaited<ReturnType<typeof dagskurser>>, fra: string): Dagsserie => { const b = (h?.bars ?? []).filter((x) => dagAv(x[0]) >= fra); return { d: b.map((x) => dagAv(x[0])), c: b.map((x) => x[4]) }; };
  const ok = valgt.map((s, i) => ({ s, h: hs[i] })).filter((x) => (x.h?.bars.length ?? 0) > 5);
  const mangler = valgt.filter((s) => !ok.some((x) => x.s === s)).map(tick);
  // Alle starter samme dag, ellers blir avkastningen ikke sammenlignbar
  const start = ok.map((x) => ser(x.h, fra0).d[0]).filter(Boolean).sort().at(-1) ?? fra0;
  const S = ok.map((x) => ({ s: x.s, navn: navn.get(x.s)?.navn ?? x.h!.navn, kode: navn.get(x.s)?.kode ?? tick(x.s), serie: ser(x.h, start) })), indeks = ix ? ser(ix, start) : null;
  const st = S.map((x) => statistikk(x.serie, x.s === "OSEBX.OL" ? null : indeks));
  const korr = S.map((x) => S.map((y) => (x === y ? 1 : samvariasjon(ukepar(x.serie, y.serie)))));
  const tynn = (x: Dagsserie) => { const n = Math.max(1, Math.ceil(x.d.length / 260)); return x.d.map((d, i) => [d, (x.c[i] / x.c[0]) * 100] as [string, number]).filter((_, i) => i % n === 0 || i === x.d.length - 1); };
  const kol: Kol[] = [K.kode, K.navn, { k: "ret", navn: "Avkastning", f: "pst", farge: true }, { k: "sving", navn: "Svingninger", f: "pros" }, { k: "fall", navn: "Største fall", f: "pst" }, { k: "beta", navn: "Beta", f: "tall", d: 2 }, ...(S.length > 1 ? S.map((x, i) => ({ k: `r${i}`, navn: `Mot ${x.kode}`, f: "tall", d: 2, bred: true }) as Kol) : [])];
  return { tittel: "Sammenligning", faner, fane: f, kol, rader: S.map((x, i) => ({ _k: `${x.kode} GP`, kode: x.kode, navn: x.navn, ret: st[i].ret, sving: st[i].sving, fall: st[i].fall, beta: x.s === "OSEBX.OL" ? 1 : st[i].beta, ...Object.fromEntries(S.map((_, j) => [`r${j}`, korr[i][j]])) })), ...YAHOO, hentet: nyest(ok.map((x) => x.h!.tid)),
    tom: "Skriv for eksempel COMP EQNR DNB TEL.",
    merk: `${mangler.length ? `Fant ikke kurser for ${mangler.join(", ")}. ` : ""}${start > siden(dager - 14) ? `Starter ${start.split("-").reverse().join(".")}, da den nyeste av dem har kurser fra. ` : ""}Svingninger er standardavviket regnet om til ett år. Beta er mot OSEBX og bygger på ukekurser. «Mot» viser samvariasjon fra −1 til 1. Hver aksje er målt i sin egen valuta, uten utbytte.`,
    ekstra: { valgt: S.map((x) => ({ s: x.s, kode: x.kode, navn: x.navn })), serier: S.map((x) => ({ navn: x.kode, pkt: tynn(x.serie) })) } };
};

// ---------- Aksjesøk ----------
type Sokrad = { s: string; navn: string; sektor: string | null; bransje: string | null; tall: Record<string, number | null> };
let sokMinne: { t: number; r: Sokrad[] } | null = null;
/** Nøkkeltallene til alle Oslo-aksjene. Det er mye å regne ut, så svaret huskes i en time. */
async function alleNokkeltall(): Promise<{ t: number; r: Sokrad[] }> {
  if (sokMinne && Date.now() - sokMinne.t < 36e5) return sokMinne;
  const q = await sdb();
  const s = ((await q`SELECT symbol FROM spill_stocks WHERE active`) as Row[]).map((r) => String(r.symbol));
  const { g } = await grunnlag(s);
  const r = Object.values(g).map((x) => { const t = Object.fromEntries(nokkeltall(x).map((y) => [y.id, y.v])); return { s: x.symbol, navn: x.navn, sektor: x.sektor, bransje: x.bransje, tall: { ...t, mcap: t.mcap === null || t.mcap === undefined ? null : t.mcap / 1e9 } }; });
  sokMinne = { t: Date.now(), r };
  return sokMinne;
}
export const STANDARDFILTER = "ROIC > 15 og P/E < 20";
const EQS: Panel = async ({ a }) => {
  const tekst = (a ?? STANDARDFILTER).slice(0, 300), f = lesFilter(tekst);
  const felles = { tittel: "Aksjesøk", kilde: "Yahoo Finance og egen utregning", kildeUrl: YAHOO.kildeUrl, ekstra: { filter: tekst } };
  if ("feil" in f) return { ...felles, kol: [], rader: [], tom: f.feil };
  const [m, k] = await Promise.all([alleNokkeltall(), (async () => { const q = await sdb(); return kursrader(((await q`SELECT symbol FROM spill_stocks WHERE active`) as Row[]).map((r) => String(r.symbol))); })()]);
  const med = m.r.map((x) => ({ ...x, tall: { ...x.tall, d1: k[x.s]?.d1 ?? null, m1: k[x.s]?.m1 ?? null, y1: k[x.s]?.y1 ?? null } as Record<string, number | null> }));
  const svar = med.map((x) => ({ x, p: passer(x, f.filter) })), treff = svar.filter((x) => x.p === true).map((x) => x.x), ukjent = svar.filter((x) => x.p === null).length;
  const bruk = [...new Set([...brukteFelt(f.filter), "pe", "roic", "ebitm", "dy", "mcap"])].slice(0, 9);
  const kol: Kol[] = [K.kode, K.navn, { k: "sektor", navn: "Sektor", bred: true }, ...bruk.map((id) => { const x = FELT.find((y) => y.id === id)!; const kurs = x.gruppe === "Kurs"; return { k: id, navn: id === "mcap" ? "Verdi, mrd. kr" : x.navn, f: kurs ? "pst" : x.enhet === "%" ? "pros" : "tall", d: 1, farge: kurs, bred: !brukteFelt(f.filter).includes(id) } as Kol; })];
  return { ...felles, kol, hentet: new Date(m.t).toISOString(), tom: "Ingen aksjer passer. Prøv en mildere grense.",
    rader: treff.sort((p, q) => (q.tall.mcap ?? 0) - (p.tall.mcap ?? 0)).map((x) => ({ _k: x.s, kode: tick(x.s), navn: x.navn, sektor: sektorNavn(x.sektor), ...Object.fromEntries(bruk.map((id) => [id, x.tall[id] ?? null])) })),
    merk: `${treff.length} av ${med.length} Oslo-aksjer passer.${ukjent ? ` ${ukjent} er utelatt fordi et av tallene mangler.` : ""} Et søk sier ikke at aksjen er god, bare at tallene er innenfor grensene.` };
};

// ---------- Selskap ----------
const selMinne = new Map<string, { t: number; d: Promise<SelskapData | null> }>();
function sel(s: string): Promise<SelskapData | null> {
  const h = selMinne.get(s);
  if (h && Date.now() - h.t < 3 * 60e3) return h.d;
  const d = selskap(s).catch((e) => { selMinne.delete(s); throw e; });
  if (selMinne.size > 40) selMinne.clear();
  selMinne.set(s, { t: Date.now(), d });
  return d;
}
const ikkeSelskap = async (tittel: string, s: string): Promise<Svar> => { const i = (await navneliste()).get(s), k = i?.kode ?? tick(s); return { tittel: `${tittel} · ${i?.navn ?? k}`, kol: [], rader: [], kilde: "", tom: `${i?.navn ?? k} er ikke et selskap. Prøv ${k} GP for kursgrafen.` }; };
/** Beløp sammenlignes ikke med sektoren. Selskapene har ulik størrelse, og noen regnskap er i dollar eller euro */
const sektorTall = (d: SelskapData, x: Tall, val: string) => (d.sektor[x.id] == null || !["x", "%", "ant"].includes(x.enhet) ? null : vis(d.sektor[x.id], x.enhet, val));
const VIKTIGE = ["mcap", "pe", "evebitda", "pb", "roic", "roe", "ebitm", "fcfm", "ngebitda", "ekandel", "dy"];

const DES: Panel = async ({ s = "EQNR.OL" }) => {
  if (erIndeks(s)) return ikkeSelskap("Om selskapet", s);
  const [d, fu, ai, fol, k] = await Promise.all([s.endsWith(".OL") ? sel(s) : null, getFundamentals(s), getCompanyAI(s), getFollowed(), kursrader([s])]);
  const y = d || fu || k[s]?.pris ? null : await yahoo(s, "5d", "1d");
  const navn = d?.aksje.name ?? fol.find((x) => x.symbol === s)?.name ?? fu?.profile?.longName ?? y?.navn ?? tick(s);
  const pris = k[s]?.pris ?? y?.pris ?? null, endring = k[s]?.d1 ?? (y ? pst(y.pris, y.forrige) : null);
  if (pris === null && !fu && !d) return { tittel: tick(s), kol: [], rader: [], kilde: "", tom: `Fant ikke noe selskap med tickeren ${tick(s)}.` };
  const b = borsFor(s), co = COMPANIES.find((c) => c.symbol === s), info = d?.g.fund?.info ?? {};
  const sektor = sektorNavn(d?.g.sektor ?? fu?.profile?.sector ?? null), ansatte = num(info.fullTimeEmployees) ?? fu?.info?.fullTimeEmployees ?? null;
  const neste = fu?.next_report?.date?.slice(0, 10) ?? d?.g.fund?.rapportdatoer?.map((x) => x.dato).filter((x) => x >= iDag()).sort()[0] ?? null;
  const fakta = [sektor !== "–" ? sektor : null, ansatte ? `${new Intl.NumberFormat("nb-NO").format(ansatte)} ansatte` : null, neste && neste >= iDag() ? `neste rapport ${neste.split("-").reverse().join(".")}` : null].filter((x): x is string => !!x);
  const engelsk = fu?.profile?.summary ?? (typeof info.longBusinessSummary === "string" ? info.longBusinessSummary : null);
  const tekst = co?.about ?? ai?.data?.posisjon?.tekst ?? engelsk ?? null;
  const t = d ? VIKTIGE.map((id) => d.tall.find((x) => x.id === id)).filter((x) => !!x) : [];
  const val = d ? String(d.g.fund?.info?.financialCurrency ?? "NOK") : "NOK";
  const sh = d?.short.at(-1);
  const rader: Rad[] = d
    ? [...t.map((x) => ({ navn: x.navn, v: vis(x.v, x.enhet, val), s: sektorTall(d, x, val) })), ...(sh ? [{ navn: "Short", v: `${no(sh.pct)} %`, s: null }] : [])]
    : fu ? ([["Markedsverdi", fu.info?.marketCap ? `${new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 1 }).format(fu.info.marketCap / 1e9)} mrd. ${fu.info.currency ?? ""}` : null], ["P/E", fu.info?.trailingPE], ["P/E, ventet", fu.info?.forwardPE], ["P/B", fu.info?.priceToBook], ["ROE", fu.profile?.returnOnEquity != null ? `${no(fu.profile.returnOnEquity * 100)} %` : null], ["Nettomargin", fu.profile?.profitMargins != null ? `${no(fu.profile.profitMargins * 100)} %` : null], ["Gjeld mot egenkapital", fu.profile?.debtToEquity != null ? `${no(fu.profile.debtToEquity, 0)} %` : null]] as [string, string | number | null | undefined][]).filter((x) => x[1] != null).map(([n, v]) => ({ navn: n, v: typeof v === "number" ? no(v) : v!, s: null })) : [];
  const folger = fol.some((x) => x.symbol === s);
  return { tittel: navn, kol: [{ k: "navn", navn: "Nøkkeltall", lang: true }, { k: "v", navn: "Selskapet", h: true }, ...(d ? [{ k: "s", navn: "Sektoren", h: true } as Kol] : [])], rader, kilde: "Yahoo Finance og Newsweb", kildeUrl: YAHOO.kildeUrl, hentet: k[s]?.tid ?? y?.tid ?? null,
    tom: folger ? "Nøkkeltallene hentes ved neste morgenkjøring." : "Legg aksjen til i watchlisten for å få nøkkeltall, meldinger og en KI-side.",
    merk: d ? `Sektoren er medianen av ${d.nSektor} Oslo-aksjer i samme sektor.` : undefined,
    side: folger ? { href: `/aksje/${encodeURIComponent(s)}`, navn: "KI-siden om selskapet" } : co ? { href: `/selskap/${co.id}`, navn: "Siden om rederiet" } : { href: "/watchlist", navn: "Legg til i watchlisten" },
    ekstra: { pris, endring, valuta: valutaTekst(d ? "NOK" : fu?.info?.currency ?? y?.valuta ?? ""), d: desim(pris), status: b ? status(b).tekst : "", tekst, ki: ai ? { kort: ai.data.kort, tid: ai.created_at } : null, engelsk: !!tekst && tekst === engelsk, fakta, kode: tick(s), eier: fol.find((x) => x.symbol === s)?.owned ?? false } };
};
const FA: Panel = async ({ s = "EQNR.OL", fane }) => {
  if (erIndeks(s)) return ikkeSelskap("Nøkkeltall", s);
  const d = s.endsWith(".OL") ? await sel(s) : null;
  if (!d) { const x = await DES({ s }); return { ...x, tittel: `Nøkkeltall · ${x.tittel}`, merk: "De fulle nøkkeltallene regnes bare ut for Oslo-aksjene i terminalen." }; }
  const faner = GRUPPER.map((g) => ({ id: g.id as string, navn: g.navn })), f = velg(faner, fane), val = String(d.g.fund?.info?.financialCurrency ?? "NOK");
  const t = d.tall.filter((x) => x.gruppe === f), aar = [...new Set(t.flatMap((x) => x.hist.map((h) => h.p)))].sort().slice(-3);
  return { tittel: `Nøkkeltall · ${d.aksje.name}`, faner, fane: f, kol: [{ k: "navn", navn: "Nøkkeltall", lang: true }, { k: "v", navn: "Nå", h: true }, { k: "s", navn: "Sektoren", h: true }, ...aar.map((a) => ({ k: `a${a}`, navn: a, h: true, bred: true }) as Kol)],
    rader: t.map((x) => ({ _tips: x.les, navn: x.navn, v: vis(x.v, x.enhet, val), s: sektorTall(d, x, val), ...Object.fromEntries(aar.map((a) => { const h = x.hist.find((y) => y.p === a); return [`a${a}`, h ? vis(h.v, x.enhet, val) : null]; })) })),
    kilde: "Yahoo Finance og egen utregning", kildeUrl: YAHOO.kildeUrl, hentet: d.oppdatert, tom: "Regnskapet er ikke hentet ennå.", merk: `Trykk på et nøkkeltall for å se hva det betyr. Sektoren er medianen av ${d.nSektor} aksjer. Streken betyr at tallet mangler eller ikke gir mening.`, ekstra: { tips: Object.fromEntries(t.map((x) => [x.navn, { formel: x.formel, les: x.les }])) } };
};
const RAPP: Panel = async ({ s }) => {
  if (s && erIndeks(s)) return ikkeSelskap("Kvartalsrapporter", s);
  const ki = await getReports(s ? { symbol: s, limit: 12 } : { limit: 20 }), navn = await navneliste();
  const d = s?.endsWith(".OL") ? await sel(s) : null;
  if (d?.rapporter.length) return { tittel: `Kvartalsrapporter · ${d.aksje.name}`, kol: [{ k: "dato", navn: "Dato", f: "dato" }, { k: "tittel", navn: "Rapport", lang: true }, { k: "ventet", navn: "Ventet", f: "tall", d: 2, bred: true }, { k: "faktisk", navn: "Ble", f: "tall", d: 2, bred: true }, { k: "aksje", navn: "Kursen", f: "pst", farge: true }, { k: "indeks", navn: "Børsen", f: "pst", farge: true, bred: true }],
    rader: d.rapporter.map((r) => ({ _h: r.filer[0]?.url ?? r.url, dato: r.dato.slice(0, 10), tittel: r.tittel, ventet: r.ventet, faktisk: r.faktisk, aksje: r.reaksjon?.aksje ?? null, indeks: r.reaksjon?.indeks ?? null })), ...NEWSWEB, hentet: d.rapporter[0]?.dato ?? null,
    merk: "Trykk på en rad for å åpne rapporten. «Ventet» og «Ble» er resultat per aksje hos Yahoo, i selskapets valuta. «Kursen» er endringen den første handelsdagen etterpå.", side: ki.length ? { href: `/rapporter?selskap=${COMPANIES.find((c) => c.symbol === s)?.id ?? ""}`, navn: "Lest av KI" } : undefined };
  return { tittel: s ? `Kvartalsrapporter · ${navn.get(s)?.navn ?? tick(s)}` : "Siste kvartalsrapporter", kol: [{ k: "dato", navn: "Dato", f: "dato" }, ...(s ? [] : [{ k: "navn", navn: "Selskap" } as Kol]), { k: "periode", navn: "Periode" }, { k: "tittel", navn: "Kort sagt", lang: true }],
    rader: ki.map((r) => ({ _h: COMPANIES.some((c) => c.symbol === r.symbol) ? `/rapporter?selskap=${COMPANIES.find((c) => c.symbol === r.symbol)!.id}` : melding(r.messageIds[0]), dato: r.published.slice(0, 10), navn: navn.get(r.symbol)?.navn ?? tick(r.symbol), periode: r.period, tittel: r.data?.headline ?? r.title })), ...NEWSWEB, hentet: ki[0]?.published ?? null,
    tom: s ? "Fant ingen rapporter for dette selskapet." : "Ingen rapporter er lest ennå. Skriv et selskap, for eksempel NHY RAPP.", merk: ki.length ? "Lest og oppsummert av KI, som kan ta feil. Trykk på en rad for tallene." : undefined, side: ki.length ? { href: "/rapporter", navn: "Alle rapportene" } : undefined };
};
const mineFaner = [{ id: "mine", navn: "Mine aksjer" }, { id: "oslo", navn: "Oslo Børs" }];
const CF: Panel = async ({ s, fane }) => {
  if (s && erIndeks(s)) return ikkeSelskap("Børsmeldinger", s);
  const f = s ? "" : velg(mineFaner, fane), q = await sdb(), navn = await navneliste();
  const sym = s ? [s] : f === "mine" ? (await getFollowed()).map((x) => x.symbol) : null;
  const [a, b] = await Promise.all([s ? getAnnouncements(s, 60) : getAnnouncements(undefined, 300),
    (sym ? q`SELECT id, symbol, title, kind, published FROM spill_meldinger WHERE symbol = ANY(${sym}) ORDER BY published DESC LIMIT 60` : q`SELECT id, symbol, title, kind, published FROM spill_meldinger ORDER BY published DESC LIMIT 60`) as unknown as Promise<Row[]>]);
  const m = new Map<number, Rad>();
  for (const x of a) if (!sym || sym.includes(x.symbol)) m.set(x.id, { _h: `/melding/${x.id}`, tid: x.published, kode: tick(x.symbol), navn: navn.get(x.symbol)?.navn ?? tick(x.symbol), kind: x.kind, tittel: x.title });
  for (const r of b) if (!m.has(Number(r.id))) m.set(Number(r.id), { _h: melding(Number(r.id)), tid: iso(r.published), kode: tick(String(r.symbol)), navn: navn.get(String(r.symbol))?.navn ?? "", kind: String(r.kind ?? "Annet"), tittel: String(r.title) });
  const rader = [...m.values()].sort((x, y) => (String(x.tid) < String(y.tid) ? 1 : -1)).slice(0, 60);
  return { tittel: s ? `Børsmeldinger · ${navn.get(s)?.navn ?? tick(s)}` : "Børsmeldinger", ...(s ? {} : { faner: mineFaner, fane: f }), kol: [{ k: "tid", navn: "Tid", f: "tid" }, ...(s ? [] : [K.kode]), { k: "kind", navn: "Type", bred: true }, { k: "tittel", navn: "Melding", lang: true }], rader, ...NEWSWEB, hentet: (rader[0]?.tid as string) ?? null,
    tom: s && !s.endsWith(".OL") ? "Newsweb har bare meldinger fra Oslo Børs." : f === "mine" ? "Ingen meldinger om aksjene dine ennå." : "Ingen meldinger ennå.", merk: f === "oslo" ? "Gjelder aksjene terminalen samler meldinger for." : undefined };
};
/** Samme handel kommer ofte både på norsk og engelsk. Den første med mest innhold vises. */
function utenDoble(r: Row[]): Row[] {
  const ut: Row[] = [];
  for (const x of r) {
    const j = ut.findIndex((y) => y.symbol === x.symbol && Math.abs(Date.parse(iso(y.tid)!) - Date.parse(iso(x.tid)!)) < 3 * 36e5 && y.id !== x.id && ((x.lest && y.lest && num(x.antall) === num(y.antall) && x.type === y.type) || (!x.lest && Math.abs(Date.parse(iso(y.tid)!) - Date.parse(iso(x.tid)!)) < 15 * 6e4)));
    if (j < 0) { ut.push(x); continue; }
    const p = (z: Row) => Number(!!z.lest) * 4 + Number(!!z.kurs) * 2 + Number(!!z.hvem);
    if (p(x) > p(ut[j])) ut[j] = x;
  }
  return ut;
}
const stor = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const INNS: Panel = async ({ s, fane }) => {
  if (s && erIndeks(s)) return ikkeSelskap("Innsidehandel", s);
  const f = s ? "" : velg(mineFaner, fane), navn = await navneliste(), q = await sdb();
  const kol: Kol[] = [{ k: "tid", navn: "Dato", f: "dato" }, ...(s ? [] : [K.kode]), { k: "hvem", navn: "Hvem", lang: true }, { k: "type", navn: "Hva", lang: true }, { k: "antall", navn: "Antall", f: "tall", d: 0 }, { k: "kurs", navn: "Kurs", f: "kurs" }, { k: "verdi", navn: "Verdi, mill.", f: "tall", d: 2, bred: true }];
  const tittel = s ? `Innsidehandel · ${navn.get(s)?.navn ?? tick(s)}` : "Innsidehandel", merkFelles = "Lest av et program med faste regler. Trykk på en rad for å lese meldingen. Tildelinger og opsjoner er ofte lønn, og sier mindre enn kjøp for egne penger.";
  if (s && !s.endsWith(".OL")) {
    const fu = await getFundamentals(s);
    const r = (fu?.insiders ?? []).slice(0, 40);
    return { tittel, kol: [kol[0], { k: "hvem", navn: "Hvem", lang: true }, { k: "type", navn: "Hva", lang: true }, { k: "antall", navn: "Antall", f: "tall", d: 0 }], rader: r.map((x) => ({ tid: x.date?.slice(0, 10) ?? null, hvem: `${x.insider}${x.position ? `, ${x.position}` : ""}`, type: x.text || "–", antall: x.shares })), ...YAHOO, hentet: fu?.updated ? iso(fu.updated) : null, tom: "Yahoo har ingen innsidehandler for dette selskapet. Følg aksjen, så hentes de hver dag." };
  }
  const sym = s ? [s] : f === "mine" ? (await getFollowed()).map((x) => x.symbol) : null;
  const r = ((await (sym ? q`SELECT * FROM term_innside WHERE symbol = ANY(${sym}) ORDER BY tid DESC, id, nr LIMIT 160` : q`SELECT * FROM term_innside ORDER BY tid DESC, id, nr LIMIT 240`).catch(() => [])) as Row[]);
  const rader: Rad[] = utenDoble(r).slice(0, 80).map((x) => {
    const slag = x.slag && x.slag !== "aksjer" ? ` (${x.slag})` : "";
    return { _h: melding(Number(x.id)), tid: iso(x.tid)!.slice(0, 10), kode: tick(String(x.symbol)), hvem: x.hvem ? `${x.hvem}${x.rolle ? `, ${String(x.rolle).toLowerCase()}` : ""}${x.naer ? " (nærstående)" : ""}` : x.lest ? `Ikke oppgitt${x.rolle ? `, ${String(x.rolle).toLowerCase()}` : ""}` : "Se meldingen",
      type: x.type ? `${stor(String(x.type))}${slag}` : "Ukjent", antall: num(x.antall), kurs: num(x.kurs), verdi: num(x.verdi) === null ? null : num(x.verdi)! / 1e6 };
  });
  return { tittel, ...(s ? {} : { faner: mineFaner, fane: f }), kol, rader, ...NEWSWEB, hentet: r.length ? iso(r[0].tid) : null, tom: s ? "Ingen innsidehandler det siste året." : f === "mine" ? "Ingen innsidehandler i aksjene dine det siste året." : "Meldingene leses ved neste kjøring.", merk: merkFelles };
};
const SI: Panel = async ({ s }) => {
  if (s && erIndeks(s)) return ikkeSelskap("Short", s);
  const navn = await navneliste(), alle = await getShorts(), FT = { kilde: "Finanstilsynet", kildeUrl: "https://ssr.finanstilsynet.no/" };
  if (s) {
    const r = alle.filter((x) => x.symbol === s);
    return { tittel: `Short · ${navn.get(s)?.navn ?? tick(s)}`, kol: [{ k: "dag", navn: "Dato", f: "dato" }, { k: "pct", navn: "Andel av aksjene", f: "pros", d: 2 }, { k: "n", navn: "Antall fond", f: "tall", d: 0 }], rader: [...r].reverse().slice(0, 60).map((x) => ({ dag: x.day, pct: x.pct, n: x.holders })), ...FT, hentet: r.at(-1)?.day ?? null, ekstra: { linje: r.map((x) => [x.day, x.pct]) },
      tom: "Ingen registrerte shortposisjoner. Bare posisjoner over 0,5 % blir offentlige.", merk: "Bare posisjoner over 0,5 % av aksjene blir offentlige, så det riktige tallet kan være høyere." };
  }
  const siste = new Map<string, { day: string; pct: number; n: number; for30: number | null }>(), grense = siden(30);
  for (const x of alle) { const h = siste.get(x.symbol); siste.set(x.symbol, { day: x.day, pct: x.pct, n: x.holders, for30: x.day <= grense ? x.pct : h?.for30 ?? null }); }
  const rader = [...siste.entries()].filter(([, x]) => x.pct > 0).sort((a, b) => b[1].pct - a[1].pct).slice(0, 40).map(([k, x]) => ({ _k: `${k} SI`, kode: tick(k), navn: navn.get(k)?.navn ?? "", pct: x.pct, e: x.for30 === null ? null : x.pct - x.for30, n: x.n, dag: x.day }));
  return { tittel: "Short", kol: [K.kode, K.navn, { k: "pct", navn: "Andel", f: "pros", d: 2 }, { k: "e", navn: "Siste mnd, prosentpoeng", f: "tall", d: 2 }, { k: "n", navn: "Fond", f: "tall", d: 0, bred: true }, { k: "dag", navn: "Dato", f: "dato", bred: true }], rader, ...FT, hentet: nyest(rader.map((x) => x.dag)), tom: "Ingen shortposisjoner er hentet ennå.", merk: "Mye short betyr at noen tror på fall. Det betyr ikke at de har rett." };
};
const CN: Panel = async ({ s = "EQNR.OL" }) => {
  if (erIndeks(s)) return ikkeSelskap("Selskapsnyheter", s);
  const navn = await navnPaa(s), q = await sdb();
  const [a, v] = await Promise.all([getCompanyNews(s, 40), (async () => { const k = navn.replace(/\s+(ASA|AS|plc|Ltd\.?|S\.A\.|SE)$/i, "").trim(); return k.length < 4 ? [] : ((await q`SELECT title, url, source, published FROM world_news WHERE title ILIKE ${`%${k.replace(/[%_]/g, "")}%`} ORDER BY published DESC LIMIT 20`.catch(() => [])) as Row[]); })()]);
  const m = new Map<string, Rad>();
  for (const x of a) m.set(x.title, { _h: x.url ?? undefined, tid: x.published ? iso(x.published) : null, tittel: x.title, kilde: x.source });
  for (const x of v) if (!m.has(String(x.title))) m.set(String(x.title), { _h: String(x.url), tid: iso(x.published), tittel: String(x.title), kilde: String(x.source ?? "") });
  const rader = [...m.values()].sort((x, y) => (String(x.tid) < String(y.tid) ? 1 : -1)).slice(0, 40);
  return { tittel: `Nyheter · ${navn}`, kol: [{ k: "tid", navn: "Tid", f: "tid" }, { k: "tittel", navn: "Sak", lang: true }, { k: "kilde", navn: "Kilde", bred: true }], rader, kilde: "Google News og nyhetssidene", hentet: (rader[0]?.tid as string) ?? null, tom: "Ingen saker. Følg aksjen, så samles nyhetene hver dag." };
};

// ---------- Makro ----------
async function data<T>(nokkel: string): Promise<{ d: T; hentet: string; merknad: string } | null> {
  const q = await sdb();
  const [r] = (await q`SELECT data, merknad, hentet FROM term_data WHERE nokkel = ${nokkel}`.catch(() => [])) as Row[];
  return r ? { d: json<T>(r.data, {} as T), hentet: iso(r.hentet)!, merknad: String(r.merknad ?? "") } : null;
}
const landnavn = new Intl.DisplayNames(["nb"], { type: "region" });
const land = (k: string) => { if (k === "XM") return "Euroområdet"; if (k === "EU") return "Euroområdet"; try { return landnavn.of(k) ?? k; } catch { return k; } };
type Kurvesett = Record<string, { navn: string; kilde: string; url: string; lop: Record<string, number>; kurver: { merke: string; dag: string; v: Record<string, number> }[]; ti: [string, number][] }>;
const LOPNAVN = (l: string) => l.replace(/^(\d+)M$/, "$1 mnd").replace(/^(\d+)Y$/, "$1 år");
const YCRV: Panel = async ({ fane }) => {
  const faner = [{ id: "NO", navn: "Norge" }, { id: "US", navn: "USA" }, { id: "EU", navn: "Euroområdet" }, { id: "alle", navn: "Alle tre" }], f = velg(faner, fane), x = await data<Kurvesett>("kurver");
  if (!x) return { tittel: "Rentekurver", faner, fane: f, kol: [], rader: [], kilde: "Norges Bank, US Treasury og ESB", tom: "Rentene hentes ved neste kjøring." };
  const sorter = (l: string[], lop: Record<string, number>) => l.sort((a, b) => lop[a] - lop[b]);
  if (f === "alle") {
    const s = (["NO", "US", "EU"] as const).filter((k) => x.d[k]), lop = Object.assign({}, ...s.map((k) => x.d[k].lop)) as Record<string, number>, l = sorter(Object.keys(lop), lop).filter((m) => s.filter((k) => x.d[k].kurver[0]?.v[m] !== undefined).length >= 2);
    return { tittel: "Rentekurver", faner, fane: f, kol: [{ k: "l", navn: "Løpetid" }, ...s.map((k) => ({ k, navn: x.d[k].navn, f: "pros", d: 2 }) as Kol)], rader: l.map((m) => ({ l: LOPNAVN(m), ...Object.fromEntries(s.map((k) => [k, x.d[k].kurver[0]?.v[m] ?? null])) })), kilde: s.map((k) => x.d[k].kilde.split(",")[0]).join(", "), kildeUrl: x.d.NO?.url, hentet: x.hentet, merk: "Viser bare løpetidene som minst to av dem har.",
      ekstra: { x: l.map(LOPNAVN), kurver: s.map((k) => ({ navn: x.d[k].navn, v: l.map((m) => x.d[k].kurver[0]?.v[m] ?? null) })) } };
  }
  const c = x.d[f];
  if (!c) return { tittel: "Rentekurver", faner, fane: f, kol: [], rader: [], kilde: "", tom: "Kilden svarte ikke. Den prøves på nytt ved neste kjøring.", hentet: x.hentet };
  const l = sorter(Object.keys(c.lop), c.lop), [n, m, y] = [0, 1, 2].map((i) => c.kurver[i]?.v ?? {});
  const a = n["10Y"], b = n["2Y"] ?? n["3M"];
  return { tittel: `Rentekurve · ${c.navn}`, faner, fane: f, kol: [{ k: "l", navn: "Løpetid" }, { k: "n", navn: "Nå", f: "pros", d: 2 }, { k: "m", navn: "1 måned siden", f: "pros", d: 2, bred: true }, { k: "y", navn: "1 år siden", f: "pros", d: 2, bred: true }, { k: "e", navn: "Siste år, prosentpoeng", f: "tall", d: 2 }],
    rader: l.map((q) => ({ l: LOPNAVN(q), n: n[q] ?? null, m: m[q] ?? null, y: y[q] ?? null, e: n[q] !== undefined && y[q] !== undefined ? n[q] - y[q] : null })), kilde: c.kilde, kildeUrl: c.url, hentet: c.kurver[0]?.dag ?? x.hentet,
    merk: a !== undefined && b !== undefined ? (a < b ? "De korte rentene er høyere enn de lange. Det har ofte kommet før nedgangstider, men ikke alltid." : "De lange rentene er høyere enn de korte. Det er det vanlige.") : undefined,
    ekstra: { x: l.map(LOPNAVN), kurver: c.kurver.map((k) => ({ navn: k.merke === "nå" ? "Nå" : stor(k.merke), v: l.map((q) => k.v[q] ?? null) })), ti: c.ti } };
};
const BTMM: Panel = async () => {
  const x = await data<{ land: { land: string; rente: number; dag: string; endret: string | null; for: number | null; aar: number | null }[] }>("styring"), forst = ["NO", "US", "XM", "GB", "SE", "DK", "CH", "JP", "CN"];
  const r = [...(x?.d.land ?? [])].sort((a, b) => { const i = forst.indexOf(a.land), j = forst.indexOf(b.land); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || land(a.land).localeCompare(land(b.land), "nb"); });
  return { tittel: "Styringsrenter", kol: [{ k: "land", navn: "Land", lang: true }, { k: "rente", navn: "Rente", f: "pros", d: 2 }, { k: "endret", navn: "Sist endret", f: "dato" }, { k: "for", navn: "Før det", f: "pros", d: 2, bred: true }, { k: "e", navn: "Siste år, prosentpoeng", f: "tall", d: 2 }], rader: r.map((l) => ({ _k: forst.includes(l.land) ? undefined : undefined, land: land(l.land), rente: l.rente, endret: l.endret, for: l.for, e: l.aar === null ? null : l.rente - l.aar })),
    kilde: "Norges Bank og BIS", kildeUrl: "https://data.bis.org/topics/CBPOL", hentet: x?.hentet ?? null, tom: "Rentene hentes ved neste kjøring.", merk: "BIS oppdaterer omtrent én gang i uken, så en helt ny endring kan mangle. Norge hentes fra Norges Bank hver dag." };
};
const WIRP: Panel = async () => {
  const x = await data<{ rader: { mote: string; v: Record<string, number> }[] }>("odds");
  const alle = ["ned mer enn 0,25", "ned 0,25", "uendret", "opp 0,25", "opp mer enn 0,25"];
  const mnd = (m: string) => stor(new Date(`${m}-15T12:00:00Z`).toLocaleDateString("nb-NO", { month: "long", year: "numeric" }));
  return { tittel: "Odds for renten i USA", kol: [{ k: "m", navn: "Møte" }, ...alle.map((u, i) => ({ k: `u${i}`, navn: stor(u), f: "pros", d: 0, bred: i === 0 || i === 4 }) as Kol)], rader: (x?.d.rader ?? []).map((r) => ({ m: mnd(r.mote), ...Object.fromEntries(alle.map((u, i) => [`u${i}`, r.v[u] ?? null])) })), kilde: "Spådomsmarkeder (Kalshi og Polymarket)", hentet: x?.hentet ?? null,
    tom: "Oddsene hentes ved neste kjøring.", merk: "Prosentpoeng opp eller ned på hvert møte. Tallene viser hva folk satser på, ikke hva sentralbanken kommer til å gjøre, og de er usikre langt fram i tid.", ekstra: { stolper: true } };
};
type Landdata = { aar: number[]; land: Record<string, { iso2: string } & Record<string, Record<string, number> | string>> };
const INDIKATOR: [string, string, number][] = [["vekst", "Økonomisk vekst, %", 1], ["inflasjon", "Prisvekst, %", 1], ["ledighet", "Arbeidsledighet, %", 1], ["gjeld", "Statsgjeld, % av BNP", 0], ["driftsbalanse", "Overskudd mot utlandet, % av BNP", 1], ["bnpcap", "BNP per innbygger, USD", 0]];
const ECST: Panel = async ({ a }) => {
  const x = await data<Landdata>("land");
  if (!x) return { tittel: "Land", kol: [], rader: [], kilde: "IMF", tom: "Landtallene hentes ved neste kjøring." };
  const valg = Object.entries(x.d.land).map(([id, l]) => ({ id, navn: land(l.iso2) })).sort((p, q) => p.navn.localeCompare(q.navn, "nb"));
  const t = (a ?? "NOR").trim().toLowerCase(), andre: Record<string, string> = { usa: "USA", norway: "NOR", tyskland: "DEU", england: "GBR" };
  const id = valg.find((v) => v.id.toLowerCase() === t)?.id ?? valg.find((v) => v.navn.toLowerCase() === t)?.id ?? andre[t] ?? valg.find((v) => v.navn.toLowerCase().startsWith(t))?.id ?? null;
  const liste = { navn: "Land", valg, verdi: id ?? "NOR" };
  if (!id || !x.d.land[id]) return { tittel: "Land", liste, kol: [], rader: [], kilde: "IMF", tom: `Fant ikke landet «${a}».` };
  const l = x.d.land[id], naa = Number(iDag().slice(0, 4)), aar = x.d.aar.filter((y) => y >= naa - 4 && y <= naa + 2);
  const s = await data<{ serier: { land: string; navn: string; enhet: string; kilde: string; url: string; serie: [string, number][] }[] }>("siste");
  const mine = (s?.d.serier ?? []).filter((y) => y.land === l.iso2 && y.serie.length);
  return { tittel: `Land · ${land(l.iso2)}`, liste, kol: [{ k: "navn", navn: "Årstall", lang: true }, ...aar.map((y) => ({ k: `y${y}`, navn: y >= naa ? `${y}*` : String(y), f: "tall", bred: y < naa - 2 || y > naa }) as Kol)],
    rader: INDIKATOR.filter(([k]) => l[k]).map(([k, n, d]) => ({ _d: d, navn: n, ...Object.fromEntries(aar.map((y) => [`y${y}`, (l[k] as Record<string, number>)[String(y)] ?? null])) })), kilde: "IMF, World Economic Outlook", kildeUrl: "https://www.imf.org/external/datamapper/datasets/WEO", hentet: x.hentet,
    merk: `* er IMFs anslag. Også tallene for ${naa - 1} kan være anslag.`, ekstra: { siste: mine.map((y) => ({ navn: y.navn, enhet: y.enhet, kilde: y.kilde, url: y.url, naa: y.serie.at(-1), for: y.serie.at(-2) ?? null, serie: y.serie.map((z) => z[1]) })) } };
};
const ECO: Panel = async ({ fane }) => {
  const faner = [{ id: "makro", navn: "Makro" }, { id: "viktig", navn: "Bare det viktigste" }, { id: "mine", navn: "Mine aksjer" }], f = velg(faner, fane);
  if (f === "mine") {
    const fol = await getFollowed(), q = await sdb(), dag = iDag();
    const r = fol.length ? ((await q`SELECT symbol, data->'next_report'->>'date' AS r, data->>'ex_dividend' AS u FROM fundamentals WHERE symbol = ANY(${fol.map((x) => x.symbol)})`) as Row[]) : [];
    const rader = r.flatMap((x) => [["Rapport", x.r], ["Siste dag før utbytte", x.u]].filter(([, d]) => d && String(d).slice(0, 10) >= dag).map(([h, d]) => ({ _k: String(x.symbol), _v: fol.find((y) => y.symbol === x.symbol)?.owned, tid: String(d).slice(0, 10), kode: tick(String(x.symbol)), hva: h === "Rapport" ? `${fol.find((y) => y.symbol === x.symbol)?.name}: kvartalsrapport` : `${fol.find((y) => y.symbol === x.symbol)?.name}: handles uten utbytte` }) as Rad)).sort((a, b) => String(a.tid).localeCompare(String(b.tid)));
    return { tittel: "Kalender", faner, fane: f, kol: [{ k: "tid", navn: "Dato", f: "dato" }, K.kode, { k: "hva", navn: "Hva", lang: true }], rader, ...YAHOO, tom: "Ingen kommende rapporter eller utbyttedager er funnet for aksjene dine.", merk: "Yahoo gjetter av og til på datoen. Sjekk selskapets egen finanskalender.", side: { href: "/kalender", navn: "Hele kalenderen" } };
  }
  const x = await data<{ rader: { tid: string; land: string; hva: string; kilde: string; url: string; viktig: boolean }[]; status: string[] }>("kalender"), naa = new Date(Date.now() - 36e5).toISOString();
  const sett = new Set<string>();
  const rader = (x?.d.rader ?? []).filter((r) => r.tid >= naa.slice(0, 19) && (f !== "viktig" || r.viktig)).filter((r) => { const n = `${r.tid}|${r.land}|${r.hva.split(",")[0]}`; if (sett.has(n)) return false; sett.add(n); return true; }).slice(0, 40);
  return { tittel: "Kalender", faner, fane: f, kol: [{ k: "tid", navn: "Norsk tid", f: "tid" }, { k: "land", navn: "Land" }, { k: "hva", navn: "Hva", lang: true }, { k: "kilde", navn: "Kilde", bred: true }], rader: rader.map((r) => ({ _h: r.url, _v: r.viktig, tid: r.tid, land: r.land === "EU" || r.land === "XM" ? "Euro" : r.land, hva: r.hva, kilde: r.kilde })), kilde: "Norges Bank, SSB, Fed, ESB, Bank of England, BLS og BEA", hentet: x?.hentet ?? null, tom: "Kalenderen hentes ved neste kjøring.", merk: "Uthevet betyr rentemøte, inflasjon eller jobbtall." };
};

// ---------- Shipping ----------
const FRAKT: Panel = async () => {
  const [f, bw, bd, q] = await Promise.all([getFreight(["BDI", "WCI", "SCFI"]), getDaily("BWET", 400), getDaily("BDRY", 400), kursrader(["BWET", "BDRY"])]);
  const fond = ([["BWET", "Tankfrakt (fond med fraktfutures)", bw], ["BDRY", "Tørrbulkfrakt (fond med fraktfutures)", bd]] as const).map(([s, n, d]) => { const p = d.map((x) => ({ t: `${x.day}T16:00:00Z`, v: x.close })); return { _k: `${s} GP`, kode: s, navn: n, siste: q[s]?.pris ?? d.at(-1)?.close ?? null, dag: d.at(-1)?.day ?? null, w: change(p, 7), m: change(p, 30), y: change(p, 365), graf: d.slice(-60).map((x) => x.close) }; }).filter((r) => r.siste !== null);
  const ind = Object.entries(FREIGHT_NAME).filter(([k]) => !k.startsWith("US_") && f[k]?.length).map(([k, n]) => { const d = f[k], p = d.map((x) => ({ t: `${x.day}T12:00:00Z`, v: x.value })); return { _d: d.at(-1)!.value < 1000 ? 1 : 0, _h: "/frakt", kode: k, navn: `${n.name}, ${n.unit}`, siste: d.at(-1)!.value, dag: d.at(-1)!.day, w: change(p, 6), m: change(p, 30), y: change(p, 365), graf: d.slice(-60).map((x) => x.value) }; });
  const rader: Rad[] = [...fond, ...ind];
  return { tittel: "Fraktrater", kol: [K.kode, K.navn, K.siste, { k: "dag", navn: "Dato", f: "dato", bred: true }, { k: "w", navn: "1 uke", f: "pst", farge: true }, { k: "m", navn: "1 mnd", f: "pst", farge: true }, { k: "y", navn: "1 år", f: "pst", farge: true, bred: true }, { k: "graf", navn: "Siste tid", f: "graf", bred: true }], rader, kilde: "Yahoo Finance, Baltic Exchange, Drewry og SCFI", hentet: nyest(rader.map((r) => r.dag as string)), tom: "Fraktratene hentes hver morgen når shipping-pakken er på.", merk: "BWET og BDRY er kursen på fond, ikke fraktrater.", side: { href: "/frakt", navn: "Hele fraktsiden" } };
};
const SUND: Record<string, string> = { chokepoint1: "Suezkanalen", chokepoint2: "Panamakanalen", chokepoint3: "Bosporos", chokepoint4: "Bab el-Mandeb", chokepoint5: "Malakkastredet", chokepoint6: "Hormuzstredet", chokepoint7: "Kapp det gode håp", chokepoint8: "Gibraltar", chokepoint9: "Doverstredet", chokepoint11: "Taiwanstredet" };
const TRAF: Panel = async () => {
  const c = await getChokepoints(60), id = [...new Set(c.map((x) => x.portid))], forst = ["chokepoint6", "chokepoint1", "chokepoint4", "chokepoint7", "chokepoint2", "chokepoint5"];
  const snitt = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const rader: Rad[] = id.map((p) => { const d = c.filter((x) => x.portid === p), n = d.slice(-7), f = d.slice(-28, -7), a = snitt(n.map((x) => x.total)), b = snitt(f.map((x) => x.total)); return { _h: "/trafikk", _p: p, navn: SUND[p] ?? d.at(-1)!.name, snitt: a, e: f.length >= 14 ? pst(a, b) : null, tank: snitt(n.map((x) => x.tanker)), cont: snitt(n.map((x) => x.container)), bulk: snitt(n.map((x) => x.bulk)), dag: d.at(-1)!.day, graf: d.map((x) => x.total) }; })
    .sort((x, y) => { const i = forst.indexOf(String(x._p)), j = forst.indexOf(String(y._p)); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || Number(y.snitt) - Number(x.snitt); }).slice(0, 14);
  return { tittel: "Skip gjennom sundene", kol: [{ k: "navn", navn: "Sund", lang: true }, { k: "snitt", navn: "Skip per dag", f: "tall", d: 0 }, { k: "e", navn: "Mot 3 uker før", f: "pst", d: 0 }, { k: "tank", navn: "Tank", f: "tall", d: 0, bred: true }, { k: "cont", navn: "Container", f: "tall", d: 0, bred: true }, { k: "bulk", navn: "Tørrbulk", f: "tall", d: 0, bred: true }, { k: "graf", navn: "60 dager", f: "graf" }], rader, kilde: "IMF PortWatch", kildeUrl: "https://portwatch.imf.org/", hentet: nyest(rader.map((r) => r.dag as string)), tom: "Trafikken hentes hver dag når shipping-pakken er på.", merk: "Snitt for siste sju dager. Tallene kommer noen dager forsinket.", side: { href: "/trafikk", navn: "Kart og trafikk" } };
};
const BUNK: Panel = async () => {
  const b = await getBunkers(400), havn = ["Singapore", "Rotterdam", "Fujairah", "Houston", "Piraeus", "Istanbul", "Santos"];
  const sist = (p: string, g: string) => b.filter((x) => x.port === p && x.grade === g).at(-1);
  const rader: Rad[] = havn.map((p) => { const v = sist(p, "VLSFO"), h = sist(p, "HSFO"), m = sist(p, "MGO"); return { navn: p, v: v?.price ?? null, h: h?.price ?? null, m: m?.price ?? null, s: v && h ? v.price - h.price : null, dag: v?.day ?? h?.day ?? m?.day ?? null }; }).filter((r) => r.dag);
  return { tittel: "Bunkers", kol: [{ k: "navn", navn: "Havn" }, { k: "v", navn: "Lavsvovel (VLSFO)", f: "tall", d: 0 }, { k: "h", navn: "Tungolje (HSFO)", f: "tall", d: 0 }, { k: "m", navn: "Diesel (MGO)", f: "tall", d: 0, bred: true }, { k: "s", navn: "Forskjell", f: "tall", d: 0 }], rader, kilde: "BunkerEx via Hellenic Shipping News", hentet: nyest(rader.map((r) => r.dag as string)), tom: "Bunkerprisene hentes hver morgen når shipping-pakken er på.", merk: "USD per tonn. Forskjellen er det skip med scrubber sparer på hvert tonn.", side: { href: "/bunkers", navn: "Bunkers og marginer" } };
};
const RED: Panel = async () => {
  const r = await screenRows();
  return { tittel: "Rederiene", kol: [K.kode, K.navn, { k: "seg", navn: "Type", bred: true }, K.siste, K.d1, K.w1, K.m1, K.y1, { k: "ttm", navn: "Utbytte siste år", f: "pros", bred: true }, { k: "pe", navn: "P/E, ventet", f: "tall", bred: true }, { k: "sh", navn: "Short", f: "pros", bred: true }, { k: "rap", navn: "Rapport", f: "dato", bred: true }], rader: r.map((x) => ({ _k: COMPANIES.find((c) => c.id === x.id)!.symbol, kode: x.ticker, navn: x.name, seg: x.segment, siste: x.price, d1: x.d1, w1: x.w1, m1: x.m1, y1: x.y1, ttm: x.ttm, pe: x.fwdPE, sh: x.short, rap: x.next })), kilde: "Yahoo Finance og Finanstilsynet", kildeUrl: YAHOO.kildeUrl, side: { href: "/selskaper", navn: "Hele rederitabellen" }, merk: "Høyt utbytte i fjor betyr ikke høyt utbytte neste år. Shipping svinger mye." };
};

// ---------- Mine ----------
const PORT: Panel = async () => {
  const [t, fol] = await Promise.all([listTrades(), getFollowed()]), pos = Object.values(positions(t)).filter((p) => p.qty > 1e-9);
  const k = await kursrader(pos.map((p) => p.symbol)), q = await sdb();
  const fx = Object.fromEntries(((await q`SELECT symbol, price FROM quotes WHERE symbol LIKE '%NOK=X'`) as Row[]).map((r) => [String(r.symbol), num(r.price)]));
  const r = pos.map((p) => { const f = fol.find((x) => x.symbol === p.symbol), v = fxToNok(f?.currency, fx), pris = k[p.symbol]?.pris ?? null; return { p, f, verdi: pris !== null && v ? p.qty * pris * v : null, d1: k[p.symbol]?.d1 ?? null, ret: pris !== null && p.avg > 0 ? (pris / p.avg - 1) * 100 : null }; });
  const sum = r.reduce((s, x) => s + (x.verdi ?? 0), 0), foer = r.reduce((s, x) => s + (x.verdi !== null ? x.verdi / (1 + (x.d1 ?? 0) / 100) : 0), 0);
  const sektor = new Map<string, number>();
  for (const x of r) if (x.verdi) sektor.set(sektorNavn(x.f?.sector ?? null), (sektor.get(sektorNavn(x.f?.sector ?? null)) ?? 0) + (x.verdi / sum) * 100);
  const mangler = r.filter((x) => x.verdi === null).length;
  return { tittel: "Portefølje", kol: [K.kode, K.navn, { k: "vekt", navn: "Andel", f: "pros" }, K.d1, { k: "ret", navn: "Siden kjøp", f: "pst", farge: true }, { k: "sektor", navn: "Sektor", bred: true }], rader: r.sort((a, b) => (b.verdi ?? 0) - (a.verdi ?? 0)).map((x) => ({ _k: x.p.symbol, kode: tick(x.p.symbol), navn: x.f?.name ?? tick(x.p.symbol), vekt: x.verdi === null || !sum ? null : (x.verdi / sum) * 100, d1: x.d1, ret: x.ret, sektor: sektorNavn(x.f?.sector ?? null) })),
    ...YAHOO, hentet: nyest(Object.values(k).map((x) => x.tid)), tom: "Ingen handler er registrert. Legg dem inn på porteføljesiden.", merk: `Bare prosenter, aldri beløp. «Siden kjøp» er uten utbytte og i aksjens egen valuta.${mangler ? ` ${mangler} aksjer mangler kurs og er ikke regnet med.` : ""}`, side: { href: "/portefolje", navn: "Handler, risiko og stresstest" },
    ekstra: { idag: sum && foer ? (sum / foer - 1) * 100 : null, sektor: [...sektor.entries()].sort((a, b) => b[1] - a[1]), antall: r.length } };
};
export async function vdb() {
  const q = await sdb();
  await q`CREATE TABLE IF NOT EXISTS term_varsel (id SERIAL PRIMARY KEY, symbol TEXT NOT NULL, navn TEXT, type TEXT NOT NULL, verdi DOUBLE PRECISION NOT NULL, notat TEXT, aktiv BOOLEAN NOT NULL DEFAULT true, utlost TIMESTAMPTZ, laget TIMESTAMPTZ NOT NULL DEFAULT now())`;
  return q;
}
const ALRT: Panel = async ({ s }) => {
  const q = await vdb();
  const [v, sist] = await Promise.all([q`SELECT * FROM term_varsel ORDER BY aktiv DESC, id DESC LIMIT 60` as unknown as Promise<Row[]>, (q`SELECT title, symbol, created_at FROM alerts WHERE kind = 'Eget varsel' ORDER BY created_at DESC LIMIT 8` as unknown as Promise<Row[]>).catch(() => [] as Row[])]);
  const k = await kursrader([...new Set([...v.map((r) => String(r.symbol)), ...(s ? [s] : [])])]), navn = await navneliste();
  const hva = (r: Row) => (r.type === "dag" ? "Mer enn, % på en dag" : r.type === "over" ? "Kursen over" : "Kursen under");
  return { tittel: "Varsler", kol: [K.kode, { k: "hva", navn: "Si fra når", lang: true }, { k: "verdi", navn: "Grense", f: "tall", d: 2 }, { k: "siste", navn: "Nå", f: "kurs" }, { k: "status", navn: "Status", lang: true }], kilde: "Egne regler, sjekket hvert 15. minutt i børstiden", hentet: null,
    rader: v.map((r) => { const y = k[String(r.symbol)], dag = r.type === "dag"; return { _id: Number(r.id), _k: String(r.symbol), kode: navn.get(String(r.symbol))?.kode ?? tick(String(r.symbol)), hva: hva(r), verdi: Number(r.verdi), siste: dag ? null : y?.pris ?? null, status: r.aktiv ? (dag && y?.d1 != null ? `venter, nå ${no(y.d1)} %` : "venter") : `slo ut ${iso(r.utlost)?.slice(0, 10).split("-").reverse().join(".") ?? ""}`, notat: r.notat ? String(r.notat) : null }; }),
    tom: "Du har ingen egne varsler. Lag det første over.", merk: "Kursvarsler slås av når de har slått ut. Prosentvarsler gjelder hver dag. Varslene sendes også til mobilen hvis du har satt opp ntfy.", side: { href: "/varsler", navn: "Alle varsler" },
    ekstra: { s: s ?? null, navn: s ? navn.get(s)?.navn ?? tick(s) : null, pris: s ? k[s]?.pris ?? null : null, sist: sist.map((r) => ({ tittel: String(r.title), tid: iso(r.created_at) })) } };
};

// ---------- KI og nyheter ----------
const N: Panel = async ({ fane, a }) => {
  const packs = await getPacks(), kol: Kol[] = [{ k: "tid", navn: "Tid", f: "tid" }, { k: "tittel", navn: "Sak", lang: true }, { k: "kilde", navn: "Kilde", bred: true }];
  if (a?.trim()) {
    const q = await sdb(), m = `%${a.trim().replace(/[%_\\]/g, "").slice(0, 60)}%`;
    const r = (await q`SELECT title, url, source, published, '' AS id FROM world_news WHERE title ILIKE ${m} UNION ALL SELECT title, coalesce(final_url, url), source, published, id FROM news WHERE title ILIKE ${m} AND body_status IS DISTINCT FROM 'blocked' ORDER BY published DESC LIMIT 50`) as Row[];
    return { tittel: `Nyheter om «${a.trim()}»`, kol, rader: r.map((x) => ({ _h: x.id ? `/nyheter/${encodeURIComponent(String(x.id))}` : String(x.url), tid: iso(x.published), tittel: String(x.title), kilde: String(x.source ?? "") })), kilde: "Nyhetene i terminalen", hentet: r.length ? iso(r[0].published) : null, tom: "Ingen saker har ordet i tittelen." };
  }
  const faner = [{ id: "viktig", navn: "Det viktigste" }, { id: "verden", navn: "Verden og finans" }, ...(packs.shipping ? [{ id: "shipping", navn: "Shipping" }] : [])], f = velg(faner, fane);
  if (f === "shipping") { const r = await getNews(40); return { tittel: "Shippingnyheter", faner, fane: f, kol, rader: r.map((x) => ({ _h: `/nyheter/${encodeURIComponent(x.id)}`, tid: x.published || null, tittel: x.title, kilde: x.source })), kilde: "Nyhetssidene", hentet: r[0]?.published ?? null, tom: "Ingen shippingnyheter den siste uken.", side: { href: "/nyheter/shipping", navn: "Alle shippingnyheter" } }; }
  const [b, w] = await Promise.all([f === "viktig" ? getWorldBrief() : null, getWorldNews(f === "viktig" ? 2 : 1)]);
  if (b) { const id = Object.fromEntries(w.map((x) => [x.id, x])); return { tittel: "Nyheter", faner, fane: f, kol: [{ k: "nr", navn: "Nr." }, { k: "tittel", navn: "Sak", lang: true }, { k: "hvorfor", navn: "Hvorfor det betyr noe", lang: true, bred: true }], rader: b.topp.map((t, i) => ({ _h: id[t.id]?.url, nr: i + 1, tittel: t.tittel, hvorfor: t.hvorfor })), kilde: "Valgt ut av KI blant nyhetene", hentet: b.created_at, ekstra: { ingress: b.kort }, side: { href: "/nyheter", navn: "Alle nyheter" } }; }
  return { tittel: "Nyheter", faner, fane: f, kol, rader: w.slice(0, 50).map((x) => ({ _h: x.url, tid: x.published || null, tittel: x.title, kilde: x.source })), kilde: "Google News, BBC, CNBC, Fed og ESB", hentet: w[0]?.published ?? null, tom: "Nyhetene hentes ved neste kjøring.", side: { href: "/nyheter", navn: "Alle nyheter" } };
};
const BRIEF: Panel = async () => {
  const [b] = await getBriefs(1);
  return { tittel: "Morgenrapport", kol: [], rader: [], kilde: "Skrevet av KI ut fra tallene i terminalen", hentet: b?.created ?? null, tom: "Rapporten skrives ved neste morgenkjøring.", ekstra: b ? { tekst: b.text } : undefined, side: { href: "/morgenrapport", navn: "Hele arkivet" }, merk: "KI kan ta feil. Ikke et råd om å kjøpe eller selge." };
};
const KUNN: Panel = async ({ a }) => {
  const r = await searchKnowledge(a ?? "", 15);
  return { tittel: a ? `Kunnskapsbank · «${a}»` : "Sist lest i kunnskapsbanken", kol: [{ k: "tittel", navn: "Notat", lang: true }, { k: "type", navn: "Type kilde", bred: true }, { k: "dato", navn: "Lest", f: "dato", bred: true }], rader: r.map((x) => ({ _tekst: x.body, _h: x.link ?? undefined, tittel: x.title, type: CRED[x.credibility]?.label ?? "", dato: x.created.slice(0, 10) })), kilde: "Kunnskapsbanken i terminalen", hentet: r[0]?.created ?? null, tom: "Fant ingenting. Prøv et annet ord.", side: { href: "/kunnskap", navn: "Hele banken" }, ekstra: { sok: a ?? "" } };
};
const KI: Panel = async () => ({ tittel: "Spør KI", kol: [], rader: [], kilde: "Groq, gratisplanen", hentet: null, merk: "KI kan ta feil, og gir ikke råd om å kjøpe eller selge. Gratisgrensen er 100 spørsmål om dagen." });

// ---------- Lær og system ----------
const KURSET: Panel = async () => {
  const [p, sist] = await Promise.all([progress(), lastOpened()]), c = course(), quiz = c.chapters.filter((x) => x.quiz), ok = quiz.filter((x) => p[x.id]?.passed).length;
  const neste = (sist && !p[sist.id]?.passed ? chapter(sist.id) : null) ?? c.order.map((id) => chapter(id)).find((x) => x && !p[x.id]?.passed && unlocked(x.id, p)) ?? null;
  return { tittel: "Aksjekurset", kol: [{ k: "del", navn: "Del", lang: true }, { k: "ferdig", navn: "Bestått", f: "tall", d: 0 }, { k: "av", navn: "Kapitler", f: "tall", d: 0 }], rader: c.parts.map((d) => { const k = d.ids.map((i) => chapter(i)!).filter((x) => x?.quiz); const n = k.find((x) => !p[x.id]?.passed) ?? k[0]; return { _h: n ? `/kurs/${n.id}` : "/kurs", del: d.title, ferdig: k.filter((x) => p[x.id]?.passed).length, av: k.length }; }).filter((r) => r.av), kilde: "«Aksjeanalyse fra grunnen»", hentet: null, side: { href: "/kurs", navn: "Åpne kurset" },
    ekstra: { ferdig: ok, av: quiz.length, neste: neste ? { href: `/kurs/${neste.id}`, navn: `${neste.label}: ${neste.title}` } : null } };
};
const SRC: Panel = async () => {
  const [s, runs] = await Promise.all([getStatus(), getRuns24()]), info = Object.fromEntries(SOURCES.map((x) => [x.label, x]));
  const n = new Map<string, [number, number]>();
  for (const r of runs) { const h = n.get(r.source) ?? [0, 0]; n.set(r.source, [h[0] + r.okN, h[1] + r.n]); }
  return { tittel: "Datakilder", kol: [{ k: "navn", navn: "Kilde", lang: true }, { k: "status", navn: "Status", lang: true }, { k: "sist", navn: "Sist hentet", f: "tid" }, { k: "ok", navn: "Siste døgn", bred: true }, { k: "ofte", navn: "Hvor ofte", lang: true, bred: true }], rader: [...s].sort((a, b) => Number(a.ok ?? true) - Number(b.ok ?? true)).map((x) => { const h = n.get(x.source); return { navn: info[x.source]?.name ?? x.source, status: x.ok === false ? "Feil ved siste forsøk" : "Virker", sist: x.last_ok ? iso(x.last_ok) : null, ok: h ? `${h[0]} av ${h[1]}` : "–", ofte: info[x.source] ? FREQ_TEXT[info[x.source].freq] : "–" }; }),
    kilde: "Loggen over hentingene", hentet: nyest(s.map((x) => (x.last_run ? iso(x.last_run) : null))), tom: "Ingen hentinger er registrert.", side: { href: "/datakilder", navn: "Alle detaljer" } };
};
const HJELP: Panel = async () => ({ tittel: "Kommandoer og hurtigtaster", kol: [], rader: [], kilde: "", hentet: null });

export const PANELER: Record<string, Panel> = { WEI, MON, GP, HP, MOST, IMAP, FXC, CMDTY, EQS, COMP, HOURS, DES, FA, RAPP, CF, INNS, SI, CN, YCRV, BTMM, WIRP, ECST, ECO, FRAKT, TRAF, BUNK, RED, PORT, ALRT, N, KI, BRIEF, KUNN, KURSET, HJELP, SRC };
