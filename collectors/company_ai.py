"""KI-selskapssider for aksjene i watchlist og portefølje.

To nivåer, så porteføljen får mest av KI-kvoten:
- eier:   aksjer du eier. Beste modell, mer data (børsmeldinger med tekst, 15 nyheter), lengre svar.
          Oppdateres 06:30, 12:00, 16:45 og 22:00 norsk tid, og ekstra ved viktige nyheter
          (børsmelding, innsidehandel, rapport eller kurshopp på 5 % eller mer).
- folger: aksjer du bare følger. Rask modell, kortere data (8 nyheter) og kortere svar. 06:30 og 16:45.

KI-en får bare data fra terminalen og nyhetsoverskrifter med lenker. Den skal ikke gi kjøps- eller salgsråd
og ikke lage egne kursmål. Analytikernes kursmål gjengis som det de er: andres meninger, med kilde.
"""
from __future__ import annotations

import hashlib
import json
import re
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import quote_plus
from zoneinfo import ZoneInfo

import feedparser
import requests

import ai
import follow
from news import BLOCK, UA, _clean, _key, _published, _split_source

OSLO = ZoneInfo("Europe/Oslo")
SLOTS = {"eier": [(6, 30), (12, 0), (16, 45), (22, 0)], "folger": [(6, 30), (16, 45)]}
EVENT_KINDS = ("Innsidehandel", "Rapport", "Innsideinformasjon", "Trading update", "Utbytte")
DIRS = {"opp", "ned", "uklart"}
PERIODS = {"eier": ["1 dag", "1 uke", "1 måned", "3 måneder", "1 år", "2 år"], "folger": ["1 dag–1 uke", "1–3 måneder", "1–2 år"]}
GRADE_A = re.compile(r"\b(oslo børs|newsweb|sec|federal reserve|ecb|norges bank|finanstilsynet|investor relations)\b", re.I)
GRADE_B = re.compile(r"\b(reuters|bloomberg|financial times|ft|wall street journal|wsj|associated press|ap|bbc|cnbc|e24|dn|nrk|"
                     r"finansavisen|barron'?s|marketwatch|the economist|nikkei|handelsblatt|dagens industri|børsen|kauppalehti|"
                     r"yahoo finance|investing\.com|seeking alpha|motley fool|morningstar)\b", re.I)


class NoAI(Exception):
    pass


def grade(source: str | None) -> str:
    s = source or ""
    if GRADE_A.search(s):
        return "A"
    if GRADE_B.search(s):
        return "B"
    return "C"


def last_slot(tier: str, now: datetime) -> datetime:
    """Siste planlagte oppdateringstid som har passert (norsk tid)."""
    loc = now.astimezone(OSLO)
    cands = []
    for back in (0, 1):
        d = (loc - timedelta(days=back)).date()
        for h, m in SLOTS[tier]:
            t = datetime(d.year, d.month, d.day, h, m, tzinfo=OSLO)
            if t <= loc:
                cands.append(t)
    return max(cands)


def fetch_news(conn, f: dict, n: int) -> int:
    """Nyhetsoverskrifter om selskapet fra Google News siste 7 dager (engelsk, og norsk for Oslo-aksjer)."""
    name = re.sub(r"\b(ASA|AS|ASA\.|Inc\.?|Corporation|Corp\.?|Ltd\.?|plc|AB|SE|N\.V\.|S\.A\.|Holding|Holdings)\b", "", f["name"] or "").strip(" ,.") or f["symbol"]
    tick = f["symbol"].split(".")[0]
    queries = [("https://news.google.com/rss/search?q={}&hl=en-US&gl=US&ceid=US:en", f'"{name}" OR "{tick}" stock when:7d')]
    if f["symbol"].upper().endswith(".OL"):
        queries.append(("https://news.google.com/rss/search?q={}&hl=no&gl=NO&ceid=NO:no", f'"{name}" when:7d'))
    got = []
    for url, q in queries:
        try:
            r = requests.get(url.format(quote_plus(q)), headers=UA, timeout=20)
            feed = feedparser.parse(r.content)
        except Exception as e:  # noqa: BLE001
            print(f"    ! nyheter {f['symbol']}: {e}")
            continue
        for e in feed.entries[: n * 2]:
            title, src = _split_source(_clean(e.get("title", "")), (e.get("source") or {}).get("title"))
            if not title or BLOCK.search(title):
                continue
            pub = _published(e)
            if pub and pub < datetime.now(timezone.utc) - timedelta(days=8):
                continue
            got.append((title, e.get("link"), src, pub))
    seen, rows = set(), []
    for title, link, src, pub in got:
        k = _key(title)
        if k in seen:
            continue
        seen.add(k)
        rows.append((hashlib.sha1(f"{f['symbol']}|{k}".encode()).hexdigest()[:20], f["symbol"], title[:300], link, src, grade(src), pub))
    with conn.cursor() as cur:
        cur.executemany("""INSERT INTO company_news (id, symbol, title, url, source, grade, published) VALUES (%s,%s,%s,%s,%s,%s,%s)
                           ON CONFLICT (id) DO NOTHING""", rows)
        cur.execute("DELETE FROM company_news WHERE created_at < now() - interval '30 days'")
    conn.commit()
    return len(rows)


