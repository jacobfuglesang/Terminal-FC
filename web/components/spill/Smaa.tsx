"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { feiltekst, send } from "./api";

export function NyttKort({ symbol, tekst = "Lag kjøpskort", to = false }: { symbol: string; tekst?: string; to?: boolean }) {
  const router = useRouter();
  const [feil, setFeil] = useState(""), [o, setO] = useState(false);
  return <span className="g-handling"><button type="button" className={`g-knapp${to ? " to" : ""}`} disabled={o} onClick={async () => { setO(true); setFeil(""); try { const r = await send<{ id: number }>({ type: "nyttkort", symbol }); router.push(`/spill/kort/${r.id}`); } catch (e) { setFeil(feiltekst(e)); setO(false); } }}>{o ? "Åpner …" : tekst}</button>{feil && <span className="g-feil" role="alert">{feil}</span>}</span>;
}

export function Avbryt({ id }: { id: number }) {
  const router = useRouter();
  const [o, setO] = useState(false), [f, setF] = useState("");
  return <><button type="button" className="g-lenke" disabled={o} onClick={async () => { setO(true); try { await send({ type: "avbryt", id }); } catch (e) { setF(feiltekst(e)); } setO(false); router.refresh(); }}>Avbryt</button>{f && <span className="g-feil">{f}</span>}</>;
}

export function SlettKort({ id }: { id: number }) {
  const router = useRouter();
  const [sikker, setSikker] = useState(false), [f, setF] = useState("");
  if (f) return <span className="g-feil">{f}</span>;
  return sikker ? <span><button type="button" className="g-lenke" onClick={async () => { try { await send({ type: "slettkort", id }); router.refresh(); } catch (e) { setF(feiltekst(e)); } }}>Ja, slett utkastet</button> <button type="button" className="g-lenke" onClick={() => setSikker(false)}>Behold</button></span> : <button type="button" className="g-lenke" onClick={() => setSikker(true)}>Slett</button>;
}

export function SesongStart({ nr, strategi }: { nr: number; strategi?: string }) {
  const router = useRouter();
  const [kjop, setKjop] = useState(4), [margin, setMargin] = useState(10), [vekt, setVekt] = useState(6), [s, setS] = useState(strategi ?? ""), [feil, setFeil] = useState(""), [o, setO] = useState(false);
  const n = s.trim().length;
  return (
    <form className="g-boks g-start" onSubmit={async (e) => { e.preventDefault(); setO(true); setFeil(""); try { await send({ type: "sesong", maksKjopPerMnd: kjop, minMargin: margin, maksVekt: vekt, strategi: s }); router.refresh(); } catch (x) { setFeil(feiltekst(x)); setO(false); } }}>
      <h2>Reglene dine for sesong {nr}</h2>
      <p>Skriv dem før du ser på en eneste aksje. Spillet minner deg på dem når du er fristet, og det koster disiplinpoeng å bryte dem.</p>
      <label className="g-skyv" htmlFor="r1">Høyst så mange kjøp per måned<input id="r1" type="range" min={1} max={10} value={kjop} onChange={(e) => setKjop(Number(e.target.value))} /><b className="m">{kjop}</b></label>
      <label className="g-skyv" htmlFor="r2">Minste sikkerhetsmargin<input id="r2" type="range" min={0} max={50} step={5} value={margin} onChange={(e) => setMargin(Number(e.target.value))} /><b className="m">{margin} %</b></label>
      <label className="g-skyv" htmlFor="r3">Høyst i én aksje når du kjøper (3–6 % er vanlig)<input id="r3" type="range" min={3} max={10} value={vekt} onChange={(e) => setVekt(Number(e.target.value))} /><b className="m">{vekt} %</b></label>
      <label className="g-blokk" htmlFor="r4">Strategien din<small>Hva slags selskaper leter du etter, hva holder du deg unna, og når skal du la være å gjøre noe?</small><textarea id="r4" rows={4} value={s} onChange={(e) => setS(e.target.value)} /><span className={`g-teller${n >= 60 ? " ok" : ""}`}>{n >= 60 ? "✓" : `${n} av minst 60 tegn`}</span></label>
      {feil && <p className="g-feil" role="alert">{feil}</p>}
      <button className="g-knapp stor" disabled={o || n < 60}>{o ? "Starter …" : `Start sesong ${nr}`}</button>
    </form>
  );
}

export function Brev({ nr, tekst }: { nr: number; tekst: string }) {
  const [t, setT] = useState(tekst), [s, setS] = useState("");
  return (
    <div>
      <label className="g-blokk" htmlFor={`brev-${nr}`}>Brev til deg selv om sesong {nr}<small>Hva gikk bra, hva gikk galt, og hva var flaks? Hva gjør du annerledes neste gang?</small><textarea id={`brev-${nr}`} rows={7} value={t} onChange={(e) => { setT(e.target.value); setS(""); }} /></label>
      <button type="button" className="g-knapp to" onClick={async () => { try { await send({ type: "brev", nr, tekst: t }); setS("Lagret"); } catch (e) { setS(feiltekst(e)); } }}>Lagre brevet</button> <span role="status" className="g-hjelp">{s}</span>
    </div>
  );
}

