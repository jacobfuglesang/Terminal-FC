import Link from "next/link";
import { SlettKort } from "@/components/spill/Smaa";
import { dato, endring, prosent } from "@/components/spill/vis";
import { tick } from "@/lib/spill/base";
import { RUTER, type Rute } from "@/lib/spill/poeng";
import { sidetilstand, utfallForKort } from "@/lib/spill/tilstand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kjøpskort" };

export default async function KortListe() {
  const t = await sidetilstand("prove");
  const st = { utkast: "Utkast", levert: "Levert, ikke bestemt", handlet: "Kjøpt", "stå over": "Stod over" } as const;
  return (
    <>
      <div className="g-tittel"><h1>Kjøpskort</h1><p>Dagboken din. Et kort låses når du kjøper eller står over, så du kan se hva du faktisk tenkte.</p></div>
      {t.kort.length ? (
        <div className="g-rull g-bred"><table className="g-tab"><thead><tr><th>Selskap</th><th>Status</th><th className="t-h">Poeng</th><th className="t-h">Margin</th><th className="t-h">Slår OSEBX, 12 mnd</th><th className="t-h">Aksjen siden</th><th className="t-h">OSEBX siden</th><th>Siste rute</th></tr></thead>
          <tbody>{t.kort.map((k) => { const u = k.avgjortDag ? utfallForKort(t, k, t.today) : null; const f = t.vurderinger.filter((v) => v.kort_id === k.id && v.type === "fasit" && v.utfall?.rute).at(-1);
            return <tr key={k.id}><td><Link href={`/spill/kort/${k.id}`}>{t.aksjer[k.symbol]?.name ?? tick(k.symbol)}</Link><small>{dato(k.avgjort ?? k.levert ?? k.oppdatert, true)}</small></td><td>{st[k.status]}{k.status === "utkast" && k.forsok === 0 && <small><SlettKort id={k.id} /></small>}</td><td className="t-h m">{k.siste ?? "–"}{k.forste !== null && k.forste !== k.siste ? ` (først ${k.forste})` : ""}</td><td className="t-h m">{prosent(k.snap?.margin ?? null)}</td><td className="t-h m">{k.siste !== null && k.data.p365 ? `${k.data.p365} %` : "–"}</td><td className="t-h m">{endring(u?.ret)}</td><td className="t-h m">{endring(u?.idx)}</td><td>{f ? RUTER[f.utfall!.rute as Rute].navn : k.avgjortDag ? "Første fasit etter 30 dager" : "–"}</td></tr>; })}</tbody></table></div>
      ) : <p className="g-tom">Du har ingen kort ennå. <Link href="/spill/aksjer">Finn et selskap</Link> og lag det første.</p>}
    </>
  );
}
