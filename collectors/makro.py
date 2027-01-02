"""Renter, land, kalender og odds til panelene YCRV, BTMM, ECST, ECO og WIRP.

Hvert datasett ligger som ett JSON-dokument i term_data. Feiler en kilde, beholdes forrige versjon, og panelet viser hvor gammel den er.
"""
from __future__ import annotations

import csv
import html
import io
import json
import re
import zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

H = {"User-Agent": "Mozilla/5.0 (Terminal FC; privat terminal)"}
OSLO, NY, LONDON = ZoneInfo("Europe/Oslo"), ZoneInfo("America/New_York"), ZoneInfo("Europe/London")
MND = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]


def hent(url: str, headers: dict | None = None, timeout: int = 40, **kw) -> requests.Response:
    r = requests.get(url, headers=H if headers is None else headers, timeout=timeout, **kw)
    r.raise_for_status()
    return r


def tall(v) -> float | None:
    try:
        return float(str(v).replace(",", "."))
    except (TypeError, ValueError):
        return None


def naermest(serie: dict[str, dict], maal: date) -> str | None:
    """Siste dag til og med målet, men ikke eldre enn 14 dager før."""
    d = [k for k in serie if k <= maal.isoformat()]
    return max(d) if d and max(d) >= (maal - timedelta(days=14)).isoformat() else None


def _kurve(navn: str, kilde: str, url: str, serie: dict[str, dict[str, float]], lop: dict[str, float]) -> dict:
    """serie: dag -> løpetid -> rente. Gir kurven nå, for en måned siden og for et år siden, og 10-åringen siste år."""
    if not serie:
        raise ValueError("ingen renter")
    siste = max(serie)
    d = date.fromisoformat(siste)
    ut = {"navn": navn, "kilde": kilde, "url": url, "lop": lop, "kurver": []}
    for merke, dag in (("nå", siste), ("1 måned siden", naermest(serie, d - timedelta(days=30))), ("1 år siden", naermest(serie, d - timedelta(days=365)))):
        if dag:
            ut["kurver"].append({"merke": merke, "dag": dag, "v": {k: serie[dag][k] for k in lop if k in serie[dag]}})
    ut["ti"] = [[k, serie[k]["10Y"]] for k in sorted(serie) if "10Y" in serie[k]][-270:]
    return ut


def kurve_norge() -> dict:
    r = hent("https://data.norges-bank.no/api/data/GOVT_GENERIC_RATES/B.?format=csv&lastNObservations=290&locale=no")
    r.encoding = "utf-8"
    serie: dict[str, dict[str, float]] = {}
    for x in csv.DictReader(io.StringIO(r.text.lstrip("\ufeff")), delimiter=";"):
        v = tall(x.get("OBS_VALUE"))
        if x.get("FREQ") == "B" and v is not None:
            serie.setdefault(x["TIME_PERIOD"], {})["1Y" if x["TENOR"] == "12M" else x["TENOR"]] = v
    return _kurve("Norge", "Norges Bank, generiske statsrenter", "https://www.norges-bank.no/tema/statistikk/statsrenter/generiske-statsrenter/", serie,
                  {"3M": 0.25, "6M": 0.5, "1Y": 1, "3Y": 3, "5Y": 5, "7Y": 7, "10Y": 10})


def kurve_usa(i_dag: date) -> dict:
    navn = {"3 Mo": "3M", "6 Mo": "6M", "1 Yr": "1Y", "2 Yr": "2Y", "3 Yr": "3Y", "5 Yr": "5Y", "7 Yr": "7Y", "10 Yr": "10Y", "20 Yr": "20Y", "30 Yr": "30Y"}
    serie: dict[str, dict[str, float]] = {}
    for aar in (i_dag.year - 1, i_dag.year):
        try:
            t = hent(f"https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/{aar}/all?type=daily_treasury_yield_curve&field_tdr_date_value={aar}&page&_format=csv").text
        except requests.HTTPError:
            continue  # de første dagene i et nytt år finnes ikke fila ennå
        for x in csv.DictReader(io.StringIO(t)):
            m = re.match(r"(\d{2})/(\d{2})/(\d{4})", x.get("Date") or "")
            if m:
                serie[f"{m[3]}-{m[1]}-{m[2]}"] = {k: v for a, k in navn.items() if (v := tall(x.get(a))) is not None}
    # Året før det igjen trengs bare når fjoråret ikke rekker et år tilbake
    siste = date.fromisoformat(max(serie)) if serie else i_dag
    if serie and not naermest(serie, siste - timedelta(days=365)):
        aar = (siste - timedelta(days=365)).year
        t = hent(f"https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/{aar}/all?type=daily_treasury_yield_curve&field_tdr_date_value={aar}&page&_format=csv").text
        for x in csv.DictReader(io.StringIO(t)):
            m = re.match(r"(\d{2})/(\d{2})/(\d{4})", x.get("Date") or "")
            if m:
                serie.setdefault(f"{m[3]}-{m[1]}-{m[2]}", {k: v for a, k in navn.items() if (v := tall(x.get(a))) is not None})
    return _kurve("USA", "US Treasury, daglige renter (par yield curve)", "https://home.treasury.gov/policy-issues/financing-the-government/interest-rate-statistics", serie,
                  {"3M": 0.25, "6M": 0.5, "1Y": 1, "2Y": 2, "3Y": 3, "5Y": 5, "7Y": 7, "10Y": 10, "20Y": 20, "30Y": 30})


