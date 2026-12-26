"""Shortposisjoner fra Finanstilsynets åpne SSR-API (data under 0,5 % per aktør publiseres ikke)."""
import re

import requests

import follow
from universe import COMPANIES

URL = "https://ssr.finanstilsynet.no/api/v2/instruments"


_SUFFIX = re.compile(r"[\s,.]+(asa|as|ab|plc|ltd|limited|inc|se|sa|nv|holding|group)\.?$", re.I)


def _norm(name: str) -> str:
    n = (name or "").lower().strip()
    for _ in range(2):
        n = _SUFFIX.sub("", n).strip()
    return n


def match(issuer: str, extra: dict[str, str] | None = None) -> str | None:
    for c in COMPANIES:
        if re.search(c["ssr"], issuer or "", re.I):
            return c["symbol"]
    n = _norm(issuer)
    for name, sym in (extra or {}).items():
        if n and name and (n == name or n.startswith(name + " ")):
            return sym
    return None


def run(conn) -> int:
    data = requests.get(URL, headers={"User-Agent": "TerminalFC/1.0"}, timeout=60).json()
    extra = {_norm(f["name"]): f["symbol"] for f in follow.followed(conn) if f["symbol"].upper().endswith(".OL") and f["name"] != f["symbol"]}
    with conn.cursor() as cur:  # aksjene i aksjespillet (/spill)
        cur.execute("SELECT name, symbol FROM spill_stocks WHERE active")
        for name, sym in cur.fetchall():
            extra.setdefault(_norm(name), sym)
    batch = []
    found = set()
    with conn.cursor() as cur:
        for inst in data:
            sym = match(inst.get("issuerName") or inst.get("name") or "", extra)
            if not sym:
                continue
            found.add(sym)
            for ev in inst.get("events", []):
                day = (ev.get("date") or "")[:10]
                if not day:
                    continue
                batch.append((sym, day, float(ev.get("shortPercent") or 0), len(ev.get("activePositions") or [])))
        cur.executemany(
            """INSERT INTO shorts (symbol, day, pct, holders) VALUES (%s,%s,%s,%s)
               ON CONFLICT (symbol, day) DO UPDATE SET pct=EXCLUDED.pct, holders=EXCLUDED.holders""",
            batch,
        )
        rows = len(batch)
    conn.commit()
    missing = sorted({c["symbol"] for c in COMPANIES} - found)
    print(f"  Short: {rows} hendelser. Uten offentlige posisjoner: {', '.join(missing) or 'ingen'}")
    return rows
