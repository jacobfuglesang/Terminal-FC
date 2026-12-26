import { HOVED, PROVE } from "./hoved";
import { EKSTRA } from "./rekker";
import type { Kursoppdrag } from "./typer";
export { HOVED, PROVE } from "./hoved";
export { EKSTRA, REKKER } from "./rekker";
export const ALLE: Kursoppdrag[] = [...HOVED, PROVE, ...EKSTRA];
export const finnOppdrag = (id: string) => ALLE.find((o) => o.id === id) ?? null;
/** Oppdraget som må være bestått først. Hovedkurset går i rekkefølge, og de andre rekkene åpner etter sluttprøven. */
export function forrigeOppdrag(o: Kursoppdrag): string | null {
  if (o.nr > 1) return ALLE.find((x) => x.rekke === o.rekke && x.nr === o.nr - 1)?.id ?? null;
  return o.rekke === "hoved" ? null : PROVE.id;
}
