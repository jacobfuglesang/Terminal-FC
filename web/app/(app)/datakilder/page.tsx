import StoragePanel from "@/components/StoragePanel";
import { getRunLogStart, getRuns24, getStatus } from "@/lib/db";
import { osloTime } from "@/lib/format";
import { FREQ_TEXT, GROUPS, SOURCES, type SourceInfo, WEAKNESSES, isLate } from "@/lib/sources";
import { storageInfo } from "@/lib/storage";
import { getPacks } from "@/lib/follow";

export const dynamic = "force-dynamic";

type State = "ok" | "late" | "fail" | "none" | "pause";
const STATE_TEXT: Record<State, string> = { ok: "OK", late: "Forsinket", fail: "Feil", none: "Ikke kjørt ennå", pause: "På pause (sektorpakken er av)" };

function Flow({ counts }: { counts: { group: string; n: number }[] }) {
  const W = 760, H = 60 + counts.length * 60;
  const mid = H / 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="Dataflyt: kildene hentes av GitHub Actions, lagres i Neon-databasen og vises i Terminal FC">
      <defs>
        <filter id="gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <linearGradient id="ln" x1="0" x2="1"><stop offset="0" stopColor="#E8EEF5" stopOpacity=".12" /><stop offset="1" stopColor="#E8EEF5" stopOpacity=".8" /></linearGradient>
      </defs>
      {Array.from({ length: Math.ceil(W / 40) + 1 }, (_, i) => <line key={`v${i}`} x1={i * 40} y1={0} x2={i * 40} y2={H} stroke="rgba(232,238,245,.05)" />)}
      {Array.from({ length: Math.ceil(H / 40) + 1 }, (_, i) => <line key={`h${i}`} x1={0} y1={i * 40} x2={W} y2={i * 40} stroke="rgba(232,238,245,.05)" />)}
      {counts.map((g, i) => {
        const y = 30 + i * 60;
        return (
          <g key={g.group}>
            <rect x={20} y={y} width={170} height={40} rx={20} fill="#101214" stroke="rgba(255,255,255,.12)" />
            <circle cx={42} cy={y + 20} r={4} fill="#E8EEF5" filter="url(#gl)" />
            <text x={56} y={y + 25} fill="#F2F4F6" fontSize={14} fontFamily="Inter, sans-serif" fontWeight={500}>{g.group.split(" ")[0]}</text>
            <text x={176} y={y + 25} fill="#80868D" fontSize={12} fontFamily="JetBrains Mono, monospace" textAnchor="end">{g.n}</text>
            <path d={`M190,${y + 20} C260,${y + 20} 260,${mid - 50} 320,${mid - 50}`} fill="none" stroke="url(#ln)" strokeWidth={1.5} />
          </g>
        );
      })}
      <rect x={320} y={mid - 92} width={190} height={84} rx={14} fill="#14171A" stroke="#E8EEF5" strokeOpacity={0.5} />
      <text x={336} y={mid - 58} fill="#F2F4F6" fontSize={17} fontFamily="Inter Tight, Inter, sans-serif" fontWeight={600}>GitHub Actions</text>
      <text x={336} y={mid - 34} fill="#A1A7AE" fontSize={12} fontFamily="Inter, sans-serif">Henter hvert 15. minutt</text>
      <line x1={415} y1={mid - 8} x2={415} y2={mid + 30} stroke="#E8EEF5" strokeWidth={2} filter="url(#gl)" />
      <rect x={320} y={mid + 30} width={190} height={84} rx={14} fill="#14171A" stroke="#E8EEF5" strokeOpacity={0.5} />
      <text x={336} y={mid + 64} fill="#F2F4F6" fontSize={17} fontFamily="Inter Tight, Inter, sans-serif" fontWeight={600}>Neon-database</text>
      <text x={336} y={mid + 88} fill="#A1A7AE" fontSize={12} fontFamily="Inter, sans-serif">Alt lagres her, ikke i koden</text>
      <path d={`M510,${mid + 72} C560,${mid + 72} 560,${mid} 600,${mid}`} fill="none" stroke="#E8EEF5" strokeWidth={2} filter="url(#gl)" />
      <rect x={600} y={mid - 60} width={140} height={120} rx={14} fill="#E8EEF5" filter="url(#gl)" opacity={0.92} />
      <text x={670} y={mid - 10} fill="#0B0E12" fontSize={17} fontFamily="Inter Tight, Inter, sans-serif" fontWeight={700} textAnchor="middle">Terminal FC</text>
      <text x={670} y={mid + 12} fill="#0B0E12" fontSize={12} fontFamily="Inter, sans-serif" textAnchor="middle">Leser bare</text>
      <text x={670} y={mid + 28} fill="#0B0E12" fontSize={12} fontFamily="Inter, sans-serif" textAnchor="middle">databasen</text>
    </svg>
  );
}

