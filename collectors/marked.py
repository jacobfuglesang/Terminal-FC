"""Verdensindekser, valuta og råvarer til panelene i terminalen (WEI, FXC, CMDTY, GP, HP, COMP). Kilde: Yahoo Finance.

Kursene ligger i egne tabeller (term_kurs og term_dag), så resten av terminalen ikke påvirkes. Aksjer du følger som ikke er med i
aksjespillet, får også dagskurser med åpning, høyeste og laveste her. Navnene på dem skrives aldri i loggen, for den er offentlig.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import yfinance as yf

from spill import _batch, num

# symbol: (gruppe, kode, navn, land eller enhet, desimaler)
LISTE: dict[str, tuple[str, str, str, str, int]] = {
    "OSEBX.OL": ("indeks", "OSEBX", "Oslo Børs hovedindeks", "Norge", 2),
    "^GSPC": ("indeks", "SPX", "S&P 500", "USA", 2),
    "^NDX": ("indeks", "NDX", "Nasdaq-100", "USA", 2),
    "^DJI": ("indeks", "DJI", "Dow Jones", "USA", 2),
    "^RUT": ("indeks", "RUT", "Russell 2000", "USA", 2),
    "^OMX": ("indeks", "OMXS30", "Stockholm", "Sverige", 2),
    "^OMXC25": ("indeks", "OMXC25", "København", "Danmark", 2),
    "^OMXH25": ("indeks", "OMXH25", "Helsingfors", "Finland", 2),
    "^GDAXI": ("indeks", "DAX", "Frankfurt", "Tyskland", 2),
    "^FTSE": ("indeks", "FTSE", "London", "Storbritannia", 2),
    "^FCHI": ("indeks", "CAC", "Paris", "Frankrike", 2),
    "^STOXX50E": ("indeks", "SX5E", "Euro Stoxx 50", "Euroområdet", 2),
    "^N225": ("indeks", "N225", "Tokyo", "Japan", 2),
    "^HSI": ("indeks", "HSI", "Hongkong", "Hongkong", 2),
    "000001.SS": ("indeks", "SSE", "Shanghai", "Kina", 2),
    "^KS11": ("indeks", "KOSPI", "Seoul", "Sør-Korea", 2),
    "^NSEI": ("indeks", "NIFTY", "Nifty 50", "India", 2),
    "^BVSP": ("indeks", "IBOV", "São Paulo", "Brasil", 0),
    "^AXJO": ("indeks", "ASX", "Sydney", "Australia", 2),
    "^VIX": ("indeks", "VIX", "Ventet uro i S&P 500", "USA", 2),
    "NOK=X": ("valuta", "USDNOK", "USD/NOK", "kroner per dollar", 4),
    "EURNOK=X": ("valuta", "EURNOK", "EUR/NOK", "kroner per euro", 4),
    "GBPNOK=X": ("valuta", "GBPNOK", "GBP/NOK", "kroner per pund", 4),
    "SEKNOK=X": ("valuta", "SEKNOK", "SEK/NOK", "norske kroner per svenske", 4),
    "DKKNOK=X": ("valuta", "DKKNOK", "DKK/NOK", "norske kroner per danske", 4),
    "CHFNOK=X": ("valuta", "CHFNOK", "CHF/NOK", "kroner per sveitsiske franc", 4),
    "JPYNOK=X": ("valuta", "JPYNOK", "JPY/NOK", "kroner per yen", 5),
    "CADNOK=X": ("valuta", "CADNOK", "CAD/NOK", "kroner per kanadiske dollar", 4),
    "EURUSD=X": ("valuta", "EURUSD", "EUR/USD", "dollar per euro", 4),
    "GBPUSD=X": ("valuta", "GBPUSD", "GBP/USD", "dollar per pund", 4),
    "JPY=X": ("valuta", "USDJPY", "USD/JPY", "yen per dollar", 2),
    "CNY=X": ("valuta", "USDCNY", "USD/CNY", "yuan per dollar", 4),
    "EURSEK=X": ("valuta", "EURSEK", "EUR/SEK", "svenske kroner per euro", 4),
    "EURGBP=X": ("valuta", "EURGBP", "EUR/GBP", "pund per euro", 4),
    "EURJPY=X": ("valuta", "EURJPY", "EUR/JPY", "yen per euro", 2),
    "AUDUSD=X": ("valuta", "AUDUSD", "AUD/USD", "dollar per australske dollar", 4),
    "BZ=F": ("råvare", "BRENT", "Brentolje", "USD per fat", 2),
    "CL=F": ("råvare", "WTI", "WTI-olje", "USD per fat", 2),
    "TTF=F": ("råvare", "TTF", "Gass, Europa (TTF)", "EUR per MWh", 2),
    "NG=F": ("råvare", "NATGAS", "Gass, USA", "USD per MMBtu", 3),
    "RB=F": ("råvare", "BENSIN", "Bensin, USA", "USD per gallon", 3),
    "HO=F": ("råvare", "DIESEL", "Diesel og fyringsolje", "USD per gallon", 3),
    "GC=F": ("råvare", "GULL", "Gull", "USD per unse", 1),
    "SI=F": ("råvare", "SØLV", "Sølv", "USD per unse", 2),
    "PL=F": ("råvare", "PLATINA", "Platina", "USD per unse", 1),
    "PA=F": ("råvare", "PALLADIUM", "Palladium", "USD per unse", 1),
    "HG=F": ("råvare", "KOBBER", "Kobber", "USD per pund", 3),
    "ALI=F": ("råvare", "ALUMINIUM", "Aluminium", "USD per tonn", 1),
    "TIO=F": ("råvare", "JERNMALM", "Jernmalm 62 %", "USD per tonn", 2),
    "ZW=F": ("råvare", "HVETE", "Hvete", "US-cent per bushel", 2),
    "ZC=F": ("råvare", "MAIS", "Mais", "US-cent per bushel", 2),
    "ZS=F": ("råvare", "SOYA", "Soyabønner", "US-cent per bushel", 2),
    "KC=F": ("råvare", "KAFFE", "Kaffe", "US-cent per pund", 2),
    "CC=F": ("råvare", "KAKAO", "Kakao", "USD per tonn", 0),
    "SB=F": ("råvare", "SUKKER", "Sukker", "US-cent per pund", 2),
}


FLATT = 1e-5  # Yahoo lager av og til en rad på dager børsen er stengt, med samme kurs hele dagen


def kurser(conn) -> int:
    rader = {q.get("symbol"): q for q in _batch(list(LISTE))}
    n = 0
    with conn.cursor() as cur:
        for i, (s, (gruppe, kode, navn, enhet, des)) in enumerate(LISTE.items()):
            q = rader.get(s) or {}
            pris, ts = num(q.get("regularMarketPrice")), num(q.get("regularMarketTime"))
            tid = datetime.fromtimestamp(ts, timezone.utc) if ts else None
            forrige = num(q.get("regularMarketPreviousClose"))
            cur.execute(
                """INSERT INTO term_kurs (symbol, gruppe, kode, navn, enhet, desimaler, rekke, pris, forrige, hoy, lav, valuta, sone, tid, oppdatert)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,now())
                   ON CONFLICT (symbol) DO UPDATE SET gruppe=EXCLUDED.gruppe, kode=EXCLUDED.kode, navn=EXCLUDED.navn, enhet=EXCLUDED.enhet, desimaler=EXCLUDED.desimaler,
                     rekke=EXCLUDED.rekke, pris=coalesce(EXCLUDED.pris, term_kurs.pris), forrige=coalesce(EXCLUDED.forrige, term_kurs.forrige), hoy=EXCLUDED.hoy, lav=EXCLUDED.lav,
                     valuta=coalesce(EXCLUDED.valuta, term_kurs.valuta), sone=coalesce(EXCLUDED.sone, term_kurs.sone), tid=coalesce(EXCLUDED.tid, term_kurs.tid),
                     oppdatert=CASE WHEN EXCLUDED.pris IS NULL THEN term_kurs.oppdatert ELSE now() END""",
                (s, gruppe, kode, navn, enhet, des, i, pris, forrige, num(q.get("regularMarketDayHigh")), num(q.get("regularMarketDayLow")), q.get("currency"), q.get("exchangeTimezoneName"), tid))
            if pris and tid:
                n += 1
                try:
                    dag = tid.astimezone(ZoneInfo(q.get("exchangeTimezoneName") or "UTC")).date()
                except Exception:  # noqa: BLE001  ukjent tidssone
                    dag = tid.date()
                o = num(q.get("regularMarketOpen")) or pris
                h, l = num(q.get("regularMarketDayHigh")) or pris, num(q.get("regularMarketDayLow")) or pris
                # Valuta handles nesten hele døgnet; helgekurser skal ikke bli egne dager. En indeks uten bevegelse og med samme kurs som sist betyr at børsen er stengt
                if (h - l) <= pris * FLATT and gruppe == "indeks":
                    cur.execute("SELECT slutt FROM term_dag WHERE symbol = %s AND dag < %s ORDER BY dag DESC LIMIT 1", (s, dag))
                    sist = cur.fetchone()
                    if sist and abs(sist[0] / pris - 1) <= FLATT:
                        continue
                if dag.weekday() < 5:
                    cur.execute(
                        """INSERT INTO term_dag (symbol, dag, aapen, hoy, lav, slutt, volum) VALUES (%s,%s,%s,%s,%s,%s,%s)
                           ON CONFLICT (symbol, dag) DO UPDATE SET aapen=EXCLUDED.aapen, hoy=EXCLUDED.hoy, lav=EXCLUDED.lav, slutt=EXCLUDED.slutt, volum=EXCLUDED.volum""",
                        (s, dag, o, max(h, pris), min(l, pris), pris, int(num(q.get("regularMarketVolume")) or 0)))
    conn.commit()
    return n


def _egne(conn) -> list[str]:
    """Aksjer du følger eller eier som ikke har dagskurser i aksjespillet (utenlandske og små Oslo-aksjer)."""
    import follow

    with conn.cursor() as cur:
        cur.execute("SELECT symbol FROM spill_stocks")
        har = {r[0] for r in cur.fetchall()}
    return [f["symbol"] for f in follow.followed(conn) if f["symbol"] not in har and f["symbol"] not in LISTE][:60]


def historikk(conn, symboler: list[str], periode: str) -> int:
    n = 0
    for i in range(0, len(symboler), 20):
        del_ = symboler[i:i + 20]
        df = yf.download(del_, period=periode, interval="1d", group_by="ticker", auto_adjust=False, progress=False, threads=False)
        for s in del_:
            if s not in df.columns.get_level_values(0):
                continue
            d = df[s].dropna(subset=["Close"])
            d = d[d["Close"] > 0]
            if s in LISTE:
                d = d[d.index.dayofweek < 5]
                if LISTE[s][0] == "indeks":
                    d = d[((d["High"] - d["Low"]) > d["Close"] * FLATT) | (d["Close"].pct_change().abs() > FLATT)]
                if d.empty:
                    continue
            if d.empty:
                continue
            kol = lambda c: [num(x) for x in d[c]]  # noqa: E731, B023
            with conn.cursor() as cur:
                cur.execute(
                    """INSERT INTO term_dag (symbol, dag, aapen, hoy, lav, slutt, volum)
                       SELECT %s, * FROM unnest(%s::date[], %s::real[], %s::real[], %s::real[], %s::real[], %s::bigint[])
                       ON CONFLICT (symbol, dag) DO UPDATE SET aapen=EXCLUDED.aapen, hoy=EXCLUDED.hoy, lav=EXCLUDED.lav, slutt=EXCLUDED.slutt, volum=EXCLUDED.volum""",
                    (s, [x.date() for x in d.index], kol("Open"), kol("High"), kol("Low"), kol("Close"), [int(v) if v is not None else None for v in kol("Volume")]))
            conn.commit()
            n += len(d)
    return n


def forrige(conn) -> None:
    """Dagsendringen regnes mot sluttkursen dagen før i vår egen serie, slik resten av terminalen gjør. Yahoos felt for forrige kurs kan gjelde
    en annen terminkontrakt (Brent viste +7 % i stedet for +4 % 31.12.2026), og henger av og til en dag etter."""
    with conn.cursor() as cur:
        # Jernmalm har ingen løpende kurs hos Yahoo, bare dagskurser. Da brukes den siste av dem
        cur.execute("""UPDATE term_kurs k SET pris = x.slutt, tid = x.dag + time '16:00', oppdatert = now()
                       FROM (SELECT DISTINCT ON (symbol) symbol, dag, slutt FROM term_dag WHERE dag > now() - interval '20 days' ORDER BY symbol, dag DESC) x
                       WHERE x.symbol = k.symbol AND (k.pris IS NULL OR k.tid::date < x.dag)""")
        # Siste handelsdag er den nyeste dagen i serien. Kursen kan ha en senere dato når børsen har hatt fri
        cur.execute("""UPDATE term_kurs k SET forrige = x.slutt FROM (
                         SELECT symbol, slutt, row_number() OVER (PARTITION BY symbol ORDER BY dag DESC) AS nr FROM term_dag WHERE dag > now() - interval '20 days') x
                       WHERE x.symbol = k.symbol AND x.nr = 2""")
    conn.commit()


def run(conn, backfill: bool = False, quick: bool = False) -> int:
    egne = _egne(conn)
    alle = list(LISTE) + egne
    with conn.cursor() as cur:
        cur.execute("SELECT symbol, count(*) FROM term_dag WHERE symbol = ANY(%s) GROUP BY symbol", (alle,))
        har = dict(cur.fetchall())
    mangler = [s for s in alle if har.get(s, 0) < 200]
    # Historikken først, så kursen kan sammenlignes med siste handelsdag
    dager = historikk(conn, mangler, "5y") if mangler else 0
    n = kurser(conn)
    if not quick:
        dager += historikk(conn, [s for s in alle if s not in mangler], "1mo")
    with conn.cursor() as cur:
        cur.execute("DELETE FROM term_dag WHERE dag < %s", (datetime.now(timezone.utc).date() - timedelta(days=5 * 366),))
    conn.commit()
    forrige(conn)
    print(f"  {n} av {len(LISTE)} kurser, {dager} dagskurser")
    if n < len(LISTE) * 0.5:
        raise RuntimeError(f"bare {n} av {len(LISTE)} kurser svarte")
    return n + dager
