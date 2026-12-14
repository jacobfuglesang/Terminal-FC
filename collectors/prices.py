"""Henter kurser for rederiene, fraktfondene og råvarer fra Yahoo Finance (15 min forsinket).

Ett samlet kall per kjøring for å holde oss langt unna Yahoos grenser.
"""
from datetime import timezone

import pandas as pd
import yfinance as yf

import follow
from universe import COMPANIES, MARKET, REFERENCE

SYMBOLS = {**{c["symbol"]: c["name"] for c in COMPANIES}, **{k: v[0] for k, v in MARKET.items()}, **{k: v[0] for k, v in REFERENCE.items()}}
CURRENCY = {**{c["symbol"]: "NOK" for c in COMPANIES}, **{k: v[1] for k, v in MARKET.items()}, **{k: v[2] for k, v in REFERENCE.items()}}
INTRADAY = [c["symbol"] for c in COMPANIES] + ["BWET", "BDRY", "BZ=F", "NOK=X"]


def fetch(period: str = "5d", symbols: list[str] | None = None) -> pd.DataFrame:
    df = yf.download(
        symbols or list(SYMBOLS),
        period=period,
        interval="1d",
        group_by="ticker",
        auto_adjust=False,
        progress=False,
        threads=False,
    )
    if df is None or df.empty:
        raise RuntimeError("Yahoo returnerte ingen data (mulig sperre eller nettverksfeil)")
    return df


def fetch_intraday(symbols: list[str] | None = None) -> pd.DataFrame:
    return yf.download(symbols or INTRADAY, period="5d", interval="15m", group_by="ticker",
                       auto_adjust=False, progress=False, threads=False)


def store_intraday(conn, extra: list[str] | None = None) -> int:
    """Lagrer 15-minutters kurser for siste 5 handelsdager. Feiler stille, siden dette er et tillegg."""
    syms = list(dict.fromkeys(INTRADAY + (extra or [])))
    try:
        df = fetch_intraday(syms)
    except Exception as e:  # noqa: BLE001
        print(f"  ! intradag feilet: {e}")
        return 0
    if df is None or df.empty:
        return 0
    n = 0
    with conn.cursor() as cur:
        batch = []
        for sym in syms:
            if sym not in df.columns.get_level_values(0):
                continue
            d = df[sym].dropna(subset=["Close"])
            for idx, r in d.iterrows():
                ts = idx.to_pydatetime()
                if ts.tzinfo is None:
                    ts = ts.replace(tzinfo=timezone.utc)
                batch.append((sym, ts, float(r["Close"])))
        # executemany sender alt i én pipeline i stedet for én rundtur per rad
        cur.executemany(
            """INSERT INTO price_intraday (symbol, ts, price) VALUES (%s,%s,%s)
               ON CONFLICT (symbol, ts) DO UPDATE SET price=EXCLUDED.price""",
            batch,
        )
        n = len(batch)
        cur.execute("DELETE FROM price_intraday WHERE ts < now() - interval '12 days'")
    conn.commit()
    print(f"  Intradag: {n} punkter")
    return n


def run(conn, backfill: bool = False) -> int:
    # Watchlist og portefølje kommer fra databasen. Nye aksjer får to års historikk første gang.
    fol = follow.followed(conn)
    syms = dict(SYMBOLS)
    cur_of = dict(CURRENCY)
    for f in fol:
        syms.setdefault(f["symbol"], f["name"])
        cur_of.setdefault(f["symbol"], f["currency"] or follow.guess_currency(f["symbol"]))
    with conn.cursor() as cur:
        want = list(dict.fromkeys([f["symbol"] for f in fol] + list(REFERENCE)))
        cur.execute("SELECT symbol FROM price_daily WHERE symbol = ANY(%s) GROUP BY symbol HAVING count(*) > 30", (want,))
        have = {r[0] for r in cur.fetchall()}
    new = [s_ for s_ in want if s_ not in have]
    df = fetch("2y" if backfill else "5d", list(syms))
    if new and not backfill:
        try:
            hist = fetch("2y", new) if len(new) > 1 else fetch("2y", new + ["OSEBX.OL"])
            store_daily(conn, hist, new)
            print(f"  Ny historikk for {', '.join(new)}")
        except Exception as e:  # noqa: BLE001
            print(f"  ! historikk for nye aksjer feilet: {e}")
    rows = 0
    with conn.cursor() as cur:
        for sym, name in syms.items():
            if sym not in df.columns.get_level_values(0):
                print(f"  ! {sym}: ingen data")
                continue
            d = df[sym].dropna(subset=["Close"])
            if d.empty:
                print(f"  ! {sym}: tom serie")
                continue
            cur.executemany(
                """INSERT INTO price_daily (symbol, day, close, volume) VALUES (%s,%s,%s,%s)
                   ON CONFLICT (symbol, day) DO UPDATE SET close=EXCLUDED.close, volume=EXCLUDED.volume""",
                [(sym, idx.date(), float(r["Close"]), int(r["Volume"]) if pd.notna(r.get("Volume")) else None)
                 for idx, r in d.iterrows()],
            )
            last = d.iloc[-1]
            prev = float(d.iloc[-2]["Close"]) if len(d) > 1 else None
            price = float(last["Close"])
            chg = (price / prev - 1) * 100 if prev else None
            ts = d.index[-1].to_pydatetime()
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
            vol = last.get("Volume")
            cur.execute(
                """INSERT INTO quotes (symbol, name, price, prev_close, change_pct, volume, currency, market_time, updated_at)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s, now())
                   ON CONFLICT (symbol) DO UPDATE SET name=EXCLUDED.name, price=EXCLUDED.price,
                     prev_close=EXCLUDED.prev_close, change_pct=EXCLUDED.change_pct, volume=EXCLUDED.volume,
                     currency=EXCLUDED.currency, market_time=EXCLUDED.market_time, updated_at=now()""",
                (sym, name, price, prev, chg, int(vol) if pd.notna(vol) else None,
                 cur_of.get(sym, "NOK"), ts),
            )
            rows += 1
            print(f"  {name[:28]:<28} {price:>10.2f}  {chg if chg is not None else 0:+.2f} %")
    conn.commit()
    store_intraday(conn, [f["symbol"] for f in fol][:40])
    return rows


def store_daily(conn, df: pd.DataFrame, symbols: list[str]) -> None:
    with conn.cursor() as cur:
        for sym in symbols:
            if sym not in df.columns.get_level_values(0):
                continue
            d = df[sym].dropna(subset=["Close"])
            cur.executemany(
                """INSERT INTO price_daily (symbol, day, close, volume) VALUES (%s,%s,%s,%s)
                   ON CONFLICT (symbol, day) DO UPDATE SET close=EXCLUDED.close, volume=EXCLUDED.volume""",
                [(sym, idx.date(), float(r["Close"]), int(r["Volume"]) if pd.notna(r.get("Volume")) else None) for idx, r in d.iterrows()],
            )
    conn.commit()
