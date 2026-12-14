import { NextResponse } from "next/server";
import { VALID_SYMBOL, fdb, guessCurrency } from "@/lib/follow";
import { authed, deny } from "@/lib/notes";
import { bad } from "@/lib/portfolio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX = 60; // tak, så KI-kvoten holder

export async function POST(req: Request) {
  if (!(await authed())) return deny();
  const b = await req.json().catch(() => ({}));
  const symbol = String(b.symbol ?? "").trim().toUpperCase();
  if (!VALID_SYMBOL.test(symbol)) return bad("Ugyldig ticker. Bruk Yahoo-formatet, f.eks. EQNR.OL eller AAPL.");
  const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 120) : symbol;
  const exchange = typeof b.exchange === "string" ? b.exchange.slice(0, 40) : null;
  const q = await fdb();
  const n = Number(((await q`SELECT count(*)::int AS n FROM followed`) as Record<string, unknown>[])[0]?.n ?? 0);
  if (n >= MAX) return bad(`Watchlisten er full (${MAX} aksjer). Fjern noen først.`);
  await q`INSERT INTO followed (symbol, name, exchange, currency) VALUES (${symbol}, ${name}, ${exchange}, ${guessCurrency(symbol)}) ON CONFLICT (symbol) DO NOTHING`;
  return NextResponse.json({ ok: true, symbol });
}

export async function DELETE(req: Request) {
  if (!(await authed())) return deny();
  const symbol = String(new URL(req.url).searchParams.get("symbol") ?? "").toUpperCase();
  if (!VALID_SYMBOL.test(symbol)) return bad("Ugyldig ticker");
  const q = await fdb();
  try {
    const h = (await q`SELECT coalesce(sum(CASE WHEN side='kjøp' THEN qty ELSE -qty END), 0)::float AS q FROM pf_trades WHERE symbol = ${symbol}`) as Record<string, unknown>[];
    if (Number(h[0]?.q ?? 0) > 1e-9) return bad("Du eier denne aksjen. Den blir på listen så lenge du eier den.");
  } catch {
    // ingen portefølje ennå
  }
  await q`DELETE FROM followed WHERE symbol = ${symbol}`;
  return NextResponse.json({ ok: true });
}
