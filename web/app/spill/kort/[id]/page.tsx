import Link from "next/link";
import { notFound } from "next/navigation";
import KortSkjema, { SensorListe } from "@/components/spill/KortSkjema";
import { dato, endring, kurs, nf, prosent } from "@/components/spill/vis";
import { type Kort, tick } from "@/lib/spill/base";
import { kortTall, metodenavn } from "@/lib/spill/kort";
import { forventet, justertFcf, typeNavn } from "@/lib/spill/kvalitet";
import { RUTER, type Rute } from "@/lib/spill/poeng";
import { selskap, type SelskapData } from "@/lib/spill/selskap";
import { basis, ek, nettogjeld, vis } from "@/lib/spill/tall";
import { type Tilstand, sidetilstand, utfallForKort } from "@/lib/spill/tilstand";
import { resultat, vekstAvkastning } from "@/lib/spill/verdi";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kjøpskort" };

export default async function KortSide({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const t = await sidetilstand("prove");
  const k = t.kort.find((x) => x.id === id);
  if (!k) notFound();
  const d = await selskap(k.symbol);
  if (!d) notFound();
  const last = k.status === "handlet" || k.status === "stå over";
  const b = basis(d.g);
  if (!last && (!d.kurs || !d.g.fund)) return <p className="g-tom">{d.kurs ? "Regnskapstallene" : "Kursen"} for {d.aksje.name} mangler akkurat nå. Prøv igjen etter neste datakjøring, eller velg et annet selskap.</p>;
  return (
    <div className="g-kortramme">
      <div className="g-tittel"><p className="g-sti"><Link href="/spill/kort">Kjøpskort</Link> / <Link href={`/spill/aksje/${k.symbol}`}>{d.aksje.name}</Link></p><h1>Kjøpskort: {d.aksje.name}</h1>
        {!last && <p>Kursen er {kurs(d.kurs!.price)} kr. Åpne <Link href={`/spill/aksje/${k.symbol}`} target="_blank">selskapssiden</Link> ved siden av, der ligger regnskapet og rapportene.</p>}</div>
      {last ? <Laast k={k} t={t} d={d} /> : (
        <KortSkjema key={`${k.id}-${k.status}`} id={k.id} symbol={k.symbol} navn={d.aksje.name} status={k.status} start={k.data} kurs={d.kurs!.price} bank={b.bank} tall={d.tall} varsler={d.varsler} tallIds={kortTall(b.bank)} valuta={b.valuta}
          g={{ eps: b.eps, epsNeste: b.epsValuta === b.valuta ? b.epsNeste : null, bvps: b.bvps, ebitda: b.ebitda, fcf: b.fcf, omsetning: b.omsetning, netto: b.netto, aksjer: b.aksjer, margin: b.ebitMargin, skatt: b.skatt, kapital: kapital(b.p), roe: b.roe, vekst: d.tall.find((x) => x.id === "omsc")?.v ?? null, valuta: b.valuta, fx: d.g.fx, justert: justertFcf(b.p ?? undefined), analytiker: analytiker(d.g.fund), dps: d.g.utbytte12 !== null && d.g.fx ? d.g.utbytte12 / d.g.fx : null, pe: d.tall.find((x) => x.id === "pe")?.v ?? null, epsc: d.tall.find((x) => x.id === "epsc")?.v ?? null }}
          naere={d.peers.map((p) => ({ symbol: p.symbol, navn: p.navn, tall: p.tall }))} alle={d.alle.map((a) => ({ symbol: a.symbol, navn: a.navn }))} niva={t.niva} sensor={k.sensor} forsok={k.forsok} forste={k.forste} svarMot={k.svarMot} nav={t.konto.nav} apen={t.apen}
          modus={t.prove ? "prove" : t.aktiv ? "vanlig" : t.startDag ? "vent" : "bestatt"} hjelp={t.kort.filter((x) => x.id !== k.id && x.forsok > 0).length < 3}
          regler={{ minMargin: t.sesong?.regler.minMargin ?? 10, maksVekt: t.sesong?.regler.maksVekt ?? 6 }} />
      )}
    </div>
  );
}
/** Analytikernes ventede vekst i resultat per aksje neste år, i prosent. Bare når tallet er brukbart. */
const analytiker = (f: SelskapData["g"]["fund"]) => { const v = f?.eps?.["+1y"]?.growth; return typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1 ? v * 100 : null; };
const kapital = (p: ReturnType<typeof basis>["p"]) => { const e = ek(p ?? undefined), g = nettogjeld(p ?? undefined); return e !== null && g !== null ? e + g : null; };

/** Kortet slik det var da du bestemte deg, og hva som har skjedd siden. */
function Laast({ k, t, d }: { k: Kort; t: Tilstand; d: SelskapData }) {
  const s = k.snap!, x = k.data, v = x.verdi!, r = resultat(v, s.kurs), u = utfallForKort(t, k, t.today);
  const fa = x.fv?.g !== undefined && x.fv.pe !== undefined && x.fv.ar !== undefined && s.tall.pe ? forventet({ g: x.fv.g, peNa: s.tall.pe, peSlutt: x.fv.pe, ar: x.fv.ar, utbytte: s.tall.dy ?? 0 }) : null;
  const va = v.metode === "vekst" ? vekstAvkastning(v, v.scenarier.normal, s.kurs) : null;
  const navn = (id: string) => d.tall.find((y) => y.id === id);
  const fasit = t.vurderinger.filter((y) => y.kort_id === k.id), an = t.anslag.filter((a) => a.kort_id === k.id), h = t.handler.filter((y) => y.kort_id === k.id), ord = t.ordre.filter((o) => o.kort_id === k.id);
  return (
    <>
      <section className="g-boks g-resultat"><h2>{k.status === "handlet" ? (h.length ? "Du kjøpte" : ord.some((o) => o.status === "venter") ? "Ordren din venter" : "Ordren gikk ikke gjennom") : "Du stod over"} {dato(k.avgjortDag, true)}</h2>
        <div className="g-kpi"><div><span>Aksjen siden</span><b className="m">{endring(u.ret)}</b></div><div><span>OSEBX siden</span><b className="m">{endring(u.idx)}</b></div><div><span>Kortet fikk</span><b className="m">{k.siste} <em>av 10</em></b></div><div><span>Verdien din</span><b className="m">{s.verdi === null ? "–" : `${kurs(s.verdi)} kr`}</b><small>Kursen var {kurs(k.kurs)} kr</small></div></div>
        <ul className="g-liste">
          {an.map((a) => <li key={a.id}><span className="g-rad"><span>Du sa {nf(a.p)} % for at aksjen slår OSEBX på {a.dager === 91 ? "3" : "12"} måneder</span></span><em>{a.utfall === null ? `Fasit ${dato(a.slutt, true)}` : `${a.utfall ? "Den slo indeksen" : "Den tapte"}: ${endring(a.ret)} mot ${endring(a.idx)}`}</em></li>)}
          {h.map((y) => <li key={`h${y.id}`}><span className="g-rad"><span>{y.side === "kjøp" ? "Kjøpte" : "Solgte"} {nf(y.qty)} aksjer til {kurs(y.price)} kr</span></span><em>{dato(y.day, true)}</em></li>)}
          {fasit.map((y) => <li key={`v${y.id}`}><Link href={`/spill/vurdering/${y.id}`}><span>{y.tittel}</span></Link><em>{y.svart ? (y.utfall?.rute ? RUTER[y.utfall.rute as Rute].navn : "Besvart") : `Svar innen ${dato(y.due)}`}</em></li>)}
        </ul></section>
      <section className="g-boks"><h2>Analysen, slik du skrev den</h2>
        <dl className="g-lest">
          {x.type && <><dt>Type selskap</dt><dd>{typeNavn(x.type)}{s.kvalitet ? `. Oppfylte ${s.kvalitet.ok} av ${s.kvalitet.av} krav til kvalitet` : ""}{s.magisk ? `, nummer ${s.magisk} i den magiske formelen` : ""}.</dd></>}
          <dt>Forretningsmodell</dt><dd>{x.modell}</dd>
          <dt>Regnskapet</dt><dd><ul>{(Object.keys(x.tall ?? {}).filter((id) => x.tall![id]).length ? Object.keys(x.tall!).filter((id) => x.tall![id]) : kortTall(s.bank)).map((id) => <li key={id}><b>{navn(id)?.navn ?? id}: <span className="m">{vis(s.tall[id] ?? null, navn(id)?.enhet ?? "x", s.valuta)}</span></b> {x.tall?.[id]}</li>)}</ul></dd>
          {s.varsler.length > 0 && <><dt>Varseltegn</dt><dd>{s.varsler.map((y) => y.navn).join(", ")}. {x.varsel}</dd></>}
          <dt>Verdien</dt><dd>{metodenavn(v.metode)}: svak {kurs(r.per.svak)}, normal {kurs(r.per.normal)}, sterk {kurs(r.per.sterk)} kr. Vektet {kurs(s.verdi)} kr, sikkerhetsmargin {prosent(s.margin)}.{va !== null ? ` Normalscenarioet ga ${prosent(va)} i året til kursen du så.` : ""} {x.verdiTekst}</dd>
          {fa && <><dt>Forventet avkastning</dt><dd>{prosent(fa.noyaktig)} i året med {prosent(x.fv!.g)} vekst og P/E {nf(x.fv!.pe, 1)} om {nf(x.fv!.ar)} år.</dd></>}
          <dt>Mot {s.konkurrent?.navn ?? "konkurrenten"}</dt><dd>{x.konkurrentTekst}</dd>
          <dt>Hva kan gå galt</dt><dd><ol><li>{x.grunn1}</li><li>{x.grunn2}</li></ol></dd>
          <dt>Sannsynlighet</dt><dd>{x.p91} % på 3 måneder og {x.p365} % på 12 måneder. {x.pTekst}</dd>
          <dt>Salgsregel</dt><dd>{x.salg} Vurder på nytt under {kurs(x.under)} kr og over {kurs(x.over)} kr.</dd>
          <dt>Størrelse</dt><dd>{x.vekt} % av kontoen. {x.vektTekst}</dd>
        </dl></section>
      {k.sensor && <section className="g-boks"><h2>Sensoren</h2><SensorListe s={k.sensor} /><div className="g-mot"><h3>Motargumentet</h3><p>{k.sensor.motargument}</p>{k.svarMot && <p className="g-svar"><b>Svaret ditt:</b> {k.svarMot}</p>}</div></section>}
      <p className="g-hjelp">Kurs og tall er fra {dato(s.dato, true)}. <Link href={`/spill/aksje/${k.symbol}`}>Se tallene nå</Link>. {tick(k.symbol)}</p>
    </>
  );
}
