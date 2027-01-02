// Kurshistorikk til GP, HP og COMP. Først våre egne tabeller, så Yahoo direkte for aksjer vi ikke samler inn.
import { iso, num, type Row, sdb } from "@/lib/spill/base";
import { type Bar, tilUker } from "./indikatorer";

export type Hist = { symbol: string; navn: string; valuta: string; kilde: string; bars: Bar[]; pris: number | null; forrige: number | null; tid: string | null; hoy52: number | null; lav52: number | null; bors: string | null };
export const PERIODER = [{ id: "1D", navn: "I dag" }, { id: "1U", navn: "1U" }, { id: "1M", navn: "1M" }, { id: "6M", navn: "6M" }, { id: "1Å", navn: "1Å" }, { id: "5Å", navn: "5Å" }] as const;
export const DAGER: Record<string, number> = { "1M": 31, "3M": 92, "6M": 183, "1Å": 366, "3Å": 1097, "5Å": 1828 };
const sek = (dag: string) => Date.parse(`${dag}T12:00:00Z`) / 1000;
export const dagAv = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const UA = { "User-Agent": "Mozilla/5.0 (Terminal FC; privat terminal)" };

type YSvar = { chart?: { result?: { meta: Record<string, unknown>; timestamp?: number[]; indicators?: { quote?: Record<string, (number | null)[]>[] } }[] } };
const minne = new Map<string, { t: number; h: Hist }>();
/** Yahoo svarer uten nøkkel, men kan si nei når det spørres for ofte. Derfor huskes svaret i noen minutter. */
export async function yahoo(symbol: string, range: string, interval: string): Promise<Hist | null> {
  const nokkel = `${symbol}|${range}|${interval}`, har = minne.get(nokkel);
  if (har && Date.now() - har.t < (interval.endsWith("m") ? 2 : 15) * 60e3) return har.h;
  for (const vert of ["query1", "query2"]) {
    try {
      const r = await fetch(`https://${vert}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false`, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!r.ok) continue;
      const x = ((await r.json()) as YSvar).chart?.result?.[0];
      if (!x) continue;
      const m = x.meta, q = x.indicators?.quote?.[0] ?? {};
      const daglig = !interval.endsWith("m"), off = Number(m.gmtoffset ?? 0);
      const bars: Bar[] = [];
      (x.timestamp ?? []).forEach((t, i) => {
        const c = q.close?.[i];
        if (c === null || c === undefined) return;
        // Dagskurser flyttes til klokka 12 på riktig dato i børsens tidssone, så alle kilder har samme form
        const tt = daglig ? sek(new Date((t + off) * 1000).toISOString().slice(0, 10)) : t;
        const b: Bar = [tt, q.open?.[i] ?? c, q.high?.[i] ?? c, q.low?.[i] ?? c, c, q.volume?.[i] ?? null];
        if (bars.length && bars[bars.length - 1][0] === tt) bars[bars.length - 1] = b; else bars.push(b);
      });
      const h: Hist = { symbol, navn: String(m.longName ?? m.shortName ?? symbol), valuta: String(m.currency ?? ""), kilde: "Yahoo Finance", bars, pris: num(m.regularMarketPrice), forrige: num(m.previousClose ?? null) ?? (daglig ? bars[bars.length - 2]?.[4] ?? null : num(m.chartPreviousClose)),
        tid: m.regularMarketTime ? new Date(Number(m.regularMarketTime) * 1000).toISOString() : null, hoy52: num(m.fiftyTwoWeekHigh), lav52: num(m.fiftyTwoWeekLow), bors: m.fullExchangeName ? String(m.fullExchangeName) : null };
      if (minne.size > 300) minne.clear();
      minne.set(nokkel, { t: Date.now(), h });
      return h;
    } catch { /* prøv den andre adressen */ }
  }
  return null;
}

