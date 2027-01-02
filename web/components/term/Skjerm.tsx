"use client";

// Forsiden i det nye utseendet: panelene på skjermen du har valgt.
import { useEffect, useRef, useState } from "react";
import { erPanel, GRUPPER, KOMMANDOER } from "@/lib/term/kommandoer";
import { useLager } from "./Lager";
import Panel from "./Panel";

function LeggTil({ lukk }: { lukk: () => void }) {
  const l = useLager(), ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.querySelector("button")?.focus(); const f = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.(".tz-legg")) lukk(); }, t = (e: KeyboardEvent) => { if (e.key === "Escape") lukk(); }; document.addEventListener("pointerdown", f); document.addEventListener("keydown", t); return () => { document.removeEventListener("pointerdown", f); document.removeEventListener("keydown", t); }; }, [lukk]);
  return <div className="tz-leggliste" ref={ref} role="dialog" aria-label="Legg til panel">{GRUPPER.filter((g) => g !== "Sider").map((g) => { const k = KOMMANDOER.filter((x) => x.gruppe === g && erPanel(x)); return k.length ? <section key={g}><h3>{g}</h3>{k.map((x) => <button type="button" key={x.kode} onClick={() => { l.kjor(x.kode); lukk(); }}><b>{x.kode}</b>{x.navn}</button>)}</section> : null; })}</div>;
}

export default function Skjerm() {
  const l = useLager(), s = l.skjermer.find((x) => x.id === l.aktiv) ?? l.skjermer[0], [legg, setLegg] = useState(false), [ny, setNy] = useState<string | null>(null), [sikker, setSikker] = useState<"slett" | "null" | null>(null);
  useEffect(() => { setLegg(false); setNy(null); setSikker(null); }, [s.id]);
  const mine = l.inst.filter((i) => i.mine && i.type === "aksje").slice(0, 10);
  return (
    <main className="tz-hjem">
      <div className="tz-verktoy">
        {s.sym ? <><h1>{l.navn(s.sym)}</h1>{mine.length > 0 && <div className="tz-brikker" role="group" aria-label="Aksjene dine">{mine.map((i) => <button type="button" key={i.s} aria-pressed={i.s === s.sym} onClick={() => l.kjor({ t: "selskap", s: i.s })}>{i.kode}</button>)}</div>}</> : <h1 className="sr">{s.navn}</h1>}
      </div>
      <div className="tz-handling">
        {l.lagret === "feil" && <span className="tz-advar">Oppsettet ble ikke lagret. Prøves igjen ved neste endring.</span>}
        {ny !== null ? <form className="tz-skjema" onSubmit={(e) => { e.preventDefault(); if (ny.trim()) { l.nySkjerm(ny); setNy(null); } }}><input autoFocus value={ny} maxLength={30} onChange={(e) => setNy(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setNy(null); }} placeholder="Navn på skjermen" aria-label="Navn på skjermen" /><button type="submit" className="tz-kn hoved">Lagre</button><button type="button" className="tz-kn" onClick={() => setNy(null)}>Avbryt</button></form>
          : sikker ? <span className="tz-sikker">{sikker === "slett" ? `Slette skjermen ${s.navn}?` : `Sette ${s.navn} tilbake slik den var?`} <button type="button" className="tz-kn hoved" autoFocus onClick={() => { if (sikker === "slett") l.slettSkjerm(s.id); else l.nullstill(s.id); setSikker(null); }}>Ja</button><button type="button" className="tz-kn" onClick={() => setSikker(null)}>Nei</button></span>
          : <><div className="tz-legg"><button type="button" className="tz-kn" aria-haspopup="dialog" aria-expanded={legg} onClick={() => setLegg(!legg)}>Legg til panel</button>{legg && <LeggTil lukk={() => setLegg(false)} />}</div><button type="button" className="tz-kn" onClick={() => setNy("")}>Lagre som ny skjerm</button>{s.egen ? <button type="button" className="tz-kn" onClick={() => setSikker("slett")}>Slett skjermen</button> : <button type="button" className="tz-kn" onClick={() => setSikker("null")}>Tilbakestill</button>}</>}
      </div>
      {s.paneler.length === 0 ? <div className="tz-tomskjerm"><p>Denne skjermen er tom. Skriv en kommando øverst, for eksempel <button type="button" className="tz-lenke" onClick={() => l.kjor("WEI")}>WEI</button>, eller trykk «Legg til panel».</p></div>
        : <div className="tz-rist">{s.paneler.map((p, i) => <Panel key={`${s.id}:${p.id}`} p={p} skjerm={s.id} sym={s.sym} nr={i} antall={s.paneler.length} />)}</div>}
      <p className="tz-fot">Terminal FC viser informasjon, og gir ikke råd om å kjøpe eller selge. Kursene er forsinket.</p>
    </main>
  );
}
