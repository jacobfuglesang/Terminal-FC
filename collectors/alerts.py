"""Varsler: regler som går gjennom ferske data og lagrer det som er verdt å se på.

Valgfritt: hvis NTFY_TOPIC er satt, sendes de viktigste varslene også til mobilen via ntfy.sh.
Varslene beskriver hva som har skjedd. De er aldri kjøps- eller salgsråd.
"""
import os
from datetime import date, timedelta

import requests

from universe import COMPANIES

NAME = {c["symbol"]: c["name"] for c in COMPANIES}
WATCH_CP = ("chokepoint6", "chokepoint1", "chokepoint4", "chokepoint2", "chokepoint7")


def add(cur, key: str, kind: str, title: str, body: str = "", symbol: str | None = None, url: str | None = None, level: int = 1) -> bool:
    cur.execute(
        """INSERT INTO alerts (key, kind, symbol, title, body, url, level) VALUES (%s,%s,%s,%s,%s,%s,%s)
           ON CONFLICT (key) DO NOTHING RETURNING key""",
        (key, kind, symbol, title, body, url, level),
    )
    return cur.fetchone() is not None


def push(items: list[tuple[str, str, int]]):
    topic = os.environ.get("NTFY_TOPIC", "").strip()
    if not topic or not items:
        return
    for title, body, level in items[:6]:
        try:
            requests.post(f"https://ntfy.sh/{topic}", data=body.encode("utf-8") or title.encode("utf-8"),
                          headers={"Title": title.encode("utf-8"), "Priority": "high" if level >= 2 else "default", "Tags": "chart_with_upwards_trend"},
                          timeout=15)
        except requests.RequestException as e:
            print(f"  ! ntfy: {e}")


def _nb(v: float, d: int = 0) -> str:
    return f"{v:,.{d}f}".replace(",", " ").replace(".", ",")


def innsidetekst(cur, ider: list[int]) -> dict[int, str]:
    """«Daglig leder kjøpte 10 000 aksjer til 45,30 kr» i stedet for overskriften, når meldingen er lest."""
    if not ider:
        return {}
    gjort = {"kjøp": "kjøpte", "salg": "solgte", "tildeling": "fikk tildelt", "tegning": "tegnet", "innløsning": "innløste", "overføring": "overførte"}
    cur.execute("SELECT id, hvem, rolle, type, slag, antall, kurs, valuta FROM term_innside WHERE id = ANY(%s) AND lest ORDER BY id, nr", (ider,))
    ut: dict[int, list[str]] = {}
    for mid, hvem, rolle, typ, slag, antall, kurs, valuta in cur.fetchall():
        ut.setdefault(mid, []).append(f"{hvem or 'Innsider'}{f' ({rolle.lower()})' if rolle else ''} {gjort.get(typ, 'handlet')} {_nb(antall)} {slag}" + (f" til {_nb(kurs, 2)} {valuta}" if kurs else ""))
    return {k: ". ".join(v[:3]) + (f", og {len(v) - 3} til" if len(v) > 3 else "") for k, v in ut.items()}


def egne_varsler(cur, new: list) -> None:
    """Varsler laget med kommandoen ALRT. Kursvarsler slås av når de har slått ut, prosentvarsler gjelder hver dag."""
    cur.execute("""SELECT v.id, v.symbol, coalesce(v.navn, v.symbol), v.type, v.verdi, coalesce(v.notat, ''),
                          coalesce(s.price, q.price, t.pris)::float, coalesce(s.prev_close, q.prev_close, t.forrige)::float,
                          coalesce(s.market_time, q.market_time, t.tid)
                   FROM term_varsel v LEFT JOIN spill_quotes s ON s.symbol = v.symbol LEFT JOIN quotes q ON q.symbol = v.symbol LEFT JOIN term_kurs t ON t.symbol = v.symbol
                   WHERE v.aktiv""")
    for vid, sym, navn, typ, verdi, notat, pris, forrige, tid in cur.fetchall():
        if pris is None:
            continue
        d = 2 if pris < 1000 else 0
        if (typ == "over" and pris >= verdi) or (typ == "under" and pris <= verdi):
            t = f"{navn} er {typ} {_nb(verdi, d)}"
            if add(cur, f"egen:{vid}", "Eget varsel", t, f"Kurs {_nb(pris, d)}. {notat}".strip(), sym, f"/?k={sym}%20GP", 2):
                new.append((t, notat, 2))
            cur.execute("UPDATE term_varsel SET aktiv = false, utlost = now() WHERE id = %s", (vid,))
        elif typ == "dag" and forrige and tid and tid.date() == date.today() and abs(pris / forrige - 1) * 100 >= verdi:
            ch = (pris / forrige - 1) * 100
            t = f"{navn} {'opp' if ch > 0 else 'ned'} {_nb(abs(ch), 1)} % i dag"
            if add(cur, f"egen:{vid}:{date.today()}", "Eget varsel", t, notat, sym, f"/?k={sym}%20GP", 2):
                new.append((t, notat, 2))
                cur.execute("UPDATE term_varsel SET utlost = now() WHERE id = %s", (vid,))


