import Link from "next/link";
import { notFound } from "next/navigation";
import KursQuiz from "@/components/KursQuiz";
import KursReader from "@/components/KursReader";
import { chapter, course, PASS, progress, render, shuffled, unlocked } from "@/lib/kurs";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ch = chapter(id);
  return { title: ch ? `${ch.label}: ${ch.title} · Aksjekurs` : "Aksjekurs" };
}

export default async function Kapittel({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ fra?: string }> }) {
  const { id } = await params;
  const { fra } = await searchParams;
  const ch = chapter(id);
  if (!ch) notFound();
  const c = course();
  const prog = await progress();
  const i = c.order.indexOf(id);
  const prev = i > 0 ? c.chapters.find((x) => x.id === c.order[i - 1]) ?? null : null;
  const next = i >= 0 && i < c.order.length - 1 ? c.chapters.find((x) => x.id === c.order[i + 1]) ?? null : null;
  const p = prog[id];

  // Fra aksjespillet kan du slå opp i et låst kapittel. Det teller ikke som fremdrift, og quizen er fortsatt låst.
  const laast = !unlocked(id, prog), oppslag = laast && fra === "spill";
  if (laast && !oppslag) {
    return (
      <div className="k-lockpage">
        <div className="k-lockicon" aria-hidden="true">🔒</div>
        <h1>{ch.label}: {ch.title}</h1>
        <p>Dette kapitlet låses opp når du har bestått quizen i {prev?.label} ({prev?.title}) med minst {PASS} av 5 riktige.</p>
        {prev && <Link className="k-cta" href={`/kurs/${prev.id}#quiz`}>Gå til quizen i {prev.label}</Link>}
        <p><Link href="/kurs">Tilbake til oversikten</Link></p>
      </div>
    );
  }

  const html = render(ch.md);
  // Ny stokking for hvert forsøk, så du ikke bare husker plasseringen
  const questions = ch.quiz && !laast ? shuffled(id, (p?.attempts ?? 0) + 1) : [];

  return (
    <div className="k-read">
      <aside className="k-toc" aria-label="Innhold i kapitlet">
        <Link href="/kurs" className="k-tocback">‹ Alle kapitler</Link>
        <div className="k-toctitle">{ch.label}</div>
        <ol>
          {ch.heads.map((h) => <li key={h.id}><a href={`#${h.id}`}>{h.title}</a></li>)}
          {ch.quiz && !laast && <li><a href="#quiz"><b>Quiz</b></a></li>}
        </ol>
        {p?.passed && <div className="k-okbox">Bestått · beste {p.best}/5</div>}
      </aside>
      <article className="k-article">
        <div className="k-crumb">{ch.part && ch.part !== "Vedlegg" ? ch.part : ch.part || "Introduksjon"}</div>
        <h1>{ch.quiz ? `${ch.label}: ` : ""}{ch.title}</h1>
        {oppslag ? <p className="k-okbox">Du slår opp fra aksjespillet. Quizen låses opp når du har bestått {prev?.label}.</p> : <KursReader id={id} resume={fra === "fortsett" ? p?.scroll ?? 0 : 0} />}
        <div className="k-body" dangerouslySetInnerHTML={{ __html: html }} />
        {ch.quiz && !laast && (
          <KursQuiz id={id} questions={questions} passedBefore={!!p?.passed} best={p?.best ?? 0} attempts={p?.attempts ?? 0} need={PASS}
            next={next ? { id: next.id, label: `${next.label}: ${next.title}` } : null} />
        )}
        <nav className="k-nav" aria-label="Neste og forrige kapittel">
          {prev ? <Link href={`/kurs/${prev.id}`}>‹ {prev.label}</Link> : <span />}
          {next && (p?.passed ? <Link href={`/kurs/${next.id}`}>{next.label} ›</Link> : ch.quiz ? <span className="k-navlock">🔒 {next.label}: bestå quizen først</span> : <span />)}
          {!ch.quiz && <Link href="/kurs">Til oversikten</Link>}
        </nav>
      </article>
    </div>
  );
}
