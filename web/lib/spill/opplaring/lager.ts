// Lagring av fremdriften i opplæringen, og låsen på resten av spillet. Brukes bare på serveren.
import { redirect } from "next/navigation";
import { cache } from "react";
import { authed } from "@/lib/notes";
import { iso, json, type Row, sdb } from "../base";
import { finnOppdrag, forrigeOppdrag, HOVED, PROVE } from "./alle";
import { antallOk, erFerdig, flett, type Fremdrift, rensSvar, stjerner, type Svar } from "./typer";

export type Tilgang = { bestatt: boolean; prove: boolean; alle: Record<string, Fremdrift> };
const rad = (r: Row): Fremdrift => ({ id: String(r.id), svar: json<Record<string, Svar>>(r.svar, {}), steg: Number(r.steg ?? 0), startet: iso(r.startet_at), ferdig: iso(r.ferdig_at), stjerner: Number(r.stjerner ?? 0), oppdatert: iso(r.updated_at) });
const vurder = (alle: Record<string, Fremdrift>): Tilgang => { const bestatt = !!alle[PROVE.id]?.ferdig; return { bestatt, prove: !bestatt && HOVED.every((o) => alle[o.id]?.ferdig), alle }; };

export async function lesTilgang(): Promise<Tilgang> {
  const q = await sdb();
  return vurder(Object.fromEntries(((await q`SELECT * FROM spill_opplaring`) as Row[]).map((r) => [String(r.id), rad(r)])));
}
/** Leses én gang per sidevisning. */
export const tilgang = cache(lesTilgang);

/** Slipper deg inn på en side i spillet. «prove» er sidene du trenger til sluttprøven. Alt annet krever at opplæringen er bestått. */
export async function slippInn(krav: "full" | "prove" = "full"): Promise<Tilgang> {
  if (!(await authed())) redirect("/login?neste=/spill");
  const t = await tilgang();
  if (t.bestatt || (krav === "prove" && t.prove)) return t;
  redirect("/spill/opplaring");
}

export const apent = (t: Tilgang, id: string): boolean => { const o = finnOppdrag(id); if (!o) return false; const f = forrigeOppdrag(o); return !f || !!t.alle[f]?.ferdig; };

/** Lagrer svarene i ett oppdrag. Serveren regner selv ut hva som er riktig, og et godkjent svar blir aldri slettet av en gammel fane. */
export async function lagreOppdrag(id: string, b: { svar: unknown; steg: unknown; nytt?: boolean }): Promise<{ feil: string; status: number } | { fremdrift: Fremdrift; prove: boolean; bestatt: boolean }> {
  const o = finnOppdrag(id);
  if (!o || !o.steg.length) return { feil: "Fant ikke oppdraget.", status: 404 };
  const t = await lesTilgang();
  if (!apent(t, id)) return { feil: "Fullfør oppdraget før dette først.", status: 403 };
  const for_ = t.alle[id], ny = rensSvar(o, b.svar), svar = b.nytt ? ny : flett(for_?.svar ?? {}, ny);
  const steg = Math.max(0, Math.min(o.steg.length, Math.round(Number(b.steg)) || 0)), ferdig = erFerdig(o, svar), st = stjerner(o, svar), q = await sdb();
  const [r] = (await q`INSERT INTO spill_opplaring (id, svar, steg, ferdig_at, stjerner) VALUES (${id}, ${JSON.stringify(svar)}::jsonb, ${steg}, ${ferdig ? new Date().toISOString() : null}::timestamptz, ${st})
    ON CONFLICT (id) DO UPDATE SET svar = EXCLUDED.svar, steg = EXCLUDED.steg, ferdig_at = coalesce(spill_opplaring.ferdig_at, EXCLUDED.ferdig_at), stjerner = greatest(spill_opplaring.stjerner, EXCLUDED.stjerner), updated_at = now() RETURNING *`) as Row[];
  const f = rad(r), n = vurder({ ...t.alle, [id]: f });
  return { fremdrift: f, prove: n.prove, bestatt: n.bestatt };
}
/** Sluttprøven: kortet om en ekte aksje fikk nok poeng. */
export async function bestaProve(kortId: number, poeng: number): Promise<void> {
  const q = await sdb();
  await q`INSERT INTO spill_opplaring (id, svar, steg, ferdig_at, stjerner) VALUES (${PROVE.id}, ${JSON.stringify({ kort: { v: kortId, ok: true, forsok: 1 } })}::jsonb, 1, now(), ${poeng >= 9 ? 3 : poeng >= 7 ? 2 : 1}) ON CONFLICT (id) DO NOTHING`;
}
export { antallOk };
