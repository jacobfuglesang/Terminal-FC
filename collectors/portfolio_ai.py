"""KI-oppsummering av hele porteføljen: hva som har skjedd, risiko (klumper) og felles drivere.

Bruker bare andeler i prosent og endringer i prosent. Antall aksjer og kronebeløp sendes aldri til KI-tjenestene.
Oppdateres på samme tider som de eide aksjene (06:30, 12:00, 16:45, 22:00), og etter at en eid aksje har fått ny KI-side.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone

import ai
import follow
from company_ai import DIRS, _s, last_slot

STRENGTH = {"høy", "middels", "lav"}


def breakdown(conn, items: list[dict], w: dict[str, float]) -> dict:
    by = {"aksje": [], "sektor": {}, "valuta": {}}
    for f in items:
        if f["symbol"] not in w:
            continue
        p = w[f["symbol"]]
        by["aksje"].append({"symbol": f["symbol"], "name": f["name"], "pct": p})
        sec = f.get("sector") or "Ukjent"
        by["sektor"][sec] = round(by["sektor"].get(sec, 0) + p, 1)
        cur = (f.get("currency") or "NOK").replace("GBp", "GBP")
        by["valuta"][cur] = round(by["valuta"].get(cur, 0) + p, 1)
    by["aksje"].sort(key=lambda x: -x["pct"])
    by["sektor"] = dict(sorted(by["sektor"].items(), key=lambda x: -x[1]))
    by["valuta"] = dict(sorted(by["valuta"].items(), key=lambda x: -x[1]))
    return by


def context(conn, items, w, br) -> str:
    owned = [f for f in items if f["symbol"] in w]
    with conn.cursor() as cur:
        cur.execute("SELECT symbol, change_pct FROM quotes WHERE symbol = ANY(%s)", ([f["symbol"] for f in owned] + ["OSEBX.OL", "^GSPC", "BZ=F", "NOK=X", "^TNX"],))
        chg = dict(cur.fetchall())
        cur.execute("SELECT symbol, data, created_at FROM company_ai WHERE symbol = ANY(%s)", ([f["symbol"] for f in owned],))
        cai = {s: (d, c) for s, d, c in cur.fetchall()}
        cur.execute("""SELECT symbol, day, close FROM price_daily WHERE symbol = ANY(%s) AND day > now() - interval '40 days' ORDER BY symbol, day""",
                    ([f["symbol"] for f in owned],))
        hist: dict[str, list] = {}
        for s, d, c in cur.fetchall():
            hist.setdefault(s, []).append(float(c))
        cur.execute("SELECT data FROM portfolio_ai ORDER BY created_at DESC LIMIT 1")
        prev = cur.fetchone()

    def pct(s, n):
        h = hist.get(s) or []
        return None if len(h) <= n else (h[-1] / h[-1 - n] - 1) * 100
    fm = lambda v: "–" if v is None else f"{float(v):+.1f} %"  # noqa: E731
    L = ["AKSJENE DU EIER (andel av porteføljen, endring i dag, ca. 1 uke, ca. 1 måned)"]
    for f in sorted(owned, key=lambda x: -w[x["symbol"]]):
        s = f["symbol"]
        L.append(f"- {f['name']} ({s}) · {f.get('sector') or 'ukjent sektor'} · {f.get('currency')} · andel {w[s]:.1f} % · i dag {fm(chg.get(s))} · 1u {fm(pct(s, 5))} · 1m {fm(pct(s, 21))}")
        d = (cai.get(s) or ({}, None))[0] or {}
        if d.get("kort"):
            L.append(f"  KI-side: {d['kort']}")
        if d.get("drivere"):
            L.append("  Drivere: " + "; ".join(f"{x['tittel']} ({x['retning']})" for x in d["drivere"][:5]))
        if d.get("risiko"):
            L.append("  Risiko: " + "; ".join(d["risiko"][:3]))
    L.append("")
    L.append("FORDELING: sektor " + ", ".join(f"{k} {v} %" for k, v in br["sektor"].items()) + " · valuta " + ", ".join(f"{k} {v} %" for k, v in br["valuta"].items()))
    L.append(f"MARKEDET I DAG: OSEBX {fm(chg.get('OSEBX.OL'))}, S&P 500 {fm(chg.get('^GSPC'))}, Brent {fm(chg.get('BZ=F'))}, USD/NOK {fm(chg.get('NOK=X'))}, USA 10 år rente {fm(chg.get('^TNX'))}")
    if prev and prev[0].get("idag"):
        L.append(f"FORRIGE OPPSUMMERING: {prev[0]['idag']}")
    return "\n".join(L)[:14000]


def run(conn, quick: bool = False) -> int:
    items = follow.followed(conn)
    w = follow.weights(conn, items)
    if not w:
        print("  Ingen aksjer i porteføljen (eller mangler kurser)")
        return 0
    now = datetime.now(timezone.utc)
    with conn.cursor() as cur:
        cur.execute("SELECT max(created_at) FROM portfolio_ai")
        last = cur.fetchone()[0]
        cur.execute("SELECT max(created_at) FROM company_ai WHERE tier = 'eier'")
        last_co = cur.fetchone()[0]
    force = follow.force_at(conn)
    if force and last and last < force:
        pass  # ekstra runde bestilt
    elif last and last >= last_slot("eier", now) and not (last_co and last_co > last and last < now - timedelta(minutes=45)):
        print("  Porteføljeoppsummeringen er oppdatert")
        return 0
    br = breakdown(conn, items, w)
    ctx = context(conn, items, w, br)
    p = f"""Du er en nøktern porteføljeanalytiker og skriver på norsk bokmål for en privat investor. Bruk BARE dataene under.
