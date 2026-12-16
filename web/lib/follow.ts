// Watchlist, portefølje og KI-sider for aksjeterminalen. Alt ligger i databasen, ingenting i koden (repoet er offentlig).
import { sql } from "@/lib/db";

export type ManualTarget = { price: number; who: string; date: string; note?: string };
export type Followed = {
  symbol: string; name: string; sector: string | null; industry: string | null; exchange: string | null; currency: string;
  targets: ManualTarget[]; added_at: string; owned: boolean; qty: number;
};
export type Dir = "opp" | "ned" | "uklart";
export type CompanyAI = {
  symbol: string; tier: "eier" | "folger"; model: string; created_at: string;
  data: {
    kort: string; endret: string;
    drivere: { tittel: string; tekst: string; retning: Dir; kilder: number[] }[];
    posisjon: { tekst: string; konkurrenter: string[]; styrker: string[]; svakheter: string[] };
    horisont: { periode: string; tekst: string; retning: Dir }[];
    innsidehandel: string; kursmal: string; risiko: string[]; folg_med: string[];
    kilder: { n: number; title: string; url: string | null; source: string; grade: string }[];
  };
};
export type PortfolioAI = {
  created_at: string; model: string;
  data: {
    idag: string; siden_sist: string; risiko: string;
    felles_drivere: { driver: string; aksjer: string[]; styrke: string; retning: Dir; tekst: string }[];
    folg_med: string[];
    fordeling: { aksje: { symbol: string; name: string; pct: number }[]; sektor: Record<string, number>; valuta: Record<string, number> };
  };
};
export type CompanyNews = { id: string; title: string; url: string | null; source: string | null; grade: string | null; published: string | null };

export const VALID_SYMBOL = /^[A-Z0-9][A-Z0-9.\-^=]{0,19}$/;
const SUFFIX: [string, string][] = [[".OL", "NOK"], [".ST", "SEK"], [".CO", "DKK"], [".HE", "EUR"], [".L", "GBp"], [".DE", "EUR"], [".PA", "EUR"], [".AS", "EUR"], [".SW", "CHF"], [".TO", "CAD"]];
export const guessCurrency = (s: string) => SUFFIX.find(([suf]) => s.toUpperCase().endsWith(suf))?.[1] ?? "USD";
export const FX_SYMBOL: Record<string, string> = { USD: "NOK=X", EUR: "EURNOK=X", SEK: "SEKNOK=X", DKK: "DKKNOK=X", GBP: "GBPNOK=X", GBp: "GBPNOK=X", CHF: "CHFNOK=X" };

/** Kroner per enhet av valutaen, ut fra kursene i databasen. null hvis vi ikke har kursen ennå. */
export function fxToNok(currency: string | null | undefined, prices: Record<string, number | null | undefined>): number | null {
  const c = currency || "NOK";
  if (c === "NOK") return 1;
  const p = prices[FX_SYMBOL[c] ?? ""];
  if (!p) return null;
  return c === "GBp" ? p / 100 : p;
}

let ready = false;
export async function fdb() {
  const q = sql();
  if (!ready) {
    await q`CREATE TABLE IF NOT EXISTS followed (symbol TEXT PRIMARY KEY, name TEXT, sector TEXT, industry TEXT, exchange TEXT, currency TEXT,
      targets JSONB NOT NULL DEFAULT '[]', added_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
    await q`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
    ready = true;
  }
  return q;
}

type Row = Record<string, unknown>;
const asJson = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};
const safe = async <T,>(f: () => Promise<T>, empty: T): Promise<T> => {
  try {
    return await f();
  } catch {
    return empty;
  }
};

