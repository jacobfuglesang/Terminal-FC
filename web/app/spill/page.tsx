import Link from "next/link";
import Graf from "@/components/spill/Graf";
import { Avbryt, SesongStart } from "@/components/spill/Smaa";
import { dato, datoTid, endring, FARGE, kr, kurs, nf, pp, prosent } from "@/components/spill/vis";
import { tick } from "@/lib/spill/base";
import { dayDiff } from "@/lib/spill/motor";
import { MAKS_VEKT, START_KONTANTER } from "@/lib/spill/regler";
import { OPPDRAG } from "@/lib/spill/oppdrag";
import { type Tilstand, sidetilstand } from "@/lib/spill/tilstand";

export const dynamic = "force-dynamic";

/** Hva tallet betyr, sagt rett ut. De fleste sesonger er for korte til å si noe sikkert. */
export function usikkerhet(s: Tilstand["stat"]): string {
  if (!s.ci) return `Bare ${s.n} ${s.n === 1 ? "handelsdag" : "handelsdager"} så langt. Det sier ingenting om ferdighet ennå.`;
  const [a, b] = s.ci;
  const over = a > 0 ? "Hele intervallet ligger over null, så dette er mer enn tilfeldige svingninger i perioden." : b < 0 ? "Hele intervallet ligger under null, så dette er mer enn uflaks i perioden." : "Intervallet går over null, så dette kan like gjerne være flaks eller uflaks.";
  const ar = s.years && a <= 0 && b >= 0 ? ` Med samme takt må du holde på i ${s.years > 50 ? "over 50" : `omtrent ${Math.max(1, Math.ceil(s.years))}`} år før forskjellen er tydelig.` : "";
  return `95 % usikkerhetsintervall: ${pp(a)} til ${pp(b)} prosentpoeng. ${over}${ar}`;
}

