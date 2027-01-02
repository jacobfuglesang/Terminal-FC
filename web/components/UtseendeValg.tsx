"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const VALG = [
  { id: "ny", navn: "Nytt", tekst: "Kommandolinje, paneler og skjermer du setter opp selv. Menyen åpnes med knappen øverst til venstre." },
  { id: "gammel", navn: "Gammelt", tekst: "Menyen til venstre og forsiden slik den var før." },
] as const;

export default function UtseendeValg({ valg }: { valg: "ny" | "gammel" }) {
  const router = useRouter(), [na, setNa] = useState(valg), [opptatt, setOpptatt] = useState(false), [feil, setFeil] = useState("");
  const velg = async (id: "ny" | "gammel") => {
    if (id === na || opptatt) return;
    setOpptatt(true); setFeil("");
    try {
      const r = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ utseende: id }) });
      if (!r.ok) throw new Error();
      setNa(id); router.refresh();
    } catch { setFeil("Fikk ikke lagret valget. Prøv igjen."); } finally { setOpptatt(false); }
  };
  return (
    <div role="radiogroup" aria-label="Utseende">
      {VALG.map((v) => (
        <label key={v.id} className="srcrow" style={{ alignItems: "center", cursor: "pointer" }}>
          <input type="radio" name="utseende" checked={na === v.id} disabled={opptatt} onChange={() => void velg(v.id)} style={{ width: 18, height: 18, accentColor: "#f5a623", margin: 0 }} />
          <span style={{ flex: 1 }}><b>{v.navn}</b><span className="src" style={{ display: "block" }}>{v.tekst}</span></span>
        </label>
      ))}
      {feil && <p className="note" role="alert" style={{ color: "var(--down)" }}>{feil}</p>}
    </div>
  );
}
