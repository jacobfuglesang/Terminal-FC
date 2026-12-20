"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Card, Tile } from "@/lib/fc";
import FcRing, { type RingState } from "@/components/FcRing";
import { CardView, TileView } from "@/components/FcCards";
import Markdown from "@/components/Markdown";

type Answer = { q: string; a?: string; error?: string; cards: Card[]; model?: string; used?: string[] };


// Tale: gjør markdown om til setninger som kan leses høyt
function sentences(md: string): string[] {
  const t = md.replace(/\r/g, "").split("\n").map((l) => l.trim().replace(/^[-*•]\s+/, "").replace(/^\d+\.\s+/, "").replace(/^#{1,4}\s+(.*)$/, "$1.")).filter(Boolean).join(" ")
    .replace(/\*\*/g, "").replace(/\s+%/g, " prosent").replace(/\bUSD\b/g, "dollar").replace(/\bNOK\b/g, "kroner").replace(/(\d)\s(\d{3})/g, "$1$2").replace(/−/g, "minus ");
  return t.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
}

function greeting(d: Date) {
  const h = Number(new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", hour: "2-digit", hour12: false }).format(d));
  return h < 5 ? "God natt" : h < 10 ? "God morgen" : h < 14 ? "God dag" : h < 18 ? "God ettermiddag" : "God kveld";
}

/** Oslo Børs: hverdager 09.00–16.20, sluttauksjon til 16.30 (helligdager er ikke tatt med). */
function market(d: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  const m = Number(p.hour) * 60 + Number(p.minute);
  const wd = p.weekday as string;
  const weekend = wd === "Sat" || wd === "Sun";
  if (!weekend && m >= 540 && m < 980) return "Oslo Børs er åpen";
  if (!weekend && m >= 980 && m < 990) return "Sluttauksjon på Oslo Børs";
  if (!weekend && m < 540) return "Oslo Børs åpner kl. 09.00";
  return wd === "Fri" || wd === "Sat" || weekend ? "Oslo Børs er stengt · åpner mandag kl. 09.00" : "Oslo Børs er stengt · åpner i morgen kl. 09.00";
}

type Rec = { start: () => void; stop: () => void; abort: () => void; lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { resultIndex?: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

// Vekkeord: «Hei terminal» (også «hey», «hallo», «ok» og «terminalen»)
const WAKE = /(?:^|\s)(?:hei|hey|hallo|ok|okei)[,.!\s]+terminal(?:en)?\b/i;

/** Kort pip når vekkeordet er hørt. */
function beep() {
  try {
    const A = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!A) return;
    const ctx = new A();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(660, ctx.currentTime);
    o.frequency.linearRampToValueAtTime(990, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.22);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.25);
    setTimeout(() => ctx.close(), 400);
  } catch { /* ingen lyd */ }
}

/** Den mest naturlige norske stemmen nettleseren har: «Natural»/«Neural» (Edge) først, så nettbaserte, så resten. */
function bestVoice(): SpeechSynthesisVoice | null {
  const vs = window.speechSynthesis.getVoices().filter((v) => /^(nb|no|nn)(-|_|$)/i.test(v.lang));
  const score = (v: SpeechSynthesisVoice) => (/natural|neural/i.test(v.name) ? 4 : 0) + (/online|google/i.test(v.name) ? 2 : 0) + (v.localService ? 0 : 1) + (/^nb/i.test(v.lang) ? 0.5 : 0);
  return vs.sort((a, b) => score(b) - score(a))[0] ?? null;
}

type ScreenLike = { left?: number; top?: number; availLeft: number; availTop: number; availWidth: number; availHeight: number };
const CHANNEL = "tfc-skjerm";

// mode «normal»: kommandosenteret på PC-en. Når storskjermen er åpen, blir PC-en styrepult (bare ring og søkefelt).
// mode «display»: storskjermen (/kommando/skjerm). Den henter svaret og viser tekst, grafer og kort.
// De to vinduene snakker sammen med BroadcastChannel inne i nettleseren, uten å gå via serveren.
export default function Kommando({ initialTiles, mode = "normal" }: { initialTiles: Tile[]; mode?: "normal" | "display" }) {
  const display = mode === "display";
  const [tiles, setTiles] = useState(initialTiles);
  const [now, setNow] = useState<Date | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [canListen, setCanListen] = useState(false);
  const [log, setLog] = useState<Answer[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [linked, setLinked] = useState(false); // PC: storskjermen er åpen
  const [wakeOn, setWakeOn] = useState(false);
  const [wakeMode, setWakeMode] = useState<"armed" | "command">("armed");
  const [remote, setRemote] = useState({ busy: false, speaking: false });
  const [hint, setHint] = useState("");
  const [isFull, setIsFull] = useState(true);
  const chan = useRef<BroadcastChannel | null>(null);
  const lastHere = useRef(0);
  const popup = useRef<Window | null>(null);
  const askRef = useRef<((q: string, spoken?: boolean) => void) | null>(null);
  const submitRef = useRef<((q: string, spoken?: boolean) => void) | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const rec = useRef<Rec | null>(null);
  const voice = useRef<SpeechSynthesisVoice | null>(null);
  const queue = useRef<string[]>([]);

  // Klokke og live-tall
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    const l = setInterval(() => {
      fetch("/api/fc", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => d?.tiles && setTiles(d.tiles)).catch(() => {});
    }, 60_000);
    return () => { clearInterval(t); clearInterval(l); };
  }, []);

  // Stemmer og innstilling for opplesning
  useEffect(() => {
    try {
      setVoiceOn(localStorage.getItem("fc-voice") !== "0");
      setWakeOn(localStorage.getItem("fc-wake") === "1");
    } catch { /* ingen lagring */ }
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    setCanListen(!!(W.SpeechRecognition || W.webkitSpeechRecognition));
    if (!("speechSynthesis" in window)) return;
    const pick = () => { voice.current = bestVoice(); };
    pick();
    window.speechSynthesis.addEventListener("voiceschanged", pick);
    return () => { window.speechSynthesis.removeEventListener("voiceschanged", pick); window.speechSynthesis.cancel(); };
  }, []);

  const stopSpeech = useCallback(() => {
    queue.current = [];
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  const speakNext = useCallback(() => {
    const s = queue.current.shift();
    if (!s) { setSpeaking(false); return; }
    const u = new SpeechSynthesisUtterance(s);
    u.lang = voice.current?.lang ?? "nb-NO";
    if (voice.current) u.voice = voice.current;
    u.rate = 1.03;
    u.onend = () => speakNext();
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }, []);

  const speak = useCallback((text: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    queue.current = sentences(text);
    setSpeaking(true);
    speakNext();
  }, [speakNext]);

  const ask = useCallback(async (question: string, spoken = false) => {
    const text = question.trim();
    if (text.length < 2 || busy) return;
    stopSpeech();
    setBusy(true);
    setQ("");
    setSearchOpen(false);
    setLog((l) => [{ q: text, cards: [] }, ...l].slice(0, 6));
    try {
      const r = await fetch("/api/fc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text }) });
      const d = await r.json().catch(() => ({}));
      const item: Answer = { q: text, a: d.answer, error: r.ok ? undefined : d.error || "Noe gikk galt.", cards: d.cards ?? [], model: d.model, used: d.used };
      setLog((l) => [item, ...l.slice(1)]);
      if (d.answer && (voiceOn || spoken)) speak(d.answer);
    } catch {
      setLog((l) => [{ q: text, error: "Fikk ikke kontakt med serveren.", cards: [] }, ...l.slice(1)]);
    } finally {
      setBusy(false);
    }
  }, [busy, speak, stopSpeech, voiceOn]);

  const listen = useCallback(() => {
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const R = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!R) return;
    if (listening) { rec.current?.stop(); return; }
    stopSpeech();
    const r = new R();
    r.lang = "nb-NO";
    r.interimResults = true;
    r.continuous = false;
    let finalText = "";
    r.onresult = (e) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) {
        t += e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText = t;
      }
      setQ(t);
    };
    r.onerror = () => setListening(false);
    r.onend = () => {
      setListening(false);
      if (finalText.trim()) submitRef.current?.(finalText, true);
    };
    rec.current = r;
    setListening(true);
    r.start();
  }, [listening, stopSpeech]);

  askRef.current = ask;
  // På PC med storskjerm sendes spørsmålet dit; ellers spør vi selv
  const submit = useCallback((question: string, spoken = false) => {
    const t = question.trim();
    if (!display && linked) {
      if (t.length < 2) return;
      chan.current?.postMessage({ t: "ask", q: t, spoken });
      setQ("");
      return;
    }
    ask(t, spoken);
  }, [ask, display, linked]);
  submitRef.current = submit;

  // Kanalen mellom PC-vinduet og storskjermen
  useEffect(() => {
    if (!("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(CHANNEL);
    chan.current = ch;
    ch.onmessage = (e: MessageEvent) => {
      const m = (e.data ?? {}) as { t?: string; q?: string; spoken?: boolean; on?: boolean; busy?: boolean; speaking?: boolean };
      if (display) {
        if (m.t === "ask" && m.q) askRef.current?.(m.q, !!m.spoken);
        if (m.t === "stop") stopSpeech();
        if (m.t === "voice") { setVoiceOn(!!m.on); if (!m.on) stopSpeech(); }
        if (m.t === "activity") window.dispatchEvent(new Event("mousemove")); // holder storskjermen innlogget mens du bruker PC-en
        if (m.t === "lock") window.location.href = "/login?neste=/kommando/skjerm";
        if (m.t === "close") window.close();
        if (m.t === "hello") ch.postMessage({ t: "here" });
      } else {
        if (m.t === "here" || m.t === "state") { lastHere.current = Date.now(); setLinked(true); }
        if (m.t === "state") setRemote({ busy: !!m.busy, speaking: !!m.speaking });
        if (m.t === "bye") { lastHere.current = 0; setLinked(false); setRemote({ busy: false, speaking: false }); }
      }
    };
    if (display) {
      const here = () => ch.postMessage({ t: "here" });
      const bye = () => ch.postMessage({ t: "bye" });
      here();
      const hb = setInterval(here, 4000);
      window.addEventListener("pagehide", bye);
      return () => { clearInterval(hb); window.removeEventListener("pagehide", bye); bye(); ch.close(); chan.current = null; };
    }
    ch.postMessage({ t: "hello" });
    const hb = setInterval(() => {
      if (lastHere.current && Date.now() - lastHere.current > 12_000) { lastHere.current = 0; setLinked(false); setRemote({ busy: false, speaking: false }); }
    }, 3000);
    return () => { clearInterval(hb); ch.close(); chan.current = null; };
  }, [display, stopSpeech]);

  // Storskjermen forteller PC-en om den tenker eller snakker, så ringen på PC-en beveger seg likt
  useEffect(() => {
    if (display) chan.current?.postMessage({ t: "state", busy, speaking });
  }, [display, busy, speaking]);

  // PC-en sender et livstegn når du bruker den, så storskjermen ikke logger seg ut av seg selv
  useEffect(() => {
    if (display || !linked) return;
    let last = 0;
    const f = () => { if (Date.now() - last > 15_000) { last = Date.now(); chan.current?.postMessage({ t: "activity" }); } };
    const ev = ["mousemove", "keydown", "mousedown", "touchstart", "wheel"];
    ev.forEach((e) => window.addEventListener(e, f, { passive: true }));
    return () => ev.forEach((e) => window.removeEventListener(e, f));
  }, [display, linked]);

  // Meldinger om skjermene forsvinner etter en stund
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(""), 15_000);
    return () => clearTimeout(t);
  }, [hint]);

  // Storskjermen: vis knapp for fullskjerm når den ikke er i fullskjerm
  useEffect(() => {
    if (!display) return;
    const f = () => setIsFull(!!document.fullscreenElement);
    f();
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, [display]);

  /** Åpner storskjermen på den andre skjermen (Chrome spør om lov til å se skjermene første gang). */
  const openDisplay = async () => {
    setHint("");
    let feats = "popup=yes,width=1280,height=800";
    try {
      const W = window as unknown as { getScreenDetails?: () => Promise<{ screens: ScreenLike[]; currentScreen: ScreenLike }> };
      if (W.getScreenDetails) {
        const sd = await W.getScreenDetails();
        const cur = sd.currentScreen;
        const other = sd.screens.find((x) => x !== cur && (x.availLeft !== cur.availLeft || x.availTop !== cur.availTop)) ?? null;
        if (other) feats = `popup=yes,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`;
        else setHint("Fant bare én skjerm. Visningen åpnes i et eget vindu som du kan dra til storskjermen.");
      } else setHint("Denne nettleseren kan ikke plassere vinduet selv. Dra det til storskjermen.");
    } catch {
      setHint("Chrome fikk ikke se skjermene. Dra vinduet til storskjermen selv, eller tillat «Vindusbehandling» for siden (hengelåsen i adressefeltet).");
    }
    const w = window.open("/kommando/skjerm", "tfc-skjerm", feats);
    if (!w) setHint("Chrome stoppet vinduet. Trykk på «Storskjerm» én gang til.");
    else popup.current = w;
  };

  const closeDisplay = () => {
    chan.current?.postMessage({ t: "close" });
    try { popup.current?.close(); } catch { /* allerede lukket */ }
    popup.current = null;
    lastHere.current = 0;
    setLinked(false);
    setRemote({ busy: false, speaking: false });
  };

  const controller = !display && linked;

  // Vekkeord: lytter hele tiden etter «Hei terminal» (bare på PC-en). Pauser mens svaret leses opp eller du bruker mikrofonknappen,
  // så den ikke hører seg selv. Chrome sender lyden til Google for å gjøre den om til tekst mens den lytter.
  const pauseWake = display || !wakeOn || listening || speaking || remote.speaking;
  useEffect(() => {
    if (pauseWake) return;
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const R = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!R) return;
    let stopped = false;
    let mode: "armed" | "command" = "armed";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let heard = false;
    const arm = () => { mode = "armed"; heard = false; setWakeMode("armed"); };
    const fire = (text: string) => {
      if (timer) clearTimeout(timer);
      arm();
      setQ("");
      submitRef.current?.(text, true);
    };
    const command = () => {
      mode = "command";
      setWakeMode("command");
      if (!heard) beep();
      heard = true;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { arm(); setQ(""); }, 8000);
    };
    const r = new R();
    r.lang = "nb-NO";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      for (let i = e.resultIndex ?? 0; i < e.results.length; i++) {
        const res = e.results[i];
        const text = res[0].transcript.trim();
        if (mode === "armed") {
          const m = WAKE.exec(text);
          if (!m) continue;
          const rest = text.slice((m.index ?? 0) + m[0].length).replace(/^[\s,.!?]+/, "");
          if (!heard) { beep(); heard = true; }
          if (res.isFinal) {
            if (rest.length > 3) fire(rest);
            else command();
          } else if (rest) setQ(rest);
        } else {
          setQ(text);
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => { arm(); setQ(""); }, 8000);
          if (res.isFinal && text.replace(WAKE, "").trim().length > 1) fire(text.replace(WAKE, "").trim());
        }
      }
    };
    r.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        stopped = true;
        setWakeOn(false);
        setHint("Chrome fikk ikke bruke mikrofonen. Tillat mikrofon for siden (hengelåsen i adressefeltet) og slå på vekkeordet igjen.");
      }
    };
    r.onend = () => { if (!stopped) setTimeout(() => { if (!stopped) try { r.start(); } catch { /* starter allerede */ } }, 400); };
    try { r.start(); } catch { /* starter allerede */ }
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      setWakeMode("armed");
      try { r.abort(); } catch { /* allerede stoppet */ }
    };
  }, [pauseWake]);

  const toggleWake = () => {
    const v = !wakeOn;
    setWakeOn(v);
    try { localStorage.setItem("fc-wake", v ? "1" : "0"); } catch { /* ingen lagring */ }
  };
  const compact = !controller && log.length > 0;

  // Når søkefeltet åpnes igjen (trykk på ringen), settes markøren rett i det
  useEffect(() => {
    if (searchOpen) input.current?.focus();
  }, [searchOpen]);

  // Snarveier: / for å skrive, Esc for å stoppe opplesning og lukke søkefeltet
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement !== input.current) {
        e.preventDefault();
        if (compact) setSearchOpen(true);
        else input.current?.focus();
      }
      if (e.key === "Escape") {
        stopSpeech();
        if (compact) setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [stopSpeech, compact]);

  const isBusy = controller ? remote.busy : busy;
  const isSpeaking = controller ? remote.speaking : speaking;
  const state: RingState = isBusy ? "think" : isSpeaking ? "speak" : "idle";
  const label = isBusy ? "Tenker …" : isSpeaking ? "Snakker" : listening || wakeMode === "command" ? "Lytter …" : "Klar";
  const toggleVoice = () => {
    const v = !voiceOn;
    setVoiceOn(v);
    if (!v) stopSpeech();
    chan.current?.postMessage({ t: "voice", on: v });
    try { localStorage.setItem("fc-voice", v ? "1" : "0"); } catch { /* ingen lagring */ }
  };
  const stopAll = () => { stopSpeech(); if (controller) chan.current?.postMessage({ t: "stop" }); };
  const shown = display ? log.slice(0, 1) : log;

  return (
    <div className={`fc-page${compact ? " fc-compact" : ""}${compact && searchOpen ? " fc-searching" : ""}${display ? " fc-display" : ""}${controller ? " fc-controller" : ""}`}>
      {!display && (
        <Link href="/" className="fc-back" aria-label="Til den vanlige terminalen">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
          Terminal
        </Link>
      )}

      {!display && (
        <div className="fc-screen">
          {linked ? (
            <>
              <span className="fc-dot" aria-hidden="true" /> Storskjerm tilkoblet
              <button type="button" onClick={closeDisplay}>Koble fra</button>
            </>
          ) : (
            <button type="button" onClick={openDisplay} title="Vis svarene på en ekstra skjerm">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
              Storskjerm
            </button>
          )}
          {hint && <div className="fc-hint" role="status">{hint}</div>}
        </div>
      )}

      {display && !isFull && (
        <button type="button" className="fc-full" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>Trykk for fullskjerm</button>
      )}

      {!compact && !display && !controller && (
      <header className="fc-head">
        <div className="fc-hello">{now ? greeting(now) : "\u00a0"}</div>
        <div className="fc-sub">
          {now ? (
            <>
              <span className="fc-clock">{new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(now)}</span>
              {" · "}{new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", weekday: "long", day: "numeric", month: "long" }).format(now)}
              {" · "}<span className={market(now).includes("åpen") || market(now).includes("auksjon") ? "fc-open" : ""}>{market(now)}</span>
            </>
          ) : "\u00a0"}
        </div>
      </header>
      )}

      {/* Storskjermen viser ingen ring og intet søkefelt, bare bakgrunnen og svarene */}
      {display ? null : compact ? (
        // Etter et spørsmål: liten ring oppe til venstre. Trykk på den for å stille et nytt spørsmål.
        <div className="fc-stage">
          <button type="button" className="fc-ringbtn" onClick={() => setSearchOpen((o) => !o)} aria-label={searchOpen ? "Skjul søkefeltet" : "Still et nytt spørsmål"} aria-expanded={searchOpen} title="Nytt spørsmål">
            <FcRing state={state} label={label} />
          </button>
        </div>
      ) : (
        <div className={`fc-stage${display || controller ? " fc-solo" : ""}`}>
          {!display && !controller && <div className="fc-side fc-left">{tiles.slice(0, 2).map((t) => <TileView key={t.label} t={t} />)}</div>}
          <FcRing state={state} label={label} />
          {!display && !controller && <div className="fc-side fc-right">{tiles.slice(2, 4).map((t) => <TileView key={t.label} t={t} />)}</div>}
        </div>
      )}

      {!display && (!compact || searchOpen) && (
      <form className="fc-search" onSubmit={(e) => { e.preventDefault(); submit(q); }} role="search">
        <label htmlFor="fc-q" className="sr">Spør assistenten</label>
        <input id="fc-q" ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={listening ? "Jeg lytter …" : ""} title="Trykk / for å skrive" autoComplete="off" autoFocus maxLength={500} />
        {canListen && (
          <button type="button" className={`fc-ib${listening ? " on" : ""}`} onClick={listen} aria-label={listening ? "Stopp lytting" : "Snakk inn spørsmålet"} aria-pressed={listening}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          </button>
        )}
        {canListen && !display && (
          <button type="button" className={`fc-ib${wakeOn ? " on" : ""}`} onClick={toggleWake} aria-pressed={wakeOn}
            aria-label={wakeOn ? "Slå av vekkeordet «Hei terminal»" : "Slå på vekkeordet «Hei terminal»"} title={wakeOn ? "Vekkeord på: si «Hei terminal»" : "Vekkeord av"}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8.5a6 6 0 0 1 12 0c0 3.5-3 4.5-3 7.5a3 3 0 0 1-6 0" /><path d="M9.5 8.5a2.5 2.5 0 0 1 5 0" />{!wakeOn && <path d="M3 3l18 18" />}</svg>
          </button>
        )}
        <button type="button" className={`fc-ib${voiceOn ? " on" : ""}`} onClick={toggleVoice} aria-label={voiceOn ? "Slå av opplesning" : "Slå på opplesning"} aria-pressed={voiceOn} title={voiceOn ? "Svarene leses høyt" : "Opplesning er av"}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z" />{voiceOn ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="M16 9l5 6M21 9l-5 6" />}</svg>
        </button>
        <button type="submit" className="fc-go" disabled={isBusy || q.trim().length < 2} aria-label="Send spørsmålet">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
      </form>
      )}

      {controller && <p className="fc-status">Svarene vises på storskjermen.</p>}
      {!display && wakeOn && !compact && (
        <p className="fc-status fc-wake">{wakeMode === "command" ? "Jeg lytter – hva lurer du på?" : "Si «Hei terminal» og spørsmålet ditt"}</p>
      )}

      {isSpeaking && (
        <div className="fc-quick">
          <button type="button" className="fc-stop" onClick={stopAll}>Stopp opplesning</button>
        </div>
      )}

      {!controller && (
      <div className="fc-out" aria-live="polite">
        {shown.map((x, i) => (
          <article key={log.length - i} className={`fc-answer${i ? " fc-old" : ""}`}>
            <div className="fc-q">{x.q}</div>
            {!x.a && !x.error && <div className="fc-wait"><span /><span /><span /> Henter data og tenker</div>}
            {x.error && <div className="fc-err">{x.error}</div>}
            {x.a && (
              <div className="fc-a">
                <Markdown text={x.a} />
                <div className="fc-meta">
                  {!speaking && i === 0 && <button type="button" className="fc-link" onClick={() => speak(x.a!)}>Les høyt</button>}
                  {x.used && x.used.length > 0 && <span> · Brukte: {x.used.join(" · ")}</span>}
                  {x.model && <span> · {x.model}</span>}
                </div>
              </div>
            )}
            {x.cards.length > 0 && <div className="fc-cards">{x.cards.map((c, j) => <CardView key={j} c={c} />)}</div>}
          </article>
        ))}
      </div>
      )}
      {!display && <p className="fc-foot">Svarene bygger på terminalens egne data og kunnskap. Ingen kjøps- eller salgsråd.</p>}
    </div>
  );
}
