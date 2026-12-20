import { NextResponse } from "next/server";
import { course, kdb, PASS, progress, quizzes, unlocked } from "@/lib/kurs";
import { authed, deny } from "@/lib/notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Fremdriften i kurset. GET: alt. POST {type:"read", id, readPct, scroll} lagrer hvor langt du har lest.
// POST {type:"quiz", id, answers:[tekst]} retter quizen på serveren og låser opp neste kapittel ved bestått.
export async function GET() {
  if (!(await authed())) return deny();
  return NextResponse.json({ progress: await progress() });
}

export async function POST(req: Request) {
  if (!(await authed())) return deny();
  const b = await req.json().catch(() => ({}));
  const id = String(b.id ?? "");
  const c = course();
  if (!c.chapters.some((x) => x.id === id)) return NextResponse.json({ error: "Ukjent kapittel" }, { status: 400 });
  const q = await kdb();

  if (b.type === "read") {
    const pct = Math.max(0, Math.min(100, Number(b.readPct) || 0));
    const scroll = Math.max(0, Math.min(1, Number(b.scroll) || 0));
    await q`INSERT INTO kurs_progress (id, opened_at, read_pct, scroll, updated_at) VALUES (${id}, now(), ${pct}, ${scroll}, now())
      ON CONFLICT (id) DO UPDATE SET read_pct = greatest(kurs_progress.read_pct, ${pct}), scroll = ${scroll},
        opened_at = coalesce(kurs_progress.opened_at, now()), updated_at = now()`;
    return NextResponse.json({ ok: true });
  }

  if (b.type === "quiz") {
    const prog = await progress();
    if (!unlocked(id, prog)) return NextResponse.json({ error: "Kapitlet er ikke låst opp ennå." }, { status: 403 });
    const qs = quizzes()[id];
    if (!qs) return NextResponse.json({ error: "Kapitlet har ingen quiz." }, { status: 400 });
    const answers: string[] = Array.isArray(b.answers) ? b.answers.map((a: unknown) => String(a ?? "")) : [];
    const results = qs.map((x, i) => ({ q: x.q, answer: answers[i] ?? "", correct: x.options[0], ok: answers[i] === x.options[0], why: x.why }));
    const score = results.filter((r) => r.ok).length;
    const passed = score >= PASS;
    await q`INSERT INTO kurs_progress (id, opened_at, best, attempts, last_score, passed_at, updated_at)
      VALUES (${id}, now(), ${score}, 1, ${score}, ${passed ? new Date().toISOString() : null}, now())
      ON CONFLICT (id) DO UPDATE SET best = greatest(kurs_progress.best, ${score}), attempts = kurs_progress.attempts + 1, last_score = ${score},
        passed_at = coalesce(kurs_progress.passed_at, ${passed ? new Date().toISOString() : null}), updated_at = now()`;
    const i = c.order.indexOf(id);
    return NextResponse.json({ score, total: qs.length, passed, need: PASS, results, next: passed && i >= 0 && i < c.order.length - 1 ? c.order[i + 1] : null });
  }

  return NextResponse.json({ error: "Ukjent forespørsel" }, { status: 400 });
}
