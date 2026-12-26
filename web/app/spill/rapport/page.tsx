import Link from "next/link";
import Graf from "@/components/spill/Graf";
import Kap from "@/components/spill/Kap";
import { Brev } from "@/components/spill/Smaa";
import { dato, endring, FARGE, kr, kurs, nf, pp, prosent, sektorNavn } from "@/components/spill/vis";
import { tick } from "@/lib/spill/base";
import { spredning } from "@/lib/spill/motor";
import { type Boks, brier, kalibrering, RUTER, type Rute } from "@/lib/spill/poeng";
import { SALGSGRUNNER, spreadPct } from "@/lib/spill/regler";
import { regnSesong, sidetilstand } from "@/lib/spill/tilstand";
import { usikkerhet } from "../page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rapport" };

export default async function Rapport() {
  const t = await sidetilstand();
  if (!t.sesong) return <p className="g-tom">Rapporten fylles når du har startet en sesong. <Link href="/spill">Start her</Link>.</p>;
  const k = t.konto, r = regnSesong(t.L, k, t.sesong), sp = spredning(k.positions, t.closes);
  const alle = [...t.anslag.filter((a) => a.utfall !== null).map((a) => ({ p: a.p, outcome: a.utfall! })), ...t.tm.map((x) => ({ p: x.p, outcome: x.utfall }))];
  const kb = kalibrering(alle), b = brier(alle);
  const sek = Object.entries(k.positions.reduce<Record<string, number>>((a, p) => { const s = sektorNavn(t.aksjer[p.symbol]?.sector); a[s] = (a[s] ?? 0) + p.weight; return a; }, {})).sort((a, c) => c[1] - a[1]);
  const spread = t.handler.reduce((a, h) => a + (h.ref ? Math.abs(h.price - h.ref) * h.qty : (h.qty * h.price * spreadPct(t.aksjer[h.symbol]?.turnover)) / 100), 0);
  const { rg, pg, rl, pl } = k.pgr, pgr = rg + pg ? (rg / (rg + pg)) * 100 : null, plr = rl + pl ? (rl / (rl + pl)) * 100 : null;
  const ruter = t.vurderinger.filter((v) => v.type === "fasit" && v.utfall?.rute);
  const navn = (s: string) => t.aksjer[s]?.name ?? tick(s);
  const topp3 = k.positions.slice(0, 3).reduce((a, p) => a + p.weight, 0);
  const vaner: [string, string, string, string][] = [
    ["Omsetning per år", r.oms ? prosent(r.oms, 0) : "0 %", "Hvor mye av porteføljen du bytter ut. Over 100 % koster disiplinpoeng.", "25"],
    ["Handlekostnader så langt", kr(k.fees + spread), `Kurtasje ${kr(k.fees)} og spread ${kr(spread)}. Det er ${prosent(((k.fees + spread) / t.cash0) * 100, 2)} av startkapitalen.`, "5a"],
    ["Vinnere du solgte (PGR)", pgr === null ? "–" : prosent(pgr, 0), "Av alle aksjer i pluss på dagene du solgte noe.", "25"],
    ["Tapere du solgte (PLR)", plr === null ? "–" : prosent(plr, 0), pgr !== null && plr !== null ? (pgr > plr + 10 ? "Du selger vinnere oftere enn tapere. Det er disposisjonseffekten." : "Ingen tydelig disposisjonseffekt.") : "Trenger flere salg. Er PGR mye høyere enn PLR, selger du vinnere for tidlig.", "25"],
    ["Største posisjon", k.positions[0] ? `${prosent(k.positions[0].weight)}` : "–", k.positions[0] ? `${navn(k.positions[0].symbol)}. De tre største er ${prosent(topp3)} av kontoen.` : "Du eier ingen aksjer.", "25"],
    ["Uavhengige aksjer", sp.effective === null ? "–" : nf(sp.effective, 1), k.positions.length ? `Du eier ${k.positions.length}, men de beveger seg sammen. Fem shippingaksjer er nesten én posisjon.` : "Regnes ut fra hvor likt aksjene beveger seg det siste året.", "4"],
    ["Største fall fra toppen", prosent(t.stat.dd), `Indeksen falt ${prosent(Math.abs(t.stat.ddIdx))} på det meste i samme periode.`, "25"],
    ["Beta", nf(t.stat.beta, 2), "Hvor mye kontoen svinger når indeksen svinger. 1 er likt. Kontanter trekker den ned.", "4"],
  ];
  return (
    <>
      <div className="g-tittel"><h1>Rapport</h1><p>Vanene dine, treffsikkerheten og dagboken. Se på denne én gang i måneden, ikke hver dag.</p></div>
      <section className="g-boks"><h2>Ferdighet eller flaks?</h2>
        <div className="g-kpi"><div><span>Denne sesongen</span><b className="m">{pp(t.stat.excess)} <em>pp.</em></b><small>Risikojustert {pp(t.stat.alpha)} pp.</small></div><div><span>Siden starten {dato(t.startDag, true)}</span><b className="m">{pp(t.statTotal.excess)} <em>pp.</em></b><small>Du {endring(t.statTotal.ret)}, OSEBX {endring(t.statTotal.idx)}</small></div><div><span>Rente og utbytte så langt</span><b className="m">{kr(k.interest + k.dividends)}</b><small>{kr(k.interest)} rente, {kr(k.dividends)} utbytte</small></div></div>
        <p>{usikkerhet(t.statTotal)}</p>
        {k.days.length > 2 && <Graf navn="Kontoen mot OSEBX siden starten" hoyde={220} perioder={["6M", "1Å", "Alt"]} start="Alt" serier={[{ id: "m", navn: "Kontoen din", farge: FARGE.meg, d: k.days.map((d) => d.d), v: k.days.map((d) => d.nav) }, { id: "i", navn: "OSEBX", farge: FARGE.indeks, d: k.days.map((d) => d.d), v: k.days.map((d) => d.idx) }]} />}
      </section>
      <div className="g-to">
        <section className="g-boks"><h2>Kalibrering</h2>
          {alle.length ? <><Kalibrering b={kb} /><p>Brier-poeng: <b className="m">{nf(b, 3)}</b> på {alle.length} anslag. 0 er perfekt, og 0,25 er å si 50 % hver gang.{alle.length < 20 ? " Under 20 anslag sier lite, så vent med å trekke slutninger." : ""}</p></> : <p className="g-tom">Første fasit kommer 3 måneder etter det første kortet. <Link href="/spill/tidsmaskin">Tidsmaskinen</Link> gir fasit med en gang.</p>}
          <p className="g-hjelp">Sier du 70 % ti ganger, bør rundt sju av dem slå til. Ligger punktene under linja, er du for sikker. Tidsmaskinen er regnet med.</p></section>
        <section className="g-boks"><h2>Beslutning mot utfall</h2>
          <div className="g-ruter stor">{(["ferdighet", "uflaks", "flaks", "fortjent"] as Rute[]).map((x) => <span key={x}><b className="m">{ruter.filter((v) => v.utfall!.rute === x).length}</b>{RUTER[x].navn}</span>)}</div>
          {ruter.length ? <ul className="g-liste">{ruter.slice(-6).reverse().map((v) => <li key={v.id}><Link href={`/spill/vurdering/${v.id}`}><b>{navn(v.symbol)}</b><span>{v.svar?.laerdom}</span></Link><em>{RUTER[v.utfall!.rute as Rute].navn}</em></li>)}</ul> : <p className="g-hjelp">Fylles etter den første fasit-runden, 30 dager etter et kort.</p>}</section>
      </div>
      <section className="g-boks"><h2>Vanene dine</h2><div className="g-rull"><table className="g-tab g-vaner"><tbody>{vaner.map(([n, v, x, kap]) => <tr key={n}><th scope="row">{n}</th><td className="m">{v}</td><td>{x} <Kap id={kap} kort /></td></tr>)}</tbody></table></div></section>
      {k.positions.length > 0 && <div className="g-to">
        <section className="g-boks"><h2>Sektorvekt</h2><ul className="g-stolper">{[...sek, ["Kontanter", (k.cash / k.nav) * 100] as [string, number]].map(([n, v]) => <li key={n}><span>{n}</span><i aria-hidden="true"><b style={{ width: `${Math.min(100, v)}%` }} /></i><em className="m">{prosent(v)}</em></li>)}</ul></section>
        <section className="g-boks"><h2>Aksjene som beveger seg mest sammen</h2>{sp.pairs.length ? <><div className="g-rull"><table className="g-tab"><thead><tr><th>Par</th><th className="t-h">Korrelasjon</th></tr></thead><tbody>{sp.pairs.slice(0, 6).map((p) => <tr key={p.a + p.b}><td>{navn(p.a)} og {navn(p.b)}</td><td className="t-h m">{nf(p.r, 2)}</td></tr>)}</tbody></table></div><p className="g-hjelp">1 betyr at de går helt likt, 0 at de ikke henger sammen. Snittet ditt er {nf(sp.avgCorr, 2)}, målt på ukene det siste året.</p></> : <p className="g-hjelp">Trenger minst to aksjer.</p>}</section>
      </div>}
      <section className="g-boks"><h2>Handler</h2>{t.handler.length ? <div className="g-rull"><table className="g-tab"><thead><tr><th>Dato</th><th>Handel</th><th className="t-h">Antall</th><th className="t-h">Kurs</th><th className="t-h">Kurtasje</th><th>Hvorfor</th></tr></thead><tbody>{[...t.handler].reverse().map((h) => { const o = t.ordre.find((x) => x.id === h.ordre_id); return <tr key={h.id}><td>{dato(h.day, true)}</td><td>{h.side === "kjøp" ? "Kjøpte" : "Solgte"} <Link href={`/spill/aksje/${h.symbol}`}>{navn(h.symbol)}</Link></td><td className="t-h m">{nf(h.qty)}</td><td className="t-h m">{kurs(h.price)}</td><td className="t-h m">{kr(h.fee)}</td><td>{h.side === "kjøp" ? (h.kort_id ? <Link href={`/spill/kort/${h.kort_id}`}>Kjøpskortet</Link> : "") : `${SALGSGRUNNER.find((g) => g.id === o?.grunn)?.navn ?? ""}. ${o?.notat ?? ""}`}{o?.melding && <small>{o.melding}</small>}</td></tr>; })}</tbody></table></div> : <p className="g-hjelp">Ingen handler ennå.</p>}
        {k.realized.length > 0 && <details><summary>Realiserte gevinster og tap</summary><div className="g-rull"><table className="g-tab"><thead><tr><th>Solgt</th><th>Aksje</th><th className="t-h">Resultat</th><th className="t-h">Prosent</th><th className="t-h">Dager eid</th></tr></thead><tbody>{[...k.realized].reverse().map((x, i) => <tr key={i}><td>{dato(x.day, true)}</td><td>{navn(x.symbol)}</td><td className="t-h m">{kr(x.gain)}</td><td className="t-h m">{endring(x.gainPct)}</td><td className="t-h m">{nf(x.days)}</td></tr>)}</tbody></table></div></details>}</section>
      <section id="brev" className="g-boks g-anker"><h2>Brev om sesongen</h2>{[...t.sesonger].reverse().map((s, i) => i === 0 ? <Brev key={s.nr} nr={s.nr} tekst={s.brev ?? ""} /> : <details key={s.nr}><summary>Sesong {s.nr}: {s.resultat ? `${s.resultat.poeng} poeng, ${pp(s.resultat.excess)} pp. mot OSEBX` : ""}</summary><p className="g-sitat">{s.brev || "Ikke noe brev."}</p></details>)}</section>
    </>
  );
}

