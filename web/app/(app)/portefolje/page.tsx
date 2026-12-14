import PortfolioAIPanel from "@/components/PortfolioAIPanel";
import PortfolioApp from "@/components/PortfolioApp";
import { FACTORS } from "@/lib/factors";
import { getAllDaily, getQuotes } from "@/lib/db";
import { fxToNok, getFollowed, getPacks, getPortfolioAI } from "@/lib/follow";
import type { Series } from "@/lib/pfmath";
import { listTrades } from "@/lib/portfolio";
import { COMPANIES, REFERENCE } from "@/lib/universe";

export const dynamic = "force-dynamic";

export default async function Portefolje() {
  const [fol, packs, pai] = await Promise.all([getFollowed(), getPacks(), getPortfolioAI()]);
  const [trades, quotes] = await Promise.all([listTrades(), getQuotes()]);
  // Aksjene dine først, så store selskaper fra ulike sektorer til sammenligning. Rederier bare hvis du har handlet dem.
  const traded = new Set(trades.map((t) => t.symbol));
  const mine = new Set(fol.map((f) => f.symbol));
  const companies = [
    ...fol.map((f) => ({ symbol: f.symbol, name: f.name, segment: f.sector ?? "Annet", id: f.symbol, currency: f.currency, kind: "mine" as const })),
    ...REFERENCE.filter((r) => !mine.has(r.symbol)).map((r) => ({ symbol: r.symbol, name: r.name, segment: r.sector, id: r.symbol, currency: r.currency, kind: "ref" as const })),
    ...COMPANIES.filter((c) => traded.has(c.symbol) && !mine.has(c.symbol)).map((c) => ({ symbol: c.symbol, name: c.name, segment: c.segment, id: c.id, currency: "NOK", kind: "ship" as const })),
  ];
  // Shippingfaktorene (frakt, jernmalm) vises bare når pakken er på og du eier eller følger et rederi
  const shipFactors = packs.shipping && companies.some((c) => COMPANIES.some((x) => x.symbol === c.symbol) && c.kind !== "ref");
  const syms = [...companies.map((c) => c.symbol), ...FACTORS.map((f) => f.sym)];
  const daily = await getAllDaily(syms);
  const q = Object.fromEntries(quotes.filter((x) => x.price !== null).map((x) => [x.symbol, { price: Number(x.price), change_pct: x.change_pct }]));
  const prices = Object.fromEntries(quotes.map((x) => [x.symbol, x.price]));
  const fx = Object.fromEntries(companies.map((c) => [c.symbol, fxToNok(quotes.find((x) => x.symbol === c.symbol)?.currency ?? c.currency, prices) ?? 1]));
  const series: Record<string, Series> = {};
  for (const [s, pts] of Object.entries(daily)) series[s] = { d: pts.map((p) => p.t.slice(0, 10)), v: pts.map((p) => p.v) };
  return (
    <>
      <PortfolioAIPanel ai={pai} names={Object.fromEntries(companies.map((c) => [c.symbol, c.name]))} />
      <PortfolioApp initial={trades} quotes={q} series={series} fx={fx} shipping={shipFactors} companies={companies} />
    </>
  );
}
