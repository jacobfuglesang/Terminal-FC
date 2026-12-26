import { notFound } from "next/navigation";
import Link from "next/link";
import Graf, { type GrafSerie } from "@/components/spill/Graf";
import Kap from "@/components/spill/Kap";
import Kvalitet from "@/components/spill/Kvalitet";
import OrdrePanel from "@/components/spill/OrdrePanel";
import SelskapFaner from "@/components/spill/SelskapFaner";
import { NyttKort, Sammendrag } from "@/components/spill/Smaa";
import { bransjeNavn, dato, datoTid, endring, FARGE, kr, kurs, nf, prosent, sektorNavn } from "@/components/spill/vis";
import { SYMBOL, tick } from "@/lib/spill/base";
import { kortKanBrukes } from "@/lib/spill/handel";
import { magiskRang, type SelskapData, selskap } from "@/lib/spill/selskap";
import { basis, cfo, ebit, ebitda, ek, fcf, GRUPPER, kontanter, median, netto, nettogjeld, type Periode, siste12, type Tall, vis } from "@/lib/spill/tall";
import { sidetilstand } from "@/lib/spill/tilstand";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }) { return { title: tick(decodeURIComponent((await params).symbol)) }; }

/** Tall som er så uvanlige at de bør sjekkes mot rapporten. Gratisdata har feil av og til. */
function rart(t: Tall): boolean {
  const v = t.v;
  if (v === null) return false;
  if (t.id === "pe" || t.id === "pef") return v < 2 || v > 150;
  if (["ebitm", "nettom", "brutto"].includes(t.id)) return v > 95 || v < -100;
  if (["roe", "roic"].includes(t.id)) return Math.abs(v) > 80;
  if (["omsv", "omsk", "epsv", "ebitv"].includes(t.id)) return Math.abs(v) > 300;
  if (t.id === "dy") return v > 20;
  if (t.id === "pb") return v > 30;
  return false;
}

