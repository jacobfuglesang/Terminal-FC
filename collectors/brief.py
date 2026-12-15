"""KI-analytikerens daglige morgenrapport om markedet og aksjene dine (watchlist og portefølje).

Bygger et kompakt bilde av dataene og ber KI skrive en kort oversikt. Porteføljen beskrives bare med andeler i prosent.

Rapporten beskriver data og nyheter. Den gir aldri kjøps- eller salgsråd.
Bildet (snapshot) lagres også, slik at «Spør analytikeren» på nettsiden kan bruke det.
"""
import re
from datetime import date, datetime, timedelta

import ai
import numcheck
import knowledge


MissingKey = ai.MissingKey


def pct(a, b):
    return None if a is None or not b else (a / b - 1) * 100


def fp(v, d=1):
    return "–" if v is None else f"{v:+.{d}f} %"


def series_change(cur, table_sql: str, params: tuple, days: int):
    cur.execute(table_sql, params)
    rows = cur.fetchall()
    if not rows:
        return None, None, None
    last_day, last = rows[0]
    ref = next((v for d, v in rows if (last_day - d).days >= days), None)
    return last_day, last, pct(last, ref)


def age_note(d, max_days: int) -> str:
    """Merker tall som er eldre enn normalt, så KI-en og leseren ikke tror de er ferske."""
    try:
        dd = d.date() if isinstance(d, datetime) else d if isinstance(d, date) else date.fromisoformat(str(d)[:10])
    except Exception:  # noqa: BLE001
        return ""
    days = (date.today() - dd).days
    return f" – GAMLE TALL ({days} dager)" if days > max_days else ""


def _ch(cur, sym: str, days: int):
    _, _, w = series_change(cur, "SELECT day, close FROM price_daily WHERE symbol = %s ORDER BY day DESC LIMIT 400", (sym,), days)
    return w