def kurve_euro() -> dict:
    lop = {"3M": 0.25, "6M": 0.5, "1Y": 1, "2Y": 2, "3Y": 3, "5Y": 5, "7Y": 7, "10Y": 10, "20Y": 20, "30Y": 30}
    t = hent(f"https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.{'+'.join('SR_' + k for k in lop)}?lastNObservations=270&format=csvdata&detail=dataonly", timeout=90).text
    serie: dict[str, dict[str, float]] = {}
    for x in csv.DictReader(io.StringIO(t)):
        v = tall(x.get("OBS_VALUE"))
        if v is not None:
            serie.setdefault(x["TIME_PERIOD"], {})[x["DATA_TYPE_FM"].replace("SR_", "")] = round(v, 3)
    return _kurve("Euroområdet", "ESB, statsobligasjoner med høyeste kredittvurdering (AAA)", "https://www.ecb.europa.eu/stats/financial_markets_and_interest_rates/euro_area_yield_curves/html/index.en.html", serie, lop)


def kurver() -> tuple[dict, str]:
    ut, feil = {}, []
    for k, f in (("NO", kurve_norge), ("US", lambda: kurve_usa(date.today())), ("EU", kurve_euro)):
        try:
            ut[k] = f()
        except Exception as e:  # noqa: BLE001
            feil.append(f"{k}: {type(e).__name__}: {str(e)[:80]}")
    if not ut:
        raise RuntimeError("; ".join(feil))
    return ut, "; ".join(feil)


def styringsrenter() -> tuple[dict, str]:
    """Alle sentralbankene i BIS-settet, med siste endring. Norge hentes ferskere fra Norges Bank."""
    z = zipfile.ZipFile(io.BytesIO(hent("https://data.bis.org/static/bulk/WS_CBPOL_csv_flat.zip", timeout=90).content))
    serier: dict[str, list[tuple[str, float]]] = {}
    fra = (date.today() - timedelta(days=5 * 365)).isoformat()
    with z.open(z.namelist()[0]) as f:
        for x in csv.DictReader(io.TextIOWrapper(f, "utf-8")):
            if not (x.get("FREQ:Frequency") or "").startswith("D"):
                continue
            dag, v = x.get("TIME_PERIOD:Time period or range") or "", tall(x.get("OBS_VALUE:Observation Value"))
            if dag >= fra and v is not None and v == v:
                serier.setdefault((x.get("REF_AREA:Reference area") or "").split(":")[0], []).append((dag, v))
    feil = ""
    try:
        r = hent("https://data.norges-bank.no/api/data/IR/B.KPRA.SD.R?format=csv&startPeriod=" + fra + "&locale=no")
        r.encoding = "utf-8"
        no = [(x["TIME_PERIOD"], v) for x in csv.DictReader(io.StringIO(r.text.lstrip("\ufeff")), delimiter=";") if (v := tall(x.get("OBS_VALUE"))) is not None]
        if no:
            serier["NO"] = no
    except Exception as e:  # noqa: BLE001
        feil = f"Norges Bank: {type(e).__name__}"
    ut, grense = [], (date.today() - timedelta(days=200)).isoformat()
    for land, s in serier.items():
        s.sort()
        if not land or s[-1][0] < grense:  # avsluttede serier (land som har gått over til euro)
            continue
        naa, endret, for_ = s[-1][1], None, None
        for dag, v in reversed(s):
            if abs(v - naa) > 1e-9:
                for_ = v
                break
            endret = dag
        aar = [v for dag, v in s if dag <= (date.fromisoformat(s[-1][0]) - timedelta(days=365)).isoformat()]
        ut.append({"land": land, "rente": naa, "dag": s[-1][0], "endret": endret if for_ is not None else None, "for": for_, "aar": aar[-1] if aar else None})
    if len(ut) < 20:
        raise RuntimeError(f"bare {len(ut)} land")
    hist = {k: [[d, v] for i, (d, v) in enumerate(serier[k]) if i == 0 or i == len(serier[k]) - 1 or v != serier[k][i - 1][1]] for k in ("NO", "US", "XM", "GB", "SE") if k in serier}
    return {"land": ut, "hist": hist}, feil


