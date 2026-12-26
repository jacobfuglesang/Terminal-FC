"use client";
/** Sender en handling til spillet. Kaster en feil med norsk tekst når noe går galt. */
export async function send<T = Record<string, unknown>>(b: Record<string, unknown>): Promise<T> {
  let r: Response;
  try {
    r = await fetch("/api/spill", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
  } catch {
    throw new SpillFeil("Fikk ikke kontakt med serveren. Sjekk nettet og prøv igjen.");
  }
  if (r.status === 401) { window.location.href = `/login?neste=${encodeURIComponent(window.location.pathname)}`; throw new SpillFeil("Du er logget ut."); }
  const j = await r.json().catch(() => ({ error: "Uventet svar fra serveren." }));
  if (!r.ok) throw new SpillFeil(String(j.error ?? "Noe gikk galt."), j);
  return j as T;
}
export class SpillFeil extends Error { constructor(m: string, public data: Record<string, unknown> = {}) { super(m); } }
export const feiltekst = (e: unknown) => (e instanceof Error ? e.message : "Noe gikk galt.");
