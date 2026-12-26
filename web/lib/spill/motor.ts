// Spillmotoren: regner ut kontoen dag for dag ut fra handlene, kursene, utbyttene og renten.
// Ren matematikk uten nettverk og database. Kontoen lagres aldri ferdig utregnet, bare handlene.
//
// Splitt: Yahoo justerer alle gamle kurser og utbytter bakover etter en splitt. Handlene er lagret slik de ble gjort,
// og regnes derfor om til dagens aksjeantall med splittene som kom etter handelen.

export type Side = "kjøp" | "salg";
export type Handel = { id: number; symbol: string; side: Side; day: string; qty: number; price: number; fee: number };
export type Serie = { d: string[]; c: number[] };
export type Hendelse = { symbol: string; day: string; kind: "utbytte" | "splitt"; value: number };
export type Rente = { day: string; rate: number };
export type Dag = { d: string; nav: number; cash: number; idx: number };
export type Posisjon = {
  symbol: string; qty: number; avg: number; cost: number; price: number; value: number; weight: number; gain: number; gainPct: number;
  divs: number; since: string; last: string;
};
export type Realisert = { symbol: string; day: string; qty: number; gain: number; gainPct: number; days: number };
export type Konto = {
  days: Dag[]; positions: Posisjon[]; cash: number; nav: number; realized: Realisert[]; interest: number; dividends: number; fees: number;
  bought: number; sold: number; divLog: { day: string; symbol: string; perShare: number; amount: number }[];
  pgr: { rg: number; pg: number; rl: number; pl: number }; // disposisjonseffekten: realiserte og urealiserte gevinster og tap på salgsdager
};

const EPS = 1e-6;

/** Siste indeks med dag <= d (binærsøk). -1 hvis ingen. */
export function at(s: Serie, d: string): number {
  let lo = 0, hi = s.d.length - 1, ans = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (s.d[m] <= d) { ans = m; lo = m + 1; } else hi = m - 1;
  }
  return ans;
}
export const closeAt = (s: Serie | undefined, d: string): number | null => {
  if (!s) return null;
  const i = at(s, d);
  return i >= 0 ? s.c[i] : null;
};
export const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Hvor mange av dagens aksjer én aksje kjøpt på denne dagen tilsvarer. */
export function splitFactor(actions: Hendelse[], symbol: string, day: string): number {
  let f = 1;
  for (const a of actions) if (a.kind === "splitt" && a.symbol === symbol && a.day > day && a.value > 0) f *= a.value;
  return f;
}

/** Totalavkastning i prosent (utbytte lagt til) mellom to dager. */
export function totalReturn(s: Serie | undefined, actions: Hendelse[], symbol: string, from: string, to: string, fromPrice?: number): number | null {
  const a = fromPrice ?? closeAt(s, from), b = closeAt(s, to);
  if (!a || !b || !s) return null;
  // Utbytte reinvesteres til sluttkursen på eks-dagen, slik en totalavkastningsindeks gjør
  let units = 1;
  for (const x of actions.filter((x) => x.kind === "utbytte" && x.symbol === symbol && x.day > from && x.day <= to).sort((p, q) => (p.day < q.day ? -1 : 1))) {
    const px = closeAt(s, x.day);
    if (px) units *= 1 + x.value / px;
  }
  return ((b * units) / a - 1) * 100;
}