IMF = {"vekst": "NGDP_RPCH", "inflasjon": "PCPIPCH", "ledighet": "LUR", "gjeld": "GGXWDG_NGDP", "driftsbalanse": "BCA_NGDPD", "bnp": "NGDPD", "bnpcap": "NGDPDPC"}


def land() -> tuple[dict, str]:
    """IMF World Economic Outlook for alle land: tre år bakover og fem år fram (anslag)."""
    aar = [date.today().year + k for k in range(-4, 5)]
    ut: dict[str, dict] = {}
    iso2 = {}
    for side in (1, 2):
        j = hent(f"https://api.worldbank.org/v2/country?format=json&per_page=200&page={side}", timeout=60).json()
        for x in j[1] or []:
            if (x.get("region") or {}).get("id") != "NA":  # hopper over grupper som «Arab World»
                iso2[x["id"]] = x["iso2Code"]
    for navn, kode in IMF.items():
        v = hent(f"https://www.imf.org/external/datamapper/api/v1/{kode}", headers={"Accept": "application/json"}, timeout=60).json()["values"][kode]
        for iso, d in v.items():
            if iso in iso2 or iso == "TWN":
                r = {str(a): round(d[str(a)], 2 if navn not in ("bnp", "bnpcap") else 1) for a in aar if d.get(str(a)) is not None}
                if r:
                    ut.setdefault(iso, {"iso2": iso2.get(iso, "TW")})[navn] = r
    if len(ut) < 120:
        raise RuntimeError(f"bare {len(ut)} land")
    return {"aar": aar, "land": ut}, ""


def _ssb(tabell: str, sporring: list[dict]) -> list[tuple[str, float]]:
    r = requests.post(f"https://data.ssb.no/api/v0/no/table/{tabell}", json={"query": sporring, "response": {"format": "json-stat2"}}, headers=H, timeout=40)
    r.raise_for_status()
    j = r.json()
    tid = sorted(j["dimension"]["Tid"]["category"]["index"].items(), key=lambda x: x[1])
    return [(k, v) for (k, _), v in zip(tid, j["value"]) if v is not None]


