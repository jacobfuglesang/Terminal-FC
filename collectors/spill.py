"""Data til aksjespillet (/spill): Oslo-aksjer, kurser, regnskap, børsmeldinger, styringsrente og historiske situasjoner.

Alt er markedsdata. Spillkontoen, handlene og kjøpskortene leses aldri her og skrives aldri ut, siden loggen er offentlig.

- quotes():   ett samlet kall til Yahoo per 100 aksjer, hvert 15. minutt i børstiden (15 min forsinket)
- history():  inntil ti års dagskurser (åpning, høy, lav, slutt), utbytte og splitt
- fund():     regnskap per år og kvartal, konsensus, rapportdatoer, eiere (egen jobb, noen selskaper per kjøring)
- messages(): børsmeldinger fra Newsweb, med lenker til rapport og presentasjon
- timemachine(): kursene rundt de historiske situasjonene i web/content/tidsmaskin.json
"""
from __future__ import annotations

import json
import math
import re
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import pandas as pd
import requests
import yfinance as yf

OSLO = ZoneInfo("Europe/Oslo")
INDEX = "OSEBX.OL"
INDEXES = [(INDEX, "OSEBX"), ("^OSEAX", "OSEAX (hele Oslo Børs)"), ("OBX.OL", "OBX (de 25 mest omsatte)")]  # reserve for eldre situasjoner i tidsmaskinen
TIER1 = 25              # de 25 mest omsatte aksjene på Oslo Børs utenom sykliske bransjer, med minst ett års historikk
TIER1_MCAP = 10e9       # er det for få så store, fylles listen opp med de nest største ned til TIER1_MIN
TIER1_MIN = 4e9
TIER_RULE = 5           # økes når regelen over endres, så nivåene settes på nytt én gang
MIN_TURNOVER = 2e6      # kroner per dag i snitt siste tre måneder
MIN_MCAP = 1e9
# Bransjer der resultatet følger en råvarepris eller økonomien. Samme regel ligger i web/lib/spill/tall.ts.
CYCLICAL = re.compile(r"energy|marine|materials|shipping|oil|metal|chemical|farm|alumin|steel|paper|airline", re.I)
CYCLICAL_EXTRA = {"MOWI", "SALM", "LSG", "AUSS", "BAKKA", "GSF", "MAS", "SALME", "ANDF", "IFISH", "PROXI", "NTS", "AKER", "SNI", "ODF", "WWI", "WWIB", "BELCO", "HAUTO", "WAWI", "CADLR", "NAS", "DOFG", "SEA1", "REACH", "OTL", "AKAST", "AKSO", "SOFF", "EIOF"}
SCENARIOS = Path(__file__).resolve().parent.parent / "web" / "content" / "tidsmaskin.json"

# Startliste i tilfelle Yahoos liste over hele børsen ikke svarer. (symbol, navn, nivå)
SEED = [
    ("DNB.OL", "DNB Bank", 1), ("KOG.OL", "Kongsberg Gruppen", 1), ("TEL.OL", "Telenor", 1), ("ORK.OL", "Orkla", 1),
    ("STB.OL", "Storebrand", 1), ("GJF.OL", "Gjensidige Forsikring", 1), ("TOM.OL", "Tomra Systems", 1), ("NOD.OL", "Nordic Semiconductor", 1),
    ("SCATC.OL", "Scatec", 1), ("VEND.OL", "Vend Marketplaces", 1), ("AUTO.OL", "AutoStore", 1), ("ENTRA.OL", "Entra", 1),
    ("PROT.OL", "Protector Forsikring", 1), ("KIT.OL", "Kitron", 1), ("ATEA.OL", "Atea", 1), ("EPR.OL", "Europris", 1),
    ("KID.OL", "Kid", 1), ("BONHR.OL", "Bonheur", 1), ("NEL.OL", "Nel", 1), ("SB1NO.OL", "SpareBank 1 Sør-Norge", 1),
    ("MING.OL", "SpareBank 1 SMN", 1), ("AFG.OL", "AF Gruppen", 1), ("VEI.OL", "Veidekke", 1), ("OLT.OL", "Olav Thon Eiendomsselskap", 1),
    ("HEX.OL", "Hexagon Composites", 1), ("EQNR.OL", "Equinor", 2), ("NHY.OL", "Norsk Hydro", 2), ("AKRBP.OL", "Aker BP", 2),
    ("MOWI.OL", "Mowi", 2), ("YAR.OL", "Yara International", 2), ("SALM.OL", "SalMar", 2), ("SUBC.OL", "Subsea 7", 2),
    ("VAR.OL", "Vår Energi", 2), ("FRO.OL", "Frontline", 2), ("BWLPG.OL", "BW LPG", 2), ("NAS.OL", "Norwegian Air Shuttle", 2),
    ("DOFG.OL", "DOF Group", 2), ("HAUTO.OL", "Höegh Autoliners", 2), ("TGS.OL", "TGS", 2), ("AKER.OL", "Aker", 2),
    ("AKSO.OL", "Aker Solutions", 2), ("LSG.OL", "Lerøy Seafood", 2), ("BAKKA.OL", "Bakkafrost", 2), ("MPCC.OL", "MPC Container Ships", 2),
    ("WAWI.OL", "Wallenius Wilhelmsen", 2), ("HAFNI.OL", "Hafnia", 2), ("OET.OL", "Okeanis Eco Tankers", 2), ("BORR.OL", "Borr Drilling", 2),
    ("BRG.OL", "Borregaard", 2), ("ELK.OL", "Elkem", 2),
]

INC = ["TotalRevenue", "CostOfRevenue", "GrossProfit", "OperatingIncome", "EBIT", "EBITDA", "NormalizedEBITDA", "ReconciledDepreciation", "InterestExpense",
       "NetInterestIncome", "PretaxIncome", "TaxProvision", "TaxRateForCalcs", "NetIncome", "NetIncomeCommonStockholders", "NormalizedIncome",
       "TotalUnusualItems", "DilutedEPS", "BasicEPS", "DilutedAverageShares", "BasicAverageShares", "SellingGeneralAndAdministration", "ResearchAndDevelopment"]
