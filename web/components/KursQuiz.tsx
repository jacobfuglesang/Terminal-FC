"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Result = { q: string; answer: string; correct: string; ok: boolean; why: string };
type Outcome = { score: number; total: number; passed: boolean; need: number; results: Result[]; next: string | null };

// Quizen nederst i hvert kapittel. Rettes på serveren; minst 4 av 5 låser opp neste kapittel.
export default function KursQuiz({ id, questions, passedBefore, best, attempts, need, next }: {
  id: string; questions: { q: string; options: string[] }[]; passedBefore: boolean; best: number; attempts: number; need: number;
  next: { id: string; label: string } | null;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState<string[]>(() => questions.map(() => ""));
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Outcome | null>(null);
  const [err, setErr] = useState("");
  const all = answers.every(Boolean);

  async function submit() {
    if (!all || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/kurs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "quiz", id, answers }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Noe gikk galt");
      setOut(d);
      router.refresh(); // oppdaterer opplåsing og meny
      setTimeout(() => document.getElementById("quiz-res")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Fikk ikke sendt svarene. Prøv igjen.");
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setOut(null);
    setAnswers(questions.map(() => ""));
    router.refresh(); // nye stokkede alternativer
    document.getElementById("quiz")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <section className="k-quiz" id="quiz" aria-labelledby="quiz-h">
      <h2 id="quiz-h">Quiz: test deg selv</h2>
      <p className="k-quizinfo">
        Fem spørsmål. Du trenger minst {need} riktige for å låse opp neste kapittel.
        {passedBefore ? ` Du har allerede bestått (beste ${best}/5), men kan ta den igjen.` : attempts ? ` Forsøk så langt: ${attempts}.` : ""}
      </p>

      {!out && (
        <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {questions.map((q, i) => (
            <fieldset key={`${i}-${q.q}`} className="k-q">
              <legend><span className="k-qn">{i + 1}</span>{q.q}</legend>
              {q.options.map((o) => (
                <label key={o} className={`k-opt${answers[i] === o ? " on" : ""}`}>
                  <input type="radio" name={`q${i}`} value={o} checked={answers[i] === o}
                    onChange={() => setAnswers((a) => a.map((x, j) => (j === i ? o : x)))} />
                  <span>{o}</span>
                </label>
              ))}
            </fieldset>
          ))}
          {err && <p className="k-err" role="alert">{err}</p>}
          <button type="submit" className="k-btn" disabled={!all || busy}>{busy ? "Retter …" : all ? "Lever svarene" : `Svar på alle (${answers.filter(Boolean).length}/${questions.length})`}</button>
        </form>
      )}

      {out && (
        <div id="quiz-res" className="k-res" aria-live="polite">
          <div className={`k-score ${out.passed ? "k-pass" : "k-fail"}`}>
            <b>{out.score} av {out.total} riktige</b>
            <span>{out.passed ? (out.next ? "Bestått! Neste kapittel er låst opp." : "Bestått! Du har fullført kurset.") : `Du trenger ${out.need} riktige. Les gjennom forklaringene og prøv igjen.`}</span>
          </div>
          <ol className="k-review">
            {out.results.map((r, i) => (
              <li key={i} className={r.ok ? "ok" : "no"}>
                <div className="k-rq">{r.q}</div>
                <div className="k-ra">{r.ok ? "✓ " : "✗ "}Ditt svar: {r.answer || "–"}</div>
                {!r.ok && <div className="k-rc">Riktig: {r.correct}</div>}
                <div className="k-why">{r.why}</div>
              </li>
            ))}
          </ol>
          <div className="k-actions">
            {out.passed && out.next && next && <Link className="k-btn" href={`/kurs/${next.id}`}>Gå videre: {next.label}</Link>}
            {out.passed && !out.next && <Link className="k-btn" href="/kurs">Til oversikten</Link>}
            <button type="button" className="k-btn2" onClick={retry}>{out.passed ? "Ta quizen igjen" : "Prøv igjen"}</button>
          </div>
        </div>
      )}
    </section>
  );
}
