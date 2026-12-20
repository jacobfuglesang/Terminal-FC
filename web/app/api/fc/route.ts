import { NextResponse } from "next/server";
import { courseSections } from "@/lib/course";
import { gather, liveTiles } from "@/lib/fc";
import { searchKnowledge } from "@/lib/knowledge";
import { chat } from "@/lib/llm";
import { authed, deny } from "@/lib/notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Tallene rundt ringen (hentes på nytt hvert minutt mens kommandosenteret er åpent)
export async function GET() {
  if (!(await authed())) return deny();
  return NextResponse.json({ tiles: await liveTiles(), at: new Date().toISOString() });
}

const SYSTEM =
  "Du er FC, stemmeassistenten i en privat aksjeterminal (Terminal FC). Ikke tiltal brukeren med navn. " +
  "Svar på norsk bokmål, muntlig, varmt og konkret. Hold det kort: helst under 120 ord, aldri over 220, fordi svaret kan bli lest høyt. " +
  "Kortene på skjermen (grafer, tabeller, nyheter, kalender) viser allerede tallene fra terminalen. Ikke ramse opp alle tallene; trekk fram det viktigste, " +
  "forklar hva det betyr og hva som henger sammen, og henvis gjerne til kortene («se grafen»). " +
  "Bruk bare tall som står i dataene. Hvis dataene ikke dekker spørsmålet, si det kort. " +
  "Gi aldri kjøps- eller salgsråd, egne kursmål eller personlige investeringsråd. Analytikeres kursmål kan nevnes som deres meninger. " +
  "Porteføljen oppgis bare i prosent; nevn aldri kronebeløp. " +
  "Bruk aksjekurset og kunnskapsbanken til å forklare begreper, og si fra når noe bygger på dem. " +
  "Skriv vanlig tekst med korte avsnitt eller noen få kulepunkter. Ingen tabeller og ingen overskrifter.";

export async function POST(req: Request) {
  if (!(await authed())) return deny();
  const body = await req.json().catch(() => ({}));
  const question = String(body.question ?? "").trim().slice(0, 500);
  if (question.length < 2) return NextResponse.json({ error: "Spør om noe." }, { status: 400 });

  let got: Awaited<ReturnType<typeof gather>>;
  let notes: Awaited<ReturnType<typeof searchKnowledge>>;
  try {
    [got, notes] = await Promise.all([gather(question), searchKnowledge(question, 6)]);
  } catch {
    return NextResponse.json({ error: "Fikk ikke hentet data fra terminalen akkurat nå. Prøv igjen om litt.", cards: [] }, { status: 500 });
  }
  const { cards, context, topic } = got;
  const course = courseSections(question, 2200);
  const kb = notes.filter((n) => n.kind !== "kurs").slice(0, 3).map((n) => `### ${n.title}\n${n.body.slice(0, 600)}`).join("\n\n");
  const user = [
    `DATA FRA TERMINALEN (tema: ${topic}):\n${context.slice(0, 10000)}`,
    course.text ? `FRA AKSJEKURSET (fast kunnskap, eksemplene er ikke markedstall):\n${course.text}` : "",
    kb ? `FRA KUNNSKAPSBANKEN (bakgrunn, ikke dagens tall):\n${kb}` : "",
    `SPØRSMÅL: ${question}`,
  ].filter(Boolean).join("\n\n");

  const r = await chat(SYSTEM, user, 900);
  if ("error" in r) return NextResponse.json({ error: r.error, cards }, { status: r.status });
  return NextResponse.json({ answer: r.text, model: r.model, cards, topic, used: course.titles.map((t) => `Kurs: ${t}`).concat(notes.filter((n) => n.kind !== "kurs").slice(0, 3).map((n) => n.title)) });
}
