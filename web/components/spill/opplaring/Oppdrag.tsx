"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ALLE, finnOppdrag, HOVED } from "@/lib/spill/opplaring/alle";
import { erFerdig, erOppgave, type Fremdrift, ovingskort, stegOk, stjerner, type Svar } from "@/lib/spill/opplaring/typer";
import { kapLabel } from "@/lib/spill/kap";
import StegVis from "./Steg";
import Ovingskort from "./Kort";

export const Stjerner = ({ n }: { n: number }) => <span className="g-stjerner" role="img" aria-label={`${n} av 3 stjerner`}>{"★".repeat(n)}<i>{"★".repeat(3 - n)}</i></span>;
type Lagret = "" | "lagrer" | "lagret" | "feil";

/** Ett oppdrag, ett steg om gangen. Svarene lagres automatisk i databasen, så du kan fortsette på en annen maskin. */
export default function Oppdrag({ id, start, alle, bestatt }: { id: string; start: Fremdrift | null; alle: Record<string, Fremdrift>; bestatt: boolean }) {
  const o = finnOppdrag(id)!, router = useRouter(), n = o.steg.length;
  const [svar, setSvar] = useState<Record<string, Svar>>(start?.svar ?? {});
  const [i, setI] = useState(() => (start && erFerdig(o, start.svar) ? n : Math.min(start?.steg ?? 0, n)));
  const [lagret, setLagret] = useState<Lagret>("");
  const ref = useRef({ svar, steg: i, nytt: false }), venter = useRef<ReturnType<typeof setTimeout> | null>(null), igang = useRef(false), mer = useRef(false), topp = useRef<HTMLHeadingElement>(null), forst = useRef(true);
  const ferdig = erFerdig(o, svar);

  // Én lagring om gangen, i riktig rekkefølge. Kommer det noe nytt mens den pågår, lagres det rett etterpå.
  const lagre = useCallback(async (siste = false) => {
    if (venter.current) { clearTimeout(venter.current); venter.current = null; }
    if (igang.current && !siste) { mer.current = true; return; }
    igang.current = true; setLagret("lagrer");
    const nytt = ref.current.nytt;
    try {
      const r = await fetch("/api/spill", { method: "POST", headers: { "Content-Type": "application/json" }, keepalive: siste, body: JSON.stringify({ type: "opplaring-lagre", id, svar: ref.current.svar, steg: ref.current.steg, nytt }) });
      if (r.status === 401) { window.location.href = `/login?neste=${encodeURIComponent(window.location.pathname)}`; return; }
      if (!r.ok) throw new Error();
      if (nytt) ref.current.nytt = false;
      setLagret("lagret");
    } catch { setLagret("feil"); if (!siste) venter.current = setTimeout(() => lagre(), 5000); }
    igang.current = false;
    if (mer.current) { mer.current = false; void lagre(); }
  }, [id]);
  const planlegg = useCallback((ms: number) => { if (venter.current) clearTimeout(venter.current); venter.current = setTimeout(() => lagre(), ms); }, [lagre]);
  useEffect(() => { const f = () => { if (venter.current || mer.current) void lagre(true); }; window.addEventListener("pagehide", f); window.addEventListener("tfc-before-lock", f); return () => { f(); window.removeEventListener("pagehide", f); window.removeEventListener("tfc-before-lock", f); }; }, [lagre]);
  useEffect(() => { if (forst.current) { forst.current = false; return; } topp.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }, [i]);

  const s = o.steg[i], a = s ? svar[s.id] : undefined;
  const endre = (sid: string, x: Svar, ms: number) => { const y = { ...ref.current.svar, [sid]: x }; ref.current.svar = y; setSvar(y); planlegg(ms); };
  const sett = (v: unknown) => {
    if (!s) return;
    // I «prøv deg fram» trengs ingen sjekk. Målet er nådd når det er nådd.
    if (s.t === "lek") { const t: Svar = { v, forsok: 1, s: true, forste: true }; const ok = stegOk(s, t) || !!a?.ok; endre(s.id, a?.ok && !stegOk(s, t) ? a : { ...t, ok }, 400); return; }
    // Et nytt svar må sjekkes på nytt. En godkjent tekst kan du likevel finpusse, så lenge den holder kravene.
    const t: Svar = { ...a, v, s: a?.s === true && s.t === "skriv" && stegOk(s, a) };
    endre(s.id, { ...t, ok: stegOk(s, t) }, 700);
  };
  const sjekk = () => { if (!s) return; const f = (a?.forsok ?? 0) + 1, t: Svar = { ...a, forsok: f, s: true }; const ok = stegOk(s, t); endre(s.id, { ...t, ok, forste: f === 1 ? ok : a?.forste === true }, 0); };
  const ga = (k: number) => { const y = Math.max(0, Math.min(n, k)); ref.current.steg = y; setI(y); planlegg(0); };
  const neste = () => {
    if (s && !erOppgave(s)) { const y = { ...ref.current.svar, [s.id]: { ok: true } }; ref.current.svar = y; setSvar(y); }
    // Hopp til første steg som ikke er ferdig når du står på det siste
    const k = i + 1 >= n ? o.steg.findIndex((x) => !stegOk(x, ref.current.svar[x.id])) : i + 1;
    ga(k < 0 ? n : k);
  };
  const vises = useMemo(() => o.steg.map((x) => stegOk(x, svar[x.id])), [o, svar]);
  const status = lagret === "lagrer" ? "Lagrer …" : lagret === "lagret" ? "Lagret" : lagret === "feil" ? "Ikke lagret ennå. Prøver igjen om litt" : start ? "Fortsetter der du slapp" : "Lagres automatisk";
  const tomt = s && erOppgave(s) && (a?.v === undefined || a.v === "" || (Array.isArray(a.v) && !a.v.length) || (typeof a.v === "object" && a.v !== null && !Array.isArray(a.v) && !Object.keys(a.v).length));
  const klar = s ? vises[i] : true, kort = s?.t === "skriv" && String(a?.v ?? "").trim().length < s.min;

  return (
    <div className="g-oppdragside">
      <div className="g-ohode"><p className="g-sti"><Link href="/spill/opplaring">Opplæring</Link> / {o.rekke === "hoved" ? `Oppdrag ${o.nr} av 9` : `Ekstra, del ${o.nr} av 3`}</p>
        <span className={`g-lagret${lagret === "feil" ? " feil" : ""}`} role="status">{status}</span></div>
      <nav className="g-ofrem" aria-label="Stegene i oppdraget" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>{o.steg.map((x, k) => <button key={x.id} type="button" className={`${vises[k] ? "ok" : ""}${k === i ? " na" : ""}`} aria-current={k === i ? "step" : undefined} disabled={!vises[k] && k > 0 && !vises[k - 1] && k !== i} onClick={() => ga(k)}><span className="g-skjult">Steg {k + 1}: {x.tittel}{vises[k] ? ", ferdig" : ""}</span></button>)}</nav>
      {i === 0 && <p className="g-historie">{o.historie}</p>}
      {s ? (
        <section className="g-boks g-osteg" aria-labelledby="steg-t">
          <header><h1 id="steg-t" ref={topp} tabIndex={-1}>{s.tittel}</h1><span>{i + 1} av {n}</span></header>
          <StegVis s={s} a={a} sett={sett} sjekk={sjekk} oppdrag={id} settKi={(t) => endre(s.id, { ...ref.current.svar[s.id], ki: t }, 0)} />
          <footer>{i > 0 ? <button type="button" className="g-knapp to" onClick={() => ga(i - 1)}>Tilbake</button> : <span />}
            {klar || !erOppgave(s) ? <button type="button" className="g-knapp" onClick={neste}>{i + 1 === n ? "Fullfør oppdraget" : "Neste"}</button>
              : s.t === "lek" ? <button type="button" className="g-knapp" disabled>Neste</button>
              : <button type="button" className="g-knapp" disabled={!!tomt || kort} onClick={sjekk}>Sjekk svaret</button>}</footer>
        </section>
      ) : <Ferdig o={o} svar={svar} alle={alle} bestatt={bestatt} ferdig={ferdig} lagret={lagret} igjen={() => { const y = {}; ref.current = { svar: y, steg: 0, nytt: true }; setSvar(y); setI(0); planlegg(0); }} videre={(h) => { router.push(h); router.refresh(); }} ga={ga} />}
    </div>
  );
}