def _d(v) -> str:
    return v.strftime("%Y-%m-%d") if v else "–"


def _pct(a, b):
    return None if a is None or b in (None, 0) else (a / b - 1) * 100


def _num(v, d=2):
    if v is None:
        return "–"
    try:
        x = float(v)
    except (TypeError, ValueError):
        return str(v)
    if abs(x) >= 1e9:
        return f"{x / 1e9:.1f} mrd"
    if abs(x) >= 1e6:
        return f"{x / 1e6:.1f} mill"
    return f"{x:.{d}f}"


def build_context(conn, f: dict, tier: str, weight: float | None, prev: dict | None) -> tuple[str, list[dict]]:
    """Samler alt terminalen vet om selskapet i én tekst. Kildene nummereres, så KI-en kan vise til dem."""
    deep = tier == "eier"
    s = f["symbol"]
    sources: list[dict] = []

    def src(title: str, url: str | None, source: str, g: str) -> int:
        sources.append({"title": title[:200], "url": url, "source": source, "grade": g})
        return len(sources)

    L = [f"SELSKAP: {f['name']} ({s}) · børs: {f.get('exchange') or '–'} · valuta: {f.get('currency') or '–'}",
         f"Sektor: {f.get('sector') or '–'} · bransje: {f.get('industry') or '–'}",
         f"Status: {'du eier aksjen' if f['owned'] else 'på watchlisten (eier ikke)'}" + (f" · andel av porteføljen: {weight:.1f} %" if weight else "")]
    with conn.cursor() as cur:
        cur.execute("SELECT price, change_pct, market_time FROM quotes WHERE symbol = %s", (s,))
        q = cur.fetchone()
        cur.execute("SELECT day, close FROM price_daily WHERE symbol = %s AND day > now() - interval '400 days' ORDER BY day", (s,))
        hist = cur.fetchall()
        cur.execute("SELECT data FROM fundamentals WHERE symbol = %s", (s,))
        fr = cur.fetchone()
        cur.execute("""SELECT id, title, kind, published, CASE WHEN %s THEN left(body, 700) ELSE '' END FROM announcements
                       WHERE symbol = %s AND published > now() - interval '90 days' ORDER BY published DESC LIMIT %s""",
                    (deep, s, 14 if deep else 6))
        ann = cur.fetchall()
        cur.execute("SELECT day, pct, holders FROM shorts WHERE symbol = %s AND day > now() - interval '60 days' ORDER BY day", (s,))
        sh = cur.fetchall()
        cur.execute("""SELECT title, url, source, grade, published FROM company_news WHERE symbol = %s AND created_at > now() - interval '10 days'
                       ORDER BY published DESC NULLS LAST LIMIT %s""", (s, 15 if deep else 8))
        news = cur.fetchall()
        cur.execute("SELECT symbol, change_pct FROM quotes WHERE symbol IN ('OSEBX.OL','^GSPC','BZ=F','NOK=X','^TNX')")
        mkt = dict(cur.fetchall())
    fu = (fr[0] if fr else {}) or {}
    price = float(q[0]) if q and q[0] is not None else None
    closes = [(d, float(c)) for d, c in hist]

    def back(days):
        if not closes:
            return None
        cut = closes[-1][0] - timedelta(days=days)
        old = [c for d, c in closes if d <= cut]
        return old[-1] if old else None
    L.append("")
    L.append("KURS")
    L.append(f"Siste: {_num(price)} {f.get('currency') or ''} · i dag {_num(q[1] if q else None, 1)} %"
             + "".join(f" · {lbl} {_num(_pct(price, back(d)), 1)} %" for lbl, d in (("1 uke", 7), ("1 mnd", 30), ("3 mnd", 91), ("1 år", 365))))
    pr = fu.get("profile") or {}
    if pr.get("fiftyTwoWeekLow"):
        L.append(f"52 uker: lav {_num(pr.get('fiftyTwoWeekLow'))}, høy {_num(pr.get('fiftyTwoWeekHigh'))}")
    L.append(f"Markedet i dag: OSEBX {_num(mkt.get('OSEBX.OL'), 1)} %, S&P 500 {_num(mkt.get('^GSPC'), 1)} %, Brent {_num(mkt.get('BZ=F'), 1)} %, USD/NOK {_num(mkt.get('NOK=X'), 1)} %")

    info = fu.get("info") or {}
    L.append("")
    L.append("NØKKELTALL (Yahoo Finance)")
    L.append(f"Børsverdi {_num(info.get('marketCap'))} · P/E {_num(info.get('trailingPE'), 1)} · forward P/E {_num(info.get('forwardPE'), 1)} · "
             f"P/B {_num(info.get('priceToBook'), 1)} · utbytte {_num(info.get('dividendYield'), 2)} % · beta {_num(pr.get('beta'), 2)}")
    if deep:
        L.append(f"Margin {_num(pr.get('profitMargins'), 3)} · egenkapitalavkastning {_num(pr.get('returnOnEquity'), 3)} · gjeld/egenkapital {_num(pr.get('debtToEquity'), 1)} · "
                 f"omsetningsvekst {_num(pr.get('revenueGrowth'), 3)} · fri kontantstrøm {_num(pr.get('freeCashflow'))} · kontanter {_num(pr.get('totalCash'))} · gjeld {_num(pr.get('totalDebt'))}")
    for per, lbl in (("0q", "dette kvartalet"), ("+1q", "neste kvartal"), ("0y", "i år"), ("+1y", "neste år")):
        e = (fu.get("eps") or {}).get(per) or {}
        if e.get("avg") is not None:
            tr = ((fu.get("eps_trend") or {}).get(per) or {})
            chg = _pct(tr.get("current"), tr.get("30daysAgo"))
            L.append(f"Ventet resultat per aksje {lbl}: {_num(e.get('avg'))} ({_num(e.get('numberOfAnalysts'), 0)} analytikere)"
                     + (f", endret {_num(chg, 1)} % siste 30 dager" if chg is not None else ""))
    if deep and fu.get("quarters"):
        L.append("Siste kvartaler: " + "; ".join(f"{x['end']}: omsetning {_num(x.get('revenue'))}, resultat {_num(x.get('net'))}" for x in fu["quarters"][:4]))

    tg = fu.get("targets") or {}
    rec = fu.get("recommendations") or {}
    L.append("")
    L.append("ANALYTIKERNES KURSMÅL (andres meninger, ikke terminalens)")
    if tg.get("mean"):
        n = src(f"Yahoo Finance: analytikernes kursmål for {f['name']}", f"https://finance.yahoo.com/quote/{s}/analysis", "Yahoo Finance", "B")
        L.append(f"[{n}] Lav {_num(tg.get('low'))}, snitt {_num(tg.get('mean'))}, median {_num(tg.get('median'))}, høy {_num(tg.get('high'))}"
                 + (f", {_num(tg.get('analysts'), 0)} analytikere" if tg.get("analysts") else "") + f" (hentet {tg.get('fetched') or '–'})")
    else:
        L.append("Ingen kursmål fra Yahoo.")
    if rec:
        L.append("Anbefalinger: " + ", ".join(f"{k} {v}" for k, v in rec.items()))
    for t in (f.get("targets") or [])[:6]:
        L.append(f"Lagt inn av Big J: {t.get('who') or 'ukjent'} {_num(t.get('price'))} ({t.get('date') or 'uten dato'}) {t.get('note') or ''}".strip())

    L.append("")
    L.append("KALENDER")
    nr = fu.get("next_report") or {}
    L.append(f"Neste rapport: {nr.get('date') or 'ukjent'} · eks-utbytte: {fu.get('ex_dividend') or 'ukjent'}")

    L.append("")
    L.append("INNSIDEHANDEL OG SHORT")
    ins = [a for a in ann if a[2] == "Innsidehandel"]
    for a in ins[:8]:
        n = src(a[1], f"https://newsweb.oslobors.no/message/{a[0]}", "Oslo Børs Newsweb", "A")
        L.append(f"[{n}] {_d(a[3])} {a[1]}")
    for r in (fu.get("insiders") or [])[: 8 if deep else 4]:
        L.append(f"Yahoo: {r.get('date')} {r.get('insider')} ({r.get('position')}): {r.get('text')} · aksjer {_num(r.get('shares'), 0)} · verdi {_num(r.get('value'), 0)}")
    if not ins and not fu.get("insiders"):
        L.append("Ingen innsidehandel i dataene siste 90 dager.")
    if sh:
        L.append(f"Short (Finanstilsynet): {sh[-1][1]:.2f} % ({sh[-1][0]}), for 30 dager siden {sh[0][1]:.2f} %")

    L.append("")
    L.append("BØRSMELDINGER SISTE 90 DAGER")
    rest = [a for a in ann if a[2] != "Innsidehandel"]
    for i, a in enumerate(rest):
        n = src(a[1], f"https://newsweb.oslobors.no/message/{a[0]}", "Oslo Børs Newsweb", "A")
        L.append(f"[{n}] {_d(a[3])} ({a[2]}) {a[1]}")
        if deep and i < 3 and a[4]:
            L.append("    " + " ".join(a[4].split())[:700])
    if not rest:
        L.append("Ingen (eller ikke notert på Oslo Børs).")

    L.append("")
    L.append("NYHETER SISTE 7 DAGER (overskrifter)")
    for t, u, so, g, p in news:
        n = src(t, u, so or "Google News", g or "C")
        L.append(f"[{n}] {p:%Y-%m-%d} {so or ''} ({g}): {t}" if p else f"[{n}] {so or ''} ({g}): {t}")
    if not news:
        L.append("Ingen nyheter funnet.")

    if pr.get("summary"):
        L.append("")
        L.append("OM SELSKAPET (Yahoo)")
        L.append(pr["summary"][: 900 if deep else 350])
    if prev and prev.get("kort"):
        L.append("")
        L.append(f"FORRIGE OPPSUMMERING: {prev['kort']}")
    text = "\n".join(L)
    return text[: 15000 if deep else 7500], sources


