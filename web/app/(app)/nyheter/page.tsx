import Link from "next/link";
import NewsTabs from "@/components/NewsTabs";
import { getQuotes, getWorldBrief, getWorldNews, type WorldItem } from "@/lib/db";
import { fmt, osloTime, pct, up } from "@/lib/format";

export const dynamic = "force-dynamic";

const CAT_NAME: Record<string, string> = { verden: "Verden", finans: "Finans og makro", norge: "Norge" };
const GRADE_COLOR: Record<string, string> = { A: "var(--up)", B: "#F5C76A", C: "var(--down)" };
const MARKET: { sym: string; name: string; dec: number }[] = [
  { sym: "OSEBX.OL", name: "OSEBX", dec: 0 },
  { sym: "^GSPC", name: "S&P 500", dec: 0 },
  { sym: "BZ=F", name: "Brent", dec: 2 },
  { sym: "GC=F", name: "Gull", dec: 0 },
  { sym: "EURNOK=X", name: "EUR/NOK", dec: 3 },
  { sym: "NOK=X", name: "USD/NOK", dec: 3 },
  { sym: "^TNX", name: "USA 10 år", dec: 2 },
];
const PERIODS: Record<string, { days: number; label: string }> = {
  "24t": { days: 1, label: "24 t" },
  uke: { days: 7, label: "Uke" },
  maned: { days: 30, label: "Måned" },
};

