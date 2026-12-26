// Databasen til aksjespillet. Markedsdata fylles av collectors/spill.py. Tabellene under er dine egne valg, og lages her.
// Ingenting herfra skal noen gang skrives ut i logger, siden repoet og loggene er offentlige.
import { sql } from "@/lib/db";
import type { SesongRegler } from "./regler";
import type { KortData, Sensor, Snap } from "./kort";

export type Row = Record<string, unknown>;
export const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
export const json = <T,>(v: unknown, d: T): T => {
  if (v === null || v === undefined) return d;
  if (typeof v !== "string") return v as T;
  try { return JSON.parse(v) as T; } catch { return d; }
};
export const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);

// Siden og layouten spør samtidig, så tabellene lages bare én gang per instans. To instanser kan likevel kollidere, og da prøver vi på nytt.
let klar: Promise<void> | null = null;
export async function sdb() {
  const q = sql();
  klar ??= lagTabeller(q).catch(async () => { await new Promise((r) => setTimeout(r, 400)); await lagTabeller(q); });
  try { await klar; } catch (e) { klar = null; throw e; }
  return q;
}
async function lagTabeller(q: ReturnType<typeof sql>) {
  await q`CREATE TABLE IF NOT EXISTS spill_konto (id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1), start_day DATE NOT NULL, cash0 DOUBLE PRECISION NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await q`CREATE TABLE IF NOT EXISTS spill_sesong (nr INT PRIMARY KEY, start_day DATE NOT NULL, end_day DATE NOT NULL, regler JSONB NOT NULL, brev TEXT, resultat JSONB, avsluttet TIMESTAMPTZ)`;
  await q`CREATE TABLE IF NOT EXISTS spill_kort (id SERIAL PRIMARY KEY, symbol TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'utkast', data JSONB NOT NULL DEFAULT '{}', snap JSONB, sensor JSONB,
    forste INT, siste INT, forsok INT NOT NULL DEFAULT 0, svar_mot TEXT, levert_at TIMESTAMPTZ, avgjort_at TIMESTAMPTZ, avgjort_day DATE, kurs DOUBLE PRECISION, indeks DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await q`CREATE TABLE IF NOT EXISTS spill_ordre (id SERIAL PRIMARY KEY, kort_id INT, symbol TEXT NOT NULL, side TEXT NOT NULL, type TEXT NOT NULL, qty INT NOT NULL, limit_price DOUBLE PRECISION,
    status TEXT NOT NULL DEFAULT 'venter', placed_at TIMESTAMPTZ NOT NULL, expires DATE, est DOUBLE PRECISION, grunn TEXT, notat TEXT, brudd JSONB NOT NULL DEFAULT '[]', melding TEXT, done_at TIMESTAMPTZ)`;
  await q`CREATE TABLE IF NOT EXISTS spill_handler (id SERIAL PRIMARY KEY, ordre_id INT NOT NULL UNIQUE, kort_id INT, symbol TEXT NOT NULL, side TEXT NOT NULL, day DATE NOT NULL, ts TIMESTAMPTZ NOT NULL,
    qty INT NOT NULL, price DOUBLE PRECISION NOT NULL, ref DOUBLE PRECISION, fee DOUBLE PRECISION NOT NULL)`;
  await q`CREATE TABLE IF NOT EXISTS spill_anslag (id SERIAL PRIMARY KEY, kort_id INT NOT NULL, symbol TEXT NOT NULL, dager INT NOT NULL, p REAL NOT NULL, start_day DATE NOT NULL, end_day DATE NOT NULL,
    kurs DOUBLE PRECISION NOT NULL, indeks DOUBLE PRECISION NOT NULL, utfall BOOLEAN, ret REAL, idx REAL, avgjort DATE, UNIQUE (kort_id, dager))`;
  await q`CREATE TABLE IF NOT EXISTS spill_vurdering (id SERIAL PRIMARY KEY, nokkel TEXT NOT NULL UNIQUE, type TEXT NOT NULL, symbol TEXT NOT NULL, kort_id INT, dager INT, tittel TEXT NOT NULL, lenke TEXT,
    opened DATE NOT NULL, due DATE NOT NULL, svart_at TIMESTAMPTZ, svar JSONB, utfall JSONB)`;
  await q`CREATE TABLE IF NOT EXISTS spill_tm (id TEXT PRIMARY KEY, svar JSONB NOT NULL, poeng REAL NOT NULL, p REAL NOT NULL, utfall BOOLEAN NOT NULL, svart_at TIMESTAMPTZ NOT NULL)`;
  await q`CREATE TABLE IF NOT EXISTS spill_oppdrag (id TEXT PRIMARY KEY, done_at TIMESTAMPTZ NOT NULL, detalj TEXT)`;
  await q`CREATE TABLE IF NOT EXISTS spill_sum (id BIGINT PRIMARY KEY, data JSONB NOT NULL, model TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await q`CREATE TABLE IF NOT EXISTS spill_opplaring (id TEXT PRIMARY KEY, svar JSONB NOT NULL DEFAULT '{}', steg INT NOT NULL DEFAULT 0, startet_at TIMESTAMPTZ NOT NULL DEFAULT now(), ferdig_at TIMESTAMPTZ, stjerner INT NOT NULL DEFAULT 0, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await q`CREATE TABLE IF NOT EXISTS spill_meta (nokkel TEXT PRIMARY KEY, tid TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await q`CREATE TABLE IF NOT EXISTS spill_arkiv (id SERIAL PRIMARY KEY, grunn TEXT NOT NULL, tid TIMESTAMPTZ NOT NULL DEFAULT now(), data JSONB NOT NULL)`;
  await nyStart(q);
}

/** Spillet startes helt på nytt én gang, da opplæringen kom (bedt om av Big J 26.12.2026). Alt det gamle kopieres til spill_arkiv i den samme spørringen,
 *  så enten skjer begge deler eller ingen av dem. Nøkkelen i spill_meta gjør at det aldri kan skje to ganger. */
const NY_START = "ny-start-opplaring";
async function nyStart(q: ReturnType<typeof sql>) {
  await q`WITH m AS (INSERT INTO spill_meta (nokkel) VALUES (${NY_START}) ON CONFLICT (nokkel) DO NOTHING RETURNING nokkel),
    arkiv AS (INSERT INTO spill_arkiv (grunn, data) SELECT m.nokkel, jsonb_build_object(
      'konto', (SELECT jsonb_agg(to_jsonb(x)) FROM spill_konto x), 'sesong', (SELECT jsonb_agg(to_jsonb(x)) FROM spill_sesong x), 'kort', (SELECT jsonb_agg(to_jsonb(x)) FROM spill_kort x),
      'ordre', (SELECT jsonb_agg(to_jsonb(x)) FROM spill_ordre x), 'handler', (SELECT jsonb_agg(to_jsonb(x)) FROM spill_handler x), 'anslag', (SELECT jsonb_agg(to_jsonb(x)) FROM spill_anslag x),
      'vurdering', (SELECT jsonb_agg(to_jsonb(x)) FROM spill_vurdering x), 'tm', (SELECT jsonb_agg(to_jsonb(x)) FROM spill_tm x), 'oppdrag', (SELECT jsonb_agg(to_jsonb(x)) FROM spill_oppdrag x)) FROM m RETURNING id),
    d1 AS (DELETE FROM spill_konto USING m), d2 AS (DELETE FROM spill_sesong USING m), d3 AS (DELETE FROM spill_kort USING m), d4 AS (DELETE FROM spill_ordre USING m), d5 AS (DELETE FROM spill_handler USING m),
    d6 AS (DELETE FROM spill_anslag USING m), d7 AS (DELETE FROM spill_vurdering USING m), d8 AS (DELETE FROM spill_tm USING m), d9 AS (DELETE FROM spill_oppdrag USING m)
    SELECT count(*) FROM arkiv`;
}

export const INDEKS = "OSEBX.OL";
export type Aksje = { symbol: string; name: string; sector: string | null; industry: string | null; tier: number; turnover: number | null; mcap: number | null; active: boolean };
export type Kurs = { symbol: string; price: number; prev: number | null; open: number | null; high: number | null; low: number | null; volume: number | null; time: string | null };
export type Sesong = { nr: number; start: string; slutt: string; regler: SesongRegler; brev: string | null; resultat: SesongResultat | null; avsluttet: string | null };
export type SesongResultat = { poeng: number; deler: { navn: string; poeng: number; maks: number; tekst: string }[]; ret: number; idx: number; excess: number; ci: [number, number] | null; dager: number; kort: number; handler: number; brier: number | null };
export type KortStatus = "utkast" | "levert" | "handlet" | "stå over";
export type Kort = { id: number; symbol: string; status: KortStatus; data: KortData; snap: Snap | null; sensor: Sensor | null; forste: number | null; siste: number | null; forsok: number; svarMot: string | null; levert: string | null; avgjort: string | null; avgjortDag: string | null; kurs: number | null; indeks: number | null; oppdatert: string };
export type OrdreRad = { id: number; kort_id: number | null; symbol: string; side: "kjøp" | "salg"; type: "marked" | "limit"; qty: number; limit: number | null; status: "venter" | "fylt" | "avvist" | "kansellert" | "utløpt"; placedAt: string; expires: string | null; est: number | null; grunn: string | null; notat: string | null; brudd: string[]; melding: string | null };
export type HandelRad = { id: number; ordre_id: number; kort_id: number | null; symbol: string; side: "kjøp" | "salg"; day: string; ts: string; qty: number; price: number; ref: number | null; fee: number };
export type AnslagRad = { id: number; kort_id: number; symbol: string; dager: number; p: number; start: string; slutt: string; kurs: number; indeks: number; utfall: boolean | null; ret: number | null; idx: number | null; avgjort: string | null };
export type VurderingType = "fasit" | "rapport" | "melding" | "fall" | "pris";
export type Vurdering = { id: number; nokkel: string; type: VurderingType; symbol: string; kort_id: number | null; dager: number | null; tittel: string; lenke: string | null; opened: string; due: string; svart: string | null; svar: Record<string, string> | null; utfall: Utfall | null };
export type Utfall = { ret: number | null; idx: number | null; slo: boolean | null; rute?: string };
export type TmRad = { id: string; svar: Record<string, unknown>; poeng: number; p: number; utfall: boolean; svart: string };

export const aksjeRad = (r: Row): Aksje => ({ symbol: String(r.symbol), name: String(r.name), sector: r.sector ? String(r.sector) : null, industry: r.industry ? String(r.industry) : null, tier: Number(r.tier), turnover: num(r.turnover), mcap: num(r.mcap), active: !!r.active });
export const kursRad = (r: Row): Kurs => ({ symbol: String(r.symbol), price: Number(r.price), prev: num(r.prev_close), open: num(r.open), high: num(r.high), low: num(r.low), volume: num(r.volume), time: iso(r.market_time) });
export const kortRad = (r: Row): Kort => ({ id: Number(r.id), symbol: String(r.symbol), status: String(r.status) as KortStatus, data: json<KortData>(r.data, {} as KortData), snap: json<Snap | null>(r.snap, null), sensor: json<Sensor | null>(r.sensor, null),
  forste: num(r.forste), siste: num(r.siste), forsok: Number(r.forsok ?? 0), svarMot: r.svar_mot ? String(r.svar_mot) : null, levert: iso(r.levert_at), avgjort: iso(r.avgjort_at), avgjortDag: r.avgjort_dag ? String(r.avgjort_dag) : null, kurs: num(r.kurs), indeks: num(r.indeks), oppdatert: iso(r.updated_at) ?? "" });

/** Navn uten .OL */
export const tick = (s: string) => s.replace(/\.OL$/, "");
export const SYMBOL = /^[A-Z0-9]{1,12}\.OL$/;
