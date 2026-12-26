import { nf } from "@/components/spill/vis";
import { FASIT_DAGER, GOD_BESLUTNING, KORTFORSOK, KURSFALL_PCT, KURTASJE_MIN, KURTASJE_PCT, LIKVIDITET_PCT, LIMIT_DAGER, MAKS_VEKT, RENTE_FRADRAG, START_KONTANTER, VURDER_FRIST } from "@/lib/spill/regler";
import { slippInn } from "@/lib/spill/opplaring/lager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Regler" };
const p = (v: number) => String(v).replace(".", ",");

export default async function Regler() {
  await slippInn();
  const R: [string, string][] = [
    ["Opplæringen", `Spillet åpner når du har bestått ni oppdrag. Det siste er et kjøpskort om en ekte aksje med minst ${GOD_BESLUTNING} av 10 poeng. Etterpå kan du ta oppdragene om igjen når du vil, og alt lagres automatisk.`],
    ["Aksjene", "På nivå 1 kan du handle 25 av de mest omsatte aksjene på Oslo Børs. Olje, shipping, laks, metaller og andre sykliske bransjer er holdt utenfor, fordi Compounding Quality unngår dem. De låses opp på nivå 2, og er skjult i listen til du ber om dem."],
    ["Startkapital", `${nf(START_KONTANTER)} fiktive kroner. Porteføljen følger med fra sesong til sesong, bare poengene nullstilles.`],
    ["Kurser", "Ekte kurser fra Yahoo Finance, 15 minutter forsinket. De hentes hvert 15. minutt når børsen er åpen."],
    ["Markedsordre", "Går med en gang når børsen er åpen og kursen er fersk. Ellers går den til første kurs neste handelsdag."],
    ["Limitordre", `Sjekkes mot hver kurs som hentes, og varer i ${LIMIT_DAGER} dager. Har innhentingen stått en dag, brukes dagens høyeste og laveste kurs.`],
    ["Kurtasje", `${p(KURTASJE_PCT)} %, minst ${KURTASJE_MIN} kr, som Nordnet Normal.`],
    ["Spread", "0,1 % for aksjer som omsettes for over 100 millioner om dagen, 0,2 % over 20 millioner, 0,4 % over 5 millioner og 0,8 % under det."],
    ["Størrelse", `Høyst ${MAKS_VEKT} % av kontoen i én aksje når du kjøper. 3–6 % er vanlig hos Compounding Quality. En vinner kan vokse forbi ${MAKS_VEKT} % av seg selv. En ordre kan være høyst ${LIKVIDITET_PCT} % av aksjens normale dagsomsetning. Ingen belåning eller short.`],
    ["Kontanter", `Gir styringsrenten minus ${RENTE_FRADRAG} prosentpoeng, regnet per dag.`],
    ["Utbytte og splitt", "Utbytte settes på kontoen på eks-dagen, uten skatt. Splitt justeres automatisk. Fisjoner og oppkjøp må sjekkes mot børsmeldingen, for der kan gratisdata bomme."],
    ["Referanse", "OSEBX, som er en indeks med utbytte medregnet."],
  ];
  const P: [string, string][] = [
    ["Meravkastning, 0–300", "Avkastningen mot OSEBX, justert for hvor mye kontoen svinger med indeksen (beta) og for større fall fra toppen enn indeksen. 150 er midt på. Tidlig i sesongen holdes tallet nær midten."],
    ["Kjøpskortene, 0–300", "Snittet fra sensoren ganger 27, pluss 3 poeng per oppdrag (høyst 30)."],
    ["Treffsikkerhet, 0–200", "Brier-poeng på anslagene som ble avgjort i sesongen, også fra tidsmaskinen. 100 er som å si 50 % hver gang."],
    ["Disiplin, 0–200", `Starter på 200. Trekk: 15 for en vurdering etter fristen, 20 for å bryte din egen regel, 20 for å selge innen 30 dager uten at tesen er brutt eller verdien nådd, 20–40 for høy omsetning og 20 for å selge vinnere oftere enn tapere.`],
  ];
  const L = (x: [string, string][]) => <dl className="g-lest">{x.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>;
  return (
    <div className="g-smal">
      <div className="g-tittel"><h1>Regler</h1><p>Slik virker spillet, og hvorfor.</p></div>
      <section className="g-boks"><h2>Handel</h2>{L(R)}</section>
      <section className="g-boks"><h2>Investorpoeng, 0–1000 per sesong</h2>{L(P)}<p className="g-hjelp">En heldig sesong med svake kort gir middels poeng. En uheldig sesong med gode kort og gode anslag kan gi mange.</p></section>
      <section className="g-boks"><h2>Kortene og fasiten</h2>{L([
        ["Sensoren", `KI leser analysen og gir 0–2 poeng på fem deler. Faste regler setter et tak, for eksempel hvis du glemmer gjelden. Du kan levere ${KORTFORSOK} ganger. Svarer ikke KI-en, brukes bare reglene, og da er 8 poeng det høyeste.`],
        ["Ingen råd", "Sensoren sier aldri om du skal kjøpe eller selge, og den viser ikke kursmål."],
        ["Fasit", `Etter ${FASIT_DAGER.join(", ")} dager. Et kort med minst ${GOD_BESLUTNING} poeng er en god beslutning. Godt utfall av andre grunner enn dine teller som flaks.`],
        ["Vurderinger", `Når det kommer en kvartalsrapport eller viktig melding, kursen faller ${KURSFALL_PCT} % eller når grensene i kortet. Du har ${VURDER_FRIST} dager på deg.`],
      ])}</section>
      <section className="g-boks"><h2>Kvalitet og sjekklister</h2>{L([
        ["Kravene til kvalitet", "Fjorten krav fra Compounding Quality, like for alle selskaper: lønnsomhet, kontantstrøm, kapitalbehov, vekst, gjeld og antall aksjer. Kan et krav ikke regnes ut, for eksempel bruttomargin i en bank, teller det ikke med."],
        ["Verdien", "Hovedmetoden er vekstmodellen: vekst i resultat per aksje, utbytte og P/E til slutt gir årlig avkastning, målt mot 10 %. Omvendt DCF viser veksten kursen krever, med 10 % krav og 3 % evig vekst."],
        ["Magisk plass", "Joel Greenblatts formel. Alle selskapene rangeres på driftsresultat av selskapsverdien og på kapitalavkastning, og plassene legges sammen. Finans, eiendom, kraft og selskaper med driftsunderskudd er ikke med."],
        ["Hva de brukes til", "Å finne selskaper du vil undersøke. De gir ingen poeng i seg selv. Bryter selskapet mange krav eller er syklisk, må du skrive hvorfor du likevel ser på det, ellers trekker sensoren."],
      ])}<p className="g-hjelp">Kilder: <a href="https://www.compoundingquality.net" target="_blank" rel="noopener noreferrer">Compounding Quality</a>, <a href="https://openaccess.nhh.no/nhh-xmlui/handle/11250/3052180" target="_blank" rel="noopener noreferrer">NHH-oppgaven om den magiske formelen på Oslo Børs</a> og kapittel 28–36 i kurset.</p></section>
      <section className="g-boks"><h2>Hvorfor spillet er så rolig</h2><p>I en studie av 66 465 husholdninger tjente de som handlet mest 11,4 % i året, mens markedet ga 17,9 %. Et annet forsøk fant at konfetti og merker for handler økte handelen med rundt 5 %. Derfor får du ingen belønning for å handle, og tallene har ikke grønne og røde farger.</p>
        <p className="g-hjelp">Kilder: <a href="https://econpapers.repec.org/RePEc:bla:jfinan:v:55:y:2000:i:2:p:773-806" target="_blank" rel="noopener noreferrer">Barber og Odean (2000)</a>, <a href="https://pubsonline.informs.org/doi/epdf/10.1287/mnsc.2022.02650" target="_blank" rel="noopener noreferrer">Chapkovski mfl., Management Science</a>, <a href="https://faculty.haas.berkeley.edu/odean/papers/disposition/disposition.html" target="_blank" rel="noopener noreferrer">Odean (1998) om disposisjonseffekten</a> og <a href="https://www.nordnet.no/prisliste" target="_blank" rel="noopener noreferrer">Nordnets prisliste</a>.</p></section>
      <section className="g-boks"><h2>Det spillet ikke kan</h2><ul><li>Tre måneder er for kort til å skille ferdighet fra flaks. Derfor vises usikkerheten alltid.</li><li>Fiktive penger kjennes ikke som ekte penger. Det er lettere å være rolig her enn med egne sparepenger.</li><li>Gratisdata har feil av og til. Uvanlige tall er merket, og viktige tall bør du sjekke i rapporten.</li><li>Nivå 3 og 4 (utenlandske aksjer, short og belåning) er planlagt, men ikke bygget.</li></ul></section>
    </div>
  );
}
