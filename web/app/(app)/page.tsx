import Link from "next/link";
import Heatmap from "@/components/Heatmap";
import Markdown from "@/components/Markdown";
import NewsList from "@/components/NewsList";
import QuoteTiles from "@/components/QuoteTiles";
import ReadAloud from "@/components/ReadAloud";
import ScreenerTable from "@/components/ScreenerTable";
import TimeChart from "@/components/TimeChart";
import { change } from "@/lib/calc";
import { staleLabel } from "@/lib/dates";
import { getAlerts, getAllFundamentals, getBriefs, getChokepoints, getDaily, getFreight, getIntraday, getNews, getQuotes, getReports, getStatus } from "@/lib/db";
import { fmt, osloTime, pct, up } from "@/lib/format";
import { screenRows } from "@/lib/screen";
import { COMPANIES, MARKET_NAME } from "@/lib/universe";

export const dynamic = "force-dynamic";

function Kpi({ label, value, sub, ch }: { label: string; value: string; sub: string; ch?: number | null }) {
  return (
    <div className="kpi">
      <div className="l">{label}</div>
      <div className="v m">{value}</div>
      <div className={`d m ${ch === undefined || ch === null ? "" : up(ch) ? "upc" : "downc"}`} style={ch === undefined || ch === null ? { color: "#A0A7B2" } : undefined}>{sub}</div>
    </div>
  );
}

const PERIODS = { dag: { label: "I dag", scale: 3 }, uke: { label: "Uke", scale: 6 }, maned: { label: "Måned", scale: 12 } } as const;
type Period = keyof typeof PERIODS;

// Børsverdi i NOK, så selskaper notert i ulike valutaer kan sammenlignes i varmekartet
const CUR_NOK = (cur: string | undefined, usd: number | null, eur: number | null) =>
  !cur || cur === "NOK" ? 1 : cur === "USD" ? usd : cur === "EUR" ? eur : cur === "DKK" && eur ? eur / 7.46 : cur === "SEK" && eur ? eur / 11.2 : null;