def siste_tall() -> tuple[dict, str]:
    """Ferske månedstall for Norge og USA. Landtallene fra IMF er årstall."""
    ut, feil = [], []
    f = lambda kode, *v: {"code": kode, "selection": {"filter": "item", "values": list(v)}}  # noqa: E731
    topp = {"code": "Tid", "selection": {"filter": "top", "values": ["14"]}}

    def legg(land_, navn, enhet, kilde, url, fn):
        try:
            s = fn()
            if s:
                ut.append({"land": land_, "navn": navn, "enhet": enhet, "kilde": kilde, "url": url, "serie": [[a.replace("M", "-"), round(b, 2)] for a, b in s[-13:]]})
        except Exception as e:  # noqa: BLE001
            feil.append(f"{navn} {land_}: {type(e).__name__}: {str(e)[:60]}")

    legg("NO", "Prisvekst siste 12 måneder (KPI)", "%", "SSB tabell 14700", "https://www.ssb.no/priser-og-prisindekser/konsumpriser/statistikk/konsumprisindeksen",
         lambda: _ssb("14700", [f("VareTjenesteGrp", "00"), f("ContentsCode", "Tolvmanedersendring"), topp]))
    legg("NO", "Arbeidsledighet (AKU, sesongjustert)", "%", "SSB tabell 13760", "https://www.ssb.no/arbeid-og-lonn/sysselsetting/statistikk/arbeidskraftundersokelsen",
         lambda: _ssb("13760", [f("Kjonn", "0"), f("Alder", "15-74"), f("Justering", "S"), f("ContentsCode", "ArbledProsArbstyrk"), topp]))
    try:
        a = date.today().year
        j = requests.post("https://api.bls.gov/publicAPI/v1/timeseries/data/", json={"seriesid": ["CUSR0000SA0", "CUSR0000SA0L1E", "LNS14000000", "CES0000000001"], "startyear": str(a - 3), "endyear": str(a)}, headers=H, timeout=40).json()
        if j.get("status") != "REQUEST_SUCCEEDED":
            raise RuntimeError(str(j.get("message"))[:80])
        raa = {s["seriesID"]: {f"{d['year']}-{d['period'][1:]}": tall(d["value"]) for d in s["data"] if re.match(r"M(0\d|1[0-2])$", d["period"])} for s in j["Results"]["series"]}

        def aarlig(s: dict) -> list:
            return [(k, (v / s[f"{int(k[:4]) - 1}{k[4:]}"] - 1) * 100) for k, v in sorted(s.items()) if v and s.get(f"{int(k[:4]) - 1}{k[4:]}")]

        def mnd(s: dict) -> list:
            k = sorted(x for x in s if s[x] is not None)
            return [(b, s[b] - s[a_]) for a_, b in zip(k, k[1:]) if (int(b[:4]) * 12 + int(b[5:])) - (int(a_[:4]) * 12 + int(a_[5:])) == 1]

        url = "https://www.bls.gov/"
        legg("US", "Prisvekst siste 12 måneder (CPI)", "%", "BLS", url + "cpi/", lambda: aarlig(raa["CUSR0000SA0"]))
        legg("US", "Kjerneprisvekst, uten mat og energi", "%", "BLS", url + "cpi/", lambda: aarlig(raa["CUSR0000SA0L1E"]))
        legg("US", "Arbeidsledighet", "%", "BLS", url + "cps/", lambda: [(k, v) for k, v in sorted(raa["LNS14000000"].items()) if v is not None])
        legg("US", "Nye jobber per måned", "tusen", "BLS", url + "ces/", lambda: mnd(raa["CES0000000001"]))
    except Exception as e:  # noqa: BLE001
        feil.append(f"BLS: {type(e).__name__}: {str(e)[:60]}")
    if not ut:
        raise RuntimeError("; ".join(feil))
    return {"serier": ut}, "; ".join(feil)


# ---------------------------------------------------------------- kalender
# Rentemøtene i Norges Bank i 2027. Kontrollert mot kalenderen på norges-bank.no 2. januar 2027. True = med Pengepolitisk rapport
NB_MOTER = [("2027-01-21", False), ("2027-03-18", True), ("2027-05-05", False), ("2027-06-17", True), ("2027-08-19", False), ("2027-09-23", True), ("2027-11-04", False), ("2027-12-16", True)]
SSB_VIKTIG = {"kpi": "Prisvekst i Norge (KPI)", "akumnd": "Arbeidsledighet i Norge (AKU)", "aku": "Arbeidsledighet i Norge (AKU)", "knr": "BNP for Norge", "bpi": "Boligpriser i Norge", "muh": "Utenrikshandel, Norge",
              "ppi": "Produsentpriser i Norge", "detomsmnd": "Varehandel i Norge", "doi": "Varehandel i Norge", "kvinv": "Oljeinvesteringer, Norge", "lonnkvart": "Lønn i Norge", "pii": "Industriproduksjon, Norge"}
BLS_VIKTIG = {"Employment Situation": "Jobbtall i USA", "Consumer Price Index": "Prisvekst i USA (CPI)", "Producer Price Index": "Produsentpriser i USA (PPI)", "Job Openings and Labor Turnover Survey": "Ledige stillinger i USA (JOLTS)"}


def _tid(dag: str, kl: str, sone: ZoneInfo) -> str:
    t, m = (int(x) for x in kl.split(":"))
    return datetime(*(int(x) for x in dag.split("-")), t, m, tzinfo=sone).astimezone(timezone.utc).isoformat()


def _rens(h: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h)))


