"use client";
import { useState } from "react";
import { hjelpFor } from "@/lib/spill/opplaring/hjelp";
import { finnOppdrag } from "@/lib/spill/opplaring/alle";
import { Ord, Rik } from "./Rik";

/** Hjelpen i hver del av det ekte kortet. Den er åpen i delen du skal fylle ut nå, til du har laget noen kort og kan det selv. */
export default function Hjelp({ steg, bank, apen }: { steg: number; bank: boolean; apen: boolean }) {
  const h = hjelpFor(steg, bank), [valgt, setValgt] = useState<boolean | null>(null), vis = valgt ?? apen, o = finnOppdrag(h.oppdrag);
  return (
    <div className="g-hjelpboks">
      <button type="button" className="g-hjelpknapp" aria-expanded={vis} aria-controls={`hjelp-${steg}`} onClick={() => setValgt(!vis)}>Slik gjør du<span aria-hidden="true">{vis ? "−" : "+"}</span></button>
      {vis && <div id={`hjelp-${steg}`} className="g-hjelpinn">
        <ol>{h.gjor.map((x, i) => <li key={i}><Rik t={x} /></li>)}</ol>
        <p><b>Hvor du finner det:</b> {h.finn}</p>
        <details><summary>Se et ferdig eksempel</summary>{h.eks.map((e) => <div key={e.navn} className="g-hjelpeks"><b>{e.navn}</b><p>{e.tekst}</p></div>)}</details>
        <p><b>Vanlig feil:</b> {h.feil}</p>
        <p className="g-ordrad"><b>Ord:</b> {h.ord.map((x) => <Ord key={x} id={x} />)}</p>
        {o && <p><a href={`/spill/opplaring/${o.id}`} target="_blank" rel="noopener">Repeter oppdraget «{o.tittel}»</a></p>}
      </div>}
    </div>
  );
}