BAL = ["TotalAssets", "CurrentAssets", "CashAndCashEquivalents", "CashCashEquivalentsAndShortTermInvestments", "AccountsReceivable", "Receivables", "Inventory",
       "Goodwill", "GoodwillAndOtherIntangibleAssets", "NetPPE", "TotalLiabilitiesNetMinorityInterest", "CurrentLiabilities", "TotalDebt", "NetDebt",
       "LongTermDebt", "CurrentDebt", "CapitalLeaseObligations", "StockholdersEquity", "TotalEquityGrossMinorityInterest", "MinorityInterest",
       "InvestedCapital", "OrdinarySharesNumber", "ShareIssued", "TreasurySharesNumber", "AccountsPayable", "Payables", "RetainedEarnings", "PreferredStock", "PreferredStockEquity"]
CF = ["OperatingCashFlow", "CapitalExpenditure", "FreeCashFlow", "InvestingCashFlow", "FinancingCashFlow", "CashDividendsPaid", "CommonStockDividendPaid",
      "RepurchaseOfCapitalStock", "IssuanceOfCapitalStock", "ChangeInWorkingCapital", "DepreciationAndAmortization", "StockBasedCompensation",
      "NetBusinessPurchaseAndSale", "PurchaseOfBusiness", "NetIssuancePaymentsOfDebt", "NetCommonStockIssuance"]
FELT = 2  # øk når listene over får nye felt, så regnskapene hentes på nytt
INFO = ["longName", "shortName", "sector", "industry", "country", "website", "currency", "financialCurrency", "fullTimeEmployees", "marketCap", "enterpriseValue",
        "sharesOutstanding", "floatShares", "heldPercentInsiders", "heldPercentInstitutions", "beta", "fiftyTwoWeekHigh", "fiftyTwoWeekLow", "forwardEps",
        "trailingEps", "bookValue", "numberOfAnalystOpinions", "mostRecentQuarter", "lastFiscalYearEnd"]


def num(v):
    """Tall eller None (Yahoo gir ofte NaN og uendelig)."""
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else f


# ---------------------------------------------------------------- aksjelisten
def _screen() -> list[dict]:
    """Alle aksjer på Oslo Børs fra Yahoos aksjesøk (ett kall per 250)."""
    q = yf.EquityQuery("eq", ["exchange", "OSL"])
    out, off = [], 0
    while off < 1000:
        r = yf.screen(q, size=250, offset=off, sortField="intradaymarketcap", sortAsc=False) or {}
        rows = r.get("quotes") or []
        out += rows
        if len(rows) < 250:
            break
        off += 250
    return out


def cyclical(symbol: str, sector: str | None, industry: str | None) -> bool:
    return bool(CYCLICAL.search(f"{sector} {industry}")) or symbol.replace(".OL", "") in CYCLICAL_EXTRA


def universe(conn) -> list[str]:
    """Oppdaterer listen over aksjer. Nivå 1 er de 25 mest omsatte utenom sykliske bransjer. En aksje som først er på nivå 1, blir der."""
    with conn.cursor() as cur:
        cur.execute("SELECT count(*), max(updated_at) FROM spill_stocks")
        n, last = cur.fetchone()
        cur.execute("SELECT value->>'regel' FROM settings WHERE key = 'spill_nivaa'")
        r = cur.fetchone()
        new_rule = not r or r[0] != str(TIER_RULE)
    if not n or n < 20 or new_rule or last < datetime.now(timezone.utc) - timedelta(hours=20):
        rows = []
        try:
            for x in _screen():
                s, price, vol = x.get("symbol") or "", num(x.get("regularMarketPrice")), num(x.get("averageDailyVolume3Month"))
                mcap = num(x.get("marketCap"))
                if not re.match(r"^[A-Z0-9]+\.OL$", s) or not price or not vol or not mcap or x.get("quoteType", "EQUITY") != "EQUITY":
                    continue
                if price * vol >= MIN_TURNOVER and mcap >= MIN_MCAP:
                    rows.append((s, clean_name(x.get("longName") or x.get("shortName") or s), price * vol, mcap))
        except Exception as e:  # noqa: BLE001
            print(f"  ! aksjelisten fra Yahoo feilet: {type(e).__name__}: {str(e)[:120]}")
        if len(rows) >= 40:
            # Yahoo utelater av og til enkelte aksjer. De beholdes med tallene fra sist, og tas ut først når de har manglet i 14 dager
            seen = {r[0] for r in rows}
            with conn.cursor() as cur:
                cur.execute("SELECT symbol, name, turnover, mcap FROM spill_stocks WHERE turnover IS NOT NULL AND updated_at > now() - interval '14 days'")
                kept = [r for r in cur.fetchall() if r[0] not in seen]
            if kept:
                print("  Mangler i Yahoos liste i dag, beholdes: " + ", ".join(r[0][:-3] for r in kept))
            ranked = sorted(rows + kept, key=lambda r: -r[2])
            with conn.cursor() as cur:
                if new_rule:
                    cur.execute("UPDATE spill_stocks SET tier = 2")
                    cur.execute("INSERT INTO settings (key, value) VALUES ('spill_nivaa', %s) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
                                (json.dumps({"regel": str(TIER_RULE)}),))
                cur.execute("SELECT symbol, min(day) FROM spill_daily GROUP BY symbol")
                first = dict(cur.fetchall())
                old = date.today() - timedelta(days=365)
                cur.execute("SELECT symbol, sector, industry FROM spill_stocks")
                sec = {r[0]: (r[1], r[2]) for r in cur.fetchall()}
                known = any(v[0] for v in sec.values())  # helt første kjøring: bransjene er ikke hentet ennå
                ok = [r for r in ranked if first.get(r[0], old) <= old and not cyclical(r[0], *sec.get(r[0], (None, None))) and (sec.get(r[0], (None, None))[0] or not known)]
                top = [r[0] for r in ok if (r[3] or 0) >= TIER1_MCAP][:TIER1]
                top += [r[0] for r in ok if TIER1_MIN <= (r[3] or 0) < TIER1_MCAP][:TIER1 - len(top)]
                cur.execute("UPDATE spill_stocks SET active = updated_at > now() - interval '14 days', tier = CASE WHEN symbol = ANY(%s) THEN 1 ELSE tier END", (top,))
                for s, name, turn, mcap in rows:
                    cur.execute(
                        """INSERT INTO spill_stocks (symbol, name, tier, turnover, mcap, active, updated_at) VALUES (%s,%s,%s,%s,%s,true,now())
                           ON CONFLICT (symbol) DO UPDATE SET tier = least(spill_stocks.tier, EXCLUDED.tier), turnover = EXCLUDED.turnover,
                             mcap = EXCLUDED.mcap, active = true, updated_at = now()""",
                        (s, name, 1 if s in top else 2, turn, mcap))
            conn.commit()
            print(f"  Aksjeliste: {len(rows)} aksjer fra Yahoo. Nivå 1: " + ", ".join(s[:-3] for s in top))
            if new_rule:  # til kontroll: står det et selskap her som egentlig lever av råvarer eller skip, må det inn i CYCLICAL_EXTRA
                print("  Regnet som ikke sykliske: " + ", ".join(f"{r[0][:-3]} ({sec[r[0]][1]})" for r in ok if r[0] in sec))
        elif not n:
            with conn.cursor() as cur:
                cur.executemany("INSERT INTO spill_stocks (symbol, name, tier) VALUES (%s,%s,%s) ON CONFLICT (symbol) DO NOTHING", SEED)
            conn.commit()
            print(f"  Aksjeliste: bruker startlisten med {len(SEED)} aksjer")
    with conn.cursor() as cur:
        cur.execute("SELECT symbol FROM spill_stocks WHERE active ORDER BY tier, turnover DESC NULLS LAST")
        return [r[0] for r in cur.fetchall()]


