"use client";

import { useEffect, useRef, useState } from "react";

const EXAMPLES = [
  "Hva har drevet aksjene mine den siste uken?",
  "Hvilke rapporter kommer de neste to ukene, og hva venter analytikerne?",
  "Hva betyr høyere renter for porteføljen min?",
  "Sammenlign gjelden og lønnsomheten i Telenor og Orkla.",
  "Forklar forskjellen på P/E og EV/EBITDA.",
];

type Tall = { selskaper: { ticker: string; navn: string; kurs: string; regnskap: string }[]; tabell: string };
type QA = { q: string; a: string; model?: string; notes?: string[]; tall?: Tall | null };

/** «start» kommer fra kommandolinjen: spørsmålet stilles én gang når det er nytt. */
export default function AskBox({ start }: { start?: { tekst: string; n: number } | null } = {}) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [log, setLog] = useState<QA[]>([]);

  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) });
      if (r.status === 401) { window.location.href = "/login"; return; }
      const js = await r.json();
      if (!r.ok) throw new Error(js.error || `Feil ${r.status}`);
      setLog((l) => [{ q: question, a: js.answer, model: js.model, notes: js.notes, tall: js.tall }, ...l]);
      setQ("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const sist = useRef(0);
  useEffect(() => { if (start && start.n !== sist.current && Date.now() - start.n < 15_000) { sist.current = start.n; void ask(start.tekst); } }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <form onSubmit={(e) => { e.preventDefault(); void ask(q); }} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Spør om aksjene dine, markedet, nøkkeltall eller nyhetene …" aria-label="Spørsmål til analytikeren"
          style={{ flex: "1 1 320px", background: "var(--inset)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: 6, padding: "9px 12px", fontSize: 14 }} />
        <button type="submit" className="btn" disabled={busy}>{busy ? "Tenker …" : "Spør"}</button>
      </form>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {EXAMPLES.map((e) => <button key={e} type="button" className="btn" style={{ fontSize: 12 }} onClick={() => { setQ(e); void ask(e); }} disabled={busy}>{e}</button>)}
      </div>
      {err && <p className="note" style={{ color: "#FF6B6B" }}>{err}</p>}
      <div aria-live="polite">
        {log.map((x, i) => (
          <div key={i} style={{ borderTop: "1px solid var(--line2)", marginTop: 12, paddingTop: 12 }}>
            <div className="src" style={{ marginBottom: 4 }}>Du spurte: {x.q}</div>
            <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.6, color: "#D5D9DF" }}>{x.a}</div>
            {x.model && <div className="src" style={{ marginTop: 4 }}>Svar fra {x.model}. Kan inneholde feil; sjekk tallene i terminalen.</div>}
            {x.tall && (
              <div className="src" style={{ marginTop: 6 }}>
                {x.tall.selskaper.map((s) => <div key={s.ticker}><b>{s.navn}</b>: kurs {s.kurs}. Regnskap: {s.regnskap}.</div>)}
                <details style={{ marginTop: 4 }}><summary style={{ cursor: "pointer" }}>Vis tallene som ble brukt</summary>
                  <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, lineHeight: 1.5, background: "var(--inset)", borderRadius: 6, padding: "10px 12px", marginTop: 6, overflowX: "auto" }}>{x.tall.tabell}</pre>
                </details>
              </div>
            )}
            {x.notes && x.notes.length > 0 && <div className="src" style={{ marginTop: 2 }}>Brukte fra kunnskapsbanken og kurset: {x.notes.join(" · ")}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
