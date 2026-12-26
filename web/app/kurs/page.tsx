import Link from "next/link";
import { course, lastOpened, PASS, progress, unlocked, type Progress } from "@/lib/kurs";

export const dynamic = "force-dynamic";

function Status({ id, p, open }: { id: string; p?: Progress; open: boolean }) {
  if (p?.passed) return <span className="k-st k-ok" title={`Bestått med ${p.best} av 5`}>✓ {p.best}/5</span>;
  if (!open) return <span className="k-st k-lock" aria-label="Låst">🔒</span>;
  if (p?.attempts) return <span className="k-st k-try">Ikke bestått ennå</span>;
  if (p?.readPct) return <span className="k-st">{Math.round(p.readPct)} % lest</span>;
  return <span className="k-st k-new" data-id={id}>Ny</span>;
}

export default async function KursOversikt() {
  const c = course();
  const [prog, last] = await Promise.all([progress(), lastOpened()]);
  const passed = c.order.filter((id) => prog[id]?.passed).length;
  const pct = Math.round((passed / c.order.length) * 100);
  const nextId = c.order.find((id) => !prog[id]?.passed) ?? null;
  const resume = last && c.chapters.some((x) => x.id === last.id) && !prog[last.id]?.passed ? last.id : nextId;
  const ch = (id: string) => c.chapters.find((x) => x.id === id)!;

  return (
    <div className="k-home">
      <section className="k-hero">
        <h1>Aksjeanalyse fra grunnen</h1>
        <p>{c.order.length} kapitler fra hva en bedrift er til en fullstendig verdsettelse, kvalitetsinvestering og sjekklister. Hvert kapittel slutter med en quiz på fem spørsmål. Får du minst {PASS} riktige, låses neste kapittel opp. Fremdriften lagres automatisk og følger deg mellom PC og mobil.</p>
        <div className="k-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Fremdrift i kurset"><span style={{ width: `${pct}%` }} /></div>
        <div className="k-barlabel">{passed} av {c.order.length} kapitler bestått · {pct} %</div>
        {resume && (
          <Link className="k-cta" href={`/kurs/${resume}${last && last.id === resume ? "?fra=fortsett" : ""}`}>
            {last ? "Fortsett" : "Start kurset"}: {ch(resume).label} – {ch(resume).title}
            {last && last.id === resume && last.readPct > 0 ? ` (${Math.round(last.readPct)} % lest)` : ""}
          </Link>
        )}
        {!nextId && <p className="k-done">Du har bestått alle kapitlene. Gratulerer!</p>}
      </section>

      {c.intro && (
        <section className="k-part">
          <h2>Start her</h2>
          <ul className="k-list">
            <li><Link href={`/kurs/${c.intro.id}`}><span className="k-lbl">Introduksjon</span><span className="k-ttl">Om kurset og studieplanen</span></Link><span className="k-st">Alltid åpen</span></li>
          </ul>
        </section>
      )}

      {c.parts.map((p) => {
        const done = p.ids.filter((id) => prog[id]?.passed).length;
        return (
          <section key={p.title} className="k-part">
            <h2>{p.title} <span className="k-count">{done}/{p.ids.length}</span></h2>
            <ul className="k-list">
              {p.ids.map((id) => {
                const open = unlocked(id, prog);
                const x = ch(id);
                return (
                  <li key={id} className={open ? "" : "k-locked"}>
                    {open ? (
                      <Link href={`/kurs/${id}`}><span className="k-lbl">{x.label}</span><span className="k-ttl">{x.title}</span></Link>
                    ) : (
                      <span className="k-dis"><span className="k-lbl">{x.label}</span><span className="k-ttl">{x.title}</span></span>
                    )}
                    <Status id={id} p={prog[id]} open={open} />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <section className="k-part">
        <h2>Vedlegg</h2>
        <ul className="k-list">
          {c.appendix.map((a) => (
            <li key={a.id}><Link href={`/kurs/${a.id}`}><span className="k-lbl">Vedlegg</span><span className="k-ttl">{a.title}</span></Link><span className="k-st">Alltid åpen</span></li>
          ))}
        </ul>
      </section>
      <p className="k-foot">Kurset gir ingen kjøps- eller salgsråd. Øvingsmodellen i Excel (Fjellvik) hører til kapittel 23A og 24.</p>
    </div>
  );
}