export default async function Aksje({ params }: { params: Promise<{ symbol: string }> }) {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase();
  if (!SYMBOL.test(symbol)) notFound();
  const t = await sidetilstand("prove");
  const [d, rang] = await Promise.all([selskap(symbol), magiskRang().catch(() => null)]);
  if (!d) notFound();
  const vekst = d.g.fund?.eps?.["+1y"]?.growth, analytiker = typeof vekst === "number" && Math.abs(vekst) < 1 ? vekst * 100 : null;
  const b = basis(d.g), info = d.g.fund?.info ?? {}, k = d.kurs;
  const pos = t.konto.positions.find((p) => p.symbol === symbol);
  const laast = d.aksje.tier > 1 && t.niva < 2;
  const mitt = t.kort.find((x) => x.symbol === symbol && (x.status === "utkast" || x.status === "levert")) ?? null;
  const handlet = t.kort.find((x) => x.symbol === symbol && x.status === "handlet");
  const kanMer = pos && handlet && kortKanBrukes(t, handlet) === null;
  const ar = d.serie.d.length ? d.serie.d.at(-1)!.replace(/^\d{4}/, (y) => String(Number(y) - 1)) : "";
  const i52 = d.serie.d.findIndex((x) => x >= ar), c52 = i52 >= 0 ? d.serie.c.slice(i52) : [];
  const serier: GrafSerie[] = [{ id: "a", navn: d.aksje.name, farge: FARGE.meg, d: d.serie.d, v: d.serie.c }, { id: "ix", navn: "OSEBX", farge: FARGE.indeks, d: d.indeks.d, v: d.indeks.c }];
  const intradag: GrafSerie[] = [{ id: "a", navn: d.aksje.name, farge: FARGE.meg, d: d.ticks.map((x) => x.t), v: d.ticks.map((x) => x.v) }, { id: "ix", navn: "OSEBX", farge: FARGE.indeks, d: d.indeksTicks.map((x) => x.t), v: d.indeksTicks.map((x) => x.v) }];
  const varsler = d.varsler.filter((v) => v.status === "se");
  const neste = (d.g.fund?.rapportdatoer ?? []).filter((x) => x.dato >= t.today).sort((x, y) => (x.dato < y.dato ? -1 : 1))[0];
  const shipping = /marine shipping/i.test(d.aksje.industry ?? "");
  return (
    <>
      <div className="g-selskap">
        <div><p className="g-sti"><Link href="/spill/aksjer">Aksjer</Link> / {bransjeNavn(d.aksje.industry) || sektorNavn(d.aksje.sector)}</p><h1>{d.aksje.name} <small>{tick(symbol)}</small></h1>
          {k ? <p className="g-kurs"><b className="m">{kurs(k.price)} kr</b> <span className="m">{endring(k.prev ? (k.price / k.prev - 1) * 100 : null, 2)} i dag</span> <small>Kurs fra {datoTid(k.time)}, 15 minutter forsinket</small></p> : <p>Kursen mangler akkurat nå.</p>}</div>
        <div className="g-handlinger">
          {laast ? <p className="g-hjelp">Låses opp på nivå 2. Du kan lese alt, men ikke lage kort ennå.</p> : !t.aktiv && !t.prove ? <Link className="g-knapp" href="/spill">Start en sesong først</Link>
            : mitt ? <Link className="g-knapp" href={`/spill/kort/${mitt.id}`}>{mitt.status === "utkast" ? "Fortsett på kjøpskortet" : "Se kjøpskortet og bestem deg"}</Link> : <NyttKort symbol={symbol} tekst={pos ? "Lag nytt kjøpskort" : "Lag kjøpskort"} to={!!pos} />}
          {pos && <a className="g-knapp to" href="#selg">Selg</a>}
        </div>
      </div>

      {pos && <p className="g-boks">Du eier {nf(pos.qty)} aksjer for {kr(pos.value)}, {prosent(pos.weight)} av kontoen. {endring(((pos.value + pos.divs) / pos.cost - 1) * 100)} siden {dato(pos.since, true)}, med utbytte. {handlet && <Link href={`/spill/kort/${handlet.id}`}>Se kortet du kjøpte på</Link>}</p>}

      <section className="g-boks"><h2 className="g-skjult">Kurs</h2>
        <Graf navn={`Kursen til ${d.aksje.name}`} serier={serier} intradag={intradag} perioder={["1D", "5D", "1M", "6M", "1Å", "3Å", "5Å", "10Å"]} start="1Å" enhet="kr" bytt={{ kr: "Kurs", pct: "Mot OSEBX" }} hoyde={280} />
        {c52.length > 20 && <p className="g-hjelp">Siste 52 uker: lavest {kurs(Math.min(...c52))} kr, høyest {kurs(Math.max(...c52))} kr (sluttkurser). Kursen er justert for splitt, men ikke for utbytte. Det gjør at grafen mot OSEBX, som har utbytte med, viser litt for svak utvikling.</p>}
      </section>

      <SelskapFaner faner={[
        { id: "nokkeltall", navn: "Nøkkeltall", innhold: <Nokkeltall d={d} varsler={varsler.length} /> },
        { id: "kvalitet", navn: "Kvalitet", innhold: <Kvalitet d={d} rang={rang?.[symbol] ?? null} analytiker={analytiker} /> },
        { id: "regnskap", navn: "Regnskap", innhold: <Regnskap ar={d.g.ar} kv={d.g.kv} valuta={b.valuta} bank={b.bank} /> },
        { id: "rapporter", navn: "Kvartalsrapporter", innhold: <Rapporter d={d} neste={neste?.dato ?? null} valuta={b.epsValuta} /> },
        { id: "sammenlign", navn: "Sammenlign", innhold: <Sammenlign d={d} valuta={b.valuta} /> },
        { id: "eiere", navn: "Eiere og meldinger", innhold: <Eiere d={d} /> },
        { id: "om", navn: "Om selskapet", innhold: <div className="g-boks">
          {info.summary ? <p lang="en">{String(info.summary)}</p> : <p>Beskrivelsen mangler.</p>}
          <dl className="g-dl"><div><dt>Sektor</dt><dd>{sektorNavn(d.aksje.sector)}</dd></div><div><dt>Bransje</dt><dd>{bransjeNavn(d.aksje.industry) || "–"}</dd></div>{info.fullTimeEmployees && <div><dt>Ansatte</dt><dd className="m">{nf(Number(info.fullTimeEmployees))}</dd></div>}<div><dt>Normal omsetning per dag</dt><dd className="m">{d.aksje.turnover ? `${nf(d.aksje.turnover / 1e6)} mill. kr` : "–"}</dd></div>{info.website && <div><dt>Nettside</dt><dd><a href={String(info.website)} target="_blank" rel="noopener noreferrer">{String(info.website).replace(/^https?:\/\/(www\.)?/, "")}</a></dd></div>}</dl>
          <p className="g-hjelp">Beskrivelsen kommer fra Yahoo Finance og er på engelsk.{shipping ? " Shipping har egne nøkkeltall som rater, dødpunkt og flåteverdi." : ""} <Kap id="21a" /></p></div> },
      ]} />

      {pos && k && <section id="selg" className="g-anker"><OrdrePanel symbol={symbol} navn={d.aksje.name} side="salg" kurs={k.price} nav={t.konto.nav} eier={Math.floor(pos.qty + 1e-6)} apen={t.apen} /></section>}
      {kanMer && k && <section id="mer" className="g-anker"><OrdrePanel symbol={symbol} navn={`${d.aksje.name} (mer)`} side="kjøp" kurs={k.price} nav={t.konto.nav} forslagPct={2} kortId={handlet!.id} apen={t.apen} /></section>}
    </>
  );
}