def snapshot(conn, private: bool = True) -> str:
    """Datagrunnlaget for morgenrapporten.

    private=True: med watchlist og portefølje (bare andeler i prosent, aldri beløp). Lagres bare i databasen.
    private=False: bare markedsdata. Brukes av eksporten til den offentlige grenen kb-data.
    """
    import follow
    import society

    out = [f"Dato: {date.today():%d.%m.%Y}"]
    with conn.cursor() as cur:
        out.append("\n## Markedet (siste handelsdag / 1 uke / 1 mnd)")
        for sym, label, dec in (("OSEBX.OL", "Oslo Børs (OSEBX)", 0), ("^GSPC", "S&P 500", 0), ("^TNX", "USA 10 år rente (%)", 2),
                                ("BZ=F", "Brent (USD)", 2), ("TTF=F", "Gass TTF (EUR)", 2), ("GC=F", "Gull (USD)", 0),
                                ("NOK=X", "USD/NOK", 3), ("EURNOK=X", "EUR/NOK", 3)):
            cur.execute("SELECT price, change_pct, market_time FROM quotes WHERE symbol = %s", (sym,))
            q = cur.fetchone()
            if q and q[0] is not None:
                out.append(f"- {label}: {float(q[0]):,.{dec}f} ({fp(q[1])} / {fp(_ch(cur, sym, 7))} / {fp(_ch(cur, sym, 30))})"
                           + (age_note(q[2], 4) if q[2] else ""))

        if private:
            items = follow.followed(conn)
            w = follow.weights(conn, items)
            cur.execute("SELECT symbol, tier, data, created_at FROM company_ai")
            cai = {r[0]: r for r in cur.fetchall()}
            cur.execute("SELECT symbol, data FROM fundamentals WHERE symbol = ANY(%s)", ([f["symbol"] for f in items],))
            fund = dict(cur.fetchall())
            cur.execute("SELECT symbol, price, change_pct FROM quotes WHERE symbol = ANY(%s)", ([f["symbol"] for f in items],))
            qq = {s: (pr, c) for s, pr, c in cur.fetchall()}
            if not items:
                out.append("\n## Aksjene dine\n- Ingen aksjer i watchlist eller portefølje ennå.")
            for title, group in (("Porteføljen din (aksjer du eier, andel av porteføljen)", [f for f in items if f["owned"]]),
                                 ("Aksjer du følger (watchlist)", [f for f in items if not f["owned"]])):
                if not group:
                    continue
                out.append(f"\n## {title}")
                for f in sorted(group, key=lambda x: -(w.get(x["symbol"]) or 0)):
                    s = f["symbol"]
                    pr, c = qq.get(s, (None, None))
                    tg = ((fund.get(s) or {}).get("targets") or {}).get("mean")
                    line = (f"- {f['name']} ({s})" + (f" · andel {w[s]:.1f} %" if s in w else "")
                            + (f" · kurs {float(pr):,.2f} {f.get('currency') or ''}" if pr is not None else "")
                            + f" · {fp(c)} i dag / {fp(_ch(cur, s, 7))} 1 uke / {fp(_ch(cur, s, 30))} 1 mnd"
                            + (f" · analytikernes snittkursmål {float(tg):,.2f} ({fp(pct(float(tg), float(pr)))} fra kurs)" if tg and pr else ""))
                    out.append(line)
                    a = cai.get(s)
                    if a and a[2]:
                        d = a[2]
                        out.append(f"  KI-side ({a[3]:%d.%m %H:%M}): {(d.get('kort') or '')[: 320 if f['owned'] else 180]}")
                        drv = "; ".join(f"{x['tittel']} ({x['retning']})" for x in (d.get("drivere") or [])[: 4 if f["owned"] else 2])
                        if drv:
                            out.append(f"  Drivere: {drv}")
            if w:
                cur.execute("SELECT data, created_at FROM portfolio_ai ORDER BY created_at DESC LIMIT 1")
                pa = cur.fetchone()
                if pa:
                    d = pa[0]
                    out.append(f"\n## Porteføljeoppsummering fra KI ({pa[1]:%d.%m %H:%M})")
                    out.append(f"- {d.get('idag', '')}")
                    if d.get("risiko"):
                        out.append(f"- Risiko: {d['risiko']}")
                    for x in (d.get("felles_drivere") or [])[:4]:
                        out.append(f"- Felles driver: {x.get('driver')} ({x.get('styrke')}, {x.get('retning')}) for {', '.join(x.get('aksjer') or [])}")

            syms = [f["symbol"] for f in items]
            names = {f["symbol"]: f["name"] for f in items}
            soon = []
            for s in syms:
                fu = fund.get(s) or {}
                nr = (fu.get("next_report") or {}).get("date")
                for d_, k in ((nr, "rapport"), (fu.get("ex_dividend"), "eks-utbytte")):
                    if d_ and date.today() <= date.fromisoformat(str(d_)[:10]) <= date.today() + timedelta(days=14):
                        soon.append((str(d_)[:10], names[s], k))
            if soon:
                out.append("\n## Kommende 14 dager for aksjene dine (Yahoo)")
                out += [f"- {d_}: {n} ({k})" for d_, n, k in sorted(soon)]

            if syms:
                cur.execute("""SELECT symbol, kind, title, published FROM announcements WHERE symbol = ANY(%s)
                               AND published > now() - interval '36 hours' ORDER BY published DESC LIMIT 15""", (syms,))
                ann = cur.fetchall()
                if ann:
                    out.append("\n## Børsmeldinger siste 36 timer for aksjene dine")
                    out += [f"- {names.get(s, s)} ({k}): {t}" for s, k, t, _ in ann]
                cur.execute("""SELECT symbol, title, source FROM company_news WHERE symbol = ANY(%s) AND published > now() - interval '30 hours'
                               ORDER BY published DESC LIMIT 15""", (syms,))
                cn = cur.fetchall()
                if cn:
                    out.append("\n## Nyheter om aksjene dine siste døgn (overskrifter)")
                    out += [f"- {names.get(s, s)}: {t} ({so})" for s, t, so in cn]

        try:
            cur.execute("SELECT data, created_at FROM world_brief ORDER BY created_at DESC LIMIT 1")
            wb = cur.fetchone()
            if wb:
                d = wb[0]
                out.append(f"\n## Verden og finans (KI-utvalg av nyhetene, {wb[1]:%d.%m %H:%M})")
                out.append(f"- {d.get('kort', '')}")
                out += [f"- {t.get('tittel')}: {t.get('hvorfor')}" for t in (d.get("topp") or [])[:6]]
        except Exception:  # noqa: BLE001
            conn.rollback()

        sr = society.latest(conn)
        if sr:
            m = re.search(r"## Kort fortalt\s*(.*?)(?=\n## |\Z)", sr[1], re.S)
            short = (m.group(1) if m else sr[1])[:900].strip()
            out.append(f"\n## Samfunnssituasjonen (ukens rapport, uke {int(sr[0].split('-')[1])})")
            out.append(short)

        if private:
            cur.execute("SELECT title FROM alerts WHERE created_at > now() - interval '2 days' ORDER BY created_at DESC LIMIT 10")
            al = [r[0] for r in cur.fetchall()]
            if al:
                out.append("\n## Varsler siste to døgn")
                out += [f"- {t}" for t in al]

        # Kunnskapsbanken: bakgrunn om markedene og aksjeanalyse (ikke dagens tall)
        pat = knowledge.get(conn, "intern:syntese:verdensøkonomien-og-markedene-hva-driver-aksjekursene-nå") + knowledge.get(
            conn, "intern:syntese:hvordan-kursene-reagerer-på-rapporter-nyheter-og-renter")
        if pat:
            out.append("\n## Bakgrunn fra kunnskapsbanken (lest tidligere, ikke dagens tall)")
            for title, body, _ in pat:
                out.append(f"- {title}: {re.sub(r'\s+', ' ', body)[:500]}")
    return "\n".join(out)