/** Dagskurser fra våre egne tabeller. null når vi ikke samler inn dette instrumentet. */
async function egne(symbol: string, dager: number): Promise<Hist | null> {
  const q = await sdb();
  const fra = new Date(Date.now() - dager * 864e5).toISOString().slice(0, 10);
  const spill = (await q`SELECT s.name, k.price, k.prev_close, k.open, k.high, k.low, k.volume, k.market_time FROM spill_stocks s JOIN spill_quotes k USING (symbol) WHERE s.symbol = ${symbol}`) as Row[];
  if (spill.length) {
    const r = spill[0];
    const d = (await q`SELECT day::text AS day, open, high, low, close, volume FROM spill_daily WHERE symbol = ${symbol} AND day >= ${fra} ORDER BY day`) as Row[];
    return ferdig(symbol, String(r.name), "NOK", d, { pris: num(r.price), forrige: num(r.prev_close), aapen: num(r.open), hoy: num(r.high), lav: num(r.low), vol: num(r.volume), tid: iso(r.market_time) });
  }
  const d = (await q`SELECT day, open, high, low, close, volume FROM (SELECT dag::text AS day, aapen AS open, hoy AS high, lav AS low, slutt AS close, volum AS volume FROM term_dag WHERE symbol = ${symbol} AND dag >= ${fra}) x ORDER BY day`) as Row[];
  if (d.length < 5) return null;
  const [k] = (await q`SELECT navn, valuta, enhet, pris, forrige, hoy, lav, tid FROM term_kurs WHERE symbol = ${symbol}`) as Row[];
  const [f] = k ? [] : ((await q`SELECT q.name, q.currency, q.price, q.prev_close, q.market_time FROM quotes q WHERE q.symbol = ${symbol}`) as Row[]);
  const x = k ?? f;
  return ferdig(symbol, String(k?.navn ?? f?.name ?? symbol), String(k?.valuta ?? f?.currency ?? ""), d, { pris: num(k?.pris ?? f?.price), forrige: num(k?.forrige ?? f?.prev_close), aapen: null, hoy: num(k?.hoy), lav: num(k?.lav), vol: null, tid: iso(x?.tid ?? x?.market_time) });
}
type Naa = { pris: number | null; forrige: number | null; aapen: number | null; hoy: number | null; lav: number | null; vol: number | null; tid: string | null };
function ferdig(symbol: string, navn: string, valuta: string, d: Row[], n: Naa): Hist {
  const bars: Bar[] = d.map((r) => { const c = Number(r.close); return [sek(String(r.day)), num(r.open) ?? c, num(r.high) ?? c, num(r.low) ?? c, c, num(r.volume)]; });
  // Kursen nå kan være nyere enn siste dagskurs
  const s = bars[bars.length - 1], dag = n.tid ? sek(n.tid.slice(0, 10)) : 0;
  // Valuta får kurs også i helgen, og en indeks kan få en ny dato på en fridag uten at noe er handlet. Ingen av delene er en egen handelsdag
  const helg = [0, 6].includes(new Date(dag * 1000).getUTCDay());
  const stille = n.pris !== null && !!s && Math.abs(n.pris / s[4] - 1) <= 1e-5 && (n.hoy ?? n.pris) - (n.lav ?? n.pris) <= n.pris * 2e-5;
  if (n.pris !== null && s && dag > s[0] && (helg || stille)) {
    if (helg) bars[bars.length - 1] = [s[0], s[1], Math.max(s[2], n.pris), Math.min(s[3], n.pris), n.pris, s[5]];
  } else if (n.pris !== null && s && dag >= s[0]) {
    const o = dag === s[0] ? s[1] : n.aapen ?? n.forrige ?? n.pris;
    const b: Bar = [dag, o, Math.max(n.hoy ?? n.pris, n.pris, o), Math.min(n.lav ?? n.pris, n.pris, o), n.pris, n.vol ?? (dag === s[0] ? s[5] : null)];
    if (dag === s[0]) bars[bars.length - 1] = b; else bars.push(b);
  }
  const aar = bars.filter((b) => b[0] > Date.now() / 1000 - 366 * 86400);
  const l = bars.length;
  return { symbol, navn, valuta, kilde: "Yahoo Finance", bars, pris: n.pris ?? bars[l - 1]?.[4] ?? null, forrige: n.forrige ?? bars[l - 2]?.[4] ?? null, tid: n.tid ?? (l ? new Date(bars[l - 1][0] * 1000).toISOString() : null),
    hoy52: aar.length ? Math.max(...aar.map((b) => b[2])) : null, lav52: aar.length ? Math.min(...aar.map((b) => b[3])) : null, bors: symbol.endsWith(".OL") ? "Oslo Børs" : null };
}

/** Dagskurser minst så langt tilbake som perioden krever, så langt de finnes. */
export async function dagskurser(symbol: string, dager: number): Promise<Hist | null> {
  const e = await egne(symbol, dager).catch(() => null);
  // Våre tabeller kan være kortere enn det som er bedt om. Da er Yahoo bedre, hvis den svarer
  const kort = !e || (e.bars[0]?.[0] ?? Infinity) > Date.now() / 1000 - (dager * 0.9 - 20) * 86400;
  if (!kort) return e;
  const y = await yahoo(symbol, dager > 1100 ? "5y" : dager > 720 ? "2y" : "1y", "1d");
  if (!y || !y.bars.length) return e;
  if (!e) return y;
  return y.bars[0][0] < e.bars[0][0] - 20 * 86400 ? { ...y, navn: e.navn, valuta: e.valuta || y.valuta, pris: e.pris ?? y.pris, forrige: e.forrige ?? y.forrige, tid: e.tid ?? y.tid } : e;
}

/** Kurser til grafen. «fra» er første lys som skal vises. De før brukes bare til å regne ut snitt og RSI. */
export async function graf(symbol: string, fane: string): Promise<{ h: Hist; bars: Bar[]; fra: number; intradag: boolean } | null> {
  if (fane === "1D" || fane === "1U") {
    const h = await yahoo(symbol, fane === "1D" ? "1d" : "5d", fane === "1D" ? "5m" : "30m");
    return h?.bars.length ? { h, bars: h.bars, fra: 0, intradag: true } : null;
  }
  const d = DAGER[fane] ?? DAGER["6M"];
  const h = await dagskurser(symbol, d + (fane === "5Å" ? 0 : 90));
  if (!h?.bars.length) return null;
  const bars = fane === "5Å" ? tilUker(h.bars) : h.bars;
  const start = Date.now() / 1000 - d * 86400, fra = Math.max(0, bars.findIndex((b) => b[0] >= start));
  return { h, bars, fra, intradag: false };
}