function Nokkeltall({ d, varsler }: { d: SelskapData; varsler: number }) {
  const { p, kilde } = siste12(d.g.ar, d.g.kv);
  const valuta = String(d.g.fund?.info?.financialCurrency ?? "NOK");
  if (!d.g.fund) return <p className="g-tom">Regnskapstallene er ikke hentet ennå. Noen selskaper hentes ved hver kjøring.</p>;
  return (
    <>
      <p className="g-hjelp">Trykk på et tall for å se formelen, historikken og kapitlet i kurset. Tallene har ingen farger, fordi grønt og rødt leses som kjøp og salg.</p>
      <div className="g-tallgrid">
        {GRUPPER.map((g) => { const x = d.tall.filter((t) => t.gruppe === g.id); return x.length ? (
          <section key={g.id} className="g-boks"><h2>{g.navn}</h2><div className="g-kolhode"><span /><span>Selskapet</span><span>Sektoren</span></div>
            {x.map((t) => (
              <details key={t.id} className="g-tallett"><summary><span>{t.navn}{rart(t) && <em title="Uvanlig tall">sjekk</em>}</span><b className="m">{vis(t.v, t.enhet, valuta)}</b><span className="m">{["mrd", "mrdkr", "kr"].includes(t.enhet) ? "" : vis(d.sektor[t.id], t.enhet, valuta)}</span></summary>
                <div><p><b>Formel:</b> {t.formel}</p><p>{t.les}</p>{t.v === null && <p>Tallet mangler hos Yahoo, eller gir ikke mening (for eksempel når resultatet er negativt).</p>}{rart(t) && <p><b>Uvanlig tall.</b> Sjekk det mot siste rapport før du bruker det.</p>}
                  {t.hist.length > 1 && <p className="m g-hist">{t.hist.slice(-6).map((h) => <span key={h.p}>{h.p}<b>{vis(h.v, t.enhet, valuta)}</b></span>)}</p>}
                  <Kap id={t.kap} /></div></details>
            ))}</section>) : null; })}
        <section className="g-boks"><h2>Varseltegn</h2><p className="g-hjelp">{varsler ? `${varsler} av ${d.varsler.length} sjekker bør undersøkes. ` : "Ingen av sjekkene slo ut. "}<Kap id="9a" /></p>
          <ul className="g-varsler">{[...d.varsler].sort((a, b) => ["se", "ok", "mangler"].indexOf(a.status) - ["se", "ok", "mangler"].indexOf(b.status)).map((v) => <li key={v.id} data-s={v.status}><b>{v.status === "se" ? "Undersøk: " : v.status === "ok" ? "Greit: " : "Ukjent: "}{v.navn}</b> {v.tekst}</li>)}</ul></section>
        <section className="g-boks"><h2>Forventninger</h2><Forventninger d={d} /></section>
      </div>
      <p className="g-hjelp">Kilde: Yahoo Finance. {p ? `Regnskap ${kilde === "12m" ? "for siste 12 måneder til" : "for året til"} ${dato(p.end, true)}` : ""}{d.oppdatert ? `, hentet ${dato(d.oppdatert, true)}` : ""}. {valuta !== "NOK" ? `Regnskapet er i ${valuta}, og markedsverdien er regnet om med kurs ${nf(d.g.fx, 2)}. ` : ""}Sektortallet er medianen av {d.nSektor} selskaper i samme sektor i spillet.</p>
    </>
  );
}

