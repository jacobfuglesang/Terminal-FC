import { NextResponse } from "next/server";
import { fdb } from "@/lib/follow";
import { authed, deny } from "@/lib/notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// «Oppdater KI nå»: alle KI-sider og porteføljeoppsummeringen tas på nytt ved neste henting.
// Høyst én gang per 30. minutt, så KI-kvoten ikke brukes opp.
export async function POST() {
  if (!(await authed())) return deny();
  const q = await fdb();
  const r = (await q`SELECT value, updated_at::text AS at FROM settings WHERE key = 'ai_force'`) as Record<string, unknown>[];
  const prev = r[0]?.at ? new Date(String(r[0].at)) : null;
  if (prev && Date.now() - prev.getTime() < 30 * 60 * 1000) {
    return NextResponse.json({ ok: true, at: prev.toISOString(), note: "Allerede bestilt for under 30 minutter siden" });
  }
  const at = new Date().toISOString();
  await q`INSERT INTO settings (key, value, updated_at) VALUES ('ai_force', ${JSON.stringify({ at })}::text::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  return NextResponse.json({ ok: true, at });
}