def tracked(conn) -> list[str]:
    """Alle aksjer som har vært med, også de som er tatt ut. En aksje du alt eier i spillet, må fortsatt få kurs."""
    with conn.cursor() as cur:
        cur.execute("SELECT symbol FROM spill_stocks ORDER BY active DESC, tier, turnover DESC NULLS LAST")
        return [r[0] for r in cur.fetchall()]


def clean_name(n: str) -> str:
    n = re.sub(r"\s+(ASA|AS|Ltd\.?|Limited|PLC|plc|S\.A\.|SA|SE|N\.V\.|NV|A/S|P/F|AB \(publ\)|AB|Inc\.?)$", "", " ".join(str(n).split()))
    return n[:80]


# ---------------------------------------------------------------- kurser
def _batch(symbols: list[str]) -> list[dict]:
    from yfinance.data import YfData

    d, out = YfData(), []
    for i in range(0, len(symbols), 100):
        r = d.get_raw_json("https://query1.finance.yahoo.com/v7/finance/quote", params={"symbols": ",".join(symbols[i:i + 100]), "formatted": "false"})
        out += ((r or {}).get("quoteResponse") or {}).get("result") or []
    return out


def _slow_quotes(symbols: list[str]) -> list[dict]:
    """Reserve hvis det samlede kallet feiler: dagens 15-minutterskurser for nivå 1."""
    df = yf.download(symbols[:30] + [INDEX], period="1d", interval="15m", group_by="ticker", auto_adjust=False, progress=False, threads=False)
    out = []
    for s in symbols[:30] + [INDEX]:
        if s not in df.columns.get_level_values(0):
            continue
        d = df[s].dropna(subset=["Close"])
        if d.empty:
            continue
        ts = d.index[-1].to_pydatetime()
        ts = ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc)
        out.append({"symbol": s, "regularMarketPrice": d["Close"].iloc[-1], "regularMarketOpen": d["Open"].iloc[0], "regularMarketDayHigh": d["High"].max(),
                    "regularMarketDayLow": d["Low"].min(), "regularMarketVolume": d["Volume"].sum(), "regularMarketTime": ts.timestamp()})
    return out


def quotes(conn, symbols: list[str]) -> int:
    want = list(dict.fromkeys(symbols + [INDEX]))
    try:
        rows = _batch(want)
        if len(rows) < len(want) * 0.5:
            raise RuntimeError(f"bare {len(rows)} av {len(want)} aksjer svarte")
    except Exception as e:  # noqa: BLE001
        print(f"  ! samlet kurskall feilet ({type(e).__name__}: {str(e)[:100]}), bruker reserven")
        rows = _slow_quotes(symbols)
    n = 0
    with conn.cursor() as cur:
        for q in rows:
            s, price, ts = q.get("symbol"), num(q.get("regularMarketPrice")), num(q.get("regularMarketTime"))
            if s not in want or not price or not ts:
                continue
            t = datetime.fromtimestamp(ts, timezone.utc)
            day = t.astimezone(OSLO).date()
            hi, lo, op = num(q.get("regularMarketDayHigh")) or price, num(q.get("regularMarketDayLow")) or price, num(q.get("regularMarketOpen")) or price
            vol = int(num(q.get("regularMarketVolume")) or 0)
            cur.execute(
                """INSERT INTO spill_quotes (symbol, price, prev_close, open, high, low, volume, market_time, updated_at) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,now())
                   ON CONFLICT (symbol) DO UPDATE SET price=EXCLUDED.price, prev_close=coalesce(EXCLUDED.prev_close, spill_quotes.prev_close), open=EXCLUDED.open,
                     high=EXCLUDED.high, low=EXCLUDED.low, volume=EXCLUDED.volume, market_time=EXCLUDED.market_time, updated_at=now()""",
                (s, price, num(q.get("regularMarketPreviousClose")), op, hi, lo, vol, t))
            cur.execute("INSERT INTO spill_ticks (symbol, ts, price) VALUES (%s,%s,%s) ON CONFLICT DO NOTHING", (s, t, price))
            cur.execute(
                """INSERT INTO spill_daily (symbol, day, open, high, low, close, volume) VALUES (%s,%s,%s,%s,%s,%s,%s)
                   ON CONFLICT (symbol, day) DO UPDATE SET open=EXCLUDED.open, high=EXCLUDED.high, low=EXCLUDED.low, close=EXCLUDED.close, volume=EXCLUDED.volume""",
                (s, day, op, max(hi, price), min(lo, price), price, vol))
            n += 1
        cur.execute("DELETE FROM spill_ticks WHERE ts < now() - interval '40 days'")
    conn.commit()
    return n


