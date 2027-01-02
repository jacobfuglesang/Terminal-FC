import { NextResponse } from "next/server";
import { authed, deny } from "@/lib/notes";
import { PANELER } from "@/lib/term/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const SYMBOL = /^[A-Z0-9^][A-Z0-9.\-^=]{0,19}$/;

export async function GET(req: Request, { params }: { params: Promise<{ panel: string }> }) {
  if (!(await authed())) return deny();
  const k = decodeURIComponent((await params).panel).toUpperCase(), p = new URL(req.url).searchParams;
  if (!Object.hasOwn(PANELER, k)) return NextResponse.json({ error: "Kjenner ikke panelet." }, { status: 404 });
  const s = p.get("s")?.toUpperCase();
  if (s && !SYMBOL.test(s)) return NextResponse.json({ error: "Ugyldig ticker." }, { status: 400 });
  try {
    return NextResponse.json(await PANELER[k]({ s: s || undefined, a: p.get("a")?.slice(0, 300) || undefined, fane: p.get("f")?.slice(0, 30) || undefined }));
  } catch (e) {
    console.error(`panel ${k}:`, e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Fikk ikke hentet tallene." }, { status: 500 });
  }
}