export default async function Oversikt({ searchParams }: { searchParams: Promise<{ kart?: string }> }) {
  const valgt = (await searchParams).kart;
  const kart: Period = valgt && valgt in PERIODS ? (valgt as Period) : "dag";
  const [quotes, rows, freight, chokes, bwet, bdry, bwetI, bdryI, alerts, briefs, news, status, reports, funds] = await Promise.all([
    getQuotes(), screenRows(), getFreight(["BDI", "SCFI", "WCI"]), getChokepoints(60), getDaily("BWET", 400), getDaily("BDRY", 400),
    getIntraday("BWET"), getIntraday("BDRY"), getAlerts(8), getBriefs(1), getNews(6), getStatus(), getReports({ limit: 5 }), getAllFundamentals(),
  ]);
  const q = Object.fromEntries(quotes.map((x) => [x.symbol, x]));
  const pts = (d: { day: string; close: number }[]) => d.map((x) => ({ t: `${x.day}T16:00:00Z`, v: x.close }));
  const fpts = (s: string) => (freight[s] ?? []).map((x) => ({ t: `${x.day}T12:00:00Z`, v: x.value }));
  const last = (s: string) => freight[s]?.[freight[s].length - 1];
  const hz = chokes.filter((c) => c.portid === "chokepoint6");
  const hz7 = hz.slice(-7), hzPrev = hz.slice(-28, -7);
  const avg = (a: typeof hz) => (a.length ? a.reduce((s, x) => s + x.total, 0) / a.length : null);
  const hzA = avg(hz7), hzB = avg(hzPrev);
  const brief = briefs[0];

  const tile = (sym: string, label?: string, decimals = 2, suffix = "") => ({ label: label ?? MARKET_NAME[sym] ?? sym, price: q[sym]?.price ?? null, change: q[sym]?.change_pct ?? null, decimals, suffix });
  const tiles = [
    tile("OSEBX.OL", "OSEBX", 0), tile("^GSPC", "S&P 500", 0), tile("BZ=F", "Brent", 2, " $"), tile("GC=F", "Gull", 0, " $"),
    tile("EURNOK=X", "EUR/NOK", 3), tile("NOK=X", "USD/NOK", 3), tile("^TNX", "USA 10 år", 2, " %"), tile("TTF=F", "Gass TTF", 2, " €"),
  ];

  const usd = q["NOK=X"]?.price ?? null, eur = q["EURNOK=X"]?.price ?? null;
  const heat = rows.map((r) => {
    const c = COMPANIES.find((x) => x.id === r.id)!;
    const info = funds[c.symbol]?.info;
    const rate = CUR_NOK(info?.currency, usd, eur);
    const cap = info?.marketCap && rate ? info.marketCap * rate : null;
    return { id: r.id, ticker: r.ticker, name: r.name, size: cap ?? 0, change: kart === "dag" ? r.d1 : kart === "uke" ? r.w1 : r.m1 };
  });
  // Mangler børsverdi: gi feltet minste størrelse i stedet for å skjule selskapet
  const caps = heat.map((h) => h.size).filter((v) => v > 0);
  const minCap = caps.length ? Math.min(...caps) * 0.6 : 1;
  for (const h of heat) if (!h.size) h.size = minCap;

  return (
    <>
      <div className="kpis">
        <Kpi label="Tankfrakt (BWET)" value={fmt(q.BWET?.price, 2)} sub={`${pct(change(pts(bwet), 7))} på en uke`} ch={change(pts(bwet), 7)} />
        <Kpi label="Tørrbulkfrakt (BDRY)" value={fmt(q.BDRY?.price, 2)} sub={`${pct(change(pts(bdry), 7))} på en uke`} ch={change(pts(bdry), 7)} />
        <Kpi label={`Baltic Dry ${last("BDI") ? new Date(last("BDI")!.day).toLocaleDateString("nb-NO", { day: "numeric", month: "short" }) : ""}`} value={fmt(last("BDI")?.value, 0)} sub={`${pct(change(fpts("BDI"), 7))} på en uke`} ch={change(fpts("BDI"), 7)} />
        <Kpi label="Containerrater (SCFI)" value={fmt(last("SCFI")?.value, 0)} sub={`${pct(change(fpts("SCFI"), 6))} siste uke`} ch={change(fpts("SCFI"), 6)} />
        <Kpi label="Brent" value={`${fmt(q["BZ=F"]?.price, 2)} $`} sub={pct(q["BZ=F"]?.change_pct)} ch={q["BZ=F"]?.change_pct} />
        <Kpi label="Hormuz, skip per dag" value={hzA === null ? "–" : fmt(hzA, 0)} sub={(hzA !== null && hzB ? `${pct((hzA / hzB - 1) * 100)} mot 3 uker før` : "Snitt siste 7 dager") + (staleLabel(hz[hz.length - 1]?.day, 5) ? ` · ${staleLabel(hz[hz.length - 1]?.day, 5)}` : "")} ch={hzA !== null && hzB ? (hzA / hzB - 1) * 100 : null} />
      </div>

      <div className="row">
        <section className="panel" style={{ flex: "1 1 420px" }} aria-labelledby="h-tiles">
          <div className="ph"><h2 id="h-tiles">Kursfliser</h2><span className="src">Blå = opp i dag · rød = ned</span></div>
          <QuoteTiles tiles={tiles} />
        </section>
        <section className="panel" style={{ flex: "1 1 420px" }} aria-labelledby="h-heat">
          <div className="ph">
            <h2 id="h-heat">Varmekart · rederiene</h2>
            <nav className="pills" aria-label="Periode for varmekartet">
              {(Object.keys(PERIODS) as Period[]).map((k) => (
                <Link key={k} href={k === "dag" ? "/" : `/?kart=${k}`} className={k === kart ? "on" : ""} aria-current={k === kart ? "true" : undefined}>{PERIODS[k].label}</Link>
              ))}
            </nav>
          </div>
          <Heatmap items={heat} scale={PERIODS[kart].scale} height={260} label={`Varmekart over rederiene, endring ${PERIODS[kart].label.toLowerCase()}`} />
          <div className="legend" aria-hidden="true">
            <span>−{PERIODS[kart].scale} %</span>
            {["#A3242A", "#7A2226", "#4A1F22", "#25282D", "#1A3F31", "#145C3E", "#0F7A4F"].map((c) => <i key={c} style={{ background: c }} />)}
            <span>+{PERIODS[kart].scale} %</span>
            <span style={{ marginLeft: "auto" }}>Størrelse = børsverdi · trykk for selskapsside</span>
          </div>
        </section>
      </div>

      <div className="row">
        <section className="panel" style={{ flex: "999 1 520px" }} aria-labelledby="h-brief">
          <div className="ph">
            <h2 id="h-brief">Morgenrapport</h2>
            <Link href="/morgenrapport" className="src" style={{ color: "#E8EEF5" }}>Hele rapporten og arkiv →</Link>
          </div>
          {brief ? (
            <>
              <div style={{ marginBottom: 8 }}><ReadAloud text={brief.text} /></div>
              <Markdown text={brief.text} limitSections={2} />
              <p className="note">Skrevet av KI {new Date(brief.created).toLocaleString("nb-NO", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Oslo" })} ut fra dataene i terminalen. Ikke investeringsråd.</p>
            </>
          ) : (
            <div className="empty">Første rapport skrives ved neste morgenkjøring (krever Groq-nøkkel i GitHub).</div>
          )}
        </section>
        <section className="panel" style={{ flex: "1 1 320px" }} aria-labelledby="h-alerts">
          <div className="ph">
            <h2 id="h-alerts">Siste varsler</h2>
            <Link href="/varsler" className="src" style={{ color: "#E8EEF5" }}>Alle →</Link>
          </div>
          {alerts.length === 0 ? <div className="empty">Ingen varsler ennå.</div> : alerts.map((a) => (
            <div key={a.key} style={{ padding: "8px 0", borderTop: "1px solid var(--line2)" }}>
              <div className="src">{a.kind} · {osloTime(a.created)}</div>
              {a.url ? <Link href={a.url} style={{ color: a.level >= 2 ? "#FFC75A" : "var(--text)" }}>{a.title}</Link> : <span style={{ color: a.level >= 2 ? "#FFC75A" : undefined }}>{a.title}</span>}
            </div>
          ))}
        </section>
      </div>

      {reports.length > 0 && (
        <section className="panel" aria-labelledby="h-kvartal">
          <div className="ph">
            <h2 id="h-kvartal">Siste kvartalsrapporter, lest av KI</h2>
            <Link href="/rapporter" className="src" style={{ color: "#E8EEF5" }}>Alle med booking, dagrater og dødpunkt →</Link>
          </div>
          {reports.map((r) => {
            const c = COMPANIES.find((x) => x.symbol === r.symbol);
            const bk = (r.data?.bookings ?? []).find((b) => b.rate);
            return (
              <div key={r.key} style={{ padding: "8px 0", borderTop: "1px solid var(--line2)" }}>
                <div className="src">{c?.name ?? r.symbol} · {r.period} · {osloTime(r.published)}</div>
                <Link href={c ? `/rapporter?selskap=${c.id}` : "/rapporter"}>{r.data?.headline ?? r.title}</Link>
                {bk && <div className="src">Booket {bk.segment}: {bk.share_pct ?? "?"} % til {Number(bk.rate).toLocaleString("nb-NO")} {bk.unit ?? ""} ({bk.period})</div>}
              </div>
            );
          })}
        </section>
      )}

      <section className="panel" aria-labelledby="h-rederier">
        <div className="ph">
          <h2 id="h-rederier">Rederiene i dag</h2>
          <Link href="/selskaper" className="src" style={{ color: "#E8EEF5" }}>Full tabell med utbytte, P/E og short →</Link>
        </div>
        <ScreenerTable rows={rows} compact />
      </section>

      <div className="row">
        <section className="panel" style={{ flex: "1 1 420px" }} aria-labelledby="h-bwet">
          <div className="ph"><h2 id="h-bwet">Tankfrakt: BWET</h2><span className="src">Fond som eier VLCC-fraktfutures (Midtøsten–Kina) · USD</span></div>
          <TimeChart daily={pts(bwet)} intraday={bwetI} decimals={2} initial="6M" />
        </section>
        <section className="panel" style={{ flex: "1 1 420px" }} aria-labelledby="h-bdry">
          <div className="ph"><h2 id="h-bdry">Tørrbulkfrakt: BDRY</h2><span className="src">Fond som eier Capesize/Panamax/Supramax-futures · USD</span></div>
          <TimeChart daily={pts(bdry)} intraday={bdryI} decimals={2} initial="6M" color="#5BA8FF" />
        </section>
      </div>

      <div className="row">
        <section className="panel" style={{ flex: "999 1 520px" }} aria-labelledby="h-snews">
          <div className="ph">
            <h2 id="h-snews">Siste nyheter</h2>
            <Link href="/nyheter" className="src" style={{ color: "#E8EEF5" }}>Alle nyheter →</Link>
          </div>
          <NewsList items={news} filters={false} />
        </section>
        <section className="panel" style={{ flex: "1 1 300px" }} aria-labelledby="h-kilder">
          <div className="ph">
            <h2 id="h-kilder">Datakilder</h2>
            <Link href="/datakilder" className="src" style={{ color: "#E8EEF5" }}>Datakilder →</Link>
          </div>
          {status.length === 0 ? <div className="empty">Ingen hentinger registrert ennå.</div> : status.map((s) => (
            <div key={s.source} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "7px 0", borderBottom: "1px solid #1C1F25", fontSize: 12 }}>
              <span>{s.source}</span>
              <span className={s.ok ? "upc" : "downc"}>{s.ok ? `OK ${osloTime(s.last_run)}` : "Venter / feil"}</span>
            </div>
          ))}
          <p className="note">Analyseverktøy, ikke investeringsråd.</p>
        </section>
      </div>
    </>
  );
}
