"""Selskapene du følger (watchlist) og aksjene du eier, lest fra databasen.

Ingenting av dette ligger i koden, siden repoet er offentlig. Porteføljen leses bare som andeler i prosent.
"""
from __future__ import annotations

import json
import re

# Valuta ut fra børssuffikset på Yahoo-symbolet, brukt til omregning til kroner
SUFFIX_CURRENCY = {
    ".OL": "NOK", ".ST": "SEK", ".CO": "DKK", ".HE": "EUR", ".IC": "ISK", ".L": "GBp", ".DE": "EUR", ".F": "EUR",
    ".PA": "EUR", ".AS": "EUR", ".BR": "EUR", ".MI": "EUR", ".MC": "EUR", ".LS": "EUR", ".VI": "EUR", ".SW": "CHF",
    ".TO": "CAD", ".V": "CAD", ".AX": "AUD", ".HK": "HKD", ".T": "JPY",
}
# Yahoo-symboler for valutakurs mot kroner
FX = {"USD": "NOK=X", "EUR": "EURNOK=X", "SEK": "SEKNOK=X", "DKK": "DKKNOK=X", "GBP": "GBPNOK=X", "GBp": "GBPNOK=X", "CHF": "CHFNOK=X"}
VALID = re.compile(r"^[A-Z0-9][A-Z0-9.\-^=]{0,19}$")


def guess_currency(symbol: str) -> str:
    for suf, cur in SUFFIX_CURRENCY.items():
        if symbol.upper().endswith(suf):
            return cur
    return "USD"


def _table_exists(cur, name: str) -> bool:
    cur.execute("SELECT to_regclass(%s)", (name,))
    return cur.fetchone()[0] is not None


def holdings(conn) -> dict[str, float]:
    """Antall aksjer du eier per symbol (fra handlene du har registrert). Tom hvis porteføljen ikke er tatt i bruk."""
    with conn.cursor() as cur:
        if not _table_exists(cur, "pf_trades"):
            return {}
        cur.execute("SELECT symbol, sum(CASE WHEN side='kjøp' THEN qty ELSE -qty END) FROM pf_trades GROUP BY symbol")
        return {s: float(q) for s, q in cur.fetchall() if q is not None and float(q) > 1e-9}


def followed(conn) -> list[dict]:
    """Alle aksjer du følger eller eier. owned=True for aksjer du eier nå."""
    held = holdings(conn)
    with conn.cursor() as cur:
        cur.execute("SELECT symbol, name, sector, industry, exchange, currency, targets FROM followed ORDER BY added_at")
        rows = cur.fetchall()
    out, seen = [], set()
    for s, name, sector, industry, exch, cur_, targets in rows:
        if not VALID.match(s or ""):
            continue
        seen.add(s)
        if isinstance(targets, str):
            try:
                targets = json.loads(targets)
            except ValueError:
                targets = []
        out.append({"symbol": s, "name": name or s, "sector": sector, "industry": industry, "exchange": exch,
                    "currency": cur_ or guess_currency(s), "targets": [t for t in (targets or []) if isinstance(t, dict)], "owned": s in held})
    for s in held:  # eide aksjer som av en eller annen grunn mangler i watchlisten
        if s not in seen and VALID.match(s):
            out.append({"symbol": s, "name": s, "sector": None, "industry": None, "exchange": None,
                        "currency": guess_currency(s), "targets": [], "owned": True})
    return out


def fx_to_nok(conn, currency: str | None) -> float | None:
    cur_ = currency or "NOK"
    if cur_ == "NOK":
        return 1.0
    sym = FX.get(cur_)
    if not sym:
        return None
    with conn.cursor() as cur:
        cur.execute("SELECT price FROM quotes WHERE symbol = %s", (sym,))
        r = cur.fetchone()
    if not r or r[0] is None:
        return None
    rate = float(r[0])
    return rate / 100 if cur_ == "GBp" else rate


def weights(conn, items: list[dict] | None = None) -> dict[str, float]:
    """Andel av porteføljen per aksje i prosent (markedsverdi i kroner). Beløpene forlater aldri denne funksjonen."""
    held = holdings(conn)
    if not held:
        return {}
    items = items or followed(conn)
    cur_of = {f["symbol"]: f["currency"] for f in items}
    with conn.cursor() as cur:
        cur.execute("SELECT symbol, price FROM quotes WHERE symbol = ANY(%s)", (list(held),))
        price = {s: float(p) for s, p in cur.fetchall() if p is not None}
    value = {}
    for s, q in held.items():
        fx = fx_to_nok(conn, cur_of.get(s) or guess_currency(s))
        if s in price and fx:
            value[s] = q * price[s] * fx
    tot = sum(value.values())
    return {s: round(v / tot * 100, 1) for s, v in value.items()} if tot > 0 else {}


def packs(conn) -> dict:
    """Sektorpakker som er slått på. Shipping er AV til du slår den på under Innstillinger (ny nøkkel fra des. 2026)."""
    with conn.cursor() as cur:
        if not _table_exists(cur, "settings"):
            return {"shipping": False}
        cur.execute("SELECT value FROM settings WHERE key = 'sector_packs'")
        r = cur.fetchone()
    v = r[0] if r else None
    if isinstance(v, str):  # tåler verdier som er lagret som JSON-tekst
        try:
            v = json.loads(v)
        except ValueError:
            v = None
    return {"shipping": False, **(v if isinstance(v, dict) else {})}


def force_at(conn) -> "datetime | None":
    """Tidspunktet Big J sist trykket «Oppdater KI nå». Alle KI-sider eldre enn dette tas på nytt."""
    from datetime import datetime
    with conn.cursor() as cur:
        if not _table_exists(cur, "settings"):
            return None
        cur.execute("SELECT value FROM settings WHERE key = 'ai_force'")
        r = cur.fetchone()
    v = r[0] if r else None
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except ValueError:
            v = None
    try:
        return datetime.fromisoformat(str((v or {}).get("at")).replace("Z", "+00:00")) if v else None
    except ValueError:
        return None
