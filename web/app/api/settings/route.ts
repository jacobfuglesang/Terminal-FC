import { NextResponse } from "next/server";
import { fdb } from "@/lib/follow";
import { authed, deny } from "@/lib/notes";
import { lagreUtseende } from "@/lib/term/oppsett";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PACKS = ["shipping"];

// Slå sektorpakker av og på. Innsamlingen hopper over pakker som er av.
export async function POST(req: Request) {
  if (!(await authed())) return deny();
  const b = await req.json().catch(() => ({}));
  if (b?.utseende === "ny" || b?.utseende === "gammel") {
    await lagreUtseende(b.utseende);
    return NextResponse.json({ utseende: b.utseende });
  }
  const packs = Object.fromEntries(PACKS.filter((k) => typeof b?.packs?.[k] === "boolean").map((k) => [k, b.packs[k] as boolean]));
  const q = await fdb();
  const cur = (await q`SELECT value FROM settings WHERE key = 'sector_packs'`) as Record<string, unknown>[];
  let prev: unknown = cur[0]?.value ?? {};
  if (typeof prev === "string") {
    try { prev = JSON.parse(prev); } catch { prev = {}; }
  }
  const next = { shipping: false, ...(prev && typeof prev === "object" ? (prev as Record<string, boolean>) : {}), ...packs };
  await q`INSERT INTO settings (key, value, updated_at) VALUES ('sector_packs', ${JSON.stringify(next)}::text::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  return NextResponse.json(next);
}