function Forventninger({ d }: { d: SelskapData }) {
  const e = d.g.fund?.eps ?? {}, o = d.g.fund?.omsetning ?? {}, v = basis(d.g).epsValuta;
  const rad = (id: string, n: string) => (e[id]?.avg == null && o[id]?.avg == null ? null : <tr key={id}><td>{n}</td><td className="t-h m">{nf(e[id]?.avg, 2)}</td><td className="t-h m">{e[id]?.low != null ? `${nf(e[id].low, 2)}–${nf(e[id].high, 2)}` : "–"}</td><td className="t-h m">{o[id]?.avg != null ? vis(o[id].avg, "mrd", v) : "–"}</td><td className="t-h m">{nf(e[id]?.numberOfAnalysts)}</td></tr>);
  const r = [rad("0q", "Dette kvartalet"), rad("+1q", "Neste kvartal"), rad("0y", "I år"), rad("+1y", "Neste år")].filter(Boolean);
  return r.length ? <><div className="g-rull"><table className="g-tab"><thead><tr><th>Periode</th><th className="t-h">Resultat per aksje ({v})</th><th className="t-h">Spenn</th><th className="t-h">Omsetning</th><th className="t-h">Analytikere</th></tr></thead><tbody>{r}</tbody></table></div><p className="g-hjelp">Dette er analytikernes anslag, ikke fasit. Kursmålene deres vises ikke, så de ikke styrer verdien du regner ut selv. <Kap id="10a" /></p></> : <p className="g-hjelp">Yahoo har ingen anslag for selskapet.</p>;
}