type Tre = "ja" | "delvis" | "nei" | "";
const TRE: { id: Exclude<Tre, "">; navn: string }[] = [{ id: "ja", navn: "Ja" }, { id: "delvis", navn: "Delvis" }, { id: "nei", navn: "Nei" }];
function Velg<T extends string>({ navn, id, v, sett, valg }: { navn: string; id: string; v: string; sett: (x: T) => void; valg: { id: T; navn: string }[] }) {
  return <fieldset className="g-valg"><legend>{navn}</legend>{valg.map((x) => <label key={x.id} className={v === x.id ? "on" : ""}><input type="radio" name={id} checked={v === x.id} onChange={() => sett(x.id)} />{x.navn}</label>)}</fieldset>;
}

export function VurderingSkjema({ id, type, symbol }: { id: number; type: string; symbol: string }) {
  const router = useRouter();
  const [tese, setTese] = useState<Tre>(""), [grunner, setGrunner] = useState<Tre>(""), [valg, setValg] = useState(""), [t, setT] = useState(""), [feil, setFeil] = useState(""), [o, setO] = useState(false), [ferdig, setFerdig] = useState(false);
  const fasit = type === "fasit", min = fasit ? 20 : 25, n = t.trim().length;
  if (ferdig) return <div className="g-boks g-ok" role="status"><p>Vurderingen er lagret.</p>{valg === "selg" && <p><Link className="g-knapp" href={`/spill/aksje/${symbol}#selg`}>Gå til salgsordren</Link></p>}{valg === "mer" && <p>Du kan kjøpe mer med det samme kortet de neste sju dagene. <Link href={`/spill/aksje/${symbol}#mer`}>Gå til aksjen</Link></p>}</div>;
  return (
    <form className="g-boks" onSubmit={async (e) => { e.preventDefault(); setO(true); setFeil(""); try { await send(fasit ? { type: "vurdering", id, tese, grunner, laerdom: t } : { type: "vurdering", id, tese, valg, hvorfor: t }); if (!fasit) setFerdig(true); router.refresh(); } catch (x) { setFeil(feiltekst(x)); } setO(false); }}>
      <Velg navn={fasit ? "Holdt tesen din?" : "Holder tesen din fortsatt?"} id="tese" v={tese} sett={setTese} valg={TRE} />
      {fasit ? <Velg navn="Gikk det som det gikk av grunnene du skrev?" id="grunner" v={grunner} sett={setGrunner} valg={TRE} /> : <Velg navn="Hva gjør du?" id="valg" v={valg} sett={setValg} valg={[{ id: "hold", navn: "Holder" }, { id: "mer", navn: "Kjøper mer" }, { id: "selg", navn: "Selger" }]} />}
      <label className="g-blokk" htmlFor="vtekst">{fasit ? "Hva lærte du?" : "Hvorfor? Én setning holder"}<textarea id="vtekst" rows={3} value={t} onChange={(e) => setT(e.target.value)} /><span className={`g-teller${n >= min ? " ok" : ""}`}>{n >= min ? "✓" : `${n} av minst ${min} tegn`}</span></label>
      {feil && <p className="g-feil" role="alert">{feil}</p>}
      <button className="g-knapp" disabled={o || !tese || n < min || (fasit ? !grunner : !valg)}>{o ? "Lagrer …" : fasit ? "Se hvilken rute du havnet i" : "Lagre vurderingen"}</button>
    </form>
  );
}

export function Sammendrag({ id, start }: { id: number; start: { punkter: string[]; fjernet: number; modell: string } | null }) {
  const [s, setS] = useState(start), [o, setO] = useState(false), [feil, setFeil] = useState("");
  if (s) return <div className="g-samm"><ul>{s.punkter.map((x, i) => <li key={i}>{x}</li>)}</ul><small>Skrevet av KI ({s.modell}) fra børsmeldingen. Alle tall er kontrollert mot teksten{s.fjernet ? `, og ${s.fjernet} punkt ble fjernet` : ""}.</small></div>;
  return <div><button type="button" className="g-knapp to liten" disabled={o} onClick={async () => { setO(true); setFeil(""); try { setS(await send({ type: "sammendrag", id })); } catch (e) { setFeil(feiltekst(e)); } setO(false); }}>{o ? "KI-en leser …" : "Lag kort sammendrag"}</button>{feil && <span className="g-feil" role="alert"> {feil}</span>}</div>;
}