export function simulate(p: {
  start: string; cash0: number; trades: Handel[]; closes: Record<string, Serie>; actions: Hendelse[]; rates: Rente[]; index: Serie; renteFradrag: number; until?: string;
}): Konto {
  const { start, cash0, closes, actions } = p;
  const trades = [...p.trades].map((t) => {
    const f = splitFactor(actions, t.symbol, t.day);
    return { ...t, qty: t.qty * f, price: t.price / f };
  }).sort((a, b) => (a.day === b.day ? a.id - b.id : a.day < b.day ? -1 : 1));

  const baseI = Math.max(0, at(p.index, addDays(start, -1)));
  const baseDay = p.index.d[baseI] ?? start;
  const idx0 = p.index.c[baseI] || 1;
  const until = p.until ?? "9999-12-31";
  const set = new Set<string>();
  for (const d of p.index.d) if (d >= start && d <= until) set.add(d);
  for (const t of trades) if (t.day >= start && t.day <= until) set.add(t.day);
  for (const s of new Set(trades.map((t) => t.symbol))) { const l = closes[s]?.d.at(-1); if (l && l >= start && l <= until) set.add(l); }
  const days = [...set].sort();

  const rate = (d: string) => {
    let r = 0;
    for (const x of p.rates) { if (x.day <= d) r = x.rate; else break; }
    return Math.max(0, r - p.renteFradrag);
  };

  let cash = cash0, interest = 0, dividends = 0, fees = 0, bought = 0, sold = 0, ti = 0;
  const pos: Record<string, { qty: number; cost: number; since: string; divs: number }> = {};
  const realized: Realisert[] = [];
  const divLog: Konto["divLog"] = [];
  const pgr = { rg: 0, pg: 0, rl: 0, pl: 0 };
  const divs = actions.filter((a) => a.kind === "utbytte").sort((a, b) => (a.day < b.day ? -1 : 1));
  const out: Dag[] = [{ d: baseDay < start ? baseDay : start, nav: cash0, cash: cash0, idx: 1 }];
  let prev = out[0].d;

  for (const d of days) {
    if (d === prev && out.length > 1) continue;
    const gap = Math.max(0, dayDiff(prev < start ? start : prev, d));
    if (gap > 0 && cash > 0) {
      const i = (cash * rate(prev) * gap) / 36500;
      cash += i; interest += i;
    }
    for (const a of divs) {
      if (a.day <= prev || a.day > d) continue;
      const h = pos[a.symbol];
      if (!h || h.qty <= EPS) continue; // du må eie aksjen dagen før eks-dagen
      const amt = h.qty * a.value;
      cash += amt; dividends += amt; h.divs += amt;
      divLog.push({ day: a.day, symbol: a.symbol, perShare: a.value, amount: amt });
    }
    while (ti < trades.length && trades[ti].day <= d) {
      const t = trades[ti++];
      if (t.day < start) continue;
      fees += t.fee;
      const h = (pos[t.symbol] ||= { qty: 0, cost: 0, since: t.day, divs: 0 });
      if (t.side === "kjøp") {
        if (h.qty <= EPS) { h.since = t.day; h.cost = 0; h.divs = 0; }
        h.qty += t.qty; h.cost += t.qty * t.price + t.fee;
        cash -= t.qty * t.price + t.fee; bought += t.qty * t.price;
      } else {
        const q = Math.min(t.qty, h.qty);
        if (q <= EPS) continue;
        // Hvilke vinnere og tapere hadde du å velge mellom denne dagen?
        for (const [s, o] of Object.entries(pos)) {
          if (o.qty <= EPS) continue;
          const px = s === t.symbol ? t.price : closeAt(closes[s], t.day);
          if (!px) continue;
          const up = px > o.cost / o.qty;
          if (s === t.symbol) { if (up) pgr.rg++; else pgr.rl++; } else if (up) pgr.pg++; else pgr.pl++;
        }
        const part = (h.cost * q) / h.qty, net = q * t.price - t.fee;
        realized.push({ symbol: t.symbol, day: t.day, qty: q, gain: net - part, gainPct: part ? (net / part - 1) * 100 : 0, days: dayDiff(h.since, t.day) });
        h.cost -= part; h.qty -= q;
        cash += net; sold += q * t.price;
        if (h.qty <= EPS) { h.qty = 0; h.cost = 0; }
      }
    }
    let stocks = 0;
    for (const [s, h] of Object.entries(pos)) if (h.qty > EPS) stocks += h.qty * (closeAt(closes[s], d) ?? h.cost / h.qty);
    out.push({ d, nav: cash + stocks, cash, idx: (closeAt(p.index, d) ?? idx0) / idx0 });
    prev = d;
  }

  const nav = out[out.length - 1].nav;
  const positions = Object.entries(pos).filter(([, h]) => h.qty > EPS).map(([symbol, h]) => {
    const s = closes[symbol];
    const price = closeAt(s, prev) ?? h.cost / h.qty;
    const value = h.qty * price;
    return { symbol, qty: h.qty, avg: h.cost / h.qty, cost: h.cost, price, value, weight: (value / nav) * 100, gain: value - h.cost, gainPct: (value / h.cost - 1) * 100,
      divs: h.divs, since: h.since, last: s ? s.d[Math.max(0, at(s, prev))] : prev };
  }).sort((a, b) => b.value - a.value);
  return { days: out, positions, cash, nav, realized, interest, dividends, fees, bought, sold, divLog, pgr };
}