/** Alle aksjer du følger eller eier. Eide aksjer først. */
export const getFollowed = () =>
  safe(async () => {
    const q = await fdb();
    const rows = (await q`SELECT symbol, name, sector, industry, exchange, currency, targets, added_at::text AS added_at FROM followed ORDER BY added_at`) as Row[];
    let held: Record<string, number> = {};
    try {
      const h = (await q`SELECT symbol, sum(CASE WHEN side='kjøp' THEN qty ELSE -qty END)::float AS q FROM pf_trades GROUP BY symbol`) as Row[];
      held = Object.fromEntries(h.filter((r) => Number(r.q) > 1e-9).map((r) => [String(r.symbol), Number(r.q)]));
    } catch {
      held = {};
    }
    const out: Followed[] = rows.map((r) => ({
      symbol: String(r.symbol), name: String(r.name ?? r.symbol), sector: (r.sector as string) ?? null, industry: (r.industry as string) ?? null,
      exchange: (r.exchange as string) ?? null, currency: String(r.currency ?? guessCurrency(String(r.symbol))),
      targets: (Array.isArray(asJson(r.targets)) ? (asJson(r.targets) as unknown[]) : []).filter((t): t is ManualTarget => !!t && typeof t === "object"), added_at: String(r.added_at),
      owned: String(r.symbol) in held, qty: held[String(r.symbol)] ?? 0,
    }));
    for (const s of Object.keys(held)) {
      if (!out.some((f) => f.symbol === s)) out.push({ symbol: s, name: s, sector: null, industry: null, exchange: null, currency: guessCurrency(s), targets: [], added_at: "", owned: true, qty: held[s] });
    }
    return out.sort((a, b) => Number(b.owned) - Number(a.owned));
  }, [] as Followed[]);

export const getPacks = () =>
  safe(async () => {
    const q = await fdb();
    // Ny nøkkel (des. 2026): shipping er AV til du slår den på under Innstillinger
    const r = (await q`SELECT value FROM settings WHERE key = 'sector_packs'`) as Row[];
    const v = asJson(r[0]?.value);
    return { shipping: false, ...(v && typeof v === "object" ? (v as Record<string, boolean>) : {}) };
  }, { shipping: false } as Record<string, boolean>);

export const getCompanyAI = (symbol: string) =>
  safe(async () => {
    const r = (await sql()`SELECT symbol, tier, model, data, created_at::text AS created_at FROM company_ai WHERE symbol = ${symbol}`) as Row[];
    return (r[0] as unknown as CompanyAI) ?? null;
  }, null as CompanyAI | null);

export const getAllCompanyAI = () =>
  safe(async () => {
    const r = (await sql()`SELECT symbol, tier, model, data, created_at::text AS created_at FROM company_ai`) as Row[];
    return Object.fromEntries(r.map((x) => [String(x.symbol), x as unknown as CompanyAI])) as Record<string, CompanyAI>;
  }, {} as Record<string, CompanyAI>);

export const getPortfolioAI = () =>
  safe(async () => {
    const r = (await sql()`SELECT model, data, created_at::text AS created_at FROM portfolio_ai ORDER BY created_at DESC LIMIT 1`) as Row[];
    return (r[0] as unknown as PortfolioAI) ?? null;
  }, null as PortfolioAI | null);

export const getCompanyNews = (symbol: string, limit = 20) =>
  safe(async () => {
    const r = (await sql()`SELECT id, title, url, source, grade, published::text AS published FROM company_news WHERE symbol = ${symbol}
      ORDER BY published DESC NULLS LAST LIMIT ${limit}`) as Row[];
    return r as unknown as CompanyNews[];
  }, [] as CompanyNews[]);

/** Neste planlagte KI-oppdatering, for å vise på sidene. */
export function nextUpdate(tier: "eier" | "folger", now = new Date()): string {
  const slots = tier === "eier" ? ["06:30", "12:00", "16:45", "22:00"] : ["06:30", "16:45"];
  const hm = new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  return slots.find((s) => s > hm) ?? `${slots[0]} i morgen`;
}

export const tierText = (t: "eier" | "folger") => (t === "eier" ? "Dyp analyse · 4 ganger om dagen" : "Enkel analyse · 2 ganger om dagen");

// Varsler som hører til shipping-pakken: frakt, vær og trafikk, og rederier du ikke følger
const SHIP_KINDS = new Set(["Frakt", "Vær", "Trafikk"]);
export function visibleAlert(a: { kind: string; symbol: string | null }, ship: boolean, mine: Set<string>, shipSyms: Set<string>) {
  if (ship) return true;
  if (SHIP_KINDS.has(a.kind)) return false;
  return !a.symbol || mine.has(a.symbol) || !shipSyms.has(a.symbol);
}
