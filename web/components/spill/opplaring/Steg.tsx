"use client";
import { useState } from "react";
import { fordelStatus, grenseFeil, lekNaadd, lekVerdi, mangler, type Steg, stegOk, type Svar, tallFra, verdiAv, verdiFeil } from "@/lib/spill/opplaring/typer";
import { type Navn, resultat, vekstAvkastning } from "@/lib/spill/verdi";
import { send } from "../api";
import { kurs as fk, nf, prosent } from "../vis";
import { Avsnitt, fast, Punkter, Rik, Tabell } from "./Rik";

/** Samme rekkefølge hver gang du åpner steget, men ikke den i fila, så riktig svar ikke alltid står på samme plass. */
export function stokk<T>(id: string, v: T[]): { x: T; i: number }[] {
  let s = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const o = v.map((x, i) => ({ x, i })), rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  rnd(); rnd();
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));

type P = { s: Steg; a: Svar | undefined; sett: (v: unknown) => void; settKi: (t: string) => void; sjekk: () => void; oppdrag: string };
export const Tilbake = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => <div className={`g-svarboks${ok ? " ok" : ""}`} role="status"><b>{ok ? "✓ Riktig" : "Ikke helt"}</b><div>{children}</div></div>;

export default function StegVis(p: P) {
  const { s, a } = p, sjekket = a?.s === true, ok = stegOk(s, a) && s.t !== "les" && s.t !== "eksempel";
  switch (s.t) {
    case "les": return <><Avsnitt t={s.tekst} /><Punkter t={s.punkter} /><Tabell t={s.tabell} /><Avsnitt t={s.etter} /></>;
    case "eksempel": return <><p><Rik t={s.intro} /></p>{s.felt.map((f) => <div key={f.navn} className="g-eks"><div><span>{f.navn}</span><p>{fast(f.tekst)}</p></div><p className="g-eksnote"><b>Derfor virker det</b>{fast(f.hvorfor)}</p></div>)}</>;
    case "valg": return <><Avsnitt t={s.tekst} /><Tabell t={s.tabell} />
      <fieldset className="g-valg stabel g-svar1"><legend>{s.sporsmal}</legend>{stokk(s.id, s.alt).map(({ x, i }) => <label key={i} className={a?.v === i ? "on" : ""}><input type="radio" name={s.id} checked={a?.v === i} disabled={ok} onChange={() => p.sett(i)} /><span>{fast(x.tekst)}</span></label>)}</fieldset>
      {sjekket && typeof a?.v === "number" && s.alt[a.v] && <Tilbake ok={ok}><p><Rik t={s.alt[a.v].hvorfor.replace(/^Riktig[.!] /, "")} /></p></Tilbake>}</>;
    case "flere": { const v = Array.isArray(a?.v) ? (a!.v as number[]) : []; return <><Avsnitt t={s.tekst} /><Tabell t={s.tabell} />
      <fieldset className="g-valg stabel g-svar1"><legend>{s.sporsmal}</legend>{s.alt.map((x, i) => <label key={i} className={v.includes(i) ? "on" : ""}><input type="checkbox" checked={v.includes(i)} disabled={ok} onChange={(e) => p.sett(e.target.checked ? [...v, i].sort((m, n) => m - n) : v.filter((y) => y !== i))} /><span>{x.tekst}</span></label>)}</fieldset>
      {sjekket && <Tilbake ok={ok}>{ok ? <ul>{s.alt.map((x, i) => <li key={i}><b>{x.tekst}:</b> {fast(x.hvorfor)}</li>)}</ul> : <Flerefeil alt={s.alt} v={v} />}</Tilbake>}</>; }
    case "tall": return <><Avsnitt t={s.tekst} /><Tabell t={s.tabell} />
      <label className="g-blokk" htmlFor={s.id}>{s.sporsmal}<span className="g-tall bred"><input id={s.id} inputMode="decimal" autoComplete="off" value={str(a?.v)} disabled={ok} onChange={(e) => p.sett(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && str(a?.v).trim()) p.sjekk(); }} /><em>{s.enhet}</em></span></label>
      {sjekket && <Tilbake ok={ok}>{ok ? <p>{fast(s.losning)}</p> : <><p>{tallFra(a?.v) === null ? "Skriv et tall." : (a?.forsok ?? 0) >= 3 ? <>Slik regner du: {fast(s.losning)}</> : <>Hint: {s.hint}</>}</p></>}</Tilbake>}</>;
    case "hull": { const v = obj(a?.v), galt = Object.entries(s.hull).filter(([k, h]) => v[k] !== h.ok); return <>{s.intro && <p><Rik t={s.intro} /></p>}<Tabell t={s.tabell} />
      <p className="g-hulltekst">{s.tekst.split(/(\{\w+\})/g).map((x, i) => { const k = /^\{(\w+)\}$/.exec(x)?.[1]; if (!k) return <span key={i}>{x}</span>; return <select key={i} aria-label={`Hull ${Object.keys(s.hull).indexOf(k) + 1}`} value={str(v[k])} disabled={ok} className={sjekket && v[k] ? (v[k] === s.hull[k].ok ? "ok" : "feil") : ""} onChange={(e) => p.sett({ ...v, [k]: e.target.value })}><option value="">velg …</option>{stokk(s.id + k, s.hull[k].valg).map(({ x: o }) => <option key={o}>{o}</option>)}</select>; })}</p>
      {sjekket && <Tilbake ok={ok}><ul>{(ok ? Object.values(s.hull) : galt.map(([, h]) => h)).map((h, i) => <li key={i}>{fast(h.hvorfor)}</li>)}</ul></Tilbake>}</>; }
    case "skriv": return <Skriv {...p} s={s} />;
    case "verdi": return <Verdi {...p} s={s} ok={ok} sjekket={sjekket} />;
    case "skyv": { const v = obj(a?.v); return <><Avsnitt t={s.tekst} />
      {s.ruter.map((r) => { const x = tallFra(v[r.felt]); return <label key={r.felt} className="g-skyv" htmlFor={`${s.id}-${r.felt}`}>{r.navn}<input id={`${s.id}-${r.felt}`} type="range" min={r.min} max={r.maks} value={x ?? r.start} disabled={ok} onChange={(e) => p.sett({ ...v, [r.felt]: Number(e.target.value) })} /><b className="m">{x === null ? "–" : `${x} ${r.enhet}`}</b></label>; })}
      {sjekket && <Tilbake ok={ok}>{ok ? <p>{s.ros}</p> : <ul>{s.ruter.map((r) => { const x = tallFra(v[r.felt]); return x === null ? <li key={r.felt}>Flytt på bryteren for «{r.navn.toLowerCase()}».</li> : x < r.ok[0] ? <li key={r.felt}>{r.lav}</li> : x > r.ok[1] ? <li key={r.felt}>{r.hoy}</li> : null; })}</ul>}</Tilbake>}</>; }
    case "grense": { const v = obj(a?.v), f = grenseFeil(s, tallFra(v.under), tallFra(v.over)); return <><Avsnitt t={s.tekst} />
      <div className="g-felter">{(["under", "over"] as const).map((k) => <label key={k}>Vurder på nytt {k} (kr)<span className="g-tall"><input inputMode="decimal" aria-label={`Vurder på nytt ${k}, kroner`} value={str(v[k])} disabled={ok} onChange={(e) => p.sett({ ...v, [k]: e.target.value })} /><em>kr</em></span>{tallFra(v[k]) !== null && <small>{nf((tallFra(v[k])! / s.kurs - 1) * 100)} % fra dagens kurs</small>}</label>)}</div>
      {sjekket && <Tilbake ok={ok}>{ok ? <p>Alarmene er langt nok unna til at vanlige svingninger ikke utløser dem, og nær nok til at de er nyttige.</p> : <ul>{f.map((x) => <li key={x}>{x}</li>)}</ul>}</Tilbake>}</>; }
    case "lek": { const v = obj(a?.v), r = lekVerdi(s, v), naadd = lekNaadd(s, v); return <><Avsnitt t={s.tekst} />
      <div className="g-lek"><div className="g-lektall" aria-live="polite"><span>{s.mal}</span><b className="m">{r.tekst}</b></div>
        {s.brytere.map((b) => { const x = tallFra(v[b.id]) ?? b.start, fast = b.min === b.maks; return <label key={b.id} className="g-skyv" htmlFor={`${s.id}-${b.id}`}>{b.navn}{fast ? <span className="g-hjelp">Står fast i denne oppgaven</span> : <input id={`${s.id}-${b.id}`} type="range" min={b.min} max={b.maks} step={b.steg} value={x} onChange={(e) => p.sett({ ...v, [b.id]: Number(e.target.value) })} />}<b className="m">{nf(x, b.steg < 1 || x % 1 ? 1 : 0)} {b.enhet}</b></label>; })}</div>
      {naadd && <Tilbake ok><p>{s.ferdig}</p></Tilbake>}</>; }
    case "fordel": { const v = obj(a?.v), f = fordelStatus(s, v); return <><Avsnitt t={s.tekst} />
      <div className="g-lek">{s.rader.map((r) => { const x = tallFra(v[r.id]) ?? 0; return <label key={r.id} className="g-skyv" htmlFor={`${s.id}-${r.id}`}><span>{r.navn}<small>{r.sektor}. {r.om}</small></span><input id={`${s.id}-${r.id}`} type="range" min={0} max={20} value={x} disabled={ok} onChange={(e) => p.sett({ ...v, [r.id]: Number(e.target.value) })} /><b className="m">{x} %</b></label>; })}
        <dl className="g-dl"><div><dt>Fordelt på {f.antall} selskaper</dt><dd className="m">{nf(f.sum)} %</dd></div><div><dt>Kontanter</dt><dd className="m">{nf(f.kontant)} %</dd></div>{f.sektor.slice(0, 3).map(([n, w]) => <div key={n}><dt>{n}</dt><dd className="m">{nf(w)} %</dd></div>)}</dl></div>
      {sjekket && <Tilbake ok={ok}>{ok ? <p>{s.ros}</p> : <ul>{f.feil.map((x) => <li key={x}>{x}</li>)}</ul>}</Tilbake>}</>; }
  }
}

