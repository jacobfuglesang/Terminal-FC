import { FJ } from "@/lib/spill/opplaring/selskaper";
import type { ovingskort } from "@/lib/spill/opplaring/typer";
import { resultat } from "@/lib/spill/verdi";
import { kurs, nf, prosent } from "../vis";

const TALLNAVN: [string, string][] = [["omsc", "Omsetningsvekst 6,0 %"], ["roic", "ROIC 11,7 %"], ["fcfm", "FCF-margin 4,3 %"], ["konv", "Fri kontantstrøm delt på resultat 52 %"], ["de", "Gjeld mot egenkapital 45 %"]];
/** Kortet for Fjellvik, slik det fylles ut gjennom oppdrag 1–8. */
export default function Ovingskort({ k }: { k: ReturnType<typeof ovingskort> }) {
  const v = k.verdsettelse, r = v ? resultat(v, FJ.kurs) : null, tall = TALLNAVN.filter(([id]) => k[`tall.${id}`]);
  const del: [number, string, React.ReactNode][] = [
    [1, "Forretningsmodell", k.modell && <>{k.type && <b>{k.type}. </b>}{k.modell}</>],
    [2, "Regnskapet", tall.length > 0 && <ul>{tall.map(([id, n]) => <li key={id}><b>{n}:</b> {k[`tall.${id}`]}</li>)}</ul>],
    [3, "Varseltegn", k.varsel],
    [4, "Verdien", r && r.snitt !== null && <>Svak {kurs(r.per.svak)}, normal {kurs(r.per.normal)}, sterk {kurs(r.per.sterk)} kr. Vektet {kurs(r.snitt)} kr mot kursen {nf(FJ.kurs)} kr, sikkerhetsmargin {prosent(r.margin)}. {k.verdiTekst}</>],
    [5, "Mot Kvernsund Teknikk", k.konkurrentTekst],
    [6, "Hva kan gå galt?", k.grunn1 && <ol><li>{k.grunn1}</li>{k.grunn2 && <li>{k.grunn2}</li>}</ol>],
    [7, "Sannsynlighet", k.p365 && <>{k.p91} på 3 måneder og {k.p365} på 12 måneder. {k.pTekst}</>],
    [8, "Salgsregel", k.salg && <>{k.salg}{k.under && ` Vurder på nytt under ${k.under} og over ${k.over}.`}</>],
    [9, "Størrelse", k.vekt && <>{k.vekt} av kontoen. {k.vektTekst}</>],
  ];
  return <ol className="g-ovkort">{del.map(([n, navn, x]) => <li key={n} className={x ? "ok" : ""}><span className={`g-nr${x ? " ok" : ""}`} aria-hidden="true">{x ? "✓" : n}</span><div><b>{navn}</b><div>{x || <span className="g-dempet">Ikke fylt ut ennå</span>}</div></div></li>)}</ol>;
}
