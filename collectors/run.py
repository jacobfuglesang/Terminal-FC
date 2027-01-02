"""Starter innsamlerne.

Bruk: python run.py <jobb>[,<jobb>...] [--backfill]
Jobber: prices, term, makro, innside, announcements, news, world, shorts, fundamentals, freight, portwatch, ais, reports, alerts, brief, knowledge
Grupper: market (kurser, børsmeldinger, nyheter, AIS, varsler), daily (short, nøkkeltall, frakt, sund, AIS, varsler),
         morning (som daily + analytikerrapport), all (alt)
"""
import logging
import os
import sys
import traceback

import ais
import alerts
import announcements
import brief
import db
import freight
import fundamentals
import news
import world
import portwatch
import bunkers
import brokers
import ports
import prices
import weather
import reports
import shorts
import knowledge
import storage
import export
import company_ai
import portfolio_ai
import follow
import spill
import marked
import makro
import innside

# Loggen er offentlig. yfinance skriver tickeren til aksjer den ikke finner, og det kan være dine
logging.getLogger("yfinance").setLevel(logging.CRITICAL)

JOBS = {
    "prices": ("Yahoo Finance (kurser og fraktfutures)", lambda c, bf: prices.run(c, backfill=bf)),
    "announcements": ("Oslo Børs Newsweb (børsmeldinger)", lambda c, bf: announcements.run(c, days=200 if bf else 10, max_bodies=300 if bf else 60)),
    "news": ("Nyheter (RSS)", lambda c, bf: news.run(c, quick=QUICK)),
    "world": ("Verdens- og finansnyheter", world.run),
    "shorts": ("Finanstilsynet (short)", lambda c, bf: shorts.run(c)),
    "fundamentals": ("Yahoo Finance (konsensus, utbytte og nøkkeltall)", lambda c, bf: fundamentals.run(c)),
    "freight": ("Fraktrater (Drewry, SCFI, BDI, EIA)", lambda c, bf: freight.run(c, backfill=bf)),
    "portwatch": ("IMF PortWatch (sund)", lambda c, bf: portwatch.run(c, backfill=bf)),
    "ais": ("aisstream.io (skip i nøkkelområder)", lambda c, bf: ais.run(c, seconds=150)),
    "alerts": ("Varsler", lambda c, bf: alerts.run(c)),
    "reports": ("KI-rapportleser (kvartalsrapporter)",
                lambda c, bf: reports.run(c, max_reports=2, budget_s=200) if QUICK else reports.run(c)),
    "brokers": ("KI-meglerrapporter (ukentlige)", lambda c, bf: brokers.run(c, bf, max_reports=2 if QUICK else 3, quick=QUICK)),
    "bunkers": ("Bunkerpriser (BunkerEx via Hellenic Shipping News)", lambda c, bf: bunkers.run(c, bf)),
    "weather": ("Vær (GDACS stormer, Panamakanalen)", lambda c, bf: weather.run(c, bf)),
    "ports": ("IMF PortWatch (havner)", lambda c, bf: ports.run(c, bf)),
    "brief": ("KI-analytiker (morgenrapport)", lambda c, bf: brief.run(c)),
    # Aksjeterminalen: KI-sider for watchlist og portefølje (eide aksjer får mest kvote)
    "companies": ("KI-selskapssider (watchlist og portefølje)", lambda c, bf: company_ai.run(c, quick=QUICK)),
    "portfolio": ("KI-porteføljeoppsummering", lambda c, bf: portfolio_ai.run(c, quick=QUICK)),
    # Aksjespillet (/spill): kurser hvert 15. minutt, regnskap for noen selskaper per døgnkjøring
    "spill": ("Aksjespillet (kurser, historikk og børsmeldinger)", lambda c, bf: spill.run(c, bf)),
    "spillfund": ("Aksjespillet (regnskap og nøkkeltall)", lambda c, bf: spill.fund(c, bf)),
    # Panelene i terminalen (kommandolinjen)
    "term": ("Verdensindekser, valuta og råvarer (Yahoo Finance)", lambda c, bf: marked.run(c, bf, quick=QUICK)),
    "makro": ("Renter, land, kalender og odds", lambda c, bf: makro.run(c, bf)),
    "innside": ("Innsidehandel (lest fra Newsweb)", lambda c, bf: innside.run(c, bf, quick=QUICK)),
    # Egen arbeidsflyt (kunnskap.yml): lokal KI leser i KNOWLEDGE_MINUTES minutter
    "storage": ("Lagring (databasestørrelse)", lambda c, bf: storage.run(c)),
    "export": ("Eksport av datagrunnlag til Claude", lambda c, bf: export.run(c, os.environ.get("KB_DATA_DIR", "../kb-data"))),
    "knowledge": ("Kunnskapsbank (lokal KI)", lambda c, bf: knowledge.run(c, minutes=float(os.environ.get("KNOWLEDGE_MINUTES", "30")))),
}
GROUPS = {
    "market": ["prices", "term", "spill", "announcements", "innside", "makro", "companies", "portfolio", "news", "world", "ais", "weather", "alerts", "reports", "brokers"],
    "daily": ["prices", "term", "spill", "innside", "makro", "shorts", "fundamentals", "companies", "portfolio", "freight", "portwatch", "ports", "bunkers", "weather", "ais", "alerts", "spillfund", "storage"],
    # Morgenrapporten skrives før rapportleseren, så den alltid får den beste KI-modellen
    "morning": ["prices", "term", "spill", "announcements", "innside", "makro", "shorts", "fundamentals", "companies", "portfolio", "news", "world", "freight", "portwatch", "ports", "bunkers", "weather", "ais",
                "alerts", "brief", "reports", "brokers", "spillfund", "storage"],
    "all": ["prices", "term", "spill", "spillfund", "announcements", "innside", "makro", "shorts", "fundamentals", "companies", "portfolio", "news", "world", "freight", "portwatch", "ports", "bunkers", "weather", "ais",
            "alerts", "brief", "reports", "brokers", "storage"],
}
# Jobber som bare trengs når sektorpakken Shipping er slått på
SHIPPING_JOBS = {"news", "freight", "portwatch", "ports", "bunkers", "ais", "weather", "reports", "brokers"}
QUICK = False  # markedskjøringer hvert 15. minutt: korte KI-jobber, så kjøringen blir ferdig før neste starter