function Regnskap({ ar, kv, valuta, bank }: { ar: Periode[]; kv: Periode[]; valuta: string; bank: boolean }) {
  const R: [string, (p: Periode) => number | null, boolean?][] = [
    ["Omsetning", (p) => p.v.TotalRevenue ?? null], ["EBITDA", ebitda, true], ["Driftsresultat (EBIT)", ebit, true], ["Rentekostnader", (p) => p.v.InterestExpense ?? null, true], ["Netto renteinntekter", (p) => (bank ? p.v.NetInterestIncome ?? null : null)], ["Resultat før skatt", (p) => p.v.PretaxIncome ?? null], ["Resultat etter skatt", netto]];
  const B: typeof R = [["Eiendeler", (p) => p.v.TotalAssets ?? null], ["Kontanter og plasseringer", kontanter], ["Kundefordringer", (p) => p.v.AccountsReceivable ?? p.v.Receivables ?? null, true], ["Varelager", (p) => p.v.Inventory ?? null, true], ["Goodwill og immaterielle verdier", (p) => p.v.GoodwillAndOtherIntangibleAssets ?? null], ["Rentebærende gjeld og leie", (p) => p.v.TotalDebt ?? null, true], ["Netto gjeld", nettogjeld, true], ["Egenkapital", ek]];
  const C: typeof R = [["Kontantstrøm fra drift", cfo], ["Investeringer", (p) => p.v.CapitalExpenditure ?? null], ["Fri kontantstrøm", fcf], ["Utbytte betalt", (p) => p.v.CashDividendsPaid ?? p.v.CommonStockDividendPaid ?? null], ["Tilbakekjøp av aksjer", (p) => p.v.RepurchaseOfCapitalStock ?? null], ["Nye aksjer", (p) => p.v.IssuanceOfCapitalStock ?? null]];
  const tab = (per: Periode[], n: string, aar: boolean) => { const x = [...per].sort((a, b) => (a.end < b.end ? 1 : -1)).slice(0, aar ? 6 : 8); if (!x.length) return <p className="g-hjelp">Ingen tall {n}.</p>;
    const del = (t: string, rr: typeof R) => { const y = rr.filter(([, f, skjul]) => !(bank && skjul) && x.some((p) => f(p) !== null)); return y.length ? [<tr key={t} className="g-del"><th colSpan={x.length + 1}>{t}</th></tr>, ...y.map(([navn, f]) => <tr key={navn}><td>{navn}</td>{x.map((p) => <td key={p.end} className="t-h m">{f(p) === null ? "–" : nf(f(p)! / 1e6)}</td>)}</tr>)] : []; };
    return <div className="g-rull"><table className="g-tab g-regn"><thead><tr><th>Mill. {valuta === "NOK" ? "kr" : valuta}</th>{x.map((p) => <th key={p.end} className="t-h">{aar ? p.end.slice(0, 4) : `Til ${dato(p.end)} ${p.end.slice(2, 4)}`}</th>)}</tr></thead><tbody>{del("Resultat", R)}{del("Balanse", B)}{del("Kontantstrøm", bank ? [] : C)}</tbody></table></div>; };
  return <><section className="g-boks"><h2>Per år</h2>{tab(ar, "per år", true)}</section><section className="g-boks"><h2>Per kvartal</h2>{tab(kv, "per kvartal", false)}</section><p className="g-hjelp">Gratisdata fra Yahoo går vanligvis bare fire år tilbake. Spillet lagrer nye perioder etter hvert, så historikken vokser. Noen selskaper rapporterer bare hvert halvår. <Kap id="6" /> <Kap id="7" kort /> <Kap id="8" kort /></p></>;
}