def _store_days(conn, s: str, d: pd.DataFrame) -> tuple[int, bool]:
    """Lagrer dagskurser, utbytte og splitt. Returnerer (antall dager, om det kom en ny splitt)."""
    d = d.dropna(subset=["Close"])
    d = d[d["Close"] > 0]
    if d.empty:
        return 0, False
    days = [i.date() for i in d.index]
    col = lambda c: [num(x) for x in d[c]] if c in d.columns else [None] * len(d)  # noqa: E731
    vols = [int(v) if v is not None else None for v in col("Volume")]
    new_split = False
    with conn.cursor() as cur:
        cur.execute(
            """INSERT INTO spill_daily (symbol, day, open, high, low, close, volume)
               SELECT %s, * FROM unnest(%s::date[], %s::real[], %s::real[], %s::real[], %s::real[], %s::bigint[])
               ON CONFLICT (symbol, day) DO UPDATE SET open=EXCLUDED.open, high=EXCLUDED.high, low=EXCLUDED.low, close=EXCLUDED.close, volume=EXCLUDED.volume""",
            (s, days, col("Open"), col("High"), col("Low"), col("Close"), vols))
        for kind, name in (("utbytte", "Dividends"), ("splitt", "Stock Splits")):
            for dd, v in zip(days, col(name)):
                if v:
                    cur.execute(
                        """INSERT INTO spill_actions (symbol, day, kind, value) VALUES (%s,%s,%s,%s)
                           ON CONFLICT (symbol, day, kind) DO UPDATE SET value = EXCLUDED.value RETURNING (xmax = 0)""", (s, dd, kind, v))
                    if kind == "splitt" and cur.fetchone()[0]:
                        new_split = True
    return len(days), new_split


def history(conn, symbols: list[str], limit: int, budget_s: int) -> int:
    """Full historikk (inntil ti år) for aksjer som mangler den, eller som nettopp har hatt en splitt."""
    with conn.cursor() as cur:
        cur.execute("SELECT symbol FROM spill_daily GROUP BY symbol HAVING count(*) > 60 OR min(day) < current_date - 10")  # nye børsnoteringer har kort historikk
        have = {r[0] for r in cur.fetchall()}
    t0, n = time.time(), 0
    for s in [x for x in [INDEX] + symbols if x not in have][:limit]:
        if time.time() - t0 > budget_s:
            break
        try:
            n += refetch(conn, s)
        except Exception as e:  # noqa: BLE001
            conn.rollback()
            print(f"  ! historikk {s}: {type(e).__name__}: {str(e)[:100]}")
        time.sleep(0.25)
    if n:
        print(f"  Historikk: {n} nye aksjer")
    return n


def refetch(conn, s: str) -> int:
    h = yf.Ticker(s).history(period="max" if s == INDEX else "10y", interval="1d", auto_adjust=False, actions=True)
    if h is None or h.empty:
        return 0
    with conn.cursor() as cur:  # hele serien på nytt, så alle dager er justert for samme splitter
        cur.execute("DELETE FROM spill_daily WHERE symbol = %s", (s,))
        cur.execute("DELETE FROM spill_actions WHERE symbol = %s", (s,))
    _store_days(conn, s, h)
    conn.commit()
    return 1


def daily(conn, symbols: list[str]) -> int:
    """Siste ti dager på nytt én gang i døgnet: riktige sluttkurser, utbytte og splitt."""
    key = "spill_daglig"
    today = datetime.now(OSLO).date().isoformat()
    with conn.cursor() as cur:
        cur.execute("SELECT value->>'dag' FROM settings WHERE key = %s", (key,))
        r = cur.fetchone()
    if r and r[0] == today:
        return 0
    want, n = [INDEX] + symbols, 0
    for i in range(0, len(want), 40):
        part = want[i:i + 40]
        df = yf.download(part, period="10d", interval="1d", group_by="ticker", auto_adjust=False, actions=True, progress=False, threads=False)
        if df is None or df.empty:
            continue
        for s in part:
            if s not in df.columns.get_level_values(0):
                continue
            k, split = _store_days(conn, s, df[s])
            n += 1 if k else 0
            conn.commit()
            if split:
                print(f"  {s}: ny splitt, henter hele historikken på nytt")
                refetch(conn, s)
    with conn.cursor() as cur:
        cur.execute("INSERT INTO settings (key, value) VALUES (%s, %s) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
                    (key, json.dumps({"dag": today})))
    conn.commit()
    print(f"  Dagskurser og utbytte: {n} aksjer")
    return n


# ---------------------------------------------------------------- styringsrenten (rente på kontanter i spillet)
def rates(conn) -> int:
    with conn.cursor() as cur:
        cur.execute("SELECT max(day) FROM spill_rates")
        last = cur.fetchone()[0]
    if last and last >= date.today() - timedelta(days=1):
        return 0
    r = requests.get("https://data.norges-bank.no/api/data/IR/B.KPRA.SD.R",
                     params={"format": "sdmx-json", "startPeriod": (last or date.today() - timedelta(days=400)).isoformat(), "locale": "no"}, timeout=30)
    r.raise_for_status()
    rows = parse_rates(r.json())
    with conn.cursor() as cur:
        cur.executemany("INSERT INTO spill_rates (day, rate) VALUES (%s,%s) ON CONFLICT (day) DO UPDATE SET rate = EXCLUDED.rate", rows)
    conn.commit()
    if rows:
        print(f"  Styringsrenten: {max(rows)[1]} % ({max(rows)[0]})")
    return len(rows)