def run(conn) -> int:
    import follow

    new: list[tuple[str, str, int]] = []
    ship = follow.packs(conn).get("shipping", False)
    mine = follow.followed(conn)
    # Aksjene dine alltid; rederiene bare når shipping-pakken er på
    names = {**(NAME if ship else {}), **{f["symbol"]: f["name"] for f in mine}}
    cur_of = {f["symbol"]: f.get("currency") or "" for f in mine}
    link = lambda sym: f"/aksje/{sym}" if sym in cur_of else None  # noqa: E731
    with conn.cursor() as cur:
        # 1) Rapporter, trading updates, utbytte og innsidehandel siste døgn
        cur.execute("""SELECT id, symbol, title, kind FROM announcements WHERE published > now() - interval '1 day'
                       AND kind IN ('Rapport','Trading update','Utbytte','Innsidehandel','Innsideinformasjon')""")
        meldinger = cur.fetchall()
        handler = innsidetekst(cur, [m[0] for m in meldinger if m[3] == "Innsidehandel"])
        for aid, sym, title, k in meldinger:
            if sym not in names:
                continue
            title = handler.get(aid, title)
            level = 2 if k in ("Rapport", "Trading update", "Innsideinformasjon") else 1
            t = f"{names[sym]}: {k.lower()}"
            if add(cur, f"ann:{aid}", k, t, title, sym, f"/melding/{aid}", level):
                new.append((t, title, level))

        # 2) Store kursbevegelser (minst 6 % på en dag)
        cur.execute("SELECT symbol, change_pct, price FROM quotes WHERE change_pct IS NOT NULL AND abs(change_pct) >= 6 AND updated_at > now() - interval '1 day'")
        for sym, ch, price in cur.fetchall():
            if sym not in names:
                continue
            t = f"{names[sym]} {'opp' if ch > 0 else 'ned'} {abs(ch):.1f} % i dag".replace(".", ",")
            unit = cur_of.get(sym) or "kr"
            if add(cur, f"px:{sym}:{date.today()}", "Kurs", t, f"Kurs {price:.2f} {unit}".replace(".", ","), sym, link(sym), 1):
                new.append((t, "", 1))

        # 2b) Dine egne kursmål: kursen har krysset et kursmål du har lagt inn
        for f in mine:
            sym = f["symbol"]
            if not f.get("targets"):
                continue
            cur.execute("SELECT price FROM quotes WHERE symbol = %s", (sym,))
            q = cur.fetchone()
            cur.execute("SELECT close FROM price_daily WHERE symbol = %s AND day < current_date ORDER BY day DESC LIMIT 1", (sym,))
            p = cur.fetchone()
            if not q or not p or q[0] is None or p[0] is None:
                continue
            for tg in f["targets"]:
                try:
                    tp = float(tg.get("price"))
                except (TypeError, ValueError):
                    continue
                if (p[0] < tp <= q[0]) or (p[0] > tp >= q[0]):
                    t = f"{f['name']} har nådd kursmålet ditt på {tp:g} {cur_of.get(sym) or ''}".replace(".", ",").strip()
                    if add(cur, f"tg:{sym}:{tp:g}:{date.today()}", "Kursmål", t, tg.get("note") or "", sym, link(sym), 2):
                        new.append((t, "", 2))

        # 2b2) Varsler du har laget i terminalen
        egne_varsler(cur, new)

        # 2c) Kvartalsrapport om to dager eller mindre (fra Yahoo-kalenderen)
        cur.execute("SELECT symbol, data->'next_report'->>'date' FROM fundamentals WHERE data->'next_report'->>'date' IS NOT NULL")
        for sym, d in cur.fetchall():
            if sym not in cur_of:
                continue
            try:
                days = (date.fromisoformat(d) - date.today()).days
            except ValueError:
                continue
            if 0 <= days <= 2:
                t = f"{names[sym]} legger fram tall {'i dag' if days == 0 else 'i morgen' if days == 1 else 'om to dager'} ({d[8:10]}.{d[5:7]})"
                if add(cur, f"rep:{sym}:{d}", "Rapport", t, "Se KI-siden for hva analytikerne venter.", sym, link(sym), 1):
                    new.append((t, "", 1))

        if ship:
            # 3) Fraktfutures: minst 10 % på fem handelsdager
            for sym, label in (("BWET", "Tankfrakt (BWET)"), ("BDRY", "Tørrbulkfrakt (BDRY)")):
                cur.execute("SELECT day, close FROM price_daily WHERE symbol = %s ORDER BY day DESC LIMIT 6", (sym,))
                r = cur.fetchall()
                if len(r) == 6 and r[5][1]:
                    ch = (r[0][1] / r[5][1] - 1) * 100
                    if abs(ch) >= 10:
                        t = f"{label} {'opp' if ch > 0 else 'ned'} {abs(ch):.0f} % på en uke"
                        if add(cur, f"ffa:{sym}:{r[0][0]}", "Frakt", t, "Fraktfutures følger forventet spotrate de neste månedene.", None, "/frakt", 2):
                            new.append((t, "", 2))

            # 3b) Tropiske stormer med oransje/rødt varsel nær viktige havner og sund
            try:
                cur.execute("""SELECT id, name, alert, near, near_km FROM weather_events WHERE near IS NOT NULL
                               AND alert IN ('orange','red') AND to_date > now() - interval '1 day'""")
                for wid, name, alert, near, dist in cur.fetchall():
                    t = f"Storm {name} ({'rødt' if alert == 'red' else 'oransje'} varsel) ca. {dist:.0f} km fra {near}"
                    if add(cur, f"storm:{wid}:{alert}", "Vær", t, "Kan gi forsinkelser og stengte havner i området.", None, "/vaer", 2):
                        new.append((t, "", 2))
            except Exception:  # noqa: BLE001
                pass

            # 3c) Panamakanalen: endret maks dypgang
            try:
                cur.execute("SELECT day, draft_neo_ft FROM panama ORDER BY day DESC LIMIT 2")
                r = cur.fetchall()
                if len(r) == 2 and r[0][1] and r[1][1] and r[0][1] != r[1][1]:
                    t = f"Panamakanalen: maks dypgang Neopanamax {'opp' if r[0][1] > r[1][1] else 'ned'} til {r[0][1]:.1f} fot".replace(".", ",")
                    if add(cur, f"panama:{r[0][0]}", "Vær", t, "Lavere dypgang betyr mindre last per skip og færre passeringer.", None, "/vaer", 2):
                        new.append((t, "", 2))
            except Exception:  # noqa: BLE001
                pass

            # 4) Ukesrater for container (WCI/SCFI) minst 8 %
            for series, label in (("WCI", "Drewry WCI"), ("SCFI", "SCFI")):
                cur.execute("SELECT day, value FROM freight WHERE series = %s ORDER BY day DESC LIMIT 2", (series,))
                r = cur.fetchall()
                if len(r) == 2 and r[1][1]:
                    ch = (r[0][1] / r[1][1] - 1) * 100
                    if abs(ch) >= 8:
                        t = f"{label} {'opp' if ch > 0 else 'ned'} {abs(ch):.0f} % siste uke"
                        if add(cur, f"fr:{series}:{r[0][0]}", "Frakt", t, "", None, "/frakt", 1):
                            new.append((t, "", 1))

            # 5) Trafikk i sundene: siste dag mot snittet av de 28 dagene før (minst 30 % avvik og minst 8 skip i snitt)
            for pid in WATCH_CP:
                cur.execute("SELECT day, name, n_total FROM chokepoints WHERE portid = %s ORDER BY day DESC LIMIT 29", (pid,))
                r = cur.fetchall()
                if len(r) < 15:
                    continue
                day, name, last = r[0]
                avg = sum(x[2] or 0 for x in r[1:]) / len(r[1:])
                if avg >= 8 and last is not None and abs(last / avg - 1) >= 0.30:
                    ch = (last / avg - 1) * 100
                    t = f"{name}: {last} skip {day:%d.%m}, {'+' if ch > 0 else '−'}{abs(ch):.0f} % mot snittet"
                    if add(cur, f"cp:{pid}:{day}", "Trafikk", t, f"Snitt siste 4 uker: {avg:.0f} skip per dag.", None, "/trafikk", 2):
                        new.append((t, "", 2))

        # 6) Shortandel endret minst 1 prosentpoeng
        cur.execute("""SELECT symbol, day, pct, lag(pct) OVER (PARTITION BY symbol ORDER BY day) FROM shorts
                       WHERE day > now() - interval '10 days'""")
        for sym, day, pct, prev in cur.fetchall():
            if sym in names and prev is not None and abs(pct - prev) >= 1 and day >= date.today() - timedelta(days=7):
                t = f"{names[sym]}: shortandel {prev:.1f} → {pct:.1f} %".replace(".", ",")
                if add(cur, f"sh:{sym}:{day}", "Short", t, "", sym, link(sym), 1):
                    new.append((t, "", 1))
        cur.execute("DELETE FROM alerts WHERE created_at < now() - interval '120 days'")
    conn.commit()
    push([n for n in new if n[2] >= 2] + [n for n in new if n[2] < 2])
    print(f"  Varsler: {len(new)} nye" + (" (sendt til mobil)" if new and os.environ.get("NTFY_TOPIC") else ""))
    return len(new)
