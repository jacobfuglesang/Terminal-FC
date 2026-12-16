import Link from "next/link";
import FollowButton from "@/components/FollowButton";
import TargetsBox from "@/components/TargetsBox";
import TimeChart from "@/components/TimeChart";
import { change } from "@/lib/calc";
import { getAllDaily, getAnnouncements, getFundamentals, getIntraday, getQuotes, getShorts } from "@/lib/db";
import { type Dir, VALID_SYMBOL, getCompanyAI, getCompanyNews, getFollowed, getPacks, nextUpdate, tierText } from "@/lib/follow";
import { compact, fmt, money, osloTime } from "@/lib/format";
import { positions } from "@/lib/pfmath";
import { listTrades } from "@/lib/portfolio";
import { COMPANIES } from "@/lib/universe";

export const dynamic = "force-dynamic";

const DIR_TEXT: Record<Dir, string> = { opp: "Kan løfte kursen", ned: "Kan presse kursen", uklart: "Uklar retning" };
const pc = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v), 1)} %`);
const col = (v: number | null | undefined) => (v === null || v === undefined ? undefined : v >= 0 ? "var(--up)" : "var(--down)");
const dday = (iso: string | null | undefined) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("nb-NO", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Oslo" }) : "–");

function DirChip({ d }: { d: Dir }) {
  return <span className={`chip2 dir-${d}`}>{d === "opp" ? "▲ opp" : d === "ned" ? "▼ ned" : "● uklart"}</span>;
}

function TargetBar({ low, mean, high, price, entry, cur }: { low: number; mean: number; high: number; price: number | null; entry: number | null; cur: string }) {
  const lo = Math.min(low, price ?? low, entry ?? low) * 0.97, hi = Math.max(high, price ?? high, entry ?? high) * 1.03;
  const x = (v: number) => 20 + ((v - lo) / (hi - lo)) * 560;
  return (
    <svg viewBox="0 0 600 78" style={{ width: "100%", height: "auto", display: "block" }} role="img"
      aria-label={`Analytikernes kursmål fra ${fmt(low)} til ${fmt(high)}, snitt ${fmt(mean)}${price ? `, kurs nå ${fmt(price)}` : ""}${entry ? `, din inngang ${fmt(entry)}` : ""} ${cur}`}>
      <line x1={x(low)} x2={x(high)} y1={34} y2={34} stroke="rgba(232,238,245,.35)" strokeWidth={8} strokeLinecap="round" />
      <circle cx={x(mean)} cy={34} r={7} fill="#E8EEF5" />
      <text x={x(low)} y={64} fill="#80868D" fontSize={12} textAnchor="middle" fontFamily="JetBrains Mono, monospace">{fmt(low)}</text>
      <text x={x(high)} y={64} fill="#80868D" fontSize={12} textAnchor="middle" fontFamily="JetBrains Mono, monospace">{fmt(high)}</text>
      <text x={x(mean)} y={16} fill="#E8EEF5" fontSize={12} textAnchor="middle" fontFamily="JetBrains Mono, monospace">snitt {fmt(mean)}</text>
      {price !== null && <><line x1={x(price)} x2={x(price)} y1={22} y2={46} stroke="#3DDC97" strokeWidth={3} /><text x={x(price)} y={76} fill="#3DDC97" fontSize={11} textAnchor="middle" fontFamily="Inter, sans-serif">kurs nå</text></>}
      {entry !== null && <><line x1={x(entry)} x2={x(entry)} y1={22} y2={46} stroke="#F5C04A" strokeWidth={2} strokeDasharray="3 2" /><text x={x(entry)} y={76} fill="#F5C04A" fontSize={11} textAnchor="middle" fontFamily="Inter, sans-serif">din inngang</text></>}
    </svg>
  );
}

export default async function Aksje({ params }: { params: Promise<{ symbol: string }> }) {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase();
  if (!VALID_SYMBOL.test(symbol)) return <section className="panel"><div className="empty">Ugyldig ticker.</div></section>;
  const [fol, quotes, daily, intra, fu, ann, shorts, ai, news, trades] = await Promise.all([
    getFollowed(), getQuotes(), getAllDaily([symbol]), getIntraday(symbol), getFundamentals(symbol), getAnnouncements(symbol, 40),
    getShorts(), getCompanyAI(symbol), getCompanyNews(symbol, 20), listTrades(),
  ]);
  const f = fol.find((x) => x.symbol === symbol);
  const q = quotes.find((x) => x.symbol === symbol);
  const pts = daily[symbol] ?? [];
  const price = q?.price ?? pts[pts.length - 1]?.v ?? null;
  const cur = q?.currency ?? f?.currency ?? "";
  const name = f?.name ?? fu?.profile?.longName ?? q?.name ?? symbol;
  const ship = (await getPacks()).shipping ? COMPANIES.find((c) => c.symbol === symbol) : undefined;
  const pos = positions(trades.filter((t) => t.symbol === symbol))[symbol];
  const owned = !!pos && pos.qty > 0;
  const tg = fu?.targets;
  const rec = fu?.recommendations ?? {};
  const insiders = ann.filter((a) => a.kind === "Innsidehandel").slice(0, 8);
  const releases = ann.filter((a) => a.kind !== "Innsidehandel").slice(0, 10);
  const sh = shorts.filter((s) => s.symbol === symbol);
  const d = ai?.data;
  const src = (n: number) => d?.kilder.find((k) => k.n === n);
  const Refs = ({ ns }: { ns: number[] }) => (ns.length ? <span className="refs">{ns.map((n) => { const s = src(n); return s?.url ? <a key={n} href={s.url} target="_blank" rel="noreferrer" title={`${s.source}: ${s.title}`}>[{n}]</a> : <span key={n}>[{n}]</span>; })}</span> : null);
  const recTotal = Object.values(rec).reduce((a, b) => a + (b ?? 0), 0);

  return (
    <>
      <section className="hero" style={{ alignItems: "flex-end" }}>
        <div style={{ flex: "1 1 420px", minWidth: 0 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            {f ? <span className={`statuspill ${owned ? "good" : "warn"}`} style={owned ? undefined : { color: "var(--muted)", borderColor: "var(--line)" }}><span className="dot" />{owned ? "Du eier aksjen" : "På watchlisten"}</span> : null}
            {ai && <span className="src">{tierText(ai.tier)} · oppdatert {osloTime(ai.created_at)} · neste {nextUpdate(ai.tier)}</span>}
          </div>
          <h2 className="display" style={{ fontSize: "clamp(30px, 3.6vw, 46px)" }}>{name}</h2>
          <div className="src" style={{ fontSize: 13 }}>{symbol}{fu?.profile?.sector ? ` · ${fu.profile.sector}` : ""}{fu?.profile?.industry ? ` · ${fu.profile.industry}` : ""}{fu?.profile?.country ? ` · ${fu.profile.country}` : ""}</div>
        </div>
        <div style={{ textAlign: "right", minWidth: 0 }}>
          <div className="m" style={{ fontSize: 34, fontWeight: 600, letterSpacing: "-.02em" }}>{fmt(price)} <span className="src" style={{ fontSize: 14 }}>{cur}</span></div>
          <div className="m" style={{ color: col(q?.change_pct) }}>{pc(q?.change_pct)} i dag</div>
          {!f && <div style={{ marginTop: 10 }}><FollowButton symbol={symbol} name={name} /></div>}
        </div>
      </section>

      <div className="row">
        <section className="panel" style={{ flex: "999 1 560px" }} aria-labelledby="h-graf">
          <div className="ph"><h2 id="h-graf">Kurs</h2><span className="src">1 uke {pc(change(pts, 7))} · 1 mnd {pc(change(pts, 30))} · 1 år {pc(change(pts, 365))}</span></div>
          {pts.length ? <TimeChart daily={pts} intraday={intra} decimals={2} initial="6M" /> : <div className="empty">Kursene hentes ved neste kjøring.</div>}
        </section>
        <section className="panel" style={{ flex: "1 1 300px" }} aria-labelledby="h-tall">
          <div className="ph"><h2 id="h-tall">Nøkkeltall</h2><span className="src">Yahoo Finance</span></div>
          <table className="tbl"><tbody>
            <tr><td>Børsverdi</td><td className="m">{fu?.info?.marketCap ? money(fu.info.marketCap, fu.info.currency ?? cur) : "–"}</td></tr>
            <tr><td>P/E (siste 12 mnd)</td><td className="m">{fmt(fu?.info?.trailingPE, 1)}</td></tr>
            <tr><td>P/E (forventet)</td><td className="m">{fmt(fu?.info?.forwardPE, 1)}</td></tr>
            <tr><td>Pris/bok</td><td className="m">{fmt(fu?.info?.priceToBook, 1)}</td></tr>
            <tr><td>Utbytteavkastning</td><td className="m">{fu?.info?.dividendYield ? `${fmt(fu.info.dividendYield, 2)} %` : "–"}</td></tr>
            <tr><td>52 uker</td><td className="m">{fmt(fu?.profile?.fiftyTwoWeekLow)} – {fmt(fu?.profile?.fiftyTwoWeekHigh)}</td></tr>
            <tr><td>Beta</td><td className="m">{fmt(fu?.profile?.beta, 2)}</td></tr>
            <tr><td>Neste rapport</td><td className="m">{dday(fu?.next_report?.date)}</td></tr>
            <tr><td>Eks-utbytte</td><td className="m">{dday(fu?.ex_dividend)}</td></tr>
            {sh.length > 0 && <tr><td>Short</td><td className="m">{fmt(sh[sh.length - 1].pct, 2)} %</td></tr>}
          </tbody></table>
          {ship && <p className="note"><Link href={`/selskap/${ship.id}`}>Shippingdata for {ship.name} →</Link></p>}
        </section>
      </div>

      {owned && pos && (
        <section className="panel" aria-labelledby="h-pos">
          <div className="ph"><h2 id="h-pos">Din posisjon</h2><Link href="/portefolje" className="src">Portefølje →</Link></div>
          <div className="kpis">
            <div className="kpi"><div className="l">Snittkurs</div><div className="v m">{fmt(pos.avg)}</div><div className="d">{cur}</div></div>
            <div className="kpi"><div className="l">Gevinst/tap</div><div className="v m" style={{ color: col(price ? (price / pos.avg - 1) * 100 : null) }}>{price ? pc((price / pos.avg - 1) * 100) : "–"}</div><div className="d">siden {dday(pos.since)}</div></div>
            <div className="kpi"><div className="l">Kursmål mot inngang</div><div className="v m">{tg?.mean ? pc((tg.mean / pos.avg - 1) * 100) : "–"}</div><div className="d">analytikernes snitt</div></div>
          </div>
        </section>
      )}

      {!d ? (
        <section className="panel"><div className="empty">{f ? "KI-siden skrives ved neste kjøring (normalt innen 15 minutter i børstiden, ellers innen en time)." : "Legg aksjen i watchlisten for å få en KI-side som oppdateres automatisk."}</div></section>
      ) : (
        <>
          <section className="panel" aria-labelledby="h-kort">
            <div className="ph"><h2 id="h-kort">Kort fortalt</h2><span className="src">Skrevet av KI ({ai!.model}) {osloTime(ai!.created_at)} · ikke investeringsråd</span></div>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6 }}>{d.kort}</p>
            {d.endret && <p className="note" style={{ fontSize: 12 }}><b style={{ color: "var(--text)" }}>Nytt siden sist:</b> {d.endret}</p>}
          </section>

          <section className="panel" aria-labelledby="h-drv">
            <div className="ph"><h2 id="h-drv">Hva driver aksjen nå</h2><span className="src">{d.drivere.length} drivere</span></div>
            <div className="drivers">
              {d.drivere.map((x, i) => (
                <div key={i} className="card" style={{ padding: "12px 14px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}><b>{x.tittel}</b><DirChip d={x.retning} /></div>
                  <div className="src" style={{ marginTop: 6, fontSize: 13, lineHeight: 1.5, color: "var(--muted)" }}>{x.tekst} <Refs ns={x.kilder} /></div>
                </div>
              ))}
            </div>
          </section>

          <div className="row">
            <section className="panel" style={{ flex: "1 1 420px" }} aria-labelledby="h-posi">
              <div className="ph"><h2 id="h-posi">Markedsposisjon</h2></div>
              <p style={{ marginTop: 0, lineHeight: 1.55 }}>{d.posisjon.tekst}</p>
              {d.posisjon.konkurrenter.length > 0 && <div className="chips" style={{ marginBottom: 10 }}><span className="src">Konkurrenter:</span>{d.posisjon.konkurrenter.map((k) => <span key={k} className="chip2">{k}</span>)}</div>}
              {(d.posisjon.styrker.length > 0 || d.posisjon.svakheter.length > 0) && (
                <div className="grid2">
                  <div><div className="src" style={{ color: "var(--up)", marginBottom: 4 }}>Styrker</div><ul className="plain">{d.posisjon.styrker.map((s) => <li key={s}>{s}</li>)}</ul></div>
                  <div><div className="src" style={{ color: "var(--down)", marginBottom: 4 }}>Svakheter</div><ul className="plain">{d.posisjon.svakheter.map((s) => <li key={s}>{s}</li>)}</ul></div>
                </div>
              )}
            </section>
            <section className="panel" style={{ flex: "1 1 420px" }} aria-labelledby="h-hz">
              <div className="ph"><h2 id="h-hz">Hva kan skje</h2><span className="src">Fra 1 dag til 2 år</span></div>
              <ol className="horizon">
                {d.horisont.map((h) => (
                  <li key={h.periode}>
                    <span className="hp m">{h.periode}</span>
                    <div><div>{h.tekst}</div><div style={{ marginTop: 4 }}><DirChip d={h.retning} /> <span className="src">{DIR_TEXT[h.retning]}</span></div></div>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </>
      )}

      <div className="row">
        <section className="panel" style={{ flex: "1 1 420px" }} aria-labelledby="h-ins">
          <div className="ph"><h2 id="h-ins">Innsidehandel og short</h2><span className="src">Newsweb · Yahoo · Finanstilsynet</span></div>
          {d?.innsidehandel && <p style={{ marginTop: 0, lineHeight: 1.55 }}>{d.innsidehandel}</p>}
          {insiders.map((a) => (
            <div key={a.id} style={{ padding: "6px 0", borderTop: "1px solid var(--line2)" }}>
              <span className="m src">{dday(a.published)}</span> <Link href={`/melding/${a.id}`} style={{ color: "var(--text)" }}>{a.title}</Link>
            </div>
          ))}
          {(fu?.insiders ?? []).slice(0, 8).map((r, i) => (
            <div key={i} style={{ padding: "6px 0", borderTop: "1px solid var(--line2)", fontSize: 12 }}>
              <span className="m src">{r.date ?? "–"}</span> <b>{r.insider}</b> <span className="src">{r.position}</span>
              <div className="src">{r.text}{r.value ? ` · verdi ${compact(r.value)}` : ""}</div>
            </div>
          ))}
          {insiders.length === 0 && !(fu?.insiders ?? []).length && <div className="empty">Ingen innsidehandel registrert i dataene.</div>}
          {sh.length > 0 && <p className="note">Short nå {fmt(sh[sh.length - 1].pct, 2)} % ({dday(sh[sh.length - 1].day)}). Posisjoner under 0,5 % per aktør publiseres ikke.</p>}
        </section>
        <section className="panel" style={{ flex: "1 1 420px" }} aria-labelledby="h-mal">
          <div className="ph"><h2 id="h-mal">Analytikernes kursmål</h2><span className="src">Andres meninger, ikke terminalens</span></div>
          {d?.kursmal && <p style={{ marginTop: 0, lineHeight: 1.55 }}>{d.kursmal}</p>}
          {tg?.low && tg?.high && tg?.mean ? (
            <>
              <TargetBar low={tg.low} mean={tg.mean} high={tg.high} price={price} entry={owned && pos ? pos.avg : null} cur={cur} />
              <p className="note">Yahoo Finance{tg.analysts ? `, ${tg.analysts} analytikere` : ""}, hentet {tg.fetched ?? "–"}.{recTotal > 0 ? ` Anbefalinger: ${rec.strongBuy ?? 0} sterk kjøp, ${rec.buy ?? 0} kjøp, ${rec.hold ?? 0} hold, ${rec.sell ?? 0} selg, ${rec.strongSell ?? 0} sterk selg.` : ""}</p>
            </>
          ) : <div className="empty" style={{ marginBottom: 10 }}>Yahoo har ingen kursmål for denne aksjen. Legg inn selv under.</div>}
          <div className="src" style={{ margin: "10px 0 6px", color: "var(--text)" }}>Kursmål du har funnet selv</div>
          <TargetsBox symbol={symbol} initial={f?.targets ?? []} canEdit={!!f} />
        </section>
      </div>

      {d && (d.risiko.length > 0 || d.folg_med.length > 0) && (
        <div className="row">
          <section className="panel" style={{ flex: "1 1 320px" }} aria-labelledby="h-risk"><div className="ph"><h2 id="h-risk">Risiko</h2></div><ul className="plain">{d.risiko.map((r) => <li key={r}>{r}</li>)}</ul></section>
          <section className="panel" style={{ flex: "1 1 320px" }} aria-labelledby="h-folg"><div className="ph"><h2 id="h-folg">Følg med på</h2></div><ul className="plain">{d.folg_med.map((r) => <li key={r}>{r}</li>)}</ul></section>
        </div>
      )}

      <div className="row">
        <section className="panel" style={{ flex: "1 1 420px" }} aria-labelledby="h-nyh">
          <div className="ph"><h2 id="h-nyh">Nyheter siste uke</h2><span className="src">Google News · A/B/C = kildekvalitet</span></div>
          {news.length === 0 ? <div className="empty">Ingen nyheter hentet ennå.</div> : news.map((n) => (
            <div key={n.id} style={{ padding: "7px 0", borderTop: "1px solid var(--line2)" }}>
              <div className="src">{n.source ?? "–"} · <span className={`chip2 ${n.grade === "A" ? "q" : n.grade === "C" ? "w" : ""}`}>{n.grade ?? "C"}</span> · {n.published ? osloTime(n.published) : ""}</div>
              {n.url ? <a href={n.url} target="_blank" rel="noreferrer" style={{ color: "var(--text)" }}>{n.title}</a> : n.title}
            </div>
          ))}
        </section>
        <section className="panel" style={{ flex: "1 1 420px" }} aria-labelledby="h-meld">
          <div className="ph"><h2 id="h-meld">Børsmeldinger</h2><span className="src">Oslo Børs Newsweb</span></div>
          {releases.length === 0 ? <div className="empty">{symbol.endsWith(".OL") ? "Børsmeldingene hentes ved neste kjøring." : "Bare Oslo-aksjer har børsmeldinger her."}</div> : releases.map((a) => (
            <div key={a.id} style={{ padding: "7px 0", borderTop: "1px solid var(--line2)" }}>
              <div className="src">{dday(a.published)} · {a.kind}</div>
              <Link href={`/melding/${a.id}`} style={{ color: "var(--text)" }}>{a.title}</Link>
            </div>
          ))}
        </section>
      </div>

      {fu?.profile?.summary && (
        <section className="panel" aria-labelledby="h-om"><div className="ph"><h2 id="h-om">Om selskapet</h2><span className="src">Yahoo Finance (engelsk)</span></div><p style={{ margin: 0, lineHeight: 1.55, color: "var(--muted)" }}>{fu.profile.summary}</p></section>
      )}

      {d && d.kilder.length > 0 && (
        <section className="panel" aria-labelledby="h-kilder">
          <div className="ph"><h2 id="h-kilder">Kilder KI-en fikk</h2><span className="src">A = offisiell · B = kjent medie · C = annet</span></div>
          <ol className="srclist">
            {d.kilder.map((k) => <li key={k.n} value={k.n}><span className={`chip2 ${k.grade === "A" ? "q" : k.grade === "C" ? "w" : ""}`}>{k.grade}</span> {k.url ? <a href={k.url} target="_blank" rel="noreferrer">{k.title}</a> : k.title} <span className="src">{k.source}</span></li>)}
          </ol>
        </section>
      )}
    </>
  );
}