// ---------- Ordre ----------
export type Ordre = { side: Side; type: "marked" | "limit"; limit: number | null; placedAt: string; expires: string | null };
export type Tick = { ts: string; p: number };
export type Bar = { d: string; o: number | null; h: number | null; l: number | null; c: number };
export type Fyll = { ts: string; day: string; ref: number; price: number };

export const osloDay = (iso: string | Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" }).format(new Date(iso));
const osloHM = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);

/** Er Oslo Børs åpen, og er kursen fersk nok til å handle på? Helligdager fanges opp av at kursen ikke er fersk. */
export function isOpen(now: Date, marketTime: string | null): boolean {
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Oslo", weekday: "short" }).format(now);
  if (wd === "Sat" || wd === "Sun") return false;
  const hm = osloHM(now);
  if (hm < "09:15" || hm > "16:40") return false; // kursene er 15 minutter forsinket
  return !!marketTime && osloDay(marketTime) === osloDay(now) && now.getTime() - Date.parse(marketTime) < 50 * 60_000;
}

/** Prisen du faktisk får: litt dårligere enn siste kurs ved markedsordre, aldri dårligere enn grensen ved limitordre. */
export function fillPrice(side: Side, type: "marked" | "limit", ref: number, spread: number, limit: number | null): number {
  const px = side === "kjøp" ? ref * (1 + spread / 100) : ref * (1 - spread / 100);
  if (type === "limit" && limit) return side === "kjøp" ? Math.min(limit, px) : Math.max(limit, px);
  return px;
}

/** Finner første tidspunkt ordren kan fylles. Bruker kursene hvert 15. minutt, og dagskursen for dager der de mangler. */
export function tryFill(o: Ordre, ticks: Tick[], bars: Bar[], spread: number): Fyll | null {
  const placed = Date.parse(o.placedAt), placedDay = osloDay(o.placedAt);
  const perDay = new Map<string, Tick[]>();
  for (const t of ticks) if (Date.parse(t.ts) > placed) { const d = osloDay(t.ts); (perDay.get(d) ?? perDay.set(d, []).get(d)!).push(t); }
  const barBy = new Map(bars.filter((b) => b.d > placedDay).map((b) => [b.d, b]));
  const hit = (p: number) => o.type === "marked" || (o.side === "kjøp" ? p <= o.limit! : p >= o.limit!);
  for (const d of [...new Set([...perDay.keys(), ...barBy.keys()])].sort()) {
    if (o.expires && d > o.expires) return null;
    const ts = (perDay.get(d) ?? []).sort((a, b) => (a.ts < b.ts ? -1 : 1));
    for (const t of ts) if (hit(t.p)) return { ts: t.ts, day: d, ref: t.p, price: fillPrice(o.side, o.type, t.p, spread, o.limit) };
    const b = barBy.get(d);
    if (b && ts.length < 8) { // innhentingen har vært nede denne dagen: bruk dagens åpning, høy og lav
      const open = b.o ?? b.c;
      if (hit(open)) return { ts: `${d}T08:00:00.000Z`, day: d, ref: open, price: fillPrice(o.side, o.type, open, spread, o.limit) };
      const ext = o.side === "kjøp" ? b.l : b.h;
      if (o.type === "limit" && ext !== null && hit(ext)) return { ts: `${d}T14:20:00.000Z`, day: d, ref: o.limit!, price: o.limit! };
    }
  }
  return null;
}

// ---------- Statistikk mot indeksen ----------
export type Stat = {
  n: number; ret: number; idx: number; excess: number; beta: number | null; alpha: number; te: number | null; ci: [number, number] | null;
  years: number | null; dd: number; ddIdx: number;
};
const maxDd = (v: number[]) => { let top = -Infinity, dd = 0; for (const x of v) { top = Math.max(top, x); dd = Math.min(dd, x / top - 1); } return dd * 100; };

