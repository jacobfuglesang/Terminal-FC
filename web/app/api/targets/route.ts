import { NextResponse } from "next/server";
import { type ManualTarget, VALID_SYMBOL, fdb } from "@/lib/follow";
import { authed, deny } from "@/lib/notes";
import { bad } from "@/lib/portfolio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Kursmål du har funnet selv (fra en analytiker). Lagres på aksjen i watchlisten.
export async function POST(req: Request) {
  if (!(await authed())) return deny();
  const b = await req.json().catch(() => ({}));
  const symbol = String(b.symbol ?? "").toUpperCase();
  const price = Number(String(b.price ?? "").replace(",", "."));
  if (!VALID_SYMBOL.test(symbol)) return bad("Ugyldig ticker");
  if (!(price > 0)) return bad("Kursmålet må være et tall over 0");
  const t: ManualTarget = {
    price, who: String(b.who ?? "").trim().slice(0, 60) || "Ukjent",
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) ? String(b.date) : new Date().toISOString().slice(0, 10),
    note: String(b.note ?? "").trim().slice(0, 200),
  };
  const q = await fdb();
  const r = (await q`UPDATE followed SET targets = (COALESCE(targets, '[]'::jsonb) || ${JSON.stringify([t])}::text::jsonb) WHERE symbol = ${symbol} RETURNING targets`) as Record<string, unknown>[];
  if (!r.length) return bad("Legg aksjen i watchlisten først");
  return NextResponse.json(r[0].targets);
}

export async function DELETE(req: Request) {
  if (!(await authed())) return deny();
  const u = new URL(req.url);
  const symbol = String(u.searchParams.get("symbol") ?? "").toUpperCase();
  const i = Number(u.searchParams.get("i"));
  if (!VALID_SYMBOL.test(symbol) || !Number.isInteger(i) || i < 0) return bad("Ugyldig");
  const q = await fdb();
  const r = (await q`UPDATE followed SET targets = targets - ${i}::int WHERE symbol = ${symbol} RETURNING targets`) as Record<string, unknown>[];
  return NextResponse.json(r[0]?.targets ?? []);
}
