import { NextResponse } from "next/server";
import { authed, deny } from "@/lib/notes";
import { instrumenter, vdb } from "@/lib/term/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const feil = (error: string) => NextResponse.json({ error }, { status: 400 });

// Egne varsler. Innsamlingen sjekker dem hvert 15. minutt i børstiden (collectors/alerts.py).
export async function POST(req: Request) {
  if (!(await authed())) return deny();
  const b = await req.json().catch(() => ({}));
  const symbol = String(b.symbol ?? "").trim().toUpperCase(), type = String(b.type ?? ""), verdi = Number(b.verdi);
  if (!/^[A-Z0-9^][A-Z0-9.\-^=]{0,19}$/.test(symbol)) return feil("Velg en aksje først.");
  if (!["over", "under", "dag"].includes(type)) return feil("Velg hva varselet skal gjelde.");
  if (!Number.isFinite(verdi) || verdi <= 0 || verdi > 1e8 || (type === "dag" && (verdi < 0.5 || verdi > 50))) return feil(type === "dag" ? "Prosenten må være mellom 0,5 og 50." : "Skriv en kurs som er høyere enn null.");
  const navn = (await instrumenter()).find((i) => i.s === symbol)?.navn;
  // Innsamlingen har bare kurser for det terminalen følger
  if (!navn) return feil("Terminalen henter ikke kurser for denne aksjen. Legg den til i watchlisten først.");
  const q = await vdb();
  const [n] = (await q`SELECT count(*)::int AS n FROM term_varsel WHERE aktiv`) as { n: number }[];
  if (Number(n.n) >= 50) return feil("Du kan ha 50 varsler på én gang. Slett noen først.");
  await q`INSERT INTO term_varsel (symbol, navn, type, verdi, notat) VALUES (${symbol}, ${navn}, ${type}, ${verdi}, ${String(b.notat ?? "").trim().slice(0, 200) || null})`;
  return NextResponse.json({ ok: true });
}
export async function DELETE(req: Request) {
  if (!(await authed())) return deny();
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return feil("Mangler varsel.");
  const q = await vdb();
  await q`DELETE FROM term_varsel WHERE id = ${id}`;
  return NextResponse.json({ ok: true });
}