Regler: ingen kjøps-, salgs- eller holdråd, ingen kursmål, ingen råd om å endre andeler. Beskriv hva som skjer og hvor risikoen ligger.
Enkelt språk, korte setninger. Skriv «uklart» når dataene ikke gir grunnlag. Bruk tickerne slik de står.
Svar KUN med JSON:
{{"idag": "3–5 setninger om hva som har skjedd med porteføljen og hvorfor",
 "siden_sist": "1–2 setninger om hva som er nytt siden forrige oppsummering",
 "risiko": "2–3 setninger om klumper: aksje, sektor, valuta og felles avhengigheter",
 "felles_drivere": [{{"driver": "f.eks. oljepris", "aksjer": ["TICKER"], "styrke": "høy|middels|lav", "retning_nå": "opp|ned|uklart", "tekst": "1–2 setninger"}}],
 "folg_med": ["3 ting å følge med på de neste dagene"]}}
3–5 felles drivere.

DATA:
{ctx}"""
    raw, model = ai.chat(p, purpose="quality", max_out=1800, json_mode=True, local_ok=False)
    d = json.loads(re.sub(r"^```(?:json)?|```$", "", raw.strip()).strip())
    syms = {f["symbol"] for f in items if f["symbol"] in w}
    data = {
        "idag": _s(d.get("idag"), 900), "siden_sist": _s(d.get("siden_sist"), 400), "risiko": _s(d.get("risiko"), 700),
        "felles_drivere": [{"driver": _s(x.get("driver"), 80), "aksjer": [a for a in (x.get("aksjer") or []) if a in syms][:10],
                            "styrke": x.get("styrke") if x.get("styrke") in STRENGTH else "middels",
                            "retning": x.get("retning_nå") if x.get("retning_nå") in DIRS else "uklart", "tekst": _s(x.get("tekst"), 400)}
                           for x in (d.get("felles_drivere") or [])[:6] if isinstance(x, dict) and _s(x.get("driver"))],
        "folg_med": [_s(x, 200) for x in (d.get("folg_med") or [])[:4] if _s(x)],
        "fordeling": br,
    }
    if not data["idag"]:
        raise ValueError("KI-svaret manglet oppsummering")
    with conn.cursor() as cur:
        cur.execute("INSERT INTO portfolio_ai (model, data) VALUES (%s, %s)", (model, json.dumps(data, ensure_ascii=False)))
        cur.execute("DELETE FROM portfolio_ai WHERE created_at < now() - interval '14 days'")
    conn.commit()
    print(f"  Porteføljeoppsummering skrevet ({model}), {len(data['felles_drivere'])} felles drivere")
    return 1
