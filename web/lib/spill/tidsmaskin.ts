// Tidsmaskinen: historiske situasjoner med tallene slik de ble publisert. Navn, dato og fasit sendes først etter svaret.
import fs from "node:fs";
import path from "node:path";
import { json, type Row, sdb, type TmRad } from "./base";

type Regn = { sporsmal: string; dele?: number; gange?: number; konstant?: number; omvendt?: number; fx?: boolean; desimaler?: number; enhet?: string; forklaring: string };
export type Situasjon = {
  id: string; versjon: number; dato: string; regnskapsvaluta: string; alias: string; bransje: string; navn: string; kap: string[]; situasjon: string; perioder: string[]; tall: [string, ...(number | null)[]][]; fakta: string[];
  indeksert?: boolean; skjult?: boolean; regn: Regn; grunn: { sporsmal: string; valg: string[]; hvorfor: string }; signaler: string[]; fasit: string; laerdom: string; kilder: [string, string][];
};
type Data = { symbol: string; valuta: string; kurs: number; fx: number; for: [string, number][]; etter: [string, number][]; indeks: [string, number][]; indeksnavn?: string; resultat: Record<string, number | null> };
export type TmSvar = { regn: number | null; grunn: string; p: number; valg: "kjøpe" | "stå over"; tekst: string };
export type TmApen = Pick<Situasjon, "id" | "alias" | "bransje" | "situasjon" | "perioder" | "tall" | "fakta" | "kap"> & { valuta: string; kurs: number; indeksert: boolean; fx: number | null; for: number[]; regn: { sporsmal: string }; grunn: { sporsmal: string; valg: string[] } };
export type TmFasit = Pick<Situasjon, "navn" | "dato" | "signaler" | "fasit" | "laerdom" | "kilder"> & {
  regn: { riktig: number; desimaler: number; ok: boolean; poeng: number; forklaring: string }; grunn: { riktig: string; ok: boolean; hvorfor: string }; pPoeng: number; poeng: number; slo: boolean; svar: TmSvar; etter: [string, number][]; indeks: [string, number][]; resultat: Data["resultat"]; indeksnavn: string; valuta: string; kurs: number;
};

let mem: Situasjon[] | null = null;
export function situasjoner(): Situasjon[] {
  if (!mem) mem = (JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "tidsmaskin.json"), "utf8")) as { situasjoner: Situasjon[] }).situasjoner;
  return mem;
}

async function data(): Promise<Record<string, Data>> {
  const q = await sdb();
  const r = (await q`SELECT id, data FROM spill_tmdata`) as Row[];
  return Object.fromEntries(r.map((x) => [String(x.id), json<Data>(x.data, {} as Data)]));
}

/** Situasjonene som har kursdata. Uten kurser finnes det ingen fasit, så de vises ikke. Olje og shipping er skjult, unntatt når du alt har svart. */
export async function liste(svart: Set<string> = new Set()): Promise<{ id: string; alias: string; bransje: string; kap: string[] }[]> {
  const d = await data();
  return situasjoner().filter((s) => (!s.skjult || svart.has(s.id)) && d[s.id]?.resultat?.indeks12 !== undefined && d[s.id].resultat.indeks12 !== null).map((s) => ({ id: s.id, alias: s.alias, bransje: s.bransje, kap: s.kap }));
}

function stokk(id: string, v: string[]): string[] {
  let s = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const o = [...v], rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}

/** Det du får se før du svarer. */
export async function apen(id: string): Promise<TmApen | null> {
  const s = situasjoner().find((x) => x.id === id), d = (await data())[id];
  if (!s || !d) return null;
  return { id, alias: s.alias, bransje: s.bransje, situasjon: s.situasjon, perioder: s.perioder, tall: s.tall, fakta: s.fakta, kap: s.kap, valuta: d.valuta, kurs: d.kurs, indeksert: !!s.indeksert, fx: s.regn.fx && d.valuta === "NOK" && s.regnskapsvaluta !== "NOK" ? d.fx : null,
    for: d.for.map((x) => x[1]), regn: { sporsmal: s.regn.sporsmal }, grunn: { sporsmal: s.grunn.sporsmal, valg: stokk(id, s.grunn.valg) } };
}

export function regnSvar(r: Regn, d: Pick<Data, "kurs" | "fx" | "valuta">, regnskapsvaluta: string): number {
  if (r.konstant !== undefined) return r.konstant;
  const k = r.fx && d.valuta === "NOK" && regnskapsvaluta !== "NOK" ? d.kurs / d.fx : d.kurs;
  return r.omvendt !== undefined ? r.omvendt / k : (k * (r.gange ?? 1)) / (r.dele ?? 1);
}

function rett(s: Situasjon, d: Data, svar: TmSvar): TmFasit {
  const riktig = regnSvar(s.regn, d, s.regnskapsvaluta);
  const avvik = svar.regn === null ? Infinity : Math.abs(svar.regn - riktig) / Math.abs(riktig);
  // Avrunding skal ikke straffes: svar innen 5 %, eller riktig avrundet, er rett
  const des = s.regn.desimaler ?? 1, ok = avvik <= 0.05 || (svar.regn !== null && Math.abs(svar.regn - riktig) <= 0.5 * 10 ** -des + 1e-9);
  const rp = ok ? 3 : avvik <= 0.15 ? 1.5 : 0;
  const gOk = svar.grunn === s.grunn.valg[0];
  const slo = (d.resultat.aksje12 ?? 0) > (d.resultat.indeks12 ?? 0);
  const b = (svar.p / 100 - (slo ? 1 : 0)) ** 2, pp = Math.round(Math.max(0, 4 * (1 - b / 0.5)) * 10) / 10;
  return { navn: s.navn, dato: s.dato, signaler: s.signaler, fasit: s.fasit, laerdom: s.laerdom, kilder: s.kilder, regn: { riktig, desimaler: des, ok, poeng: rp, forklaring: s.regn.forklaring }, grunn: { riktig: s.grunn.valg[0], ok: gOk, hvorfor: s.grunn.hvorfor },
    pPoeng: pp, poeng: Math.round((rp + (gOk ? 3 : 0) + pp) * 10) / 10, slo, svar, etter: d.etter, indeks: d.indeks, resultat: d.resultat, indeksnavn: d.indeksnavn ?? "OSEBX", valuta: d.valuta, kurs: d.kurs };
}

/** Fasiten, men bare hvis du har svart. */
export async function fasit(id: string, svart: TmRad[]): Promise<TmFasit | null> {
  const s = situasjoner().find((x) => x.id === id), d = (await data())[id], r = svart.find((x) => x.id === id);
  return s && d && r ? rett(s, d, r.svar as unknown as TmSvar) : null;
}

export async function svar(id: string, inn: TmSvar, now: Date): Promise<TmFasit | null> {
  const s = situasjoner().find((x) => x.id === id), d = (await data())[id];
  if (!s || !d) return null;
  const f = rett(s, d, inn), q = await sdb();
  // Bare det første svaret teller, ellers kunne du sett fasiten og svart på nytt
  await q`INSERT INTO spill_tm (id, svar, poeng, p, utfall, svart_at) VALUES (${id}, ${JSON.stringify(inn)}::jsonb, ${f.poeng}, ${inn.p}, ${f.slo}, ${now.toISOString()}) ON CONFLICT (id) DO NOTHING`;
  const [r] = (await q`SELECT svar FROM spill_tm WHERE id = ${id}`) as Row[];
  return rett(s, d, json<TmSvar>(r.svar, inn));
}
