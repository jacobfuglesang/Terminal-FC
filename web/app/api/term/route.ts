import { NextResponse } from "next/server";
import { authed, deny } from "@/lib/notes";
import { instrumenter } from "@/lib/term/data";
import { getOppsett, lagreOppsett } from "@/lib/term/oppsett";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Oppsettet ditt, og listen over alt kommandolinjen kan slå opp
export async function GET(req: Request) {
  if (!(await authed())) return deny();
  const bare = new URL(req.url).searchParams.get("bare");
  const [o, inst] = await Promise.all([getOppsett(), bare === "oppsett" ? null : instrumenter().catch(() => [])]);
  return NextResponse.json({ ...o, ...(inst ? { inst } : {}) });
}
export async function POST(req: Request) {
  if (!(await authed())) return deny();
  const tekst = await req.text();
  if (tekst.length > 60_000) return NextResponse.json({ error: "Oppsettet er for stort." }, { status: 413 });
  let b: { oppsett?: unknown } = {};
  try { b = JSON.parse(tekst); } catch { /* svares under */ }
  if (!Array.isArray((b.oppsett as { skjermer?: unknown })?.skjermer)) return NextResponse.json({ error: "Ugyldig oppsett." }, { status: 400 });
  return NextResponse.json({ tid: await lagreOppsett(b.oppsett) });
}