/** Avkastning mot OSEBX for en periode, med usikkerhet. Alle tall i prosent. */
export function stats(days: Dag[], rf = 0): Stat {
  const n = days.length - 1;
  const zero: Stat = { n: Math.max(0, n), ret: 0, idx: 0, excess: 0, beta: null, alpha: 0, te: null, ci: null, years: null, dd: 0, ddIdx: 0 };
  if (n < 1) return zero;
  const ret = (days[n].nav / days[0].nav - 1) * 100, idx = (days[n].idx / days[0].idx - 1) * 100, excess = ret - idx;
  const rp: number[] = [], rm: number[] = [];
  for (let i = 1; i <= n; i++) { rp.push(days[i].nav / days[i - 1].nav - 1); rm.push(days[i].idx / days[i - 1].idx - 1); }
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  const mp = mean(rp), mm = mean(rm);
  let cov = 0, vm = 0, va = 0;
  const ma = mp - mm;
  for (let i = 0; i < n; i++) { cov += (rp[i] - mp) * (rm[i] - mm); vm += (rm[i] - mm) ** 2; va += (rp[i] - rm[i] - ma) ** 2; }
  const beta = n >= 20 && vm > 0 ? Math.min(2, Math.max(0, cov / vm)) : null;
  const rfPeriod = (rf * dayDiff(days[0].d, days[n].d)) / 365;
  const alpha = beta === null ? excess : ret - rfPeriod - beta * (idx - rfPeriod);
  let te: number | null = null, ci: [number, number] | null = null, years: number | null = null;
  if (n >= 10) {
    const sd = Math.sqrt(va / (n - 1));
    te = sd * Math.sqrt(252) * 100;
    const half = 1.96 * sd * Math.sqrt(n) * 100;
    ci = [excess - half, excess + half];
    const yearly = ma * 252 * 100;
    years = Math.abs(yearly) > 0.05 ? (1.96 * te / Math.abs(yearly)) ** 2 : null;
  }
  return { n, ret, idx, excess, beta, alpha, te, ci, years, dd: maxDd(days.map((d) => d.nav)), ddIdx: maxDd(days.map((d) => d.idx)) };
}

/** Ukeavkastninger (siste handelsdag i hver uke) for de siste ukene. */
export function weekly(s: Serie, weeks = 52): Map<string, number> {
  const last = new Map<string, number>();
  for (let i = Math.max(0, s.d.length - weeks * 5 - 10); i < s.d.length; i++) {
    const dt = new Date(`${s.d[i]}T12:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
    last.set(dt.toISOString().slice(0, 10), s.c[i]);
  }
  const k = [...last.keys()].sort(), out = new Map<string, number>();
  for (let i = 1; i < k.length; i++) out.set(k[i], last.get(k[i])! / last.get(k[i - 1])! - 1);
  return out;
}
export function corr(a: Map<string, number>, b: Map<string, number>): number | null {
  const k = [...a.keys()].filter((x) => b.has(x));
  if (k.length < 12) return null;
  const x = k.map((i) => a.get(i)!), y = k.map((i) => b.get(i)!);
  const mx = x.reduce((s, v) => s + v, 0) / k.length, my = y.reduce((s, v) => s + v, 0) / k.length;
  let xy = 0, xx = 0, yy = 0;
  for (let i = 0; i < k.length; i++) { xy += (x[i] - mx) * (y[i] - my); xx += (x[i] - mx) ** 2; yy += (y[i] - my) ** 2; }
  return xx && yy ? xy / Math.sqrt(xx * yy) : null;
}

/** Portefølje som helhet: snittkorrelasjon og hvor mange uavhengige aksjer den egentlig tilsvarer. */
export function spredning(items: { symbol: string; weight: number }[], closes: Record<string, Serie>): { avgCorr: number | null; effective: number | null; pairs: { a: string; b: string; r: number }[] } {
  if (!items.length) return { avgCorr: null, effective: null, pairs: [] };
  const w = Object.fromEntries(items.map((i) => [i.symbol, weekly(closes[i.symbol] ?? { d: [], c: [] })]));
  const pairs: { a: string; b: string; r: number }[] = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const r = corr(w[items[i].symbol], w[items[j].symbol]);
    if (r !== null) pairs.push({ a: items[i].symbol, b: items[j].symbol, r });
  }
  const avg = pairs.length ? pairs.reduce((s, p) => s + p.r, 0) / pairs.length : null;
  const tot = items.reduce((s, i) => s + i.weight, 0);
  const x = items.map((i) => i.weight / tot);
  // Effektivt antall: 1 / Σ w_i w_j ρ_ij. Fem like store aksjer med korrelasjon 0,7 blir rundt 1,3.
  let q = x.reduce((s, v) => s + v * v, 0);
  for (const p of pairs) q += 2 * x[items.findIndex((i) => i.symbol === p.a)] * x[items.findIndex((i) => i.symbol === p.b)] * Math.max(0, p.r);
  return { avgCorr: avg, effective: q > 0 ? 1 / q : null, pairs: pairs.sort((a, b) => b.r - a.r) };
}