def kalender() -> tuple[dict, str]:
    ut: list[dict] = []
    status: list[str] = []
    bra = 0

    def legg(tid, land_, hva, kilde, url, viktig=False):
        ut.append({"tid": tid, "land": land_, "hva": hva, "kilde": kilde, "url": url, "viktig": viktig})

    def prov(navn, fn):
        nonlocal bra
        try:
            n = fn()
            status.append(f"{navn} {n}")
            bra += n > 0
        except Exception as e:  # noqa: BLE001
            status.append(f"{navn} feilet ({type(e).__name__}: {str(e)[:50]})")

    def nb():
        for d, rapport in NB_MOTER:
            legg(_tid(d, "10:00", OSLO), "NO", "Rentebeslutning i Norges Bank" + (" med Pengepolitisk rapport" if rapport else ""), "Norges Bank", "https://www.norges-bank.no/aktuelt/kalender/", True)
        return len(NB_MOTER)

    def ssb():
        h = hent("https://www.ssb.no/kommende-publiseringer").text
        n = 0
        for navn, kort, d, m, a, periode in re.findall(r'"name":"([^"]+)","shortName":"([^"]+)","type":"statistikk","mainSubject":"[^"]*","variant":\{"id":\d+,"day":(\d+),"monthNumber":(\d+),"year":(\d+),"frequency":"[^"]*","period":"([^"]*)"', h):
            if kort in SSB_VIKTIG:
                legg(_tid(f"{a}-{int(m) + 1:02d}-{int(d):02d}", "08:00", OSLO), "NO", f"{SSB_VIKTIG[kort]}, {periode[:1].lower()}{periode[1:]}", "SSB", "https://www.ssb.no/kommende-publiseringer", kort in ("kpi", "knr"))
                n += 1
        return n

    def fomc():
        h = hent("https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm").text
        n = 0
        for blokk in re.split(r"(?=\d{4} FOMC Meetings)", _rens(h))[1:]:
            a = blokk[:4]
            for m, d, st in re.findall(r"(" + "|".join(x.capitalize() for x in MND) + r")(?:/\w+)? (\d{1,2}(?:-\d{1,2})?)(\*?)(?= |$)", blokk.split("* The March")[0].split("Note:")[0][:900]):
                dag = f"{a}-{MND.index(m.lower()) + 1:02d}-{int(d.split('-')[-1]):02d}"
                legg(_tid(dag, "14:00", NY), "US", "Rentebeslutning i USA (Fed)" + (" med prognoser" if st else ""), "Federal Reserve", "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm", True)
                n += 1
        return n

    def esb():
        t = _rens(hent("https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html").text)
        d = re.findall(r"(\d{2})/(\d{2})/(\d{4}) Governing Council of the ECB: monetary policy meeting[^0-9]{0,60}?Day 2", t)
        for dd, m, a in d:
            legg(_tid(f"{a}-{m}-{dd}", "14:15", OSLO), "EU", "Rentebeslutning i euroområdet (ESB)", "ESB", "https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html", True)
        return len(d)

    def boe():
        t = _rens(hent("https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates").text)
        deler, n = re.split(r"(20\d\d) (?:confirmed|provisional) dates", t, flags=re.I), 0
        for a, blokk in zip(deler[1::2], deler[2::2]):
            for d, m in re.findall(r"(?:Mon|Tues|Wednes|Thurs|Fri)day (\d{1,2}) (" + "|".join(x.capitalize() for x in MND) + ")", blokk):
                legg(_tid(f"{a}-{MND.index(m.lower()) + 1:02d}-{int(d):02d}", "12:00", LONDON), "GB", "Rentebeslutning i Storbritannia", "Bank of England", "https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates")
                n += 1
        return n

    def bls():
        rader = json.loads(Path(__file__).with_name("bls_2027.json").read_text(encoding="utf-8"))["rader"]
        for d, kl, navn in rader:
            legg(_tid(d, kl, NY), "US", BLS_VIKTIG[navn], "BLS", "https://www.bls.gov/schedule/", navn in ("Employment Situation", "Consumer Price Index"))
        return len(rader)

    def bea():
        t = re.sub(r"\r?\n[ \t]", "", hent("https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics").text)
        n = 0
        for ev in t.split("BEGIN:VEVENT")[1:]:
            s, d = re.search(r"^SUMMARY[^:]*:(.*)$", ev, re.M), re.search(r"^DTSTART[^:]*:(\d{4})(\d{2})(\d{2})", ev, re.M)
            if not s or not d:
                continue
            navn = s[1].replace("\\,", ",").strip()
            hva = "BNP for USA" if navn.startswith("GDP") and "State" not in navn and "County" not in navn else "Forbruk og prisvekst i USA (PCE)" if navn.startswith("Personal Income and Outlays") else None
            if hva:
                legg(_tid(f"{d[1]}-{d[2]}-{d[3]}", "08:30", NY), "US", hva, "BEA", "https://www.bea.gov/news/schedule", True)
                n += 1
        return n

    for navn, fn in (("Norges Bank", nb), ("SSB", ssb), ("Fed", fomc), ("ESB", esb), ("Bank of England", boe), ("BLS", bls), ("BEA", bea)):
        prov(navn, fn)
    print("  Kalender: " + ", ".join(status))
    fra, til = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat(), (datetime.now(timezone.utc) + timedelta(days=370)).isoformat()
    sett, rader = set(), []
    for x in sorted(ut, key=lambda r: r["tid"]):
        k = (x["tid"], x["hva"])
        if fra <= x["tid"] <= til and k not in sett:
            sett.add(k)
            rader.append(x)
    if bra < 3 or not rader:
        raise RuntimeError("; ".join(status))
    return {"rader": rader, "status": status}, "; ".join(s for s in status if "feilet" in s)