function Flerefeil({ alt, v }: { alt: { ok?: boolean; hvorfor: string; tekst: string }[]; v: number[] }) {
  const feil = v.filter((i) => !alt[i]?.ok), glemt = alt.filter((x, i) => x.ok && !v.includes(i)).length;
  return <ul>{feil.map((i) => <li key={i}><b>{alt[i].tekst}:</b> {fast(alt[i].hvorfor)}</li>)}{glemt > 0 && <li>{glemt === 1 ? "Det mangler ett svar." : `Det mangler ${glemt} svar.`}</li>}</ul>;
}

function Skriv({ s, a, sett, settKi, oppdrag }: P & { s: Extract<Steg, { t: "skriv" }> }) {
  const v = str(a?.v), n = v.trim().length, sjekket = a?.s === true, m = mangler(s, v), ok = stegOk(s, a);
  const [ki, setKi] = useState<"" | "henter" | "feil">("");
  return (
    <>
      <Avsnitt t={s.tekst} /><Tabell t={s.tabell} />{s.punkter && <div className="g-fakta2"><b>Dette vet du</b><Punkter t={s.punkter} /></div>}
      <label className="g-blokk" htmlFor={s.id}>{s.sporsmal}
        <textarea id={s.id} rows={5} value={v} onChange={(e) => sett(e.target.value)} />
        <span className={`g-teller${n >= s.min ? " ok" : ""}`}>{n >= s.min ? "✓ Langt nok" : `${n} av minst ${s.min} tegn`}</span></label>
      {s.start && !v.trim() && <button type="button" className="g-knapp to liten" onClick={() => sett(s.start)}>Sett inn en mal</button>}
      <div className="g-husk"><b>Få med</b><ul>{s.krav.map((k) => <li key={k.navn} className={sjekket && !m.includes(k.navn) ? "ok" : ""}>{k.navn}</li>)}</ul></div>
      {sjekket && !ok && n >= s.min && <Tilbake ok={false}><p>Dette fant jeg ikke i svaret ditt: {m.map((x) => x.toLowerCase()).join(", ")}. Legg det til. Mener du at det er med, sjekker du bare én gang til.</p></Tilbake>}
      {ok && <div className="g-svarboks ok" role="status"><b>✓ Godkjent</b><div><p className="g-hjelp">Slik kan et godt svar se ut. Ditt trenger ikke å være likt.</p><p className="g-sitat">{fast(s.fasit)}</p>
        {a?.ki ? <p className="g-ki"><b>Tilbakemelding fra KI</b>{a.ki}</p> : <button type="button" className="g-knapp to liten" disabled={ki === "henter"} onClick={async () => { setKi("henter"); try { const r = await send<{ tekst: string }>({ type: "opplaring-ki", id: oppdrag, steg: s.id, tekst: v }); settKi(r.tekst); setKi(""); } catch { setKi("feil"); } }}>{ki === "henter" ? "KI-en leser …" : "Hva synes KI-en om svaret mitt?"}</button>}
        {ki === "feil" && <p className="g-hjelp">KI-en svarte ikke. Sammenlign med eksempelet over i stedet.</p>}</div></div>}
    </>
  );
}