export default async function Oversikt() {
  const t = await sidetilstand();
  if (!t.startDag || !t.sesong) return <Velkommen />;
  const s = t.sesong, k = t.konto;
  const apne = t.vurderinger.filter((v) => !v.svart), venter = t.ordre.filter((o) => o.status === "venter"), utkast = t.kort.filter((x) => x.status === "utkast"), levert = t.kort.filter((x) => x.status === "levert" && x.levert && dayDiff(x.levert.slice(0, 10), t.today) <= 30);
  const igjen = Math.max(0, dayDiff(t.today, s.slutt));
  const graf = (dager: typeof t.dager) => [{ id: "meg", navn: "Kontoen din", farge: FARGE.meg, d: dager.map((d) => d.d), v: dager.map((d) => d.nav) }, { id: "ix", navn: "OSEBX", farge: FARGE.indeks, d: dager.map((d) => d.d), v: dager.map((d) => d.idx) }];
  const gjort = new Set(t.oppdrag.map((o) => o.id)), neste = OPPDRAG.filter((o) => !gjort.has(o.id)).slice(0, 2), nivaa = t.nivaer.find((n) => n.n === t.niva + 1);
  const sisteAvviste = t.ordre.filter((o) => (o.status === "avvist" || o.status === "utløpt" || (o.status === "kansellert" && o.melding !== "Avbrutt av deg.")) && dayDiff(o.placedAt.slice(0, 10), t.today) < 35).slice(0, 3);
  return (
    <>
      <div className="g-tittel"><h1>Sesong {s.nr}</h1><p>{t.aktiv ? `${dato(s.start)} til ${dato(s.slutt, true)} · ${igjen} dager igjen` : `Avsluttet ${dato(s.slutt, true)}`} · Børsen er {t.apen ? "åpen" : "stengt"}</p></div>

      {!t.aktiv && s.resultat && <Slutt t={t} />}

      <section className="g-kpi" aria-label="Status">
        <div><span>Kontoen din</span><b className="m">{kr(k.nav)}</b><small>{kr(k.cash - t.reservert)} ledig{t.reservert ? `, ${kr(t.reservert)} holdt av til ordre` : ""}</small></div>
        <div><span>Mot OSEBX denne sesongen</span><b className="m">{pp(t.stat.excess)} <em>pp.</em></b><small>Du {endring(t.stat.ret)}, indeksen {endring(t.stat.idx)}</small></div>
        <div><span>Investorpoeng</span><b className="m">{t.poeng.total} <em>av 1000</em></b><small>Beslutningene teller mest</small></div>
        <div><span>Nivå</span><b>{t.niva} · {t.nivaer[t.niva - 1].navn}</b><small>{t.nivaer[t.niva - 1].gir}</small></div>
      </section>

      {(apne.length > 0 || utkast.length > 0 || levert.length > 0 || venter.length > 0 || sisteAvviste.length > 0 || (t.aktiv && !k.positions.length && !t.kort.length)) && (
        <section className="g-boks"><h2>Dette venter på deg</h2>
          <ul className="g-liste">
            {apne.map((v) => <li key={`v${v.id}`}><Link href={`/spill/vurdering/${v.id}`}><b>{t.aksjer[v.symbol]?.name ?? tick(v.symbol)}</b><span>{v.tittel}</span></Link><em>{v.due < t.today ? `Fristen gikk ut ${dato(v.due)}` : `Svar innen ${dato(v.due)}`}</em></li>)}
            {levert.map((x) => <li key={`l${x.id}`}><Link href={`/spill/kort/${x.id}`}><b>{t.aksjer[x.symbol]?.name ?? tick(x.symbol)}</b><span>Kortet er vurdert til {x.siste} av 10. Kjøp eller stå over?</span></Link></li>)}
            {utkast.map((x) => <li key={`u${x.id}`}><Link href={`/spill/kort/${x.id}`}><b>{t.aksjer[x.symbol]?.name ?? tick(x.symbol)}</b><span>Kjøpskortet er ikke ferdig</span></Link></li>)}
            {venter.map((o) => <li key={`o${o.id}`}><span className="g-rad"><b>{t.aksjer[o.symbol]?.name ?? tick(o.symbol)}</b><span>{o.side === "kjøp" ? "Kjøp" : "Salg"} av {nf(o.qty)} aksjer {o.type === "limit" ? `til ${kurs(o.limit)} kr eller bedre, til ${dato(o.expires)}` : "til første kurs når børsen åpner"}</span></span><em><Avbryt id={o.id} /></em></li>)}
            {sisteAvviste.map((o) => <li key={`a${o.id}`}><span className="g-rad"><b>{t.aksjer[o.symbol]?.name ?? tick(o.symbol)}</b><span>Ordren ble ikke gjennomført. {o.melding}</span></span></li>)}
            {t.aktiv && !k.positions.length && !t.kort.length && <li><Link href="/spill/aksjer"><b>Finn et selskap</b><span>Velg en aksje og lag ditt første kjøpskort</span></Link></li>}
          </ul>
        </section>
      )}

      <section className="g-boks"><h2>Kontoen mot OSEBX</h2>
        {t.dager.length > 1 ? <Graf navn="Kontoen din mot OSEBX siden sesongstart" serier={graf(t.dager)} perioder={["Alt"]} hoyde={240} /> : <div className="g-tom">Grafen starter etter første handelsdag.</div>}
        <p className="g-hjelp">{usikkerhet(t.stat)}</p>
      </section>

      <div className="g-to">
        <section className="g-boks"><h2>Porteføljen</h2>
          {k.positions.length ? (
            <div className="g-rull"><table className="g-tab"><thead><tr><th>Aksje</th><th className="t-h">Andel</th><th className="t-h">Verdi</th><th className="t-h">Siden kjøpet</th></tr></thead><tbody>
              {k.positions.map((p) => <tr key={p.symbol}><td><Link href={`/spill/aksje/${p.symbol}`}>{t.aksjer[p.symbol]?.name ?? tick(p.symbol)}</Link>{p.weight > MAKS_VEKT && <small>Har vokst over {MAKS_VEKT} %</small>}</td><td className="t-h m">{prosent(p.weight)}</td><td className="t-h m">{kr(p.value)}</td><td className="t-h m">{endring(((p.value + p.divs) / p.cost - 1) * 100)}</td></tr>)}
              <tr><td>Kontanter<small>{prosent(Math.max(0, t.styringsrente - 1), 2)} rente i året</small></td><td className="t-h m">{prosent((k.cash / k.nav) * 100)}</td><td className="t-h m">{kr(k.cash)}</td><td className="t-h m" /></tr>
            </tbody></table></div>
          ) : <p className="g-hjelp">Du eier ingen aksjer. Kontantene gir {prosent(Math.max(0, t.styringsrente - 1), 2)} rente i året mens du venter, så det koster lite å være tålmodig.</p>}
          {k.positions.length > 0 && <p className="g-hjelp">Avkastningen er med utbytte og kurtasje. Kurser fra {datoTid(t.kurser[k.positions[0].symbol]?.time)}.</p>}
        </section>
        <section className="g-boks"><h2>Investorpoeng</h2><Poengliste t={t} /></section>
      </div>

      <div className="g-to">
        <section className="g-boks"><h2>Neste nivå</h2>
          {nivaa ? <><p><b>{nivaa.n} · {nivaa.navn}.</b> {nivaa.gir}.{!nivaa.bygget && " Dette nivået er planlagt, men ikke bygget ennå."}</p><ul className="g-krav">{nivaa.krav.map((x) => <li key={x.tekst} className={x.ok ? "ok" : ""}>{x.tekst}<span className="m">{x.na}</span></li>)}</ul></> : <p>Du er på høyeste nivå.</p>}
        </section>
        <section className="g-boks"><h2>Oppdrag</h2>{neste.length ? <ul className="g-liste">{neste.map((o) => <li key={o.id}><Link href="/spill/oppdrag"><b>{o.tittel}</b><span>{o.tekst}</span></Link></li>)}</ul> : <p>Alle oppdragene er fullført.</p>}<p className="g-hjelp">{gjort.size} av {OPPDRAG.length} fullført</p></section>
      </div>

      <details className="g-boks"><summary>Reglene du skrev for sesongen</summary><p className="g-sitat">{s.regler.strategi}</p><p>Høyst {s.regler.maksKjopPerMnd} kjøp per måned, minst {s.regler.minMargin} % sikkerhetsmargin og høyst {s.regler.maksVekt} % i én aksje.</p></details>
    </>
  );
}

