"""Nøkkeltall og analytikernes forventninger (konsensus) fra Yahoo Finance.

For aksjene i watchlist og portefølje hentes også analytikernes kursmål og anbefalinger (Big J ba om det
desember 2026), innsidehandel og selskapsprofil. Kursmål vises som andres meninger med kilde; terminalen
lager aldri egne kursmål.
"""
import json
import math
from datetime import datetime, timezone

import yfinance as yf

import follow
from universe import COMPANIES

SYMBOLS = [c["symbol"] for c in COMPANIES]


def _clean(v):
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return str(v)
    return None if math.isnan(f) or math.isinf(f) else f


def _table(df, cols=("avg", "low", "high", "numberOfAnalysts", "yearAgoEps", "yearAgoRevenue", "growth")):
    out = {}
    if df is None or getattr(df, "empty", True):
        return out
    for period in df.index:
        row = df.loc[period]
        out[str(period)] = {c: _clean(row[c]) for c in cols if c in row.index}
        if "currency" in row.index:
            out[str(period)]["currency"] = str(row["currency"])
    return out


def _quarters(t) -> list:
    try:
        q = t.quarterly_income_stmt
    except Exception:  # noqa: BLE001
        return []
    if q is None or q.empty:
        return []
    rows = []
    for col in q.columns[:8]:
        g = lambda name: _clean(q.loc[name, col]) if name in q.index else None  # noqa: E731
        rows.append({"end": str(col)[:10], "revenue": g("Total Revenue"), "ebit": g("EBIT"), "net": g("Net Income"), "eps": g("Diluted EPS")})
    return rows


def _next_report(t):
    try:
        ed = t.get_earnings_dates(limit=8)
    except Exception:  # noqa: BLE001
        return None
    if ed is None or ed.empty:
        return None
    now = datetime.now(timezone.utc)
    fut = [(idx, row) for idx, row in ed.iterrows() if idx.to_pydatetime() > now]
    if not fut:
        return None
    idx, row = sorted(fut, key=lambda x: x[0])[0]
    return {"date": idx.date().isoformat(), "eps_estimate": _clean(row.get("EPS Estimate"))}


def _extra(t, i: dict) -> dict:
    """Kursmål, anbefalinger, innsidehandel og profil. Hvert felt feiler stille, siden Yahoo ofte mangler noe."""
    out = {"profile": {k: (i.get(k) if isinstance(i.get(k), str) else _clean(i.get(k))) for k in
                       ["longName", "shortName", "sector", "industry", "country", "website", "exchange", "fullExchangeName",
                        "fiftyTwoWeekHigh", "fiftyTwoWeekLow", "beta", "payoutRatio", "profitMargins", "returnOnEquity",
                        "debtToEquity", "revenueGrowth", "earningsGrowth", "totalCash", "totalDebt", "freeCashflow"]}}
    summ = i.get("longBusinessSummary")
    out["profile"]["summary"] = " ".join(str(summ).split())[:900] if summ else None
    try:
        pt = t.analyst_price_targets or {}
        out["targets"] = {k: _clean(pt.get(k)) for k in ("current", "low", "high", "mean", "median")}
        out["targets"]["analysts"] = _clean(i.get("numberOfAnalystOpinions"))
        out["targets"]["fetched"] = datetime.now(timezone.utc).date().isoformat()
    except Exception:  # noqa: BLE001
        out["targets"] = None
    try:
        rs = t.recommendations_summary
        if rs is not None and not rs.empty:
            r0 = rs.iloc[0]
            out["recommendations"] = {k: int(r0[k]) for k in ("strongBuy", "buy", "hold", "sell", "strongSell") if k in r0.index and r0[k] == r0[k]}
    except Exception:  # noqa: BLE001
        pass
    try:
        it = t.insider_transactions
        if it is not None and not it.empty:
            rows = []
            for _, r in it.head(12).iterrows():
                d = r.get("Start Date")
                rows.append({"date": str(d)[:10] if d is not None else None, "insider": str(r.get("Insider") or "")[:60],
                             "position": str(r.get("Position") or "")[:60], "text": str(r.get("Text") or r.get("Transaction") or "")[:140],
                             "shares": _clean(r.get("Shares")), "value": _clean(r.get("Value"))})
            out["insiders"] = rows
    except Exception:  # noqa: BLE001
        pass
    return out


def fetch_one(conn, s: str, deep: bool = False) -> dict:
    t = yf.Ticker(s)
    data = {"fetched": datetime.now(timezone.utc).isoformat()}
    try:
        i = t.info or {}
    except Exception:  # noqa: BLE001
        i = {}
    data["info"] = {k: _clean(i.get(k)) if k not in ("currency", "financialCurrency") else i.get(k)
                    for k in ["marketCap", "enterpriseValue", "fullTimeEmployees", "currency", "financialCurrency",
                              "trailingPE", "forwardPE", "dividendYield", "sharesOutstanding", "priceToBook"]}
    for name, attr, cols in [
        ("eps", "earnings_estimate", ("avg", "low", "high", "numberOfAnalysts", "yearAgoEps", "growth")),
        ("revenue", "revenue_estimate", ("avg", "low", "high", "numberOfAnalysts", "yearAgoRevenue", "growth")),
    ]:
        try:
            data[name] = _table(getattr(t, attr), cols)
        except Exception:  # noqa: BLE001
            data[name] = {}
    try:
        tr = t.eps_trend
        data["eps_trend"] = _table(tr, ("current", "7daysAgo", "30daysAgo", "60daysAgo", "90daysAgo"))
    except Exception:  # noqa: BLE001
        data["eps_trend"] = {}
    data["quarters"] = _quarters(t)
    try:
        dv = t.dividends
        data["dividends"] = [{"date": str(k)[:10], "value": _clean(v)} for k, v in dv.tail(12).items()]
    except Exception:  # noqa: BLE001
        data["dividends"] = []
    try:
        cal = t.calendar or {}
        exd = cal.get("Ex-Dividend Date")
        data["ex_dividend"] = str(exd)[:10] if exd else None
    except Exception:  # noqa: BLE001
        data["ex_dividend"] = None
    data["next_report"] = _next_report(t)
    if deep:
        data.update(_extra(t, i))
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO fundamentals (symbol, data, updated_at) VALUES (%s, %s, now()) ON CONFLICT (symbol) DO UPDATE SET data=EXCLUDED.data, updated_at=now()",
            (s, json.dumps(data)),
        )
        if deep:
            pr = data.get("profile") or {}
            cur.execute(
                """UPDATE followed SET name = COALESCE(%s, name), sector = COALESCE(%s, sector), industry = COALESCE(%s, industry),
                   exchange = COALESCE(%s, exchange), currency = COALESCE(%s, currency) WHERE symbol = %s""",
                (pr.get("longName") or pr.get("shortName"), pr.get("sector"), pr.get("industry"),
                 pr.get("fullExchangeName") or pr.get("exchange"), (data.get("info") or {}).get("currency"), s),
            )
    conn.commit()
    e = data.get("eps", {}).get("0y", {})
    print(f"  {s}: EPS i år {e.get('avg')} ({e.get('numberOfAnalysts')} analytikere), neste rapport {data['next_report']}")
    return data


def run(conn) -> int:
    fol = [f["symbol"] for f in follow.followed(conn)]
    n = 0
    for s in dict.fromkeys(SYMBOLS + fol):
        try:
            fetch_one(conn, s, deep=s in fol)
            n += 1
        except Exception as e:  # noqa: BLE001
            conn.rollback()
            print(f"  ! {s}: {e}")
    return n