export default async function Datakilder() {
  const [status, runs, logStart, storage, packs] = await Promise.all([getStatus(), getRuns24(), getRunLogStart(), storageInfo(), getPacks()]);
  const byLabel = Object.fromEntries(status.map((s) => [s.source, s]));
  const now = new Date();

  // Kilder i katalogen, pluss ukjente navn fra databasen (så ingenting forsvinner)
  const known = new Set(SOURCES.map((s) => s.label));
  const extra: SourceInfo[] = status.filter((s) => !known.has(s.source)).map((s) => ({ label: s.source, name: s.source, group: "Intern", what: "Ikke beskrevet ennå", quality: "–", freq: "intern", used: "–" }));
  const all = [...SOURCES, ...extra];
  const rows = all.map((src) => {
    const st = byLabel[src.label];
    const state: State = src.pack && !packs[src.pack] ? "pause" : !st ? "none" : st.ok === false ? "fail" : isLate(src.freq, st.last_run, now) ? "late" : "ok";
    return { src, st, state };
  });
  const ext = rows.filter((r) => r.src.group !== "Intern" && r.state !== "pause");
  const nOk = ext.filter((r) => r.state === "ok").length;
  const late = ext.filter((r) => r.state === "late");
  const fail = ext.filter((r) => r.state === "fail");
  const lastRun = status.reduce<string | null>((m, s) => (s.last_run && (!m || s.last_run > m) ? s.last_run : m), null);
  const counts = GROUPS.filter((g) => g !== "Intern").map((g) => ({ group: g, n: SOURCES.filter((s) => s.group === g).length }));

  // 24 timer bakover, én kolonne per hel time
  const startHour = new Date(now); startHour.setMinutes(0, 0, 0);
  const hours = Array.from({ length: 24 }, (_, i) => new Date(startHour.getTime() - (23 - i) * 3.6e6).toISOString());
  const cell = (label: string, h: string) => runs.find((r) => r.source === label && r.hour === h);
  const hourLabel = (iso: string) => new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", hour: "2-digit" }).format(new Date(iso));
  const pill = nOk === ext.length ? "Alle kilder i orden" : `${nOk} av ${ext.length} kilder i orden`;

  return (
    <>
      <section className="hero">
        <div style={{ flex: "1 1 380px", minWidth: 0 }}>
          <div className={`statuspill ${fail.length ? "bad" : nOk === ext.length ? "good" : "warn"}`}><span className="dot" />{pill}{lastRun ? ` · ${osloTime(lastRun, false)}` : ""}</div>
          <h2 className="display">Hvor dataene<br />kommer fra</h2>
          <p className="lede">{ext.length} kilder hentes automatisk inn i én database. Her ser du hva som hentes, hvor ofte, hvor godt du kan stole på det, og hva som har feilet.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <a href="#kilder" className="pillbtn solid">Se alle kilder</a>
            <a href="#dogn" className="pillbtn">Siste døgn</a>
          </div>
        </div>
        <div className="card" style={{ flex: "1.3 1 460px", minWidth: 0, padding: 10 }}><Flow counts={counts} /></div>
      </section>

      <div className="kpis">
        <div className="kpi"><div className="l">Kilder i orden</div><div className="v m" style={{ color: "var(--up)" }}>{nOk}/{ext.length}</div><div className="d">siste henting OK</div></div>
        <div className="kpi"><div className="l">Forsinket</div><div className="v m" style={{ color: late.length ? "var(--warn)" : undefined }}>{late.length}</div><div className="d">{late.map((r) => r.src.name).join(" · ") || "ingen"}</div></div>
        <div className="kpi"><div className="l">Feil</div><div className="v m" style={{ color: fail.length ? "var(--down)" : undefined }}>{fail.length}</div><div className="d">{fail.map((r) => r.src.name).join(" · ") || "ingen"}</div></div>
        <div className="kpi"><div className="l">Siste henting</div><div className="v m">{lastRun ? osloTime(lastRun, false) : "–"}</div><div className="d">{lastRun ? osloTime(lastRun) : "Ingen hentinger ennå"}</div></div>
      </div>

      <section className="panel" id="kilder" aria-labelledby="h-kilder">
        <div className="ph"><h2 id="h-kilder">Alle kilder</h2><span className="src">Grønn prikk = OK · gul = forsinket · rød = feil</span></div>
        <div className="masonry">
          {GROUPS.map((g) => {
            const items = rows.filter((r) => r.src.group === g);
            if (!items.length) return null;
            return (
              <div key={g} className="card srcgroup">
                <div className="sgh"><h3>{g}</h3><span className="src">{items.length} {items.length === 1 ? "kilde" : "kilder"}</span></div>
                {items.map(({ src, st, state }) => (
                  <div key={src.label} className="srcrow">
                    <span className={`dot s-${state}`} role="img" aria-label={STATE_TEXT[state]} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <b>{src.name}</b>
                        <span className={`m t-${state}`} style={{ fontSize: 12 }} title={st?.last_ok ? `Sist OK ${osloTime(st.last_ok)}` : undefined}>{st?.last_run ? osloTime(st.last_run) : "–"}</span>
                      </div>
                      <div className="src" style={{ marginTop: 2 }}>{src.what}</div>
                      <div className="chips">
                        {src.quality !== "–" && <span className="chip2 q">Kvalitet {src.quality}</span>}
                        <span className="chip2">{FREQ_TEXT[src.freq]}</span>
                        {src.weak && <span className="chip2 w">{src.weak}</span>}
                        {state === "pause" && <span className="chip2">Pause</span>}
                      </div>
                      {state === "fail" && st?.message && <div className="errline m">{st.message}</div>}
                      <div className="src" style={{ marginTop: 4 }}>Brukes på: {src.used}</div>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        <p className="note">Kvalitet: A = offisiell kilde · B = kjent medie eller dataleverandør · C = annenhånd. Analyseverktøy, ikke investeringsråd.</p>
      </section>

      <div className="row">
        <section className="panel" id="dogn" style={{ flex: "999 1 640px", alignSelf: "flex-start" }} aria-labelledby="h-dogn">
          <div className="ph"><h2 id="h-dogn">Siste 24 timer</h2><span className="src">Én rute per time, norsk tid</span></div>
          {runs.length === 0 ? (
            <div className="empty">Loggen starter ved neste henting. Stripen fylles i løpet av det første døgnet.</div>
          ) : (
            <div className="strip">
              {rows.filter((r) => r.src.group !== "Intern").map(({ src }) => (
                <div key={src.label} style={{ display: "contents" }}>
                  <div className="sl">{src.name}</div>
                  <div className="sc">
                    {hours.map((h) => {
                      const c = cell(src.label, h);
                      const cls = !c ? "" : c.okN === c.n ? "r-ok" : c.okN === 0 ? "r-fail" : "r-mix";
                      return <span key={h} className={cls} title={`${src.name} kl. ${hourLabel(h)}: ${!c ? "ingen henting" : `${c.okN} av ${c.n} OK`}`} />;
                    })}
                  </div>
                </div>
              ))}
              <div />
              <div className="sc axis m">{hours.map((h, i) => <span key={h}>{i % 3 === 0 ? hourLabel(h) : ""}</span>)}</div>
            </div>
          )}
          {logStart && <p className="note">Loggen startet {osloTime(logStart)}. Tomme ruter betyr at kilden ikke skal hentes den timen.</p>}
        </section>
        <div style={{ flex: "1 1 320px", minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <section className="panel" aria-labelledby="h-feil">
            <div className="ph"><h2 id="h-feil">Feil akkurat nå</h2><span className="src">{fail.length + late.length} saker</span></div>
            {fail.length + late.length === 0 ? <div className="empty">Ingen feil eller forsinkelser.</div> : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {[...fail, ...late].map(({ src, st, state }) => (
                  <div key={src.label} className={`issue ${state}`}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b>{src.name}</b><span className="m" style={{ fontSize: 12 }}>{osloTime(st?.last_run)}</span></div>
                    <div style={{ marginTop: 4, fontSize: 12 }}>{state === "fail" ? st?.message || "Feil uten melding" : `Ikke hentet på en stund. Sist OK ${osloTime(st?.last_ok)}.`}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="panel" aria-labelledby="h-kritisk">
            <div className="ph"><h2 id="h-kritisk">Vær kritisk til</h2></div>
            {WEAKNESSES.map((w) => (
              <div key={w.title} className="weak">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b>{w.title}</b><span className={`chip2 ${w.level === "Høy" ? "hi" : w.level === "Middels" ? "w" : ""}`}>{w.level}</span></div>
                <div className="src" style={{ marginTop: 3, fontSize: 12, lineHeight: 1.5 }}>{w.text}</div>
              </div>
            ))}
          </section>
        </div>
      </div>

      <StoragePanel info={storage} />
    </>
  );
}
