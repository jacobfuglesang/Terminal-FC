import Link from "next/link";
import { notFound } from "next/navigation";
import { VurderingSkjema } from "@/components/spill/Smaa";
import { dato, endring, kurs, prosent } from "@/components/spill/vis";
import { tick } from "@/lib/spill/base";
import { addDays } from "@/lib/spill/motor";
import { RUTER, type Rute } from "@/lib/spill/poeng";
import { GOD_BESLUTNING } from "@/lib/spill/regler";
import { sidetilstand, utfallForKort } from "@/lib/spill/tilstand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Vurdering" };
const HVORFOR = { rapport: "Selskapet har lagt fram en kvartalsrapport. Å holde er også en beslutning, så les den og bestem deg.", melding: "Selskapet har sendt en viktig børsmelding. Endrer den noe i tesen din?", fall: "Et stort fall betyr ikke at du må selge. Spørsmålet er om noe i selskapet har endret seg, eller bare kursen.", pris: "Du skrev i kortet at du skulle vurdere på nytt her." } as const;
const JA = { ja: "Ja", delvis: "Delvis", nei: "Nei" } as Record<string, string>, VALG = { hold: "Holder", mer: "Kjøper mer", selg: "Selger" } as Record<string, string>;

export default async function VurderingSide({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const t = await sidetilstand();
  const v = t.vurderinger.find((x) => x.id === id);
  if (!v) notFound();
  const k = t.kort.find((x) => x.id === v.kort_id) ?? null, navn = t.aksjer[v.symbol]?.name ?? tick(v.symbol), pos = t.konto.positions.find((p) => p.symbol === v.symbol);
  const til = v.type === "fasit" && k?.avgjortDag ? addDays(k.avgjortDag, v.dager ?? 30) : t.today;
  const u = v.utfall ?? (k ? utfallForKort(t, k, til < t.today ? til : t.today) : null);
  const x = k?.data;
  return (
    <div className="g-smal">
      <div className="g-tittel"><p className="g-sti"><Link href="/spill">Oversikt</Link> / <Link href={`/spill/aksje/${v.symbol}`}>{navn}</Link></p><h1>{v.tittel}</h1><p>{v.type === "fasit" ? `${navn}. Kortet ble avgjort ${dato(k?.avgjortDag, true)}.` : HVORFOR[v.type]} {!v.svart && (v.due < t.today ? `Fristen gikk ut ${dato(v.due)}, men svar likevel.` : `Svar innen ${dato(v.due)}.`)}</p>{v.lenke && <p><a href={v.lenke} target="_blank" rel="noopener noreferrer">Les meldingen på Newsweb</a></p>}</div>
      {v.type === "fasit" && u && <section className="g-kpi"><div><span>{navn}</span><b className="m">{endring(u.ret)}</b></div><div><span>OSEBX</span><b className="m">{endring(u.idx)}</b></div><div><span>Kortet fikk</span><b className="m">{k?.siste ?? "–"} <em>av 10</em></b></div></section>}
      {v.type === "fasit" && v.dager === 30 && !v.svart && <p className="g-hjelp">Én måned er mest støy. Se etter om noe i tesen har endret seg, ikke på kursen alene.</p>}
      {v.type !== "fasit" && pos && <section className="g-kpi"><div><span>Kursen nå</span><b className="m">{kurs(pos.price)} kr</b></div><div><span>Siden kjøpet</span><b className="m">{endring(((pos.value + pos.divs) / pos.cost - 1) * 100)}</b></div><div><span>Verdien i kortet</span><b className="m">{k?.snap?.verdi ? `${kurs(k.snap.verdi)} kr` : "–"}</b></div><div><span>Andel av kontoen</span><b className="m">{prosent(pos.weight)}</b></div></section>}
      {x && <section className="g-boks"><h2>Dette skrev du</h2><dl className="g-lest"><dt>Tesen</dt><dd>{x.modell} {x.verdiTekst}</dd><dt>Hva kunne gå galt</dt><dd><ol><li>{x.grunn1}</li><li>{x.grunn2}</li></ol></dd><dt>Salgsregel</dt><dd>{x.salg}</dd>{v.type === "fasit" && <><dt>Sannsynlighet</dt><dd>{x.p91} % på 3 måneder, {x.p365} % på 12 måneder. {x.pTekst}</dd></>}</dl><p><Link href={`/spill/kort/${k!.id}`}>Se hele kortet</Link></p></section>}
      {v.svart ? (
        <>
          {v.utfall?.rute && <section className="g-boks g-resultat"><Ruter rute={v.utfall.rute as Rute} /><h2>{RUTER[v.utfall.rute as Rute].navn}</h2><p>{RUTER[v.utfall.rute as Rute].tekst}</p><p className="g-hjelp">Et kort med minst {GOD_BESLUTNING} poeng regnes som en god beslutning. Var utfallet godt av helt andre grunner enn dine, teller det som flaks.{k?.status === "stå over" ? " Du stod over, så utfallet er godt når aksjen tapte mot indeksen." : ""}</p></section>}
          <section className="g-boks"><h2>Svaret ditt</h2><dl className="g-lest"><dt>{v.type === "fasit" ? "Holdt tesen?" : "Holder tesen?"}</dt><dd>{JA[v.svar?.tese ?? ""] ?? "–"}</dd>{v.svar?.grunner && <><dt>Av grunnene du skrev?</dt><dd>{JA[v.svar.grunner]}</dd></>}{v.svar?.valg && <><dt>Beslutning</dt><dd>{VALG[v.svar.valg]}</dd></>}<dt>{v.type === "fasit" ? "Hva du lærte" : "Hvorfor"}</dt><dd>{v.svar?.laerdom ?? v.svar?.hvorfor}</dd></dl></section>
        </>
      ) : <VurderingSkjema id={v.id} type={v.type} symbol={v.symbol} />}
    </div>
  );
}

function Ruter({ rute }: { rute: Rute }) {
  return <div className="g-ruter" role="img" aria-label={`Ruten er: ${RUTER[rute].navn}`}>{(["ferdighet", "uflaks", "flaks", "fortjent"] as Rute[]).map((r) => <span key={r} className={r === rute ? "on" : ""}>{RUTER[r].navn}</span>)}</div>;
}