def odds() -> tuple[dict, str]:
    """Hva markedet på Kalshi priser inn for rentemøtene i USA. Bare tallene, ingen lenke til å satse."""
    m = hent("https://api.elections.kalshi.com/trade-api/v2/markets?status=open&series_ticker=KXFEDDECISION&limit=200").json()["markets"]
    valg = {"H26": "opp mer enn 0,25", "H25": "opp 0,25", "H0": "uendret", "C25": "ned 0,25", "C26": "ned mer enn 0,25"}
    moter: dict[str, dict] = {}
    for x in m:
        k = re.match(r"KXFEDDECISION-(\d{2})([A-Z]{3})-(\w+)$", x["ticker"])
        if not k or k[3] not in valg:
            continue
        b, a, s = tall(x.get("yes_bid_dollars")), tall(x.get("yes_ask_dollars")), tall(x.get("last_price_dollars"))
        p = (b + a) / 2 if b is not None and a is not None and 0 < a <= 1 and a - b < 0.2 else s
        if p is None:
            continue
        mnd = [y[:3].upper() for y in MND].index(k[2]) + 1
        moter.setdefault(f"20{k[1]}-{mnd:02d}", {})[valg[k[3]]] = p
    rader = []
    for mnd, v in sorted(moter.items()):
        sum_ = sum(v.values())
        if len(v) >= 3 and 0.7 < sum_ < 1.4:
            rader.append({"mote": mnd, "v": {k: round(100 * v.get(k, 0) / sum_, 1) for k in valg.values()}})
    if not rader:
        raise RuntimeError("ingen møter")
    return {"rader": rader}, ""


# nøkkel: (funksjon, timer mellom hver henting)
SETT = {"kurver": (kurver, 5), "styring": (styringsrenter, 20), "land": (land, 24 * 6), "siste": (siste_tall, 11), "kalender": (kalender, 11), "odds": (odds, 0.9)}


def run(conn, backfill: bool = False) -> int:
    with conn.cursor() as cur:
        cur.execute("SELECT nokkel, extract(epoch FROM now() - hentet) / 3600 FROM term_data")
        alder = {r[0]: float(r[1]) for r in cur.fetchall()}
    n, feil = 0, []
    for k, (fn, timer) in SETT.items():
        if not backfill and alder.get(k, 1e9) < timer:
            continue
        try:
            data, merk = fn()
            with conn.cursor() as cur:
                cur.execute("INSERT INTO term_data (nokkel, data, merknad, hentet) VALUES (%s,%s,%s,now()) ON CONFLICT (nokkel) DO UPDATE SET data=EXCLUDED.data, merknad=EXCLUDED.merknad, hentet=now()",
                            (k, json.dumps(data, ensure_ascii=False), merk or None))
            conn.commit()
            n += 1
            print(f"  {k}: ok" + (f" ({merk})" if merk else ""))
        except Exception as e:  # noqa: BLE001
            conn.rollback()
            feil.append(f"{k}: {type(e).__name__}: {str(e)[:100]}")
            print(f"  ! {feil[-1]}")
    if feil and not n:
        raise RuntimeError("; ".join(feil))
    return n