def prompt(ctx: str, tier: str, name: str) -> str:
    deep = tier == "eier"
    per = PERIODS[tier]
    n_drv = "4–6" if deep else "3"
    schema = {
        "kort": "3 setninger: hva skjer med selskapet og aksjen nå",
        "endret": "1–2 setninger: hva er nytt siden forrige oppsummering (eller 'Første oppsummering')",
        "drivere": [{"tittel": "kort", "tekst": "1–2 setninger", "retning": "opp|ned|uklart", "kilder": [1]}],
        "posisjon": {"tekst": "2–3 setninger om markedsposisjonen", "konkurrenter": ["navn"]} | ({"styrker": ["..."], "svakheter": ["..."]} if deep else {}),
        "horisont": [{"periode": p, "tekst": "hva kan skje som kan påvirke kursen", "retning": "opp|ned|uklart"} for p in per],
        "innsidehandel": "1–3 setninger ut fra dataene",
        "kursmal": "1–2 setninger som gjengir analytikernes kursmål fra dataene",
        "risiko": ["..."],
        "folg_med": ["..."],
    }
    return f"""Du er en nøktern aksjeanalytiker som skriver en kort selskapsside på norsk bokmål for {name}, for en privat investor.
Bruk BARE dataene under. Markedsposisjon og konkurrenter kan bygge på allmenn kunnskap om bransjen, men ikke på tall som ikke står i dataene.
Regler:
- Ingen kjøps-, salgs- eller holdråd. Ikke lag egne kursmål eller kursprognoser i tall.
- Analytikernes kursmål gjengis som andres meninger med kilde. Lagt inn av Big J betyr at han har funnet det selv.
- Vis til kildene med numrene i hakeparentes, f.eks. [3], i feltet "kilder" (liste med tall). Ikke finn på kilder.
- Skriv «uklart» når dataene ikke gir grunnlag. Skriv tall slik de står i dataene. Enkelt språk, korte setninger.
- {n_drv} drivere. Horisont skal ha nøyaktig disse periodene: {', '.join(per)}.
- {"3 risikoer og 3 ting å følge med på" if deep else "2 risikoer og 2 ting å følge med på"}.
Svar KUN med JSON på denne formen:
{json.dumps(schema, ensure_ascii=False)}

DATA:
{ctx}"""


