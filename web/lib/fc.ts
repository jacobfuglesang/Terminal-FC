import { sql, getAllFundamentals, getDaily, getQuotes, type Quote } from "@/lib/db";
import { change } from "@/lib/calc";
import { getCompanyAI, getCompanyNews, getFollowed, getPacks, type Followed } from "@/lib/follow";
import { listTrades } from "@/lib/portfolio";
import { positions } from "@/lib/pfmath";
import { societyReports } from "@/lib/society";
import { COMPANIES } from "@/lib/universe";

// Kommandosenteret (/kommando): finner ut hva spørsmålet handler om, og henter kort (grafer, tabeller, nyheter, tall)
// fra terminalens egne data. KI-en får de samme dataene som tekst og forklarer dem, men tallene i kortene kommer alltid herfra.

export type Tile = { label: string; value: string; change: number | null; note?: string };
export type Card =
  | { type: "tiles"; title: string; items: Tile[] }
  | { type: "chart"; title: string; points: { t: string; v: number }[]; change: number | null; note?: string; decimals?: number }
  | { type: "news"; title: string; items: { title: string; source: string; url: string | null; time: string | null }[] }
  | { type: "table"; title: string; columns: string[]; rows: (string | number | null)[][]; pctCols?: number[]; note?: string }
  | { type: "events"; title: string; items: { date: string; who: string; what: string; mine?: string }[] }
  | { type: "compare"; title: string; series: { label: string; points: { t: string; v: number }[]; change: number | null }[]; note?: string };

const nb = (d: number) => new Intl.NumberFormat("nb-NO", { minimumFractionDigits: d, maximumFractionDigits: d });
const num = (v: number | null | undefined, d = 2) => (v === null || v === undefined || Number.isNaN(v) ? "–" : nb(d).format(v));
const pc = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? "–" : `${v >= 0 ? "+" : "−"}${nb(1).format(Math.abs(v))} %`);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Oslo" });
const hhmm = (iso: string | null) => (iso ? new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : null);

// Markedet: symbol, navn, desimaler og ord som peker på dem i et spørsmål
export const MARKET: { sym: string; label: string; dec: number; re: RegExp }[] = [
  { sym: "OSEBX.OL", label: "OSEBX", dec: 0, re: /\b(osebx|oslo ?børs|hovedindeks)/ },
  { sym: "^GSPC", label: "S&P 500", dec: 0, re: /(s&p|sp ?500|wall street|usa-?børs|amerikansk(e)? aksje)/ },
  { sym: "BZ=F", label: "Brent", dec: 2, re: /\b(brent|olje|oljepris)/ },
  { sym: "GC=F", label: "Gull", dec: 0, re: /\b(gull|gold)\b/ },
  { sym: "NOK=X", label: "USD/NOK", dec: 3, re: /\b(dollar|usd|kronekurs|krona|kronen)\b/ },
  { sym: "EURNOK=X", label: "EUR/NOK", dec: 3, re: /\b(euro|eur)\b/ },
  { sym: "TTF=F", label: "Gass TTF", dec: 1, re: /\b(gass|gasspris|ttf)\b/ },
  { sym: "^TNX", label: "USA 10 år", dec: 2, re: /(10 ?år|tiårsrente|renten i usa|us-rente)/ },
];

type Ctx = { quotes: Record<string, Quote>; fol: Followed[]; ship: boolean };

async function base(): Promise<Ctx> {
  const [qs, fol, packs] = await Promise.all([getQuotes(), getFollowed(), getPacks()]);
  return { quotes: Object.fromEntries(qs.map((q) => [q.symbol, q])), fol, ship: !!packs.shipping };
}

const series = async (sym: string, days: number) => (await getDaily(sym, days)).map((p) => ({ t: p.day, v: p.close }));

// ---------- Porteføljen (bare andeler og prosent, aldri kronebeløp) ----------
type Holding = { symbol: string; name: string; weight: number; today: number | null; sinceBuy: number | null };

