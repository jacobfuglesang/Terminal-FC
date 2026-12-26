import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Ovingskort from "@/components/spill/opplaring/Kort";
import Oppdrag from "@/components/spill/opplaring/Oppdrag";
import { authed } from "@/lib/notes";
import { kortRad, type Row, sdb, tick } from "@/lib/spill/base";
import { finnOppdrag, HOVED, PROVE } from "@/lib/spill/opplaring/alle";
import { apent, tilgang } from "@/lib/spill/opplaring/lager";
import { ovingskort } from "@/lib/spill/opplaring/typer";
import { GOD_BESLUTNING, PROVEFORSOK } from "@/lib/spill/regler";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: P) { return { title: finnOppdrag((await params).id)?.tittel ?? "Opplæring" }; }

export default async function OppdragSide({ params }: P) {
  if (!(await authed())) redirect("/login?neste=/spill/opplaring");
  const id = (await params).id, o = finnOppdrag(id);
  if (!o) notFound();
  const t = await tilgang();
  if (!apent(t, id)) redirect("/spill/opplaring");
  if (id !== PROVE.id) return <Oppdrag key={id} id={id} start={t.alle[id] ?? null} alle={t.alle} bestatt={t.bestatt} />;

  // Sluttprøven: et ekte kort. Kortene lages og rettes på de vanlige sidene.
  const q = await sdb();
  const kort = ((await q`SELECT k.*, NULL AS avgjort_dag, s.name AS navn FROM spill_kort k LEFT JOIN spill_stocks s ON s.symbol = k.symbol ORDER BY k.id DESC`) as Row[]).map((r) => ({ ...kortRad(r), navn: String(r.navn ?? tick(String(r.symbol))) }));
  return (
    <div className="g-oppdragside">
      <p className="g-sti"><Link href="/spill/opplaring">Opplæring</Link> / Oppdrag 9 av 9</p>
      <p className="g-historie">{o.historie}</p>
      <section className={`g-boks g-osteg${t.bestatt ? " g-resultat" : ""}`}><header><h1>{t.bestatt ? "Sluttprøven er bestått" : "Sluttprøven"}</h1></header>
        {t.bestatt ? <><p>Hele spillet er åpent. Kortet du laget, følger med. Når sesongen har startet, kan du bestemme deg for å kjøpe eller stå over.</p><p><Link className="g-knapp stor" href="/spill">Gå til spillet</Link></p></> : <>
          <p>Lag et helt kjøpskort om en ekte aksje. Får det minst <b>{GOD_BESLUTNING} av 10 poeng</b>, har du bestått, og resten av spillet åpner.</p>
          <ul className="g-punkter"><li><b>Velg et selskap du kan forklare.</b> En butikkjede, et teleselskap eller en matprodusent er lettere enn en bank. Banker har andre tall.</li><li><b>Bruk hjelpen.</b> Hver del av kortet har en boks med framgangsmåte, et ferdig eksempel og ordene du møter.</li><li><b>Du kan prøve igjen.</b> Sensoren forklarer hva som mangler. Du har {PROVEFORSOK} forsøk på hvert kort, og kan lage så mange kort du vil.</li><li><b>Poengene gjelder analysen.</b> Du kan bestå selv om du kommer fram til at aksjen er for dyr.</li></ul>
          <p><Link className={`g-knapp stor${kort.length ? " to" : ""}`} href="/spill/aksjer">{kort.length ? "Velg en annen aksje" : "Velg en aksje"}</Link></p></>}
      </section>
      {kort.length > 0 && <section className="g-boks"><h2>Kortene dine</h2><ul className="g-liste">{kort.map((k) => <li key={k.id}><Link href={`/spill/kort/${k.id}`}><b>{k.navn}</b><span>{k.siste === null ? "Ikke levert ennå. Fortsett der du slapp" : k.siste >= GOD_BESLUTNING ? "Bestått" : `${k.siste} av 10. Rett hullene og lever på nytt`}</span></Link><em>{k.forsok ? `${k.forsok} av ${PROVEFORSOK} forsøk` : "Utkast"}</em></li>)}</ul></section>}
      <details className="g-boks"><summary>Se øvingskortet ditt for Fjellvik</summary><Ovingskort k={ovingskort(HOVED, t.alle)} /></details>
    </div>
  );
}