def _s(v, n=600) -> str:
    return " ".join(str(v or "").split())[:n]


def validate(raw: str, tier: str, n_src: int) -> dict:
    data = json.loads(re.sub(r"^```(?:json)?|```$", "", raw.strip()).strip())
    if not isinstance(data, dict) or not _s(data.get("kort")):
        raise ValueError("mangler kort")

    def refs(v):
        return sorted({int(x) for x in (v or []) if isinstance(x, (int, float)) or (isinstance(x, str) and x.isdigit())
                       if 1 <= int(x) <= n_src})[:6]
    drv = []
    for d in (data.get("drivere") or [])[:6]:
        if isinstance(d, dict) and _s(d.get("tittel")):
            drv.append({"tittel": _s(d["tittel"], 90), "tekst": _s(d.get("tekst"), 400),
                        "retning": d.get("retning") if d.get("retning") in DIRS else "uklart", "kilder": refs(d.get("kilder"))})
    hz = []
    want = PERIODS[tier]
    got = {(_s(h.get("periode"), 30)): h for h in (data.get("horisont") or []) if isinstance(h, dict)}
    for p in want:
        h = got.get(p) or next((x for k, x in got.items() if k.lower().replace(" ", "") == p.lower().replace(" ", "")), None)
        if h:
            hz.append({"periode": p, "tekst": _s(h.get("tekst"), 400), "retning": h.get("retning") if h.get("retning") in DIRS else "uklart"})
    pos = data.get("posisjon") if isinstance(data.get("posisjon"), dict) else {}
    lst = lambda v, n=4, m=200: [_s(x, m) for x in (v or []) if _s(x)][:n]  # noqa: E731
    out = {
        "kort": _s(data.get("kort"), 700), "endret": _s(data.get("endret"), 400), "drivere": drv,
        "posisjon": {"tekst": _s(pos.get("tekst"), 600), "konkurrenter": lst(pos.get("konkurrenter"), 6, 60),
                     "styrker": lst(pos.get("styrker")), "svakheter": lst(pos.get("svakheter"))},
        "horisont": hz, "innsidehandel": _s(data.get("innsidehandel"), 500), "kursmal": _s(data.get("kursmal"), 400),
        "risiko": lst(data.get("risiko")), "folg_med": lst(data.get("folg_med")),
    }
    if len(drv) < 2 or len(hz) < len(want) - 1:
        raise ValueError("for få drivere eller perioder")
    return out