def parse_rates(js: dict) -> list[tuple[str, float]]:
    """Norges Banks SDMX-JSON: datoene ligger i strukturen, verdiene i serien."""
    data = js.get("data") or js
    st = data.get("structure") or (data.get("structures") or [{}])[0]
    dim = next(d for d in st["dimensions"]["observation"] if d["id"] == "TIME_PERIOD")
    series = next(iter(data["dataSets"][0]["series"].values()))
    rows = [(dim["values"][int(k)]["id"], num(v[0])) for k, v in series["observations"].items()]
    return sorted((d, v) for d, v in rows if v is not None)


# ---------------------------------------------------------------- børsmeldinger
def messages(conn, symbols: list[str], backfill_max: int, budget_s: int) -> int:
    from announcements import BASE, _get, kind_of
    from reports import SKIP

    iss = {s[:-3]: s for s in symbols}
    today = date.today()
    to = (today + timedelta(days=1)).isoformat()
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM spill_meldinger")
        have = {r[0] for r in cur.fetchall()}
        cur.execute("SELECT value FROM settings WHERE key = 'spill_meldinger_full'")
        r = cur.fetchone()
    full = set((r[0] or {}).get("symboler", [])) if r else set()

    def listing(**kw) -> list[dict]:
        return ((_get(f"{BASE}/list", {**kw, "toDate": to}).get("data") or {}).get("messages")) or []

    def store(rows: list[dict]) -> int:
        n = 0
        for m in rows:
            mid = int(m.get("messageId") or m.get("id") or 0)
            s = iss.get((m.get("issuerSign") or "").upper())
            if not s or not mid or mid in have:
                continue
            have.add(mid)
            title = (m.get("title") or "").strip()
            kind = kind_of(title, [c.get("category_no") or "" for c in m.get("category") or []])
            if kind == "Rapport" and SKIP.search(title):
                kind = "Kalender"
            if kind in ("Annet", "Kalender"):
                continue
            body, files = None, []
            if kind == "Rapport":  # bare rapportene trenger tekst og vedlegg, de andre lenkes til Newsweb
                try:
                    det = ((_get(f"{BASE}/message", {"messageId": mid}).get("data") or {}).get("message")) or {}
                    body = re.sub(r"[ \t]+", " ", re.sub(r"<[^>]+>", " ", det.get("body") or "")).strip()[:30000]
                    files = [{"navn": (a.get("name") or "vedlegg")[:120], "url": f"{BASE}/attachment?messageId={mid}&attachmentId={a.get('id')}"}
                             for a in (det.get("attachments") or [])[:5]]
                except requests.RequestException:
                    pass
                time.sleep(0.1)
            with conn.cursor() as cur:
                cur.execute("INSERT INTO spill_meldinger (id, symbol, title, kind, published, body, files) VALUES (%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (id) DO NOTHING",
                            (mid, s, title[:300], kind, m.get("publishedTime"), body, json.dumps(files)))
            n += 1
        conn.commit()
        return n

    n = store(listing(fromDate=(today - timedelta(days=3)).isoformat()))
    todo, t0 = [s for s in symbols if s not in full][:backfill_max], time.time()  # første gang: 500 dager per selskap, noen selskaper per kjøring
    for s in todo:
        if time.time() - t0 > budget_s:
            break
        try:
            n += store(listing(issuer=s[:-3], fromDate=(today - timedelta(days=500)).isoformat()))
            full.add(s)
        except requests.RequestException as e:
            print(f"  ! Newsweb {s}: {type(e).__name__}")
        time.sleep(0.15)
    with conn.cursor() as cur:
        cur.execute("INSERT INTO settings (key, value) VALUES ('spill_meldinger_full', %s) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
                    (json.dumps({"symboler": sorted(full)}),))
        cur.execute("DELETE FROM spill_meldinger WHERE published < now() - interval '800 days'")
    conn.commit()
    if n or todo:
        print(f"  Børsmeldinger: {n} nye. Hele historikken er hentet for {len(full & set(symbols))} av {len(symbols)} selskaper")
    return n


# ---------------------------------------------------------------- tidsmaskinen
def timemachine(conn) -> int:
    """Kursene rundt hver historiske situasjon. Teksten og regnskapstallene ligger i repoet, kursene bare i databasen."""
    if not SCENARIOS.exists():
        return 0
    spec = json.loads(SCENARIOS.read_text(encoding="utf-8"))
    with conn.cursor() as cur:
        cur.execute("SELECT id, version FROM spill_tmdata")
        have = dict(cur.fetchall())
    cache: dict[str, pd.DataFrame] = {}

    def hist(sym: str) -> pd.DataFrame:
        if sym not in cache:
            h = yf.Ticker(sym).history(period="max", interval="1d", auto_adjust=False, actions=True)
            h.index = pd.DatetimeIndex([pd.Timestamp(i.date()) for i in h.index])
            cache[sym] = h[h["Close"] > 0]
            time.sleep(0.3)
        return cache[sym]

    n = 0
    todo = [sc for sc in spec["situasjoner"] if have.get(sc["id"]) != sc["versjon"]]
    if todo:
        for sym, name in INDEXES:
            h = _try(lambda sym=sym: hist(sym))
            print(f"  Indeks {name}: " + ("ingen data" if h is None or h.empty else f"fra {h.index[0].date()} til {h.index[-1].date()}"))
    for sc in todo:
        if have.get(sc["id"]) == sc["versjon"]:
            continue
        try:
            data = scenario(sc, hist)
        except Exception as e:  # noqa: BLE001
            print(f"  ! tidsmaskin {sc['id']}: {type(e).__name__}: {str(e)[:140]}")
            continue
        with conn.cursor() as cur:
            cur.execute("""INSERT INTO spill_tmdata (id, version, data) VALUES (%s,%s,%s)
                           ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, data = EXCLUDED.data, updated_at = now()""",
                        (sc["id"], sc["versjon"], json.dumps(data)))
        conn.commit()
        n += 1
        r = data["resultat"]
        print(f"  Tidsmaskin {sc['id']}: {data['symbol']} kurs {data['kurs']} {data['valuta']}, valutakurs {data['fx']}, "
              f"12 mnd {r['aksje12']} % mot {data['indeksnavn']} {r['indeks12']} %, 36 mnd {r['aksje36']} % mot {r['indeks36']} %, 3 mnd {r['aksje3']} % mot {r['indeks3']} %")
    return n


