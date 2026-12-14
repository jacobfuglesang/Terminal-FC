"""Verdens- og finansnyheter: RSS fra brede kilder → kategori og kildegrad → KI-rangering av dagens viktigste.

Kategorier: verden (geopolitikk, konflikter, politikk), finans (renter, børser, makro, råvarer) og norge.
Kildegrad: A = offisiell kilde (sentralbanker, IMF, IEA), B = anerkjent nyhetsbyrå eller avis, C = andre.
Saker eldre enn 30 dager slettes. Analytikeranbefalinger og kursmål stoppes, som i shippingnyhetene.
"""
from __future__ import annotations

import hashlib
import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import feedparser
import requests

import ai
from news import BLOCK, UA, _clean, _key, _published, _split_source

MAX_AGE_DAYS = 30
BRIEF_EVERY_MIN = 55  # KI-sammendraget lages på nytt høyst så ofte, og bare når det har kommet nye saker

G_TOP = "https://news.google.com/rss/headlines/section/topic/{topic}?hl={hl}&gl={gl}&ceid={gl}:{lang}"
G_EN = "https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q="
G_NO = "https://news.google.com/rss/search?hl=no&gl=NO&ceid=NO:no&q="

# (kilde, url, kategori)
FEEDS = [
    ("Google News", G_TOP.format(topic="WORLD", hl="en-US", gl="US", lang="en"), "verden"),
    ("Google News", G_TOP.format(topic="BUSINESS", hl="en-US", gl="US", lang="en"), "finans"),
    ("Google Nyheter", G_TOP.format(topic="WORLD", hl="no", gl="NO", lang="no"), "verden"),
    ("Google Nyheter", G_TOP.format(topic="BUSINESS", hl="no", gl="NO", lang="no"), "norge"),
    ("Google News", G_EN + "site:reuters.com+(markets+OR+economy+OR+fed+OR+oil)+when:1d", "finans"),
    ("Google News", G_EN + "site:reuters.com+world+when:1d", "verden"),
    ("Google Nyheter", G_NO + "site:e24.no+when:1d", "norge"),
    ("Google Nyheter", G_NO + "site:dn.no+(b%C3%B8rs+OR+rente+OR+marked+OR+%C3%B8konomi)+when:1d", "norge"),
    ("Google Nyheter", G_NO + "%22Norges+Bank%22+rente+when:3d", "norge"),
    ("BBC", "https://feeds.bbci.co.uk/news/world/rss.xml", "verden"),
    ("BBC", "https://feeds.bbci.co.uk/news/business/rss.xml", "finans"),
    ("CNBC", "https://www.cnbc.com/id/100003114/device/rss/rss.html", "finans"),
    ("CNBC", "https://www.cnbc.com/id/20910258/device/rss/rss.html", "finans"),
    ("Federal Reserve", "https://www.federalreserve.gov/feeds/press_monetary.xml", "finans"),
    ("ECB", "https://www.ecb.europa.eu/rss/press.html", "finans"),
]

GRADE_A = ("federal reserve", "ecb", "european central bank", "norges bank", "imf", "iea", "ssb", "statistisk sentralbyrå",
           "opec", "world bank", "verdensbanken", "bls", "bureau of labor statistics", "eia")
GRADE_B = ("reuters", "bloomberg", "financial times", "ft.com", "wall street journal", "wsj", "associated press", "ap news",
           "bbc", "cnbc", "marketwatch", "e24", "dn", "dagens næringsliv", "nrk", "finansavisen", "the economist",
           "the guardian", "new york times", "washington post", "al jazeera", "politico", "axios", "nikkei", "barron's",
           "yahoo finance", "cnn", "the times", "le monde", "der spiegel", "handelsblatt", "aftenposten", "vg", "dagbladet",
           "kapital", "investtech", "forbes", "fortune", "business insider", "the hill", "npr", "sky news", "dw", "france 24")

CATS = {"verden", "finans", "norge"}


def grade(source: str | None) -> str:
    s = (source or "").lower().strip()
    if any(re.search(rf"(?<!\w){re.escape(g)}(?!\w)", s) for g in GRADE_A):
        return "A"
    if any(re.search(rf"(?<!\w){re.escape(g)}(?!\w)", s) for g in GRADE_B):
        return "B"
    return "C"


def collect() -> list[dict]:
    """Henter alle strømmene samtidig. Strømmer som feiler, hoppes over."""
    def get(feed):
        name, url, cat = feed
        try:
            r = requests.get(url, headers=UA, timeout=20)
            r.raise_for_status()
            return feed, feedparser.parse(r.content).entries
        except Exception as e:  # noqa: BLE001
            print(f"  ! {name}: {type(e).__name__}: {e}")
            return feed, []

    cutoff = datetime.now(timezone.utc) - timedelta(days=2)
    seen, out = set(), []
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(get, FEEDS))
    for (name, _url, cat), entries in results:
        n = 0
        for e in entries[:60]:
            src = e.get("source", {}).get("title") if isinstance(e.get("source"), dict) else None
            title, src = _split_source(_clean(e.get("title", "")), src)
            if not title or len(title) < 15:
                continue
            source = src or name
            pub = _published(e) or datetime.now(timezone.utc)
            if pub < cutoff:
                continue
            text = f"{title} {_clean(e.get('summary', ''))[:400]}"
            if BLOCK.search(text):
                continue
            k = _key(title)
            if k in seen:
                continue
            seen.add(k)
            out.append({
                "id": hashlib.sha1(k.encode()).hexdigest()[:16],
                "title": title[:300],
                "url": e.get("link"),
                "source": source[:80],
                "grade": grade(source),
                "category": cat,
                "published": pub,
                "excerpt": _clean(e.get("summary", ""))[:500] if "news.google" not in (e.get("link") or "") else "",
            })
            n += 1
        print(f"  {name} ({cat}): {n} saker")
    return out


