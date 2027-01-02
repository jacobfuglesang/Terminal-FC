// Tekniske indikatorer til kursgrafen. Alle er regnet ut fra gamle kurser, og sier ingenting om hva selskapet er verdt.
// bar: [tid (sekunder), åpning, høy, lav, slutt, volum]
export type Bar = [number, number, number, number, number, number | null];
export type Linje = (number | null)[];

/** Glidende snitt */
export function sma(c: number[], n: number): Linje {
  let s = 0;
  return c.map((v, i) => { s += v - (i >= n ? c[i - n] : 0); return i >= n - 1 ? s / n : null; });
}
/** Eksponentielt snitt, startet med vanlig snitt av de første n verdiene */
export function ema(c: Linje, n: number): Linje {
  const ut: Linje = [], k = 2 / (n + 1);
  let e: number | null = null, buf: number[] = [];
  for (const v of c) {
    if (v === null) { ut.push(null); continue; }
    if (e === null) { buf.push(v); if (buf.length === n) { e = buf.reduce((a, b) => a + b, 0) / n; buf = []; } ut.push(e); } else { e = v * k + e * (1 - k); ut.push(e); }
  }
  return ut;
}
/** Bollinger-bånd: 20 perioders snitt pluss og minus to standardavvik */
export function bollinger(c: number[], n = 20, m = 2): { ovre: Linje; nedre: Linje } {
  const s = sma(c, n);
  const sd = c.map((_, i) => { const mid = s[i]; if (mid === null) return null; let v = 0; for (let j = i - n + 1; j <= i; j++) v += (c[j] - mid) ** 2; return Math.sqrt(v / n); });
  return { ovre: s.map((x, i) => (x === null ? null : x + m * sd[i]!)), nedre: s.map((x, i) => (x === null ? null : x - m * sd[i]!)) };
}
/** RSI med Wilders glatting */
export function rsi(c: number[], n = 14): Linje {
  const ut: Linje = c.map(() => null);
  if (c.length <= n) return ut;
  let o = 0, t = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d > 0) o += d; else t -= d; }
  o /= n; t /= n;
  const r = () => (t === 0 ? (o === 0 ? 50 : 100) : 100 - 100 / (1 + o / t));
  ut[n] = r();
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; o = (o * (n - 1) + Math.max(d, 0)) / n; t = (t * (n - 1) + Math.max(-d, 0)) / n; ut[i] = r(); }
  return ut;
}
/** MACD 12/26 med signallinje 9 */
export function macd(c: number[]): { macd: Linje; signal: Linje; hist: Linje } {
  const a = ema(c, 12), b = ema(c, 26);
  const m = a.map((x, i) => (x === null || b[i] === null ? null : x - b[i]!)), s = ema(m, 9);
  return { macd: m, signal: s, hist: m.map((x, i) => (x === null || s[i] === null ? null : x - s[i]!)) };
}

/** Slår sammen dagskurser til ukeskurser (mandag til fredag) */
export function tilUker(b: Bar[]): Bar[] {
  const ut: Bar[] = [];
  let uke = "";
  for (const x of b) {
    const d = new Date(x[0] * 1000), man = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
    if (man !== uke) { uke = man; ut.push([...x] as Bar); continue; }
    const u = ut[ut.length - 1];
    u[2] = Math.max(u[2], x[2]); u[3] = Math.min(u[3], x[3]); u[4] = x[4]; u[5] = (u[5] ?? 0) + (x[5] ?? 0);
  }
  return ut;
}

// ---------- Sammenligning ----------
export type Dagsserie = { d: string[]; c: number[] };
export type Statistikk = { ret: number | null; sving: number | null; fall: number | null; fallFra: string | null; fallTil: string | null; beta: number | null; n: number };
const snitt = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const ukeNr = (d: string) => Math.floor((Date.parse(`${d}T12:00:00Z`) / 864e5 + 3) / 7);
/** Siste kurs i hver uke */
function uker(s: Dagsserie): Map<number, number> { const m = new Map<number, number>(); s.d.forEach((d, i) => m.set(ukeNr(d), s.c[i])); return m; }
/** Ukeavkastning for uker der begge har kurs, også uken før */
export function ukepar(a: Dagsserie, b: Dagsserie): [number, number][] {
  const x = uker(a), y = uker(b), k = [...x.keys()].filter((u) => y.has(u)).sort((p, q) => p - q), ut: [number, number][] = [];
  for (let i = 1; i < k.length; i++) if (k[i] - k[i - 1] === 1) ut.push([x.get(k[i])! / x.get(k[i - 1])! - 1, y.get(k[i])! / y.get(k[i - 1])! - 1]);
  return ut;
}
export function samvariasjon(p: [number, number][]): number | null {
  if (p.length < 10) return null;
  const a = snitt(p.map((x) => x[0])), b = snitt(p.map((x) => x[1]));
  let ab = 0, aa = 0, bb = 0;
  for (const [x, y] of p) { ab += (x - a) * (y - b); aa += (x - a) ** 2; bb += (y - b) ** 2; }
  return aa && bb ? ab / Math.sqrt(aa * bb) : null;
}
export function beta(p: [number, number][]): number | null {
  if (p.length < 20) return null;
  const a = snitt(p.map((x) => x[0])), b = snitt(p.map((x) => x[1]));
  let ab = 0, bb = 0;
  for (const [x, y] of p) { ab += (x - a) * (y - b); bb += (y - b) ** 2; }
  return bb ? ab / bb : null;
}
export function statistikk(s: Dagsserie, indeks: Dagsserie | null): Statistikk {
  const c = s.c, n = c.length;
  if (n < 2) return { ret: null, sving: null, fall: null, fallFra: null, fallTil: null, beta: null, n };
  const r = c.slice(1).map((x, i) => Math.log(x / c[i]));
  const m = snitt(r), sd = r.length >= 20 ? Math.sqrt(r.reduce((a, x) => a + (x - m) ** 2, 0) / (r.length - 1)) : null;
  let topp = c[0], ti = 0, fall = 0, fra = 0, til = 0;
  c.forEach((x, i) => { if (x > topp) { topp = x; ti = i; } const f = x / topp - 1; if (f < fall) { fall = f; fra = ti; til = i; } });
  return { ret: (c[n - 1] / c[0] - 1) * 100, sving: sd === null ? null : sd * Math.sqrt(252) * 100, fall: fall * 100, fallFra: fall ? s.d[fra] : null, fallTil: fall ? s.d[til] : null, beta: indeks ? beta(ukepar(s, indeks)) : null, n };
}