def due(conn, items: list[dict], now: datetime) -> list[tuple[dict, str, str]]:
    """Hvilke aksjer skal oppdateres nå, med grunn. Eide aksjer først, de eldste først."""
    with conn.cursor() as cur:
        cur.execute("SELECT symbol, created_at, tier FROM company_ai")
        last = {s: (c, t) for s, c, t in cur.fetchall()}
        cur.execute("SELECT symbol, max(published) FROM announcements WHERE kind = ANY(%s) GROUP BY symbol", (list(EVENT_KINDS),))
        ann = dict(cur.fetchall())
        cur.execute("SELECT symbol, change_pct FROM quotes")
        chg = dict(cur.fetchall())
    force = follow.force_at(conn)
    out = []
    for f in items:
        tier = "eier" if f["owned"] else "folger"
        prev, ptier = last.get(f["symbol"], (None, None))
        if prev is None or ptier != tier:
            out.append((f, tier, "ny" if prev is None else "nytt nivå"))
        elif force and prev < force:
            out.append((f, tier, "ekstra runde"))
        elif prev < last_slot(tier, now):
            out.append((f, tier, "planlagt"))
        elif tier == "eier" and prev < now - timedelta(minutes=45):
            a = ann.get(f["symbol"])
            if a and a > prev:
                out.append((f, tier, "ny børsmelding"))
            elif chg.get(f["symbol"]) is not None and abs(float(chg[f["symbol"]])) >= 5 and prev < now - timedelta(hours=2):
                out.append((f, tier, "stort kurshopp"))
    epoch = datetime(2000, 1, 1, tzinfo=timezone.utc)
    out.sort(key=lambda x: (x[1] != "eier", last.get(x[0]["symbol"], (epoch,))[0]))
    return out


