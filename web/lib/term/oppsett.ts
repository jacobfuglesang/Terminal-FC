// Lagrer utseendet og skjermene dine i databasen, så de er like på PC og mobil.
import { fdb, getPacks } from "@/lib/follow";
import { json, type Row } from "@/lib/spill/base";
import { vask } from "./skjermer";
import type { Oppsett } from "./typer";

export type Utseende = "ny" | "gammel";
export async function getUtseende(): Promise<Utseende> {
  try {
    const q = await fdb();
    const [r] = (await q`SELECT value FROM settings WHERE key = 'utseende'`) as Row[];
    return json<{ valg?: string }>(r?.value, {}).valg === "gammel" ? "gammel" : "ny";
  } catch { return "ny"; }
}
export async function lagreUtseende(valg: Utseende) {
  const q = await fdb();
  await q`INSERT INTO settings (key, value, updated_at) VALUES ('utseende', ${JSON.stringify({ valg })}::text::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
}
export async function getOppsett(): Promise<{ oppsett: Oppsett; tid: string | null }> {
  const packs = await getPacks();
  try {
    const q = await fdb();
    const [r] = (await q`SELECT value, updated_at FROM settings WHERE key = 'term-oppsett'`) as Row[];
    return { oppsett: vask(json<unknown>(r?.value, null), !!packs.shipping), tid: r ? new Date(r.updated_at as string).toISOString() : null };
  } catch { return { oppsett: vask(null, !!packs.shipping), tid: null }; }
}
export async function lagreOppsett(inn: unknown): Promise<string> {
  const q = await fdb();
  // Shipping-skjermen vaskes ikke bort selv om pakken er av akkurat nå
  const [r] = (await q`INSERT INTO settings (key, value, updated_at) VALUES ('term-oppsett', ${JSON.stringify(vask(inn, true))}::text::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now() RETURNING updated_at`) as Row[];
  return new Date(r.updated_at as string).toISOString();
}
