import TimeChart from "@/components/TimeChart";
import { change } from "@/lib/calc";
import { getAllDaily, getQuotes } from "@/lib/db";
import { fmt, pct, up } from "@/lib/format";
import { MARKET_NAME } from "@/lib/universe";

export const dynamic = "force-dynamic";

const ITEMS: { sym: string; unit: string; why: string; color: string; dec: number }[] = [
  { sym: "BZ=F", unit: "USD per fat", why: "Oljeprisen styrer inntektene til olje- og gasselskapene og kostnadene for flyselskaper, transport og industri. Den påvirker også inflasjonen og kronekursen.", color: "#E8EEF5", dec: 2 },
  { sym: "TTF=F", unit: "EUR per MWh", why: "Europeisk gasspris. Viktig for Equinor og andre gassprodusenter, og for strømprisen og kostnadene til industrien i Europa.", color: "#4FD1C5", dec: 2 },
  { sym: "GC=F", unit: "USD per unse", why: "Gull stiger ofte når investorene er urolige, når realrentene faller eller når dollaren svekkes.", color: "#F2C94C", dec: 0 },
  { sym: "HG=F", unit: "USD per pund", why: "Kobber følger industriaktiviteten, særlig i Kina, og regnes som et tidlig tegn på hvor verdensøkonomien er på vei.", color: "#E09F5A", dec: 3 },
  { sym: "^TNX", unit: "prosent", why: "Renten på amerikanske tiårige statsobligasjoner. Høyere rente gjør framtidig inntjening mindre verdt i dag og rammer særlig vekstaksjer og selskaper med mye gjeld.", color: "#5BA8FF", dec: 2 },
  { sym: "NOK=X", unit: "kroner per dollar", why: "Svakere krone gir høyere verdi målt i kroner for utenlandske aksjer og fond, og for norske selskaper som tjener i dollar.", color: "#A0A7B2", dec: 3 },
  { sym: "EURNOK=X", unit: "kroner per euro", why: "Viktig for europeiske aksjer og fond du eier, og for norske eksportbedrifter som selger til Europa.", color: "#B98CFF", dec: 3 },
  { sym: "NG=F", unit: "USD per MMBtu", why: "Amerikansk gasspris. Påvirker kraftprisene og kostnadene for industrien i USA.", color: "#7BE3A6", dec: 3 },
  { sym: "ZS=F", unit: "US-cent per bushel", why: "Soyabønner er en av verdens største landbruksvarer. Prisen påvirker matvareinflasjonen og selskaper som Yara og Orkla.", color: "#9FD8A0", dec: 0 },
  { sym: "OSEBX.OL", unit: "indeks", why: "Oslo Børs hovedindeks, til sammenligning.", color: "#E8EAED", dec: 0 },
];

export default async function Ravarer() {
  const [daily, quotes] = await Promise.all([getAllDaily(ITEMS.map((i) => i.sym)), getQuotes()]);
  const q = Object.fromEntries(quotes.map((x) => [x.symbol, x]));
  return (
    <>
      <div className="kpis">
        {ITEMS.slice(0, 6).map((i) => {
          const ch = change(daily[i.sym] ?? [], 30);
          return (
            <div className="kpi" key={i.sym}>
              <div className="l">{MARKET_NAME[i.sym]}</div>
              <div className="v m">{fmt(q[i.sym]?.price, i.dec)}</div>
              <div className={`d m ${ch === null ? "" : up(ch) ? "upc" : "downc"}`}>{pct(ch)} på en måned</div>
            </div>
          );
        })}
      </div>
      <div className="grid2">
        {ITEMS.map((i) => (
          <section className="panel" key={i.sym} aria-labelledby={`h-${i.sym}`}>
            <div className="ph"><h2 id={`h-${i.sym}`}>{MARKET_NAME[i.sym]}</h2><span className="src">{i.unit} · Yahoo Finance</span></div>
            {(daily[i.sym] ?? []).length < 2 ? <div className="empty">Venter på data.</div> : (
              <TimeChart daily={daily[i.sym]} periods={["1M", "3M", "6M", "1Å"]} initial="1Å" color={i.color} decimals={i.dec} height={170} />
            )}
            <p className="note">{i.why}</p>
          </section>
        ))}
      </div>
    </>
  );
}