const SC: { id: Navn; navn: string }[] = [{ id: "svak", navn: "Svak" }, { id: "normal", navn: "Normal" }, { id: "sterk", navn: "Sterk" }];
function Verdi({ s, a, sett, ok, sjekket }: P & { s: Extract<Steg, { t: "verdi" }>; ok: boolean; sjekket: boolean }) {
  const o = obj(a?.v), x = verdiAv(s, o), r = resultat(x, s.kurs), f = verdiFeil(s, o);
  const felt = (n: Navn, k: "vekst" | "multippel", navn: string, e: string) => <span className="g-tall"><input inputMode="decimal" aria-label={`${navn}, ${n}`} value={str(obj(o[n])[k])} disabled={ok} onChange={(ev) => sett({ ...o, [n]: { ...obj(o[n]), [k]: ev.target.value } })} /><em>{e}</em></span>;
  const w = obj(o.vekter), vv = (n: Navn) => (w[n] === undefined ? String(x.vekter[n]) : str(w[n]));
  return (
    <>
      <Avsnitt t={s.tekst} />
      <div className="g-rull"><table className="g-sc"><thead><tr><th><span className="g-skjult">Forutsetning</span></th>{SC.map((n) => <th key={n.id}>{n.navn}</th>)}</tr></thead><tbody>
        <tr><th scope="row">Vekst i resultat per aksje, i året<small>{s.hint.vekst}</small></th>{SC.map((n) => <td key={n.id}>{felt(n.id, "vekst", "Vekst", "%")}</td>)}</tr>
        <tr><th scope="row">P/E til slutt<small>{s.hint.multippel} Bruk ikke høyere enn det.</small></th>{SC.map((n) => <td key={n.id}>{felt(n.id, "multippel", "P/E til slutt", "x")}</td>)}</tr>
        <tr><th scope="row">Sannsynlighet<small>Skal bli 100 % til sammen</small></th>{SC.map((n) => <td key={n.id}><span className="g-tall"><input inputMode="decimal" aria-label={`Sannsynlighet, ${n.id}`} value={vv(n.id)} disabled={ok} onChange={(e) => sett({ ...o, vekter: { svak: vv("svak"), normal: vv("normal"), sterk: vv("sterk"), [n.id]: e.target.value } })} /><em>%</em></span></td>)}</tr>
        <tr><th scope="row">Avkastning i året<small>Hvis du kjøper til {fk(s.kurs)} kr</small></th>{SC.map((n) => <td key={n.id} className="m">{prosent(vekstAvkastning(x, x.scenarier[n.id], s.kurs))}</td>)}</tr>
        <tr className="g-sum"><th scope="row">Verdi per aksje med 10 % krav</th>{SC.map((n) => <td key={n.id} className="m">{r.per[n.id] === null ? "–" : `${fk(r.per[n.id])} kr`}</td>)}</tr></tbody></table></div>
      <div className="g-verdi"><div><span>Vektet verdi per aksje</span><b className="m">{r.snitt === null ? "–" : `${fk(r.snitt)} kr`}</b></div><div><span>Kursen nå</span><b className="m">{fk(s.kurs)} kr</b></div><div><span>Sikkerhetsmargin</span><b className="m">{prosent(r.margin)}</b></div></div>
      {sjekket && <Tilbake ok={ok}>{ok ? <p>Forutsetningene er nøkterne, og scenarioene er forskjellige nok. Vektet verdi er {fk(r.snitt)} kr mot en kurs på {fk(s.kurs)} kr. Neste steg er å forstå hva det betyr.</p> : <ul>{f.map((y) => <li key={y}>{y}</li>)}</ul>}</Tilbake>}
    </>
  );
}
