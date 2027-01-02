// Henter ferske tall fra databasen for selskapene i spørsmålet. Leser bare markedsdata, aldri kontoen i spillet eller porteføljen.
import { type Row, sdb } from "../spill/base";
import { grunnlag } from "../spill/selskap";
import { finnSelskaper } from "./kjenn";
import { type Brukt, lagTabell } from "./tabell";

export async function hentTall(sporsmal: string): Promise<{ tekst: string; brukt: Brukt[] } | null> {
  try {
    const q = await sdb();
    const alle = ((await q`SELECT symbol, name FROM spill_stocks WHERE active`) as Row[]).map((r) => ({ symbol: String(r.symbol), name: String(r.name) }));
    const funn = finnSelskaper(sporsmal, alle);
    if (!funn.length) return null;
    const { g, kurser, oppdatert } = await grunnlag(funn);
    const s = funn.filter((x) => g[x]).map((x) => ({ g: g[x], kurs: kurser[x] ?? null, oppdatert: oppdatert[x] ?? null }));
    return s.length ? lagTabell(s) : null;
  } catch (e) {
    console.error("analytiker: fikk ikke hentet nøkkeltall", e instanceof Error ? e.message : e);
    return null; // spørsmålet besvares uten tallene
  }
}