PROMPT = (
    "Du er analytiker for en privat aksjeterminal. Skriv en kort morgenrapport på norsk bokmål for en privatinvestor "
    "som eier aksjer på Oslo Børs og i utlandet og holder dem fra dager til måneder. Bruk BARE tallene og nyhetene i dataene under, "
    "og ikke finn på noe. Gi ingen kjøps-, salgs- eller holdråd og ingen egne kursmål. Analytikernes kursmål kan nevnes som andres meninger. "
    "Bruk disse overskriftene (markdown ##): «Kort fortalt» (tre punkter), «Markedet» (Oslo Børs, USA, renter, olje, gull og krone), "
    "«Porteføljen din» (hva som har skjedd med aksjene han eier og hvorfor, største bevegelser, felles drivere og risiko; bruk andeler "
    "i prosent, aldri kronebeløp), «Aksjene du følger» (kort, bare de som har noe nytt eller beveget seg mye), «Verden og makro» "
    "(det viktigste fra verden og finans og samfunnssituasjonen, og hva det kan bety for aksjene hans), «Følg med på» (rapporter, "
    "eks-utbytte, rentemøter og datapunkter de neste dagene). Mangler en gruppe (f.eks. ingen aksjer i porteføljen), skriv én kort "
    "setning om det i stedet for avsnittet. Bruk kunnskapsbanken bare som bakgrunn for å forklare sammenhenger; dagens tall skal komme "
    "fra dataene. Maks 500 ord. Oppgi tall med enhet og retning. Skriv enkelt og konkret. Står det at et tall er gammelt, si det.\n\nDATA:\n"
)


LOCAL_PROMPT = (
    "Du er analytiker for en privat aksjeterminal. Skriv en kort morgenrapport på norsk bokmål for en privatinvestor. VIKTIG: Tallene "
    "vises allerede i en egen tabell over teksten din. Skriv derfor INGEN tall selv (ingen prosenter, priser, kurser eller datoer). "
    "Beskriv retning og betydning med ord, for eksempel «steg kraftig», «falt litt», «uendret». Bruk bare det som står i dataene, "
    "og ikke finn på noe. Ingen kjøps- eller salgsråd. Bruk overskriftene (markdown ##): «Kort fortalt» (tre punkter), «Markedet», "
    "«Porteføljen din», «Aksjene du følger», «Verden og makro», «Følg med på». Maks 300 ord.\n\nDATA:\n"
)

NUMBER_SECTIONS = ("Markedet", "Porteføljen din", "Aksjer du følger")


def sections(snap: str, names: tuple[str, ...]) -> str:
    """Henter hele avsnitt fra datagrunnlaget, ord for ord (ingen KI), så tallene alltid er riktige."""
    out = []
    for block in re.split(r"\n(?=## )", snap):
        head = block.split("\n", 1)[0]
        if any(head.startswith(f"## {n}") for n in names):
            out.append(block.strip())
    return "\n\n".join(out)


def write(snap: str, local_ok: bool = True) -> tuple[str, str]:
    """Skymodell først. Den lokale modellen skriver uten tall; tallene settes inn fra dataene, og tall den likevel
    skriver som ikke står i dataene, fjernes."""
    try:
        return ai.chat(PROMPT + snap[:16500], "quality", 2500, temperature=0.3, local_ok=False)
    except ai.RateLimited:
        if not local_ok or not ai.local_ready():
            raise
    text, model = ai.chat(LOCAL_PROMPT + snap[:16500], "local", 1200, temperature=0.2)
    text, removed = numcheck.scrub(text, snap)
    numbers = sections(snap, NUMBER_SECTIONS).replace("## ", "### ")
    head = ("## Tallene i dag\nHentet direkte fra dataene. Teksten under er skrevet av den lokale KI-modellen uten egne tall"
            + (f"; {removed} setninger med tall som ikke stod i dataene ble fjernet" if removed else "") + ".\n\n")
    return head + numbers + "\n\n" + text, model


def run(conn) -> int:
    # Finnes det allerede en rapport i dag fra en skymodell, skal den ikke byttes ut med en svakere fra den lokale modellen
    with conn.cursor() as cur:
        cur.execute("SELECT model FROM briefs WHERE day = CURRENT_DATE AND text <> ''")
        r = cur.fetchone()
    local_ok = not (r and r[0] and not str(r[0]).startswith("lokal/"))
    snap = snapshot(conn)
    with conn.cursor() as cur:
        cur.execute("""INSERT INTO briefs (day, text, model, snapshot) VALUES (CURRENT_DATE, '', '', %s)
                       ON CONFLICT (day) DO UPDATE SET snapshot = EXCLUDED.snapshot""", (snap,))
    conn.commit()
    try:
        text, model = write(snap, local_ok)
    except ai.RateLimited:
        if not local_ok:
            print("  Skymodellene er tomme for kvote. Beholder dagens rapport (bare datagrunnlaget er oppdatert).")
            return 0
        raise
    with conn.cursor() as cur:
        cur.execute("UPDATE briefs SET text = %s, model = %s, created_at = now() WHERE day = CURRENT_DATE", (text, model))
    conn.commit()
    print(f"  Analytikerrapport skrevet ({model}, {len(text.split())} ord). Start: {text[:160]!r}")
    return 1