def usd_nok(day: date, hist) -> float:
    """Dollarkursen fra Norges Bank. Yahoos gamle valutakurser har enkeltfeil (20.3.2020 står med 7,74 i stedet for rundt 11)."""
    try:
        r = requests.get("https://data.norges-bank.no/api/data/EXR/B.USD.NOK.SP", timeout=30,
                         params={"format": "sdmx-json", "startPeriod": (day - timedelta(days=7)).isoformat(), "endPeriod": day.isoformat(), "locale": "no"})
        r.raise_for_status()
        return round(parse_rates(r.json())[-1][1], 4)
    except Exception as e:  # noqa: BLE001
        print(f"  ! valutakurs fra Norges Bank feilet ({type(e).__name__}), bruker medianen fra Yahoo")
        h = hist("NOK=X")["Close"]
        return round(float(h[h.index <= pd.Timestamp(day)].iloc[-9:].median()), 4)


def scenario(sc: dict, hist) -> dict:
    d0 = pd.Timestamp(sc["dato"])
    last_err = "ingen symboler ga data"
    for cand in sc["symboler"]:
        h = hist(cand["s"])
        before = h[h.index <= d0]
        if before.empty or (d0 - before.index[-1]).days > 7 or h.index[-1] < d0 + pd.Timedelta(days=370):
            last_err = f"{cand['s']} mangler kurser rundt {sc['dato']}"
            continue
        # Kursen slik den faktisk var: Yahoo justerer bakover for senere splitter
        f = 1.0
        for i, v in h[h.index > d0]["Stock Splits"].items():
            if v:
                f *= float(v)
        close = float(before["Close"].iloc[-1]) * f
        lo, hi = cand.get("kurs") or (0, 1e9)
        if not lo <= close <= hi:
            last_err = f"{cand['s']}: kursen {close:.2f} er utenfor det rimelige ({lo}–{hi})"
            continue
        adj = h["Adj Close"] if "Adj Close" in h else h["Close"]

        def tot(series: pd.Series, months: int):
            end = d0 + pd.DateOffset(months=months)
            a, b = series[series.index <= d0], series[series.index <= end]
            if a.empty or series.index[-1] < end - pd.Timedelta(days=7) or (d0 - a.index[-1]).days > 7:
                return None
            return round((float(b.iloc[-1]) / float(a.iloc[-1]) - 1) * 100, 1)

        ix, ixname = pd.Series(dtype=float, index=pd.DatetimeIndex([])), "OSEBX"
        for sym, name in INDEXES:  # OSEBX hvis serien går langt nok tilbake, ellers en annen bred Oslo-indeks
            x = _try(lambda sym=sym: hist(sym))
            if x is not None and not x.empty and tot(x["Close"], 12) is not None:
                ix, ixname = x["Close"], name
                break
        fx = 1.0
        if sc.get("regnskapsvaluta", "NOK") != "NOK" or cand["cur"] != "NOK":
            fx = usd_nok(d0.date(), hist)
        # Yahoo justerer også for emisjoner. Er den ekte kursen kjent fra selskapets rapport, brukes den, og er den ukjent, vises en indeks der 100 er denne dagen
        if cand.get("faktisk"):
            close = float(cand["faktisk"])
        elif sc.get("indeksert"):
            close = 100.0
        k = close / float(before["Close"].iloc[-1])
        w = lambda s: s.resample("W-FRI").last().dropna()  # noqa: E731
        pre = w(h[(h.index > d0 - pd.DateOffset(years=3)) & (h.index <= d0)]["Close"] * k)
        base_adj = float(adj[adj.index <= d0].iloc[-1])
        post = w(adj[(adj.index >= d0) & (adj.index <= d0 + pd.DateOffset(years=3))] / base_adj * close)
        res = {"aksje3": tot(adj, 3), "aksje12": tot(adj, 12), "aksje36": tot(adj, 36), "indeks3": tot(ix, 3) if len(ix) else None,
               "indeks12": tot(ix, 12) if len(ix) else None, "indeks36": tot(ix, 36) if len(ix) else None}
        for key in ("indeks12", "indeks36"):  # indeksen er kjent fra en kilde når Yahoos serie er for kort
            if res[key] is None and sc.get(key) is not None:
                res[key] = sc[key]
        lo, hi = sc.get("sjekk12") or (-100, 1e6)
        if res["aksje12"] is not None and not lo <= res["aksje12"] <= hi:
            last_err = f"avkastningen på 12 måneder ({res['aksje12']} %) er utenfor det kjente området"
            continue
        if res["aksje12"] is None or res["indeks12"] is None:
            last_err = "mangler avkastning for aksjen eller indeksen etter 12 måneder"
            continue
        ib = ix[ix.index <= d0]
        ixp = w(ix[(ix.index >= d0) & (ix.index <= d0 + pd.DateOffset(years=3))] / float(ib.iloc[-1]) * close) if len(ib) else pd.Series(dtype=float)
        pts = lambda s: [[i.date().isoformat(), round(float(v), 4)] for i, v in s.items()]  # noqa: E731
        return {"symbol": cand["s"], "valuta": cand["cur"], "kurs": round(close, 2), "fx": fx, "for": pts(pre), "etter": pts(post), "indeks": pts(ixp),
                "indeksnavn": ixname, "resultat": res}
    raise ValueError(last_err)


