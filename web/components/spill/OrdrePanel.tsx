"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Prov } from "@/lib/spill/handel";
import { SALGSGRUNNER } from "@/lib/spill/regler";
import { feiltekst, send, SpillFeil } from "./api";
import { kr, kurs as fk, prosent } from "./vis";

/** Ordreseddel for kjøp (fra et levert kort) og salg (fra selskapssiden). Tallene sjekkes på serveren mens du skriver. */
export default function OrdrePanel({ symbol, navn, side, kurs, nav, eier = 0, forslagPct, kortId, apen }: { symbol: string; navn: string; side: "kjøp" | "salg"; kurs: number; nav: number; eier?: number; forslagPct?: number; kortId?: number; apen: boolean }) {
  const router = useRouter();
  const [type, setType] = useState<"marked" | "limit">("marked");
  const [antall, setAntall] = useState(String(side === "kjøp" ? Math.max(1, Math.floor((nav * (forslagPct ?? 5)) / 100 / kurs)) : eier));
  const [limit, setLimit] = useState("");
  const [grunn, setGrunn] = useState("");
  const [notat, setNotat] = useState("");
  const [p, setP] = useState<Prov | null>(null);
  const [godta, setGodta] = useState(false);
  const [feil, setFeil] = useState("");
  const [opptatt, setOpptatt] = useState(false);
  const [ferdig, setFerdig] = useState<string | null>(null);
  const nr = useRef(0);
  const l = Number(limit.replace(",", ".")) || null, q = Math.floor(Number(antall.replace(/\s/g, "")) || 0);

  useEffect(() => {
    const n = ++nr.current;
    const t = setTimeout(() => {
      send<Prov>({ type: "prov", symbol, side, ordretype: type, qty: q, limit: l, kortId, grunn: grunn || "x", notat: notat.length >= 20 ? notat : "xxxxxxxxxxxxxxxxxxxxxxxx" }).then((r) => { if (n === nr.current) setP(r); }).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [symbol, side, type, q, l, kortId, grunn, notat]);

  async function legg() {
    setFeil(""); setOpptatt(true);
    try {
      const r = await send<{ brudd?: string[]; fylt?: boolean }>({ type: "ordre", symbol, side, ordretype: type, qty: q, limit: l, kortId, grunn, notat, godtaBrudd: godta });
      if (r.brudd) { setFeil("Bekreft at du vil bryte din egen regel først."); return; }
      setFerdig(r.fylt ? `Ordren er gjennomført: ${side === "kjøp" ? "kjøpt" : "solgt"} ${q} aksjer i ${navn}.` : type === "limit" ? "Limitordren er lagt inn. Den sjekkes hvert 15. minutt og varer i 30 dager." : "Ordren er lagt inn. Den går til første kurs etter at børsen åpner.");
      router.refresh();
    } catch (e) {
      setFeil(e instanceof SpillFeil && Array.isArray(e.data.feil) ? (e.data.feil as string[]).join(" ") : feiltekst(e));
    } finally { setOpptatt(false); }
  }
  if (ferdig) return <div className="g-boks g-ok" role="status">{ferdig}</div>;
  const uid = `${side}-${symbol}`;
  const stopp = (p?.feil.length ?? 0) > 0 || (side === "salg" && (!grunn || notat.trim().length < 20)) || ((p?.brudd.length ?? 0) > 0 && !godta);
  return (
    <div className="g-boks g-ordre">
      <h3>{side === "kjøp" ? "Kjøp" : "Selg"} {navn}</h3>
      <div className="g-pills" role="group" aria-label="Ordretype">
        {(["marked", "limit"] as const).map((x) => <button key={x} type="button" className={type === x ? "on" : ""} aria-pressed={type === x} onClick={() => { setType(x); if (x === "limit" && !limit) setLimit(fk(kurs).replace(/\s/g, "")); }}>{x === "marked" ? "Markedsordre" : "Limitordre"}</button>)}
      </div>
      <p className="g-hjelp">{type === "marked" ? (apen ? "Går med en gang til siste kurs, som er 15 minutter gammel, pluss spread." : "Børsen er stengt. Ordren går til første kurs når den åpner.") : `Går bare hvis kursen når grensen din. ${side === "kjøp" ? "Du kjøper aldri dyrere" : "Du selger aldri billigere"} enn den.`}</p>
      <div className="g-felter">
        <label htmlFor={`${uid}-a`}>Antall aksjer<input id={`${uid}-a`} inputMode="numeric" value={antall} onChange={(e) => setAntall(e.target.value)} /></label>
        {type === "limit" && <label htmlFor={`${uid}-l`}>Grense (kr)<input id={`${uid}-l`} inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} /></label>}
      </div>
      {p && <button type="button" className="g-lenke" onClick={() => setAntall(String(p.maksAntall))}>{side === "kjøp" ? "Høyst" : "Alt"}: {p.maksAntall.toLocaleString("nb-NO")} aksjer</button>}
      {side === "salg" && (
        <>
          <fieldset className="g-valg"><legend>Hvorfor selger du?</legend>{SALGSGRUNNER.map((g) => <label key={g.id} className={grunn === g.id ? "on" : ""}><input type="radio" name={`${uid}-g`} checked={grunn === g.id} onChange={() => setGrunn(g.id)} />{g.navn}</label>)}</fieldset>
          <label className="g-blokk" htmlFor={`${uid}-n`}>Forklar med én setning<textarea id={`${uid}-n`} rows={2} value={notat} onChange={(e) => setNotat(e.target.value)} /></label>
        </>
      )}
      {p && q > 0 && (
        <dl className="g-dl">
          <div><dt>Kurs du får</dt><dd className="m">{fk(p.pris)} kr{type === "marked" ? ` (spread ${prosent(p.spread)})` : ""}</dd></div>
          <div><dt>Beløp</dt><dd className="m">{kr(p.belop)}</dd></div>
          <div><dt>Kurtasje</dt><dd className="m">{kr(p.kurtasje)}</dd></div>
          <div><dt>Andel av kontoen etterpå</dt><dd className="m">{prosent(p.vektEtter)}</dd></div>
        </dl>
      )}
      {p?.feil.map((x) => <p key={x} className="g-feil">{x}</p>)}
      {(p?.brudd.length ?? 0) > 0 && !p?.feil.length && (
        <div className="g-advarsel"><b>Du bryter din egen regel</b><ul>{p!.brudd.map((x) => <li key={x}>{x}.</li>)}</ul>
          <label className="g-sjekk"><input type="checkbox" checked={godta} onChange={(e) => setGodta(e.target.checked)} />Jeg gjør det likevel. Det koster {p!.brudd.length * 20} disiplinpoeng.</label></div>
      )}
      {feil && <p className="g-feil" role="alert">{feil}</p>}
      <button type="button" className="g-knapp" disabled={stopp || opptatt || q < 1} onClick={legg}>{opptatt ? "Sender …" : side === "kjøp" ? "Legg inn kjøpsordre" : "Legg inn salgsordre"}</button>
    </div>
  );
}