function ago(iso: string) {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "nå";
  if (m < 60) return `${m} min siden`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} t siden`;
  return new Date(iso).toLocaleDateString("nb-NO", { day: "numeric", month: "short", timeZone: "Europe/Oslo" });
}

function Grade({ g }: { g: string }) {
  return <span style={{ color: GRADE_COLOR[g] ?? "var(--dim)" }}>{g}-kilde</span>;
}

function Item({ n, title }: { n: WorldItem; title?: string }) {
  return (
    <article style={{ borderTop: "1px solid var(--line2)", padding: "10px 0" }}>
      <div className="src" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <span>{ago(n.published)}</span>
        <span>{n.source}</span>
        <Grade g={n.grade} />
      </div>
      <a href={n.url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--text)", display: "block", marginTop: 3, fontSize: 14, fontWeight: 600, lineHeight: 1.4 }}>
        {title || n.title}
      </a>
      {title && title !== n.title && <div className="src" style={{ marginTop: 2 }}>{n.title}</div>}
    </article>
  );
}

function dayHeading(iso: string) {
  const s = new Date(iso).toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Oslo" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default async function Nyheter({ searchParams }: { searchParams: Promise<{ vis?: string; periode?: string }> }) {
  const { vis, periode } = await searchParams;
  const cat = vis && CAT_NAME[vis] ? vis : null;
  const per = PERIODS[periode ?? ""] ?? (cat ? PERIODS.uke : PERIODS["24t"]);
  const [items, brief, quotes] = await Promise.all([getWorldNews(per.days, cat ?? undefined), getWorldBrief(), getQuotes()]);
  const titler = brief?.titler ?? {};
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const q = Object.fromEntries(quotes.map((x) => [x.symbol, x]));

  const periodLinks = (
    <span style={{ display: "flex", gap: 4 }}>
      {Object.entries(PERIODS).map(([k, p]) => (
        <Link key={k} href={`/nyheter?${cat ? `vis=${cat}&` : ""}periode=${k}`} className="src"
          style={{ padding: "6px 10px", borderRadius: 6, background: p === per ? "#1c1f25" : "transparent", color: p === per ? "var(--text)" : "var(--dim)" }}>
          {p.label}
        </Link>
      ))}
    </span>
  );

  if (cat) {
    const days: { day: string; list: WorldItem[] }[] = [];
    for (const n of items) {
      const d = n.published ? dayHeading(n.published) : "Ukjent dato";
      if (!days.length || days[days.length - 1].day !== d) days.push({ day: d, list: [] });
      days[days.length - 1].list.push(n);
    }
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
          <NewsTabs active={cat} />
          {periodLinks}
        </div>
        <section className="panel" aria-labelledby="h-kat">
          <div className="ph">
            <h2 id="h-kat">{CAT_NAME[cat]}</h2>
            <span className="src">{items.length} saker · nyeste først · lenkene går til kilden</span>
          </div>
          {!items.length && <div className="empty">Ingen saker ennå. Innsamlingen kjører hver time.</div>}
          {days.map((d) => (
            <div key={d.day} style={{ marginBottom: 10 }}>
              <h3 style={{ margin: "12px 0 2px", fontSize: 12, color: "var(--accent)", fontWeight: 600 }}>{d.day}</h3>
              {d.list.map((n) => <Item key={n.id} n={n} title={titler[n.id]} />)}
            </div>
          ))}
        </section>
      </div>
    );
  }

  const topp = (brief?.topp ?? []).map((t) => ({ ...t, item: byId[t.id] })).filter((t) => t.item);
  const toppIds = new Set(topp.map((t) => t.id));
  const col = (c: string) => items.filter((n) => n.category === c && !toppIds.has(n.id)).slice(0, 8);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
        <NewsTabs active="viktigst" />
        {periodLinks}
      </div>

      <section className="panel" aria-labelledby="h-kort" style={{ borderColor: "#4a3510" }}>
        <div className="ph">
          <h2 id="h-kort">Kort fortalt</h2>
          <span className="src">
            {brief ? `KI · ${osloTime(brief.created_at)} · ${brief.n_items} saker lest · ${brief.model}` : "KI-sammendraget lages når de første sakene er hentet"}
          </span>
        </div>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, maxWidth: 920 }}>{brief?.kort || "Ingen sammendrag ennå."}</p>
        <p className="note">Laget av KI ut fra overskriftene. Kan inneholde feil. Les saken hos kilden før du handler på den.</p>
      </section>

      <section aria-labelledby="h-topp">
        <h2 id="h-topp" style={{ margin: "0 0 10px", fontSize: 12, letterSpacing: ".08em", textTransform: "uppercase" }}>Dagens fem viktigste</h2>
        {!topp.length && <div className="empty">Rangeringen kommer når KI har lest siste døgns saker.</div>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
          {topp.map((t, i) => (
            <article key={t.id} className="panel" style={{ display: "flex", gap: 12 }}>
              <div style={{ fontSize: 26, fontWeight: 700, color: "var(--accent)", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{i + 1}</div>
              <div style={{ minWidth: 0 }}>
                <div className="src" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <span>{CAT_NAME[t.item.category] ?? t.item.category}</span>
                  <span>{t.item.source}</span>
                  <Grade g={t.item.grade} />
                  <span>{ago(t.item.published)}</span>
                </div>
                <a href={t.item.url} target="_blank" rel="noopener noreferrer" style={{ display: "block", color: "var(--text)", margin: "4px 0", fontSize: 15, fontWeight: 600, lineHeight: 1.4 }}>
                  {t.tittel || t.item.title}
                </a>
                <p style={{ margin: 0, color: "var(--muted)", lineHeight: 1.5 }}>{t.hvorfor}</p>
                {!!t.merker?.length && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                    {t.merker.map((m) => <span key={m} className="chip">{m}</span>)}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        {(["verden", "finans", "norge"] as const).map((c) => (
          <section key={c} className="panel" style={{ flex: "1 1 300px" }} aria-labelledby={`h-${c}`}>
            <div className="ph" style={{ marginBottom: 4 }}>
              <h2 id={`h-${c}`}>{CAT_NAME[c]}</h2>
              <Link href={`/nyheter?vis=${c}`} className="src" style={{ color: "var(--accent)" }}>Alle →</Link>
            </div>
            {!col(c).length && <div className="empty">Ingen saker siste døgn.</div>}
            {col(c).map((n) => <Item key={n.id} n={n} title={titler[n.id]} />)}
          </section>
        ))}

        <aside style={{ flex: "1 1 240px", display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <section className="panel" aria-labelledby="h-marked">
            <div className="ph"><h2 id="h-marked">Markedet nå</h2><span className="src">Yahoo, 15 min forsinket</span></div>
            <table className="tbl" style={{ width: "100%" }}>
              <tbody>
                {MARKET.map((m) => {
                  const x = q[m.sym];
                  return (
                    <tr key={m.sym}>
                      <th scope="row" style={{ textAlign: "left", fontWeight: 400, color: "var(--muted)", padding: "7px 0" }}>{m.name}</th>
                      <td style={{ padding: "7px 0" }}>{fmt(x?.price, m.dec)}{m.sym === "^TNX" && x?.price != null ? " %" : ""}</td>
                      <td style={{ padding: "7px 0" }} className={up(x?.change_pct) ? "upc" : "downc"}>{pct(x?.change_pct)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
          <section className="panel" aria-labelledby="h-tema">
            <div className="ph"><h2 id="h-tema">Temaer nå</h2></div>
            {!brief?.temaer.length && <div className="src">Kommer med neste KI-sammendrag.</div>}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {brief?.temaer.map((t) => <span key={t.navn} className="chip" style={{ padding: "3px 8px" }}>{t.navn} · {t.antall}</span>)}
            </div>
          </section>
          <section className="panel" aria-labelledby="h-slik">
            <div className="ph"><h2 id="h-slik">Slik velges sakene</h2></div>
            <p style={{ margin: 0, color: "var(--muted)", lineHeight: 1.55 }}>
              Sakene hentes hver time fra BBC, CNBC, Reuters, E24, DN, sentralbankene og Google Nyheter. KI velger de fem som kan påvirke
              markedet mest. A-kilde er offisiell (sentralbanker, IEA), B er anerkjente medier, C er andre. Se også{" "}
              <Link href="/samfunn">Samfunnssituasjon</Link>.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