function Ferdig({ o, svar, alle, bestatt, ferdig, lagret, igjen, videre, ga }: { o: NonNullable<ReturnType<typeof finnOppdrag>>; svar: Record<string, Svar>; alle: Record<string, Fremdrift>; bestatt: boolean; ferdig: boolean; lagret: Lagret; igjen: () => void; videre: (h: string) => void; ga: (n: number) => void }) {
  const [sikker, setSikker] = useState(false), h = useRef<HTMLHeadingElement>(null);
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, []);
  if (!ferdig) { const k = o.steg.findIndex((x) => !stegOk(x, svar[x.id])); return <section className="g-boks"><p>Det gjenstår noen steg.</p><button type="button" className="g-knapp" onClick={() => ga(k)}>Gå til første steg som mangler</button></section>; }
  const st = stjerner(o, svar), q = o.steg.filter(erOppgave), forste = q.filter((x) => svar[x.id]?.forste).length;
  const neste = ALLE.find((x) => x.rekke === o.rekke && x.nr === o.nr + 1), k = ovingskort(HOVED, { ...alle, [o.id]: { ...(alle[o.id] ?? { steg: 0, startet: null, ferdig: null, stjerner: 0, oppdatert: null }), id: o.id, svar } });
  const venter = lagret === "lagrer" || lagret === "feil";
  return (
    <>
      <section className="g-boks g-resultat g-oferdig"><Stjerner n={st} /><h1 ref={h} tabIndex={-1}>{o.tittel}: fullført</h1>
        <p>Du klarte {forste} av {q.length} oppgaver på første forsøk. {o.rekke === "hoved" ? `${o.del.split(":")[0]} av kortet for Fjellvik er klar.` : ""}</p>
        <div className="g-knapper">{neste ? <button type="button" className="g-knapp stor" disabled={venter} onClick={() => videre(`/spill/opplaring/${neste.id}`)}>{venter ? "Lagrer …" : neste.id === "m9" ? "Gå til sluttprøven" : `Neste: ${neste.tittel}`}</button> : null}<button type="button" className="g-knapp to" onClick={() => videre("/spill/opplaring")}>Til oversikten</button></div>
        {lagret === "feil" && <p className="g-feil">Fikk ikke lagret. Sjekk nettet, så prøver siden igjen av seg selv.</p>}</section>
      {o.rekke === "hoved" && !bestatt && <section className="g-boks"><h2>Øvingskortet ditt så langt</h2><Ovingskort k={k} /></section>}
      {o.mer.length > 0 && <section className="g-boks"><h2>Vil du vite mer?</h2><ul className="g-liste">{o.mer.map((m) => <li key={m.kap + m.tekst}><a href={`/kurs/${m.kap}?fra=spill`} target="_blank" rel="noopener"><b>{m.tekst}</b><span>{kapLabel(m.kap)} i «Aksjeanalyse fra grunnen»</span></a></li>)}</ul></section>}
      <p className="g-hjelp">{sikker ? <>Svarene i dette oppdraget slettes, men oppdraget forblir bestått, og du beholder de beste stjernene. <button type="button" className="g-lenke" onClick={igjen}>Ja, start på nytt</button> <button type="button" className="g-lenke" onClick={() => setSikker(false)}>Avbryt</button></> : <button type="button" className="g-lenke" onClick={() => setSikker(true)}>Ta oppdraget på nytt</button>}</p>
    </>
  );
}