def store(conn, items: list[dict]) -> int:
    if not items:
        return 0
    with conn.cursor() as cur:
        cur.executemany(
            """INSERT INTO world_news (id, title, url, source, grade, category, published, excerpt)
               VALUES (%(id)s, %(title)s, %(url)s, %(source)s, %(grade)s, %(category)s, %(published)s, %(excerpt)s)
               ON CONFLICT (id) DO NOTHING""",
            items,
        )
        n = cur.rowcount
        cur.execute("DELETE FROM world_news WHERE published < now() - make_interval(days => %s)", (MAX_AGE_DAYS,))
    conn.commit()
    return max(n, 0)


PROMPT = """Du er nyhetsredaktør for en privat aksjeterminal. Leseren er en norsk privatinvestor som holder aksjer fra 1 dag til 1 år.
Under er siste døgns overskrifter fra verden og finans, med id, kategori, kilde og kildegrad (A offisiell, B anerkjent, C annen).

Oppgave, svar som JSON på norsk bokmål:
1. "kort": 3 korte setninger om det viktigste som har skjedd i verden og i finansmarkedene. Enkelt språk.
2. "topp": de 5 sakene som kan påvirke aksjemarkedet mest, viktigst først. Velg ulike hendelser (ikke fem saker om det samme).
   Foretrekk A- og B-kilder. For hver: {{"id": "...", "tittel": "norsk tittel", "hvorfor": "én setning om hvorfor saken betyr noe for markedet", "merker": ["2–3 korte stikkord"]}}
3. "temaer": 3–5 temaer som går igjen, med antall saker: [{{"navn": "...", "antall": 0}}]
4. "titler": norsk oversettelse av overskriftene som ikke er på norsk: {{"id": "norsk tittel"}} (maks 40).

Regler: Bruk bare det som står i overskriftene. Ikke finn på tall eller fakta. Ingen kjøps- eller salgsråd og ingen kursmål.
Si «ifølge» når en sak bare har én C-kilde.

OVERSKRIFTER:
{text}"""


def make_brief(conn) -> int:
    with conn.cursor() as cur:
        cur.execute("SELECT created_at, n_items FROM world_brief ORDER BY created_at DESC LIMIT 1")
        last = cur.fetchone()
        cur.execute("""SELECT id, title, source, grade, category FROM world_news
                       WHERE published > now() - interval '24 hours' ORDER BY published DESC LIMIT 90""")
        rows = cur.fetchall()
    if len(rows) < 5:
        print("  KI-sammendrag: for få saker siste døgn")
        return 0
    if last and (datetime.now(timezone.utc) - last[0]) < timedelta(minutes=BRIEF_EVERY_MIN):
        print("  KI-sammendrag: laget nylig, hoppes over")
        return 0
    if not ai.has("quality"):
        print("  KI-sammendrag: ingen KI-nøkkel")
        return 0
    text = "\n".join(f"[{r[0]}] ({r[4]}, {r[2]}, {r[3]}) {r[1]}" for r in rows)
    try:
        raw, model = ai.chat(PROMPT.format(text=text), purpose="quality", max_out=2500, json_mode=True, local_ok=False)
        data = json.loads(re.sub(r"^```(?:json)?|```$", "", raw.strip()).strip())
    except Exception as e:  # noqa: BLE001
        print(f"  ! KI-sammendrag: {type(e).__name__}: {e}")
        return 0
    ids = {r[0] for r in rows}
    topp = [t for t in data.get("topp", []) if isinstance(t, dict) and t.get("id") in ids][:5]
    clean = {
        "kort": str(data.get("kort", ""))[:900],
        "topp": [{"id": t["id"], "tittel": str(t.get("tittel", ""))[:200], "hvorfor": str(t.get("hvorfor", ""))[:300],
                  "merker": [str(m)[:30] for m in (t.get("merker") or [])][:3]} for t in topp],
        "temaer": [{"navn": str(t.get("navn", ""))[:40], "antall": int(t.get("antall") or 0)}
                   for t in (data.get("temaer") or []) if isinstance(t, dict) and t.get("navn")][:5],
        "titler": {k: str(v)[:200] for k, v in (data.get("titler") or {}).items() if k in ids},
    }
    if not clean["topp"]:
        print("  ! KI-sammendrag: ingen gyldige toppsaker")
        return 0
    with conn.cursor() as cur:
        cur.execute("INSERT INTO world_brief (model, n_items, data) VALUES (%s, %s, %s)", (model, len(rows), json.dumps(clean, ensure_ascii=False)))
        cur.execute("DELETE FROM world_brief WHERE created_at < now() - interval '14 days'")
    conn.commit()
    print(f"  KI-sammendrag laget med {model}: {len(clean['topp'])} toppsaker, {len(clean['titler'])} oversatte titler")
    return 1


def run(conn, backfill: bool = False) -> int:
    items = collect()
    n = store(conn, items)
    print(f"  {len(items)} saker hentet, {n} nye")
    make_brief(conn)
    return n
