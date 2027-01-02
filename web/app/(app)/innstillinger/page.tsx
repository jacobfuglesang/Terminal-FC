import PackToggle from "@/components/PackToggle";
import UtseendeValg from "@/components/UtseendeValg";
import { getFollowed, getPacks } from "@/lib/follow";
import { getUtseende } from "@/lib/term/oppsett";

export const dynamic = "force-dynamic";

export default async function Innstillinger() {
  const [packs, fol, utseende] = await Promise.all([getPacks(), getFollowed(), getUtseende()]);
  const owned = fol.filter((f) => f.owned).length;
  return (
    <>
      <section className="panel" aria-labelledby="h-utseende">
        <div className="ph"><h2 id="h-utseende">Utseende</h2><span className="src">Gjelder på alle enhetene dine</span></div>
        <UtseendeValg valg={utseende} />
      </section>
      <section className="panel" aria-labelledby="h-pak">
        <div className="ph"><h2 id="h-pak">Sektorpakker</h2><span className="src">Ekstra sider og data for én sektor</span></div>
        <p className="src" style={{ marginTop: 0, fontSize: 13, lineHeight: 1.55 }}>
          Terminalen er en vanlig aksjeterminal: du velger selv aksjer fra hvilken som helst sektor i watchlisten. En sektorpakke legger til
          egne sider og data for én sektor. Når en pakke er av, skjules sidene og innsamlingen hopper over pakkens data og KI-jobber, så
          KI-kvoten går til aksjene dine. Data som allerede er lagret, blir liggende.
        </p>
        <div className="srcrow" style={{ alignItems: "center" }}>
          <div style={{ flex: 1 }}>
            <b>Shipping</b>
            <div className="src">Fraktrater, trafikk og kart, vær, bunkers, 15 rederier, kvartals- og meglerrapporter lest av KI, bookinger og fundament.</div>
          </div>
          <PackToggle id="shipping" on={packs.shipping} label="Sektorpakke shipping" />
        </div>
        <div className="srcrow" style={{ alignItems: "center", opacity: 0.6 }}>
          <div style={{ flex: 1 }}><b>Flere pakker</b><div className="src">Laks, energi, bank eller annet kan lages som egne pakker når du vil.</div></div>
        </div>
      </section>
      <section className="panel" aria-labelledby="h-ki">
        <div className="ph"><h2 id="h-ki">KI-oppdateringer</h2><span className="src">{owned} eier · {fol.length - owned} følger</span></div>
        <table className="tbl"><thead><tr><th>Hva</th><th style={{ textAlign: "left", paddingLeft: 16 }}>Når (norsk tid)</th><th style={{ textAlign: "left", paddingLeft: 16 }}>Nivå</th></tr></thead><tbody>
          <tr><td>Aksjer du eier</td><td style={{ textAlign: "left", paddingLeft: 16 }}>06:30, 12:00, 16:45, 22:00 + ved viktige nyheter</td><td style={{ textAlign: "left", paddingLeft: 16 }}>Dyp: beste modell, mer data, seks tidsperioder</td></tr>
          <tr><td>Aksjer du følger</td><td style={{ textAlign: "left", paddingLeft: 16 }}>06:30 og 16:45</td><td style={{ textAlign: "left", paddingLeft: 16 }}>Enkel: rask modell, kortere data, tre tidsperioder</td></tr>
          <tr><td>Porteføljeoppsummering</td><td style={{ textAlign: "left", paddingLeft: 16 }}>Samme tider som aksjene du eier</td><td style={{ textAlign: "left", paddingLeft: 16 }}>Bare andeler i prosent sendes til KI, aldri beløp</td></tr>
        </tbody></table>
        <p className="note">Watchlisten har plass til 60 aksjer. Tidene kan bli litt forsinket når GitHub er treg.</p>
      </section>
    </>
  );
}
