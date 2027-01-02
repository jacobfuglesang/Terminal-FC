import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AutoLock from "@/components/AutoLock";
import Sidebar from "@/components/Sidebar";
import Lager from "@/components/term/Lager";
import Ramme from "@/components/term/Ramme";
import TopBar, { type TickerItem } from "@/components/TopBar";
import { getQuotes } from "@/lib/db";
import { getFollowed, getPacks } from "@/lib/follow";
import { getOppsett, getUtseende } from "@/lib/term/oppsett";
import { fmt, pct, up } from "@/lib/format";
import { COMPANIES } from "@/lib/menu";
import { MARKET_NAME } from "@/lib/universe";
import { COOKIE, idleMinutes, verifySession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!(await verifySession(token))) redirect("/login");

  const [quotes, fol, packs] = await Promise.all([getQuotes(), getFollowed(), getPacks()]);
  const utseende = await getUtseende();
  const bySym = Object.fromEntries(quotes.map((q) => [q.symbol, q]));

  // Markedet først, så aksjene dine (eide først), så rederiene hvis shipping-pakken er på
  const ticker: TickerItem[] = [];
  for (const [sym, label, dec] of [["OSEBX.OL", "OSEBX", 0], ["^GSPC", "S&P 500", 0], ["BZ=F", "Brent", 2], ["GC=F", "Gull", 0], ["NOK=X", "USD/NOK", 3], ["EURNOK=X", "EUR/NOK", 3]] as const) {
    const q = bySym[sym];
    if (q) ticker.push({ label: label || MARKET_NAME[sym], price: fmt(q.price, dec), change: pct(q.change_pct), up: up(q.change_pct) });
  }
  for (const f of fol) {
    const q = bySym[f.symbol];
    if (q) ticker.push({ label: f.symbol.replace(/\.OL$/, ""), price: fmt(q.price), change: pct(q.change_pct), up: up(q.change_pct) });
  }
  if (packs.shipping) {
    for (const c of COMPANIES) {
      const q = bySym[c.symbol];
      if (q && !fol.some((f) => f.symbol === c.symbol)) ticker.push({ label: c.ticker, price: fmt(q.price), change: pct(q.change_pct), up: up(q.change_pct) });
    }
  }

  const changes = Object.fromEntries([...COMPANIES.map((c) => c.symbol), ...fol.map((f) => f.symbol)].map((s) => [s, bySym[s]?.change_pct ?? null]));
  const mine = fol.map((f) => ({ symbol: f.symbol, name: f.name, owned: f.owned }));

  if (utseende === "ny") {
    const { oppsett, tid } = await getOppsett();
    return (
      <>
        <AutoLock idleMinutes={idleMinutes()} />
        <Lager start={oppsett} tid={tid} shipping={!!packs.shipping}>
          <Ramme ticker={ticker} mine={mine} changes={changes} packs={packs}>{children}</Ramme>
        </Lager>
      </>
    );
  }

  return (
    <div className="shell">
      <AutoLock idleMinutes={idleMinutes()} />
      <Sidebar changes={changes} mine={mine} packs={packs} />
      <div className="content">
        <TopBar ticker={ticker} />
        <main>{children}</main>
      </div>
    </div>
  );
}