function Rapporter({ d, neste, valuta }: { d: SelskapData; neste: string | null; valuta: string }) {
  return (
    <>
      <p className="g-boks">{neste ? <>Neste rapport er ventet <b>{dato(neste, true)}</b> ifølge Yahoo. Sjekk datoen i selskapets finansielle kalender.</> : "Datoen for neste rapport er ikke kjent."}</p>
      {d.rapporter.length ? d.rapporter.map((r) => (
        <article key={r.id} className="g-boks g-rapport"><header><h2>{r.tittel}</h2><span>{dato(r.dato, true)}</span></header>
          <p className="g-lenker"><a href={r.url} target="_blank" rel="noopener noreferrer">Børsmeldingen på Newsweb</a>{r.filer.map((f) => <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer">{f.navn}</a>)}</p>
          <dl className="g-dl">
            {r.faktisk !== null && <div><dt>Resultat per aksje mot ventet</dt><dd className="m">{nf(r.faktisk, 2)} mot {nf(r.ventet, 2)} {valuta}{r.avvik !== null ? ` (${endring(r.avvik)})` : ""}</dd></div>}
            {r.reaksjon && <div><dt>Kursen samme eller neste handelsdag</dt><dd className="m">{endring(r.reaksjon.aksje)}, OSEBX {endring(r.reaksjon.indeks)}</dd></div>}
          </dl>
          {(r.harTekst || r.sum) && <Sammendrag id={r.id} start={r.sum} />}</article>
      )) : <p className="g-tom">Ingen rapporter er hentet ennå. Meldinger fra de siste 500 dagene hentes for noen selskaper ved hver kjøring.</p>}
      <p className="g-hjelp">Kursen kan falle selv om resultatet er bedre enn ventet, for eksempel når utsiktene er svake. <Kap id="10a" /></p>
    </>
  );
}

function Sammenlign({ d, valuta }: { d: SelskapData; valuta: string }) {
  const T = d.tall.filter((t) => !["mrd", "kr"].includes(t.enhet));
  return (
    <section className="g-boks"><h2>Mot konkurrentene og egen historikk</h2>
      {d.peers.length < 3 && <p className="g-hjelp">Spillet har bare {d.peers.length} {d.peers.length === 1 ? "selskap" : "selskaper"} i samme bransje eller sektor.</p>}
      <div className="g-rull"><table className="g-tab"><thead><tr><th>Nøkkeltall</th><th className="t-h">{d.aksje.name}</th>{d.peers.map((p) => <th key={p.symbol} className="t-h"><Link href={`/spill/aksje/${p.symbol}`}>{p.navn}</Link></th>)}<th className="t-h">Sektoren</th><th className="t-h">Egen historikk</th></tr></thead>
        <tbody>{T.map((t) => { const h = t.hist.length > 1 ? median(t.hist.map((x) => x.v)) : null; return <tr key={t.id}><td>{t.navn}</td><td className="t-h m">{vis(t.v, t.enhet, valuta)}</td>{d.peers.map((p) => <td key={p.symbol} className="t-h m">{vis(p.tall[t.id] ?? null, t.enhet)}</td>)}<td className="t-h m">{t.enhet === "mrdkr" ? "" : vis(d.sektor[t.id], t.enhet)}</td><td className="t-h m">{vis(h, t.enhet)}</td></tr>; })}</tbody></table></div>
      <p className="g-hjelp">Sektoren og egen historikk er medianen. Konkurrentene er valgt automatisk etter bransje og størrelse. {d.peers.some((p) => p.bransje !== d.aksje.industry) && "Noen av dem er i samme sektor, men en annen bransje, så sammenlign med omhu. "}<Kap id="22" /></p>
    </section>
  );
}

function Eiere({ d }: { d: SelskapData }) {
  const i = d.g.fund?.info ?? {}, s = d.short.at(-1);
  return (
    <div className="g-to">
      <section className="g-boks"><h2>Innsidehandel</h2>{d.innside.length ? <ul className="g-liste">{d.innside.slice(0, 12).map((m) => <li key={m.id}><a href={m.url} target="_blank" rel="noopener noreferrer"><span>{m.tittel}</span></a><em>{dato(m.dato, true)}</em></li>)}</ul> : <p className="g-hjelp">Ingen meldepliktige handler er hentet.</p>}<p className="g-hjelp">Åpne meldingen for å se om det er kjøp, salg eller tildeling av aksjer. <Kap id="12" /></p>
        <h2>Eierskap og short</h2><dl className="g-dl"><div><dt>Eid av innsidere og store eiere</dt><dd className="m">{typeof i.heldPercentInsiders === "number" ? prosent(i.heldPercentInsiders * 100) : "–"}</dd></div><div><dt>Eid av fond og institusjoner</dt><dd className="m">{typeof i.heldPercentInstitutions === "number" ? prosent(i.heldPercentInstitutions * 100) : "–"}</dd></div><div><dt>Offentlig short</dt><dd className="m">{s ? `${prosent(s.pct, 2)} (${dato(s.dag)})` : "ingen registrert"}</dd></div></dl><p className="g-hjelp">Eierandelene er fra Yahoo. Short er fra Finanstilsynet, som bare viser posisjoner over 0,5 %.</p></section>
      <section className="g-boks"><h2>Andre børsmeldinger</h2>{d.meldinger.length ? <ul className="g-liste">{d.meldinger.map((m) => <li key={m.id}><a href={m.url} target="_blank" rel="noopener noreferrer"><b>{m.kind}</b><span>{m.tittel}</span></a><em>{dato(m.dato, true)}</em></li>)}</ul> : <p className="g-hjelp">Ingen meldinger ennå.</p>}
        {d.hendelser.filter((h) => h.kind === "utbytte").length > 0 && <><h2>Utbytte</h2><ul className="g-liste">{d.hendelser.filter((h) => h.kind === "utbytte").slice(-8).reverse().map((h) => <li key={h.day}><span className="g-rad"><span className="m">{nf(h.value, 2)} kr per aksje</span></span><em>Eks-dato {dato(h.day, true)}</em></li>)}</ul></>}</section>
    </div>
  );
}
