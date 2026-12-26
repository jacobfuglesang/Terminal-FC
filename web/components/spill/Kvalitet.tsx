// Kvalitetsfanen på selskapssiden: krav, pengebruk, sjekklister, magisk formel og forventet avkastning. Vises på serveren.
import { basis, erBank, type Tall } from "@/lib/spill/tall";
import { buffett, erSyklisk, type Krav, kvalitet, lynch, type Magisk, pengebruk, telling } from "@/lib/spill/kvalitet";
import type { SelskapData } from "@/lib/spill/selskap";
import Avkastning from "./Avkastning";
import Kap from "./Kap";
import { nf, prosent } from "./vis";

function Liste({ krav }: { krav: Krav[] }) {
  return (
    <ul className="g-krav2">{krav.map((k) => (
      <li key={k.id} data-ok={k.ok === null ? "ukjent" : k.ok ? "ja" : "nei"}>
        <span className="g-tegn" aria-hidden="true">{k.ok === null ? "?" : k.ok ? "✓" : "–"}</span>
        <div><b>{k.navn}</b><small>{k.hvorfor} <Kap id={k.kap} kort /></small></div>
        <div className="g-kv"><span className="m">{k.verdi}</span><small>{k.krav}{k.helst ? `, helst ${k.helst}` : ""}. {k.ok === null ? "Kan ikke regnes ut" : k.ok ? "Oppfylt" : "Ikke oppfylt"}</small></div>
      </li>))}</ul>
  );
}

export default function Kvalitet({ d, rang, analytiker }: { d: SelskapData; rang: Magisk | null; analytiker: number | null }) {
  const g = d.g, bank = erBank(g), k = kvalitet(g), t = telling(k), tall = Object.fromEntries(d.tall.map((x: Tall) => [x.id, x.v])), bu = buffett(g), ly = lynch(g, tall), tb = telling(bu), tl = telling(ly), br = pengebruk(g), b = basis(g);
  if (!g.fund) return <p className="g-tom">Regnskapstallene er ikke hentet ennå.</p>;
  const maks = br ? Math.max(br.cfo, ...br.ut.map((x) => x.v), 1) : 1, val = b.valuta === "NOK" ? "kr" : b.valuta, mill = (v: number) => (Math.abs(v) >= 1e10 ? `${nf(v / 1e9, 0)} mrd.` : Math.abs(v) >= 1e9 ? `${nf(v / 1e9, 1)} mrd.` : `${nf(v / 1e6)} mill.`);
  return (
    <>
      <section className="g-boks"><h2>Kvalitet: {t.ok} av {t.av} krav er oppfylt</h2>
        <p className="g-hjelp">Kravene er fra Compounding Quality og er de samme for alle selskaper. {bank ? "En bank har ikke bruttomargin, ROIC eller fri kontantstrøm i vanlig forstand, så de kravene kan ikke regnes ut. " : ""}De finner selskaper som er verdt å undersøke, men sier ikke noe om prisen. <Kap id="28" /></p>
        {erSyklisk(g) && !bank && <p className="g-merk"><b>Syklisk bransje.</b> Compounding Quality unngår slike selskaper, fordi resultatet følger en pris selskapet ikke styrer. Oppfyller det kravene nå, kan det være fordi året er uvanlig godt. <Kap id="28" kort /></p>}
        <Liste krav={k} /></section>

      {br && br.cfo > 0 && <section className="g-boks"><h2>Hvor ble pengene av?</h2>
        <p className="g-hjelp">Fra {br.fra} til {br.til} ga driften {mill(br.cfo)} {val}. Slik er pengene brukt, som andel av det. <Kap id="29" /></p>
        <ul className="g-bruk">{br.ut.map((x) => <li key={x.navn}><div><b>{x.navn}</b><small>{x.tekst}</small></div><span className="g-stolpe"><i style={{ width: `${Math.max(1, (x.v / maks) * 100)}%` }} /></span><span className="m">{prosent((x.v / br.cfo) * 100, 0)}</span></li>)}</ul>
        <p className="g-hjelp">{br.inn.length ? `I tillegg kom det inn ${br.inn.map((x) => `${mill(x.v)} ${val} fra ${x.navn.toLowerCase()}`).join(" og ")}. ` : ""}Summen blir sjelden 100 %, fordi kontantene endrer seg og Yahoo ikke har alle postene. Leieavdrag og renter kan mangle.</p></section>}

      <div className="g-to">
        <section className="g-boks"><h2>Den magiske formelen</h2>
          {rang ? <><p className="g-stort"><b className="m">Nummer {rang.rang}</b> av {rang.av} selskaper</p><dl className="g-dl"><div><dt>Driftsresultat av selskapsverdien</dt><dd className="m">{prosent(rang.ey)} · nr. {rang.rEy}</dd></div><div><dt>Kapitalavkastning</dt><dd className="m">{prosent(rang.roc)} · nr. {rang.rRoc}</dd></div></dl></> : <p>{bank ? "Banker og forsikring er ikke med i formelen." : "Selskapet er ikke med, fordi driften går med underskudd eller tall mangler."}</p>}
          <p className="g-hjelp">Et lavt nummer betyr at selskapet både er billig og tjener godt på kapitalen akkurat nå. Sykliske selskaper havner høyt på toppen av syklusen. På Oslo Børs forsvant det meste av gevinsten etter handelskostnader. <Kap id="32" /></p></section>
        <section className="g-boks"><h2>Hva kan du vente å tjene?</h2>
          {(tall.pe ?? 0) > 0 ? <Avkastning peNa={tall.pe!} utbytte={tall.dy ?? 0} historisk={tall.epsc ?? null} analytiker={analytiker} krav={10} /> : <p>Regnestykket krever at selskapet går med overskudd.</p>}
          <p className="g-hjelp">Kravet er alltid 10 %. <Kap id="31" /></p></section>
      </div>

      {bu.length > 0 && <details className="g-boks"><summary>Buffett-listen: {tb.ok} av {tb.av} punkter</summary><p className="g-hjelp">Grensene er laget av andre ut fra Buffetts brev og kjøp. Han har ikke gitt ut en slik liste selv. <Kap id="32" /></p><Liste krav={bu} /></details>}
      <details className="g-boks"><summary>Lynch-tallene: {tl.ok} av {tl.av} punkter</summary><p className="g-hjelp">Laget for å finne små, raske voksere til en rimelig pris. <Kap id="32" /></p><Liste krav={ly} /></details>
    </>
  );
}
