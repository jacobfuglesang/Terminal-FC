import { NextResponse } from "next/server";
import { authed, deny } from "@/lib/notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Søk etter aksjer i Yahoo Finance (navn eller ticker). Bare aksjer og fond, ingen valuta eller futures.
export async function GET(req: Request) {
  if (!(await authed())) return deny();
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return NextResponse.json([]);
  try {
    const r = await fetch(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0&listsCount=0`, {
      headers: { "User-Agent": "Mozilla/5.0 (Terminal FC; privat terminal)" }, cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return NextResponse.json({ error: "Søket svarte ikke. Skriv tickeren selv, f.eks. EQNR.OL." }, { status: 502 });
    const j = await r.json();
    const out = ((j.quotes ?? []) as Record<string, unknown>[])
      .filter((x) => ["EQUITY", "ETF"].includes(String(x.quoteType)) && x.symbol)
      .map((x) => ({ symbol: String(x.symbol).toUpperCase(), name: String(x.longname ?? x.shortname ?? x.symbol), exchange: String(x.exchDisp ?? x.exchange ?? ""), type: String(x.quoteType) }));
    return NextResponse.json(out);
  } catch {
    return NextResponse.json({ error: "Søket svarte ikke. Skriv tickeren selv, f.eks. EQNR.OL." }, { status: 502 });
  }
}
