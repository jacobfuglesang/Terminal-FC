"use client";
import { useEffect, useRef, useState } from "react";
import { forventet } from "@/lib/spill/kvalitet";
import { nf, prosent } from "./vis";

export type Fv = { g?: number; pe?: number; ar?: number };
const les = (s: string): number | undefined => { const v = Number(s.replace(/\s/g, "").replace("−", "-").replace(",", ".")); return s.trim() === "" || !Number.isFinite(v) ? undefined : v; };
const tekst = (v?: number) => (v === undefined ? "" : String(v).replace(".", ","));

/** Forventet avkastning med vekstmodellen: vekst, utbytte og endring i P/E. Du skriver veksten selv, så tallet ikke blir et anker. */
export default function Avkastning({ peNa, utbytte, historisk, analytiker, krav, start, last, sett }: { peNa: number; utbytte: number; historisk: number | null; analytiker: number | null; krav: number; start?: Fv; last?: boolean; sett?: (v: Fv) => void }) {
  const [f, setF] = useState({ g: tekst(start?.g), pe: tekst(start?.pe), ar: tekst(start?.ar ?? 10) });
  const forste = useRef(true), si = useRef(sett);
  useEffect(() => { si.current = sett; });
  useEffect(() => { if (forste.current) { forste.current = false; return; } si.current?.({ g: les(f.g), pe: les(f.pe), ar: les(f.ar) }); }, [f]);
  const g = les(f.g), pe = les(f.pe), ar = les(f.ar);
  const r = g !== undefined && pe !== undefined && ar !== undefined ? forventet({ g, peNa, peSlutt: pe, ar, utbytte }) : null;
  const felt = (k: "g" | "pe" | "ar", navn: string, enhet: string, hjelp: string) => <label>{navn}<span className="g-tall"><input aria-label={navn} inputMode="decimal" disabled={last} value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} /><em>{enhet}</em></span><small>{hjelp}</small></label>;
  return (
    <div className="g-avk">
      <div className="g-felter">
        {felt("g", "Vekst i resultat per aksje, i året", "%", [historisk !== null ? `Siste tre år: ${prosent(historisk)}` : "", analytiker !== null ? `Analytikerne venter ${prosent(analytiker)} neste år, ${prosent(analytiker * 0.7)} med 30 % kutt` : ""].filter(Boolean).join(". ") || "Finn veksten de siste årene i regnskapet.")}
        {felt("pe", "P/E når du selger", "x", `P/E nå er ${nf(peNa, 1)}. Bruk ikke høyere enn det.`)}
        {felt("ar", "Antall år", "år", "Helst 5–10.")}
      </div>
      <p aria-live="polite">{r ? <><b className="m">{prosent(r.noyaktig)} i året</b> med renters rente. Vekst {prosent(g)}, utbytte {prosent(utbytte)} og endring i P/E {prosent(r.prising)} i året. Den enkle formelen gir {prosent(r.enkel)}. {r.noyaktig < krav ? `Det er under et krav på ${prosent(krav)}.` : `Det er over et krav på ${prosent(krav)}.`}</> : "Fyll ut feltene, så regnes avkastningen ut."}</p>
    </div>
  );
}
