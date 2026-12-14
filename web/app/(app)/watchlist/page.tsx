import WatchlistApp, { type WRow } from "@/components/WatchlistApp";
import { change } from "@/lib/calc";
import { getAllDaily, getAllFundamentals, getQuotes } from "@/lib/db";
import { getAllCompanyAI, getFollowed } from "@/lib/follow";

export const dynamic = "force-dynamic";

export default async function Watchlist() {
  const fol = await getFollowed();
  const [quotes, funds, ai, daily] = await Promise.all([getQuotes(), getAllFundamentals(), getAllCompanyAI(), getAllDaily(fol.map((f) => f.symbol))]);
  const q = Object.fromEntries(quotes.map((x) => [x.symbol, x]));
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Oslo" });
  const rows: WRow[] = fol.map((f) => {
    const fu = funds[f.symbol];
    const evs = [
      fu?.next_report?.date && fu.next_report.date >= today ? { d: fu.next_report.date, k: "Rapport" } : null,
      fu?.ex_dividend && fu.ex_dividend >= today ? { d: fu.ex_dividend, k: "Eks-utbytte" } : null,
    ].filter(Boolean).sort((a, b) => a!.d.localeCompare(b!.d)) as { d: string; k: string }[];
    return {
      symbol: f.symbol, name: f.name, owned: f.owned, sector: f.sector, currency: q[f.symbol]?.currency ?? f.currency,
      price: q[f.symbol]?.price ?? null, d1: q[f.symbol]?.change_pct ?? null, m1: change(daily[f.symbol] ?? [], 30),
      next: evs[0]?.d ?? null, nextKind: evs[0]?.k ?? null, target: fu?.targets?.mean ?? null,
      aiAt: ai[f.symbol]?.created_at ?? null, aiTier: ai[f.symbol]?.tier ?? null, kort: ai[f.symbol]?.data?.kort ?? null,
    };
  });
  return <WatchlistApp rows={rows} />;
}