# I markedskjøringene (hvert 15. minutt) trengs ikke alt hver gang. Minutter mellom hver gang jobben kjøres der.
# Morgen- og dagskjøringene kjører alt som før.
THROTTLE_MIN = {"makro": 50, "world": 55, "ais": 55, "weather": 55, "brokers": 175}

SOFT = (ais.MissingKey, brief.MissingKey, reports.MissingKey, brokers.MissingKey, knowledge.ai.MissingKey, weather.SourceDown)


def recently_run(label: str, minutes: int) -> float | None:
    """Minutter siden jobben sist ble forsøkt, hvis det er mindre enn grensen."""
    try:
        with db.connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT extract(epoch FROM now() - last_run) / 60 FROM source_status WHERE source = %s", (label,))
            row = cur.fetchone()
    except Exception:  # noqa: BLE001
        return None
    if row and row[0] is not None and row[0] < minutes:
        return float(row[0])
    return None


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    backfill = "--backfill" in sys.argv
    names: list = []
    for part in (args[0] if args else "all").split(","):
        names += GROUPS.get(part.strip(), [part.strip()])
    names = list(dict.fromkeys(n for n in names if n in JOBS))
    global QUICK
    QUICK = (args[0] if args else "") == "market"
    failed = 0
    with db.connect() as conn:
        db.ensure_schema(conn)
        packs = follow.packs(conn)
    if not packs.get("shipping", False):
        # Shipping-pakken er slått av under Innstillinger: hopp over shippingdata og shipping-KI, så kvoten går til aksjene dine
        skip = SHIPPING_JOBS & set(names)
        names = [n for n in names if n not in SHIPPING_JOBS]
        if skip:
            print(f"Shipping-pakken er av: hopper over {', '.join(sorted(skip))}")
    # Ny tilkobling per jobb: Neon lukker tilkoblinger som står ubrukt lenge (f.eks. mens KI leser en rapport)
    for name in names:
        label, fn = JOBS[name]
        print(f"== {label} ==")
        if QUICK and name in THROTTLE_MIN:
            ago = recently_run(label, THROTTLE_MIN[name])
            if ago is not None:
                print(f"  Hoppet over: kjørt for {ago:.0f} min siden (kjøres hvert {THROTTLE_MIN[name]}. min i markedstiden)")
                continue
        with db.connect() as conn:
            try:
                n = fn(conn, backfill)
                ok, msg, rows = True, f"{n} rader oppdatert", n
                print(f"  OK: {n} rader")
            except SOFT as e:
                ok, msg, rows = False, str(e), 0
                print(f"  Hoppet over: {e}")
            except Exception as e:  # noqa: BLE001
                failed += 1
                traceback.print_exc()
                ok, msg, rows = False, f"{type(e).__name__}: {e}", 0
        with db.connect() as conn:  # status skrives på en frisk tilkobling, i tilfelle den gamle ble brutt
            db.set_status(conn, label, ok, rows, msg)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
