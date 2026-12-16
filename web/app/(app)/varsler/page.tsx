import Link from "next/link";
import { getAlerts } from "@/lib/db";
import { getFollowed, getPacks, visibleAlert } from "@/lib/follow";
import { COMPANIES } from "@/lib/universe";

export const dynamic = "force-dynamic";

export default async function Varsler() {
  const [all, packs, fol] = await Promise.all([getAlerts(300), getPacks(), getFollowed()]);
  const ship = !!packs.shipping;
  const mine = new Set(fol.map((f) => f.symbol));
  const shipSyms = new Set(COMPANIES.map((c) => c.symbol));
  const alerts = all.filter((a) => visibleAlert(a, ship, mine, shipSyms)).slice(0, 200);
  const nameOf = Object.fromEntries([...COMPANIES.map((c) => [c.symbol, c.name]), ...fol.map((f) => [f.symbol, f.name])]);
  const hrefOf = (sym: string) => (mine.has(sym) || !ship ? `/aksje/${encodeURIComponent(sym)}` : `/selskap/${COMPANIES.find((c) => c.symbol === sym)?.id ?? ""}`);
  return (
    <section className="panel" aria-labelledby="h-varsler">
      <div className="ph"><h2 id="h-varsler">Varsler</h2><span className="src">Siste 120 dager · oransje = viktig</span></div>
      {alerts.length === 0 ? <div className="empty">Ingen varsler ennå. De lages automatisk ved hver henting.</div> : alerts.map((a) => (
        <div key={a.key} style={{ display: "flex", gap: 12, padding: "9px 0", borderTop: "1px solid var(--line2)", alignItems: "baseline", flexWrap: "wrap" }}>
          <span className="m src" style={{ minWidth: 110 }}>{new Date(a.created).toLocaleString("nb-NO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Oslo" })}</span>
          <span className="chip">{a.kind}</span>
          <span style={{ flex: "1 1 320px" }}>
            {a.url ? <Link href={a.url} style={{ color: a.level >= 2 ? "#FFC75A" : "var(--text)" }}>{a.title}</Link> : <span style={{ color: a.level >= 2 ? "#FFC75A" : undefined }}>{a.title}</span>}
            {a.body && <div className="src">{a.body}</div>}
          </span>
          {a.symbol && nameOf[a.symbol] && <Link href={hrefOf(a.symbol)} className="src">{nameOf[a.symbol]} →</Link>}
        </div>
      ))}
      <p className="note">
        Reglene for aksjene du følger og eier: nye rapporter, trading updates, utbytte og innsidehandel; kursendring på minst 6 % på en dag;
        kursen har nådd et kursmål du har lagt inn; kvartalstall om to dager eller mindre; shortandel endret minst 1 prosentpoeng.
        {ship && " Med shipping-pakken på: fraktfutures ±10 % på en uke, containerrater ±8 % på en uke, stormer, Panamakanalen og trafikk i viktige sund."}
        {" "}Varslene beskriver hva som har skjedd, de er ikke råd.
      </p>
    </section>
  );
}
