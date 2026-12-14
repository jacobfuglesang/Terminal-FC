// Squarified treemap: deler et rektangel (0–100 i bredde og høyde) i felt der arealet følger verdien.
// Gir felt som er så nær kvadratiske som mulig, slik at navnene får plass.

export type Rect = { x: number; y: number; w: number; h: number };
export type Placed<T> = T & Rect;

function worst(row: number[], side: number) {
  const s = row.reduce((a, b) => a + b, 0);
  if (s === 0) return Infinity;
  const max = Math.max(...row), min = Math.min(...row);
  return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
}

export function treemap<T extends { size: number }>(items: T[], box: Rect = { x: 0, y: 0, w: 100, h: 100 }): Placed<T>[] {
  const list = items.filter((i) => i.size > 0).sort((a, b) => b.size - a.size);
  const total = list.reduce((a, b) => a + b.size, 0);
  if (!total) return [];
  const scale = (box.w * box.h) / total;
  const out: Placed<T>[] = [];
  let rest = list.map((i) => ({ item: i, area: i.size * scale }));
  let r = { ...box };

  while (rest.length) {
    const side = Math.min(r.w, r.h);
    const row: typeof rest = [];
    while (rest.length) {
      const next = [...row, rest[0]].map((x) => x.area);
      if (row.length && worst(next, side) > worst(row.map((x) => x.area), side)) break;
      row.push(rest.shift()!);
    }
    const sum = row.reduce((a, b) => a + b.area, 0);
    if (r.w >= r.h) {
      // Legg raden som en kolonne til venstre
      const w = sum / r.h;
      let y = r.y;
      for (const x of row) { const h = x.area / w; out.push({ ...x.item, x: r.x, y, w, h }); y += h; }
      r = { x: r.x + w, y: r.y, w: r.w - w, h: r.h };
    } else {
      const h = sum / r.w;
      let x0 = r.x;
      for (const x of row) { const w = x.area / h; out.push({ ...x.item, x: x0, y: r.y, w, h }); x0 += w; }
      r = { x: r.x, y: r.y + h, w: r.w, h: r.h - h };
    }
  }
  return out;
}
