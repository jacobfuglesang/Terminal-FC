import Link from "next/link";
import AIRefreshButton from "@/components/AIRefreshButton";
import type { PortfolioAI } from "@/lib/follow";
import { nextUpdate } from "@/lib/follow";
import { osloTime } from "@/lib/format";

const fmtPct = (v: number) => `${v.toLocaleString("nb-NO", { maximumFractionDigits: 1 })} %`;

function Bars({ title, items }: { title: string; items: [string, number][] }) {
  return (
    <div>
      <div className="src" style={{ marginBottom: 4 }}>{title}</div>
      {items.map(([k, v], i) => (
        <div key={k} style={{ display: "grid", gridTemplateColumns: "minmax(80px, 130px) 1fr 52px", gap: 8, alignItems: "center", fontSize: 12, padding: "3px 0" }}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{k}</span>
          <div style={{ height: 8, background: "rgba(255,255,255,.05)", borderRadius: 4 }}><div style={{ width: `${Math.min(100, v)}%`, height: 8, borderRadius: 4, background: i === 0 && v >= 40 ? "var(--warn)" : "var(--accent)" }} /></div>
          <span className="m" style={{ textAlign: "right" }}>{fmtPct(v)}</span>
        </div>
      ))}
    </div>
  );
}

// Porteføljeoppsummering fra KI: hva som har skjedd, risiko (klumper) og felles drivere
export default function PortfolioAIPanel({ ai, names }: { ai: PortfolioAI | null; names: Record<string, string> }) {
  if (!ai) return <section className="panel"><div className="ph"><h2>Porteføljen i dag</h2></div><div className="empty">KI-oppsummeringen skrives når du har registrert minst én aksje du eier, ved neste kjøring.</div></section>;
  const d = ai.data;
  const top = d.fordeling.aksje.slice(0, 8).map((a) => [a.symbol, a.pct] as [string, number]);
  return (
    <>
      <section className="panel" aria-labelledby="h-pfai">
        <div className="ph"><h2 id="h-pfai">Porteføljen i dag</h2><span className="src">KI ({ai.model}) {osloTime(ai.created_at)} · neste {nextUpdate("eier")} · ikke investeringsråd</span></div>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6 }}>{d.idag}</p>
        {d.siden_sist && <p className="note" style={{ fontSize: 12 }}><b style={{ color: "var(--text)" }}>Nytt siden sist:</b> {d.siden_sist}</p>}
        <div style={{ marginTop: 10 }}><AIRefreshButton /></div>
      </section>
      <div className="row">
        <section className="panel" style={{ flex: "1 1 380px" }} aria-labelledby="h-pfrisk">
          <div className="ph"><h2 id="h-pfrisk">Risiko i porteføljen</h2><span className="src">Andel av markedsverdien</span></div>
          <div style={{ display: "grid", gap: 12 }}>
            <Bars title="Aksjer" items={top} />
            <Bars title="Sektor" items={Object.entries(d.fordeling.sektor)} />
            <Bars title="Valuta" items={Object.entries(d.fordeling.valuta)} />
          </div>
          {d.risiko && <p style={{ marginBottom: 0, lineHeight: 1.55, color: "var(--warn)" }}>{d.risiko}</p>}
        </section>
        <section className="panel" style={{ flex: "1 1 380px" }} aria-labelledby="h-pfdrv">
          <div className="ph"><h2 id="h-pfdrv">Felles drivere</h2><span className="src">Ting som påvirker flere av aksjene dine</span></div>
          {d.felles_drivere.length === 0 ? <div className="empty">Ingen felles drivere funnet.</div> : d.felles_drivere.map((x, i) => (
            <div key={i} className="srcrow" style={i === 0 ? { borderTop: 0, paddingTop: 0 } : undefined}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b>{x.driver}</b><span className={`chip2 ${x.styrke === "høy" ? "hi" : x.styrke === "middels" ? "w" : ""}`}>{x.styrke}</span></div>
                <div className="src" style={{ marginTop: 3, fontSize: 13, lineHeight: 1.5 }}>{x.tekst}</div>
                <div className="chips">{x.aksjer.map((s) => <Link key={s} href={`/aksje/${encodeURIComponent(s)}`} className="chip2">{names[s] ?? s}</Link>)}<span className={`chip2 dir-${x.retning}`}>{x.retning === "opp" ? "▲ opp nå" : x.retning === "ned" ? "▼ ned nå" : "● uklart"}</span></div>
              </div>
            </div>
          ))}
          {d.folg_med.length > 0 && <><div className="src" style={{ marginTop: 10, color: "var(--text)" }}>Følg med på</div><ul className="plain">{d.folg_med.map((x) => <li key={x}>{x}</li>)}</ul></>}
        </section>
      </div>
    </>
  );
}