function Poengliste({ t }: { t: Tilstand }) {
  const d = [["Meravkastning", t.poeng.meravkastning], ["Kjøpskortene", t.poeng.kort], ["Treffsikkerhet", t.poeng.treff], ["Disiplin", t.poeng.disiplin]] as const;
  return <><ul className="g-krit">{d.map(([n, x]) => <li key={n}><span>{n}</span><span className="g-maler" role="img" aria-label={`${x.poeng} av ${x.maks}`}><i style={{ width: `${(x.poeng / x.maks) * 100}%` }} /></span><b className="m">{x.poeng}/{x.maks}</b><small>{x.tekst}</small></li>)}</ul>{t.poeng.disiplin.trekk.length > 0 && <details><summary>Se trekkene</summary><ul className="g-hull">{t.poeng.disiplin.trekk.map((x, i) => <li key={i}>{x.tekst}: −{x.poeng}</li>)}</ul></details>}</>;
}

function Slutt({ t }: { t: Tilstand }) {
  const s = t.sesong!, r = s.resultat!;
  return (
    <section className="g-boks g-resultat"><h2>Sesong {s.nr} er ferdig: {r.poeng} av 1000 poeng</h2>
      <p>Kontoen ga {endring(r.ret)}, mens OSEBX ga {endring(r.idx)}. {r.ci ? `Usikkerheten er ${pp(r.ci[0])} til ${pp(r.ci[1])} prosentpoeng, ${r.ci[0] < 0 && r.ci[1] > 0 ? "så én sesong kan ikke skille ferdighet fra flaks." : "så forskjellen er større enn vanlige svingninger."}` : ""}</p>
      <ul className="g-krit">{r.deler.map((x) => <li key={x.navn}><span>{x.navn}</span><span className="g-maler" role="img" aria-label={`${x.poeng} av ${x.maks}`}><i style={{ width: `${(x.poeng / x.maks) * 100}%` }} /></span><b className="m">{x.poeng}/{x.maks}</b><small>{x.tekst}</small></li>)}</ul>
      <p>Skriv <Link href="/spill/rapport#brev">brevet om sesongen</Link> før du starter en ny. Porteføljen beholdes, men poengene nullstilles. Du kan selge mellom sesongene, men ikke kjøpe.</p>
      <SesongStart nr={s.nr + 1} strategi={s.regler.strategi} />
    </section>
  );
}

function Velkommen() {
  return (
    <div className="g-smal">
      <div className="g-tittel"><h1>Klar for ekte aksjer</h1><p>Opplæringen er bestått. Du får {kr(START_KONTANTER)} i fiktive penger og ekte aksjer på Oslo Børs.</p></div>
      <ol className="g-slik">
        <li><b>Finn et selskap.</b> Alle nøkkeltall, regnskapet og kvartalsrapportene ligger på selskapssiden.</li>
        <li><b>Skriv et kjøpskort.</b> Kjøpsknappen er låst til analysen er ferdig. En AI-sensor gir den 0–10 poeng og finner hullene.</li>
        <li><b>Kjøp eller stå over.</b> Begge deler er beslutninger, og begge blir målt.</li>
        <li><b>Få fasit.</b> Etter 1, 3 og 12 måneder ser du om du hadde rett, og om det var av de riktige grunnene.</li>
      </ol>
      <p className="g-hjelp">Poengene måler hvor gode beslutningene er. Du får ingen belønning for å handle mye. <Link href="/spill/regler">Les alle reglene</Link>, eller varm opp i <Link href="/spill/tidsmaskin">tidsmaskinen</Link>.</p>
      <SesongStart nr={1} />
    </div>
  );
}