export async function holdings(ctx?: Ctx): Promise<{ list: Holding[]; today: number | null; sinceBuy: number | null; qty: Record<string, number> }> {
  const c = ctx ?? (await base());
  const trades = await listTrades();
  const pos = Object.values(positions(trades)).filter((p) => p.qty > 0);
  let total = 0, cost = 0, prevTotal = 0;
  const rows = pos.map((p) => {
    const q = c.quotes[p.symbol];
    const price = q?.price ?? p.avg;
    const value = price * p.qty;
    const prev = q?.change_pct !== null && q?.change_pct !== undefined ? value / (1 + q.change_pct / 100) : value;
    total += value; cost += p.cost; prevTotal += prev;
    return { p, value, q };
  });
  const list = rows.map(({ p, value, q }) => ({
    symbol: p.symbol,
    name: c.fol.find((f) => f.symbol === p.symbol)?.name ?? q?.name ?? p.symbol,
    weight: total ? (value / total) * 100 : 0,
    today: q?.change_pct ?? null,
    sinceBuy: p.avg ? ((q?.price ?? p.avg) / p.avg - 1) * 100 : null,
  })).sort((a, b) => b.weight - a.weight);
  return {
    list,
    today: total && prevTotal ? (total / prevTotal - 1) * 100 : null,
    sinceBuy: cost ? (total / cost - 1) * 100 : null,
    qty: Object.fromEntries(pos.map((p) => [p.symbol, p.qty])),
  };
}

/** Tallene rundt ringen: OSEBX, porteføljen i dag, Brent og USD/NOK. */
export async function liveTiles(): Promise<Tile[]> {
  const c = await base();
  const pf = await holdings(c).catch(() => null);
  const m = (sym: string, label: string, dec: number): Tile => ({ label, value: num(c.quotes[sym]?.price, dec), change: c.quotes[sym]?.change_pct ?? null });
  return [
    m("OSEBX.OL", "OSEBX", 0),
    { label: "Porteføljen i dag", value: pc(pf?.today), change: pf?.today ?? null, note: pf?.list.length ? `${pf.list.length} aksjer` : "Ingen handler registrert" },
    m("BZ=F", "Brent", 2),
    m("NOK=X", "USD/NOK", 3),
  ];
}

// ---------- Byggeklosser for kortene ----------
function marketTiles(c: Ctx, week: Record<string, number | null> | null): Card {
  return {
    type: "tiles", title: week ? "Markedet siste uke" : "Markedet i dag",
    items: MARKET.slice(0, 6).filter((m) => c.quotes[m.sym]).map((m) => ({ label: m.label, value: num(c.quotes[m.sym].price, m.dec), change: week ? week[m.sym] ?? null : c.quotes[m.sym].change_pct })),
  };
}

async function weekChanges(syms: string[]): Promise<Record<string, number | null>> {
  const out: Record<string, number | null> = {};
  await Promise.all(syms.map(async (s) => { out[s] = change(await series(s, 20), 7); }));
  return out;
}

async function worldNewsCard(days: number, limit: number, title: string): Promise<Card> {
  let rows: Record<string, unknown>[] = [];
  try {
    rows = (await sql()`SELECT title, url, source, published FROM world_news WHERE published > now() - make_interval(days => ${days})
      ORDER BY (grade = 'A') DESC, published DESC LIMIT ${limit}`) as Record<string, unknown>[];
  } catch { rows = []; }
  return { type: "news", title, items: rows.map((r) => ({ title: String(r.title), source: String(r.source ?? ""), url: r.url ? String(r.url) : null, time: r.published ? hhmm(new Date(String(r.published)).toISOString()) : null })) };
}

async function myNewsCard(c: Ctx, days: number, limit: number): Promise<Card | null> {
  if (!c.fol.length) return null;
  let rows: Record<string, unknown>[] = [];
  try {
    rows = (await sql()`SELECT symbol, title, url, source, published FROM company_news WHERE symbol = ANY(${c.fol.map((f) => f.symbol)})
      AND published > now() - make_interval(days => ${days}) ORDER BY published DESC LIMIT ${limit}`) as Record<string, unknown>[];
  } catch { rows = []; }
  if (!rows.length) return null;
  const name = (s: string) => c.fol.find((f) => f.symbol === s)?.name ?? s;
  return { type: "news", title: "Nyheter om aksjene dine", items: rows.map((r) => ({ title: `${name(String(r.symbol))}: ${String(r.title)}`, source: String(r.source ?? ""), url: r.url ? String(r.url) : null, time: r.published ? hhmm(new Date(String(r.published)).toISOString()) : null })) };
}