/** Kalibreringsdiagram: det du sa (vannrett) mot det som skjedde (loddrett). */
function Kalibrering({ b }: { b: Boks[] }) {
  const x = b.filter((y) => y.n > 0);
  return (
    <>
      <div className="g-kalib" role="img" aria-label={`Kalibrering: ${x.map((y) => `når du sa rundt ${nf(y.p)} prosent, skjedde det ${nf(y.hit)} prosent av gangene (${y.n} anslag)`).join("; ")}`}>
        <span className="y" aria-hidden="true"><i>100 %</i><i>50 %</i><i>0 %</i></span>
        <div><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{[0, 50, 100].map((v) => <g key={v}><line x1="0" x2="100" y1={v} y2={v} className="rute" vectorEffect="non-scaling-stroke" /></g>)}<line x1="0" y1="100" x2="100" y2="0" className="null" vectorEffect="non-scaling-stroke" /></svg>
          {x.map((y) => <b key={y.lo} title={`Du sa ${nf(y.p)} %, det skjedde ${nf(y.hit)} % (${y.n} anslag)`} style={{ left: `${y.p}%`, bottom: `${y.hit}%`, width: 10 + Math.min(18, y.n * 1.5), height: 10 + Math.min(18, y.n * 1.5), background: FARGE.meg }} />)}</div>
        <span className="x" aria-hidden="true"><i>Du sa 0 %</i><i>50 %</i><i>100 %</i></span>
      </div>
      <div className="g-rull"><table className="g-tab"><thead><tr><th>Du sa</th><th className="t-h">Anslag</th><th className="t-h">Snitt</th><th className="t-h">Det skjedde</th></tr></thead><tbody>{x.map((y) => <tr key={y.lo}><td>{y.lo}–{y.hi} %</td><td className="t-h m">{y.n}</td><td className="t-h m">{prosent(y.p, 0)}</td><td className="t-h m">{prosent(y.hit, 0)}</td></tr>)}</tbody></table></div>
    </>
  );
}