def update_one(conn, f: dict, tier: str, weight: float | None) -> str:
    import fundamentals
    with conn.cursor() as cur:
        cur.execute("SELECT data FROM fundamentals WHERE symbol = %s AND data ? 'profile'", (f["symbol"],))
        has_fund = cur.fetchone() is not None
        cur.execute("SELECT data FROM company_ai WHERE symbol = %s", (f["symbol"],))
        r = cur.fetchone()
    prev = r[0] if r else None
    if not has_fund:  # ny aksje: hent nøkkeltall, kursmål og profil med en gang
        try:
            fundamentals.fetch_one(conn, f["symbol"], deep=True)
            f = next((x for x in follow.followed(conn) if x["symbol"] == f["symbol"]), f)
        except Exception as e:  # noqa: BLE001
            conn.rollback()
            print(f"    ! nøkkeltall {f['symbol']}: {e}")
    fetch_news(conn, f, 15 if tier == "eier" else 8)
    ctx, sources = build_context(conn, f, tier, weight, prev)
    p = prompt(ctx, tier, f["name"])
    purpose = "quality" if tier == "eier" else "small"
    last_err = None
    for attempt in range(2):
        try:
            raw, model = ai.chat(p, purpose=purpose, max_out=2600 if tier == "eier" else 1200, json_mode=True,
                                 local_ok=tier == "folger", temperature=0.2)
            data = validate(raw, tier, len(sources))
            break
        except ai.RateLimited:
            raise
        except (ValueError, json.JSONDecodeError) as e:
            last_err = e
            print(f"    · ugyldig svar ({e}), prøver igjen")
    else:
        raise ValueError(f"KI-svaret var ugyldig to ganger: {last_err}")
    used = sorted({n for d in data["drivere"] for n in d["kilder"]})
    data["kilder"] = [{"n": i + 1, **s_} for i, s_ in enumerate(sources)]
    data["brukt"] = used
    data["tier"] = tier
    with conn.cursor() as cur:
        cur.execute("""INSERT INTO company_ai (symbol, tier, model, data, context_chars, created_at) VALUES (%s,%s,%s,%s,%s, now())
                       ON CONFLICT (symbol) DO UPDATE SET tier=EXCLUDED.tier, model=EXCLUDED.model, data=EXCLUDED.data,
                       context_chars=EXCLUDED.context_chars, created_at=now()""",
                    (f["symbol"], tier, model, json.dumps(data, ensure_ascii=False), len(ctx)))
    conn.commit()
    return model


def run(conn, quick: bool = False) -> int:
    items = follow.followed(conn)
    if not items:
        print("  Ingen aksjer i watchlist eller portefølje ennå")
        return 0
    if not ai.available():
        raise ai.MissingKey("Venter på en KI-nøkkel")
    w = follow.weights(conn, items)
    with conn.cursor() as cur:
        cur.execute("SELECT symbol FROM quotes WHERE symbol = ANY(%s) AND price IS NOT NULL", ([f["symbol"] for f in items],))
        priced = {r[0] for r in cur.fetchall()}
    missing = [f["symbol"] for f in items if f["symbol"] not in priced]
    if missing:
        print(f"  Hopper over aksjer uten kurser (sjekk tickeren): {', '.join(missing)}")
    items = [f for f in items if f["symbol"] in priced]
    now = datetime.now(timezone.utc)
    todo = due(conn, items, now)
    # Markedskjøringene (hvert 15. min) tar få om gangen, så kjøringen blir ferdig før neste starter
    max_eier, max_folger, budget = (3, 2, 240) if quick else (15, 25, 900)
    start, n, ne, nf = time.time(), 0, 0, 0
    print(f"  {len(todo)} av {len(items)} aksjer skal oppdateres")
    for f, tier, why in todo:
        if time.time() - start > budget:
            print("  Tidsbudsjettet er brukt opp; resten tas neste kjøring")
            break
        if (tier == "eier" and ne >= max_eier) or (tier == "folger" and nf >= max_folger):
            continue
        try:
            model = update_one(conn, f, tier, w.get(f["symbol"]))
            n += 1
            ne += tier == "eier"
            nf += tier == "folger"
            print(f"  {f['symbol']:<10} {tier:<6} ({why}) · {model}")
        except ai.RateLimited:
            print("  KI-kvoten er brukt opp for nå; resten tas senere")
            break
        except Exception as e:  # noqa: BLE001
            conn.rollback()
            print(f"  ! {f['symbol']}: {e}")
    return n