function moversCard(c: Ctx, week: Record<string, number | null> | null): Card | null {
  const rows = c.fol
    .map((f) => ({ f, ch: week ? week[f.symbol] ?? null : c.quotes[f.symbol]?.change_pct ?? null }))
    .filter((x) => x.ch !== null)
    .sort((a, b) => Math.abs(b.ch as number) - Math.abs(a.ch as number))
    .slice(0, 8);
  if (!rows.length) return null;
  return { type: "table", title: week ? "Aksjene dine siste uke" : "Aksjene dine i dag", columns: ["Aksje", "Kurs", week ? "Uke" : "I dag", ""], pctCols: [2],
    rows: rows.map(({ f, ch }) => [f.name, num(c.quotes[f.symbol]?.price), ch, f.owned ? "Eier" : "Følger"]) };
}

async function calendarCard(c: Ctx, days: number): Promise<Card> {
  const funds = await getAllFundamentals();
  const t = today();
  const end = new Date(Date.now() + days * 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/Oslo" });
  const who = [...c.fol.map((f) => ({ symbol: f.symbol, name: f.name, mine: f.owned ? "Eier" : "Følger" })),
    ...(c.ship ? COMPANIES.filter((x) => !c.fol.some((f) => f.symbol === x.symbol)).map((x) => ({ symbol: x.symbol, name: x.name, mine: undefined as string | undefined })) : [])];
  const items: { date: string; who: string; what: string; mine?: string }[] = [];
  for (const w of who) {
    const f = funds[w.symbol];
    if (f?.next_report?.date && f.next_report.date >= t && f.next_report.date <= end) items.push({ date: f.next_report.date, who: w.name, what: "Kvartalsrapport", mine: w.mine });
    if (f?.ex_dividend && f.ex_dividend >= t && f.ex_dividend <= end) items.push({ date: f.ex_dividend, who: w.name, what: "Eks-utbyttedag", mine: w.mine });
  }
  for (let i = 0; i <= days; i++) {
    const iso = new Date(Date.now() + i * 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/Oslo" });
    const wd = new Date(`${iso}T12:00:00Z`).getUTCDay();
    if (wd === 3) items.push({ date: iso, who: "EIA", what: "USAs oljelagre (kl. 16.30)" });
    if (wd === 4) items.push({ date: iso, who: "USA", what: "Søknader om ledighetstrygd (kl. 14.30)" });
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || Number(!a.mine) - Number(!b.mine));
  return { type: "events", title: days > 8 ? "Neste to uker" : "Denne uka", items };
}

async function portfolioCards(c: Ctx): Promise<Card[]> {
  const pf = await holdings(c);
  if (!pf.list.length) return [{ type: "tiles", title: "Porteføljen", items: [{ label: "Porteføljen", value: "Tom", change: null, note: "Ingen handler registrert under Portefølje" }] }];
  const cards: Card[] = [
    { type: "tiles", title: "Porteføljen", items: [
      { label: "I dag", value: pc(pf.today), change: pf.today },
      { label: "Siden kjøp", value: pc(pf.sinceBuy), change: pf.sinceBuy },
      { label: "Antall aksjer", value: String(pf.list.length), change: null },
    ] },
    { type: "table", title: "Beholdningen", columns: ["Aksje", "Andel", "I dag", "Siden kjøp"], pctCols: [2, 3],
      rows: pf.list.map((h) => [h.name, `${nb(1).format(h.weight)} %`, h.today, h.sinceBuy]) },
  ];
  // Verdien av dagens beholdning de siste tre månedene, som indeks (start = 100)
  const all = await Promise.all(Object.keys(pf.qty).map(async (s) => [s, await series(s, 70)] as const));
  const days = [...new Set(all.flatMap(([, ps]) => ps.map((p) => p.t)))].sort();
  const last: Record<string, number> = {};
  const pts: { t: string; v: number }[] = [];
  for (const d of days) {
    for (const [s, ps] of all) { const hit = ps.find((p) => p.t === d); if (hit) last[s] = hit.v; }
    if (Object.keys(last).length === all.length) pts.push({ t: d, v: Object.entries(last).reduce((a, [s, v]) => a + v * pf.qty[s], 0) });
  }
  if (pts.length > 5) {
    const b = pts[0].v;
    cards.push({ type: "chart", title: "Dagens beholdning, utvikling (start = 100)", points: pts.map((p) => ({ t: p.t, v: (p.v / b) * 100 })), change: (pts[pts.length - 1].v / b - 1) * 100, note: "Verdien av aksjene du eier nå, regnet bakover. Ikke din faktiske avkastning.", decimals: 1 });
  }
  return cards;
}

// ---------- Hva handler spørsmålet om? ----------
export type Intent = { day: boolean; week: boolean; pf: boolean; cal: boolean; news: boolean; compare: boolean; days: number; syms: { sym: string; label: string; dec: number; followed: boolean }[] };

/** Hvor langt tilbake en graf skal gå, ut fra ord som «siste år» eller «3 måneder». Standard er seks måneder. */
export function periodDays(q: string): number {
  const t = q.toLowerCase();
  const n = t.match(/(\d+)\s*(år|mnd|måned|måneder|uke|uker|dag|dager)/);
  if (n) {
    const k = Number(n[1]);
    const u = n[2];
    const d = u.startsWith("år") ? k * 365 : u.startsWith("m") ? k * 30 : u.startsWith("uke") ? k * 7 : k;
    return Math.max(5, Math.min(d, 5 * 365));
  }
  if (/(i år|hittil i år|ytd)/.test(t)) {
    const now = new Date();
    return Math.max(5, Math.round((now.getTime() - new Date(now.getFullYear(), 0, 1).getTime()) / 86400000));
  }
  if (/(siste år|ett år|et år|12 mnd|tolv måneder)/.test(t)) return 365;
  if (/(siste måned|en måned|1 mnd)/.test(t)) return 30;
  if (/(siste uke|denne uka|denne uken)/.test(t)) return 7;
  if (/(fem år|5 år|lang sikt)/.test(t)) return 5 * 365;
  return 182;
}

const periodText = (d: number) => (d >= 360 && d % 365 < 10 ? `${Math.round(d / 365)} år` : d >= 28 ? `${Math.round(d / 30)} mnd` : `${d} dager`);

export function intent(q0: string, c: Ctx): Intent {
  const q = ` ${q0.toLowerCase()} `;
  const past = /(gikk|\bvar\b|har (gått|vært|skjedd)|\bble\b|forrige|siste)/.test(q);
  const cal = !past && /(denne uka|denne uken|neste uke|kalender|hva skjer|kommende|fremover|framover|rapportdato|neste rapport|eks-?utbytte|eks-?dato)/.test(q);
  const week = !cal && /(\buke|\buka\b|recap|oppsummer|siste 7|ukens)/.test(q);
  const pf = /(portefølj|beholdning|mine aksjer|aksjene mine|det jeg eier)/.test(q);
  const day = !week && !pf && /(i dag|idag|dagens|høydepunkt|highlight|siste døgn|morgenrapport)/.test(q);
  const news = /(nyhet|news|hva har skjedd|verden|geopolit|krig|overskrift)/.test(q);
  const syms: Intent["syms"] = [];
  for (const m of MARKET) if (m.re.test(q)) syms.push({ sym: m.sym, label: m.label, dec: m.dec, followed: false });
  const cands = [...c.fol.map((f) => ({ sym: f.symbol, name: f.name, followed: true })), ...(c.ship ? COMPANIES.map((x) => ({ sym: x.symbol, name: x.name, followed: false })) : [])];
  for (const x of cands) {
    const root = x.sym.replace(/\.[A-Z]+$/, "").toLowerCase();
    const first = x.name.toLowerCase().replace(/\b(asa|ltd|inc|plc|corp|ab|as|holding|group|the)\b/g, "").trim().split(/\s+/)[0] ?? "";
    const hit = (root.length >= 2 && new RegExp(`[^a-zæøå0-9]${root.replace(/[^a-z0-9]/g, "")}[^a-zæøå0-9]`).test(q)) || (first.length >= 4 && q.includes(first));
    if (hit && !syms.some((s) => s.sym === x.sym)) syms.push({ sym: x.sym, label: x.name, dec: 2, followed: x.followed });
  }
  // Sammenligning: ordet «sammenlign», «mot» eller «vs», eller to eller flere aksjer/markeder i samme spørsmål
  const compare = syms.length >= 2;
  return { day, week, pf, cal, news, compare, days: periodDays(q0), syms: syms.slice(0, compare ? 4 : 2) };
}

const cardText = (k: Card): string => {
  switch (k.type) {
    case "tiles": return `${k.title}: ${k.items.map((i) => `${i.label} ${i.value}${i.change !== null && !i.value.includes("%") ? ` (${pc(i.change)})` : ""}`).join("; ")}`;
    case "table": return `${k.title}:\n${k.rows.map((r) => r.map((v, i) => (k.pctCols?.includes(i) && typeof v === "number" ? pc(v) : v ?? "–")).join(" | ")).join("\n")}`;
    case "news": return `${k.title}:\n${k.items.map((n) => `- ${n.title} (${n.source}${n.time ? `, ${n.time}` : ""})`).join("\n")}`;
    case "events": return `${k.title}:\n${k.items.map((e) => `- ${e.date} ${e.who}: ${e.what}${e.mine ? ` [${e.mine}]` : ""}`).join("\n") || "- Ingen hendelser funnet"}`;
    case "compare":
      return `${k.title}:\n${k.series.map((x) => `- ${x.label}: ${pc(x.change)}${x.points.length ? ` (fra ${num(x.points[0].v)} til ${num(x.points[x.points.length - 1].v)} målt som indeks, start = 100)` : " (ingen data)"}`).join("\n")}`;
    case "chart": {
      const p = k.points;
      if (!p.length) return `${k.title}: ingen data`;
      const hi = Math.max(...p.map((x) => x.v)), lo = Math.min(...p.map((x) => x.v));
      return `${k.title}: fra ${num(p[0].v)} (${p[0].t}) til ${num(p[p.length - 1].v)} (${p[p.length - 1].t}), endring ${pc(k.change)}, høyeste ${num(hi)}, laveste ${num(lo)}`;
    }
  }
};

/** Kortene og datateksten KI-en får, ut fra spørsmålet. */
export async function gather(question: string): Promise<{ cards: Card[]; context: string; topic: string }> {
  const c = await base();
  const it = intent(question, c);
  const cards: Card[] = [];
  const extra: string[] = [];
  let topic = "generelt";

  if (it.week) {
    topic = "uke";
    const wk = await weekChanges([...MARKET.slice(0, 6).map((m) => m.sym), ...c.fol.map((f) => f.symbol)]);
    cards.push(marketTiles(c, wk));
    const mv = moversCard(c, wk); if (mv) cards.push(mv);
    cards.push(await worldNewsCard(7, 8, "Viktigste nyheter siste uke"));
    const [soc] = await societyReports(1);
    if (soc) extra.push(`Ukens samfunnssituasjon (uke ${soc.week}):\n${soc.text.slice(0, 2200)}`);
  } else if (it.day || (!it.pf && !it.cal && !it.news && !it.syms.length)) {
    topic = it.day ? "dag" : "generelt";
    if (it.day) {
      cards.push(marketTiles(c, null));
      const mv = moversCard(c, null); if (mv) cards.push(mv);
      cards.push(await worldNewsCard(1, 6, "Viktigste nyheter siste døgn"));
    }
  }
  if (it.pf) { topic = "portefølje"; cards.push(...(await portfolioCards(c))); }
  if (it.cal) { topic = "kalender"; cards.push(await calendarCard(c, /neste uke|to uker|fremover|framover/.test(question.toLowerCase()) ? 14 : 7)); }
  if (it.news && !it.week && !it.day) {
    topic = "nyheter";
    cards.push(await worldNewsCard(2, 10, "Nyheter siste to døgn"));
    const my = await myNewsCard(c, 3, 8); if (my) cards.push(my);
  }
  if (it.compare) {
    topic = `sammenligning: ${it.syms.map((s) => s.label).join(" mot ")}`;
    const days = it.days;
    const raw = await Promise.all(it.syms.map(async (s) => ({ s, pts: await series(s.sym, Math.ceil(days * 0.75) + 30) })));
    const from = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const ser = raw.map(({ s, pts }) => {
      const p = pts.filter((x) => x.t >= from);
      const b = p[0]?.v;
      return { label: s.label, points: b ? p.map((x) => ({ t: x.t, v: (x.v / b) * 100 })) : [], change: b && p.length > 1 ? (p[p.length - 1].v / b - 1) * 100 : null };
    });
    cards.push({ type: "compare", title: `Sammenligning siste ${periodText(days)} (start = 100)`, series: ser, note: "Alle starter på 100, så du ser hvem som har steget mest uansett kursnivå og valuta." });
    const per: [string, number][] = [["1 uke", 7], ["1 mnd", 30], ["3 mnd", 91], ["6 mnd", 182], ["1 år", 365]];
    const long = await Promise.all(it.syms.map((s) => series(s.sym, 270)));
    cards.push({ type: "table", title: "Endring over ulike perioder", columns: ["", ...per.map(([l]) => l)], pctCols: per.map((_, i) => i + 1),
      rows: it.syms.map((s, i) => [s.label, ...per.map(([, d]) => change(long[i], d))]) });
  }
  for (const s of it.syms) {
    if (!it.compare) {
      topic = s.label;
      const pts = await series(s.sym, Math.ceil(it.days * 0.75) + 10);
      cards.push({ type: "chart", title: `${s.label}, siste ${periodText(it.days)}`, points: pts, change: change(pts, it.days), decimals: s.dec });
    }
    if (s.followed && !it.compare) {
      const [ai, news] = await Promise.all([getCompanyAI(s.sym), getCompanyNews(s.sym, 6)]);
      if (news.length) cards.push({ type: "news", title: `Nyheter om ${s.label}`, items: news.map((n) => ({ title: n.title, source: n.source ?? "", url: n.url, time: hhmm(n.published) })) });
      if (ai?.data) extra.push(`Terminalens KI-side om ${s.label} (${ai.created_at.slice(0, 10)}): ${ai.data.kort}\nDrivere: ${(ai.data.drivere ?? []).map((d) => `${d.tittel} (${d.retning}): ${d.tekst}`).join(" ").slice(0, 1200)}\nRisiko: ${(ai.data.risiko ?? []).join("; ")}`);
    }
    if (s.followed && it.compare) {
      const ai = await getCompanyAI(s.sym);
      if (ai?.data) extra.push(`Terminalens KI-side om ${s.label} (${ai.created_at.slice(0, 10)}): ${ai.data.kort}`);
    }
    const q = c.quotes[s.sym];
    if (q) extra.push(`${s.label} siste kurs ${num(q.price, s.dec)} (${pc(q.change_pct)} i dag).`);
  }

  // Morgenrapporten gir bakgrunn til dagens og de generelle spørsmålene
  if (topic === "dag" || topic === "generelt" || topic === "portefølje") {
    try {
      const [b] = (await sql()`SELECT day::text AS day, text FROM briefs ORDER BY day DESC LIMIT 1`) as { day: string; text: string }[];
      if (b?.text) extra.push(`Morgenrapporten ${b.day}:\n${b.text.slice(0, 2600)}`);
    } catch { /* ingen morgenrapport ennå */ }
  }
  if (topic === "generelt") {
    extra.push("Kurser nå:\n" + [...MARKET.slice(0, 6).map((m) => ({ n: m.label, s: m.sym })), ...c.fol.map((f) => ({ n: f.name, s: f.symbol }))]
      .filter((x) => c.quotes[x.s]).map((x) => `- ${x.n}: ${num(c.quotes[x.s].price)} (${pc(c.quotes[x.s].change_pct)} i dag)`).join("\n"));
  }
  const context = [`I dag er ${today()}.`, ...cards.map(cardText), ...extra].join("\n\n");
  return { cards, context, topic };
}