# ---------------------------------------------------------------- regnskap og nøkkeltall
def _periods(df, keys: list[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    if df is None or getattr(df, "empty", True):
        return out
    for col in df.columns:
        vals = {k: num(df.loc[k, col]) for k in keys if k in df.index}
        vals = {k: v for k, v in vals.items() if v is not None}
        if vals:
            out[str(col)[:10]] = vals
    return out


def _try(f, default=None):
    try:
        return f()
    except Exception:  # noqa: BLE001
        return default


def fund_one(conn, s: str) -> dict:
    t = yf.Ticker(s)
    info = _try(lambda: t.info, {}) or {}
    data: dict = {"hentet": datetime.now(timezone.utc).isoformat(), "felt": FELT, "info": {k: (info.get(k) if isinstance(info.get(k), str) else num(info.get(k))) for k in INFO}}
    summ = info.get("longBusinessSummary")
    data["info"]["summary"] = " ".join(str(summ).split())[:1500] if summ else None
    stmts = {}
    for freq, f in (("A", "yearly"), ("Q", "quarterly")):
        merged: dict[str, dict] = {}
        for fn, keys in ((t.get_income_stmt, INC), (t.get_balance_sheet, BAL), (t.get_cash_flow, CF)):
            for end, vals in _periods(_try(lambda fn=fn, f=f: fn(freq=f)), keys).items():
                merged.setdefault(end, {}).update(vals)
        stmts[freq] = merged
    if not stmts["A"] and not stmts["Q"]:
        raise ValueError("Yahoo ga ikke noe regnskap")

    def table(df, cols):
        if df is None or getattr(df, "empty", True):
            return {}
        return {str(p): {**{c: num(df.loc[p, c]) for c in cols if c in df.columns}, **({"currency": str(df.loc[p, "currency"])} if "currency" in df.columns else {})} for p in df.index}

    data["eps"] = table(_try(lambda: t.earnings_estimate), ("avg", "low", "high", "yearAgoEps", "numberOfAnalysts", "growth"))
    data["omsetning"] = table(_try(lambda: t.revenue_estimate), ("avg", "low", "high", "yearAgoRevenue", "numberOfAnalysts", "growth"))
    ed = _try(lambda: t.get_earnings_dates(limit=16))
    data["rapportdatoer"] = [] if ed is None else [
        {"dato": i.date().isoformat(), "ventet": num(r.get("EPS Estimate")), "faktisk": num(r.get("Reported EPS")), "avvik": num(r.get("Surprise(%)"))} for i, r in ed.iterrows()]
    ins = _try(lambda: t.insider_transactions)
    data["innsidere"] = [] if ins is None or ins.empty else [
        {"dato": str(r.get("Start Date"))[:10], "navn": str(r.get("Insider") or "")[:60], "rolle": str(r.get("Position") or "")[:60],
         "tekst": str(r.get("Text") or r.get("Transaction") or "")[:120], "aksjer": num(r.get("Shares")), "verdi": num(r.get("Value"))} for _, r in ins.head(12).iterrows()]
    with conn.cursor() as cur:
        cur.execute("INSERT INTO spill_fund (symbol, data) VALUES (%s,%s) ON CONFLICT (symbol) DO UPDATE SET data = EXCLUDED.data, updated_at = now()", (s, json.dumps(data)))
        for freq, periods in stmts.items():
            for end, vals in periods.items():
                cur.execute("""INSERT INTO spill_hist (symbol, freq, period_end, data) VALUES (%s,%s,%s,%s)
                               ON CONFLICT (symbol, freq, period_end) DO UPDATE SET data = spill_hist.data || EXCLUDED.data, updated_at = now()""",
                            (s, freq, end, json.dumps(vals)))
        nm = info.get("longName") or info.get("shortName")
        cur.execute("UPDATE spill_stocks SET sector = coalesce(%s, sector), industry = coalesce(%s, industry), name = coalesce(%s, name) WHERE symbol = %s",
                    (info.get("sector"), info.get("industry"), clean_name(nm) if nm else None, s))
    conn.commit()
    return {"A": len(stmts["A"]), "Q": len(stmts["Q"]), "valuta": data["info"].get("financialCurrency"), "rapportdatoer": len(data["rapportdatoer"])}


def fund(conn, backfill: bool = False) -> int:
    """Regnskap for noen selskaper per kjøring: nivå 1 hver tredje dag (og dagen etter en rapport), resten hver fjortende dag."""
    universe(conn)
    with conn.cursor() as cur:
        cur.execute(
            """SELECT s.symbol FROM spill_stocks s LEFT JOIN spill_fund f USING (symbol)
               WHERE s.active AND (f.updated_at IS NULL OR f.updated_at < now() - (CASE WHEN s.tier = 1 THEN interval '3 days' ELSE interval '14 days' END)
                 OR coalesce((f.data->>'felt')::int, 1) < %s
                 OR EXISTS (SELECT 1 FROM spill_meldinger m WHERE m.symbol = s.symbol AND m.kind = 'Rapport' AND m.published > f.updated_at
                            AND m.published < now() - interval '12 hours'))
               ORDER BY (f.updated_at IS NULL) DESC, s.tier, f.updated_at NULLS FIRST, s.turnover DESC NULLS LAST""", (FELT,))
        todo = [r[0] for r in cur.fetchall()]
        cur.execute("SELECT value FROM settings WHERE key = 'spill_fund_feil'")
        r = cur.fetchone()
    # Selskaper Yahoo ikke har regnskap for, prøves på nytt etter fem dager, så de ikke sperrer køen
    failed = {k: v for k, v in ((r[0] or {}) if r else {}).items() if v > (date.today() - timedelta(days=5)).isoformat()}
    todo = [s for s in todo if s not in failed]
    t0, budget, n, bad = time.time(), 540 if backfill else 200, 0, 0
    for s in todo:
        if time.time() - t0 > budget or bad >= 6:
            break
        try:
            r = fund_one(conn, s)
            n += 1
            bad = 0
            print(f"  {s}: {r['A']} år, {r['Q']} kvartaler, regnskap i {r['valuta']}, {r['rapportdatoer']} rapportdatoer")
        except Exception as e:  # noqa: BLE001
            conn.rollback()
            bad += 1
            print(f"  ! {s}: {type(e).__name__}: {str(e)[:120]}")
            if isinstance(e, ValueError):  # svarte, men uten regnskap
                failed[s] = date.today().isoformat()
                bad = 0
        time.sleep(0.4)
    with conn.cursor() as cur:
        cur.execute("INSERT INTO settings (key, value) VALUES ('spill_fund_feil', %s) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
                    (json.dumps(failed),))
    conn.commit()
    print(f"  Regnskap: {n} oppdatert, {max(0, len(todo) - n)} igjen i køen")
    if n and backfill:  # bare når koden er endret, og bare nivå 1, så den offentlige loggen ikke fylles med kursdata
        try:
            check(conn)
        except Exception as e:  # noqa: BLE001
            conn.rollback()
            print(f"  ! datakontroll: {type(e).__name__}: {str(e)[:120]}")
        try:
            coverage(conn)
        except Exception as e:  # noqa: BLE001
            conn.rollback()
            print(f"  ! feltdekning: {type(e).__name__}: {str(e)[:120]}")
    return n


def coverage(conn) -> None:
    """Hvor mange selskaper som har feltene sjekklistene i spillet bruker. Bare antall, ingen kurser."""
    keys = ["GrossProfit", "SellingGeneralAndAdministration", "ResearchAndDevelopment", "CurrentAssets", "CurrentLiabilities", "NetPPE", "AccountsPayable", "RetainedEarnings",
            "StockBasedCompensation", "NetBusinessPurchaseAndSale", "NetIssuancePaymentsOfDebt", "CapitalExpenditure", "OperatingCashFlow", "InterestExpense"]
    with conn.cursor() as cur:
        cur.execute("""SELECT count(*) FILTER (WHERE coalesce((f.data->>'felt')::int, 1) >= %s), count(*) FROM spill_fund f JOIN spill_stocks s USING (symbol) WHERE s.active""", (FELT,))
        ny, alle = cur.fetchone()
        cur.execute("""SELECT h.data FROM spill_stocks s JOIN LATERAL (SELECT data FROM spill_hist x WHERE x.symbol = s.symbol AND x.freq = 'A' ORDER BY period_end DESC LIMIT 1) h ON true
                       WHERE s.active AND coalesce(s.sector, '') <> 'Financial Services'""")
        rows = [r[0] for r in cur.fetchall()]
    print(f"  Feltdekning: {ny} av {alle} selskaper er hentet med nye felt. Av {len(rows)} uten finans har " + ", ".join(f"{k} {sum(1 for d in rows if d.get(k) is not None)}" for k in keys))


def check(conn, tier: int = 1) -> None:
    """Datakontroll i loggen: siste årsregnskap mot kursen, så feil valuta eller feil antall aksjer oppdages. Bare offentlige markedstall."""
    with conn.cursor() as cur:
        cur.execute("SELECT symbol, price FROM quotes WHERE symbol IN ('NOK=X', 'EURNOK=X')")
        fx = {"NOK": 1.0, **{{"NOK=X": "USD", "EURNOK=X": "EUR"}[k]: float(v) for k, v in cur.fetchall() if v}}
        cur.execute(
            """SELECT s.symbol, q.price, f.data->'info'->>'financialCurrency', (f.data->'info'->>'sharesOutstanding')::float, h.period_end, h.data,
                 (SELECT sum(value) FROM spill_actions a WHERE a.symbol = s.symbol AND a.kind = 'utbytte' AND a.day > current_date - 365),
                 (SELECT count(*) FROM spill_hist x WHERE x.symbol = s.symbol AND x.freq = 'Q')
               FROM spill_stocks s JOIN spill_quotes q USING (symbol) JOIN spill_fund f USING (symbol)
               JOIN LATERAL (SELECT period_end, data FROM spill_hist x WHERE x.symbol = s.symbol AND x.freq = 'A' ORDER BY period_end DESC LIMIT 1) h ON true
               WHERE s.active AND s.tier <= %s ORDER BY s.turnover DESC NULLS LAST""", (tier,))
        rows = cur.fetchall()
    f1 = lambda v, d=1: "–" if v is None else f"{v:.{d}f}"  # noqa: E731
    print("  Datakontroll (siste årsregnskap): kurs, verdi mrd. kr, P/E, P/B, EBIT-margin %, utbytte % siste år, kvartaler")
    for s, price, cur_, sh, end, d, div, nq in rows:
        r, eq, ni, rev = fx.get(cur_ or "NOK"), d.get("StockholdersEquity"), d.get("NetIncomeCommonStockholders") or d.get("NetIncome"), d.get("TotalRevenue")
        mc = price * sh / r if sh and r else None
        e = d.get("OperatingIncome") if d.get("OperatingIncome") is not None else d.get("EBIT")
        print(f"    {s[:-3]:<6} {price:>8.2f} {f1(price * sh / 1e9 if sh else None):>7} {f1(mc / ni if mc and ni and ni > 0 else None):>6} {f1(mc / eq if mc and eq else None, 2):>6} "
              f"{f1(e / rev * 100 if e is not None and rev else None):>6} {f1((div or 0) / price * 100):>5} {nq:>3}  {cur_} {end}")


# ---------------------------------------------------------------- jobben som kjøres hvert 15. minutt
def run(conn, backfill: bool = False) -> int:
    symbols = universe(conn)
    every = tracked(conn)
    n = quotes(conn, every)
    print(f"  Kurser: {n} aksjer")
    steps = [
        ("historikk", lambda: history(conn, symbols, 200 if backfill else 12, 420 if backfill else 60)),
        ("dagskurser", lambda: daily(conn, every)),
        ("styringsrente", lambda: rates(conn)),
        ("børsmeldinger", lambda: messages(conn, symbols, 200 if backfill else 3, 360 if backfill else 45)),
        ("tidsmaskin", lambda: timemachine(conn)),
    ]
    for name, f in steps:  # én feil skal ikke stoppe de andre
        try:
            f()
        except Exception as e:  # noqa: BLE001
            conn.rollback()
            print(f"  ! {name}: {type(e).__name__}: {str(e)[:160]}")
    return n
