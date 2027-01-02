"""Leser meldinger om innsidehandel fra Newsweb og henter ut hvem, kjøp eller salg, antall og kurs.

Regler, ikke KI: tallene tas bare med når de står i samme setning som handlingen, og det som er uklart, blir stående tomt med lenke til
meldingen. Heller et tomt felt enn et feil tall.
"""
from __future__ import annotations

import html
import re
import time
from datetime import datetime, timedelta, timezone

import requests

STOPP = re.compile(r"\b(?:For (?:further|more|additional|ytterligere|mer) (?:information|details|informasjon)|Further information|Contacts?\s*(?:persons?|details|information)?\s*:|Kontakt(?:person(?:er)?|er)?\s*:|This (?:is )?information is|This (?:stock exchange )?(?:announcement|notification|disclosure|release|publication|notice) (?:is|was|has)|"
                   r"Denne opplysningen|Opplysningene er|Denne (?:informasjonen|meldingen)|The information (?:is|was) |Informasjonen er|ENDS\b|-{2,} ?END|Disclosure regulation|About [A-ZÆØÅ]|Om [A-ZÆØÅ][\w&-]+(?: [A-ZÆØÅ]\w+)?:? [A-ZÆØÅ])")
TALL = r"\d{1,3}(?:[ .,'\u00a0]\d{3})+(?![\d])|\d+"
PAPIR = (r"(?:(?:new|ordinary|existing|additional|own|common|offer|consideration|depository|depositary|treasury|class|a|b|nye|egne|ordinære|eksisterende|[A-ZÆØÅ][\w&.-]*(?:[ -][A-ZÆØÅ][\w&.-]*){0,3}|[a-zæøå]+(?:-|s )?)[ -]){0,4}?-?"
         r"(?P<papir>shares|share|aksjer|aksje|equity certificates|egenkapitalbevis|egenkapitalbeviser|ECs|RSUs|restricted stock units|restricted share units|PSUs|performance share units|share options|stock options|synthetic options|options|aksjeopsjoner|opsjoner|warrants|tegningsretter|subscription rights|bonds|obligasjoner|[a-zæøå-]*aksjer)\b")
# (type, mønster). Rekkefølgen betyr noe: det mest bestemte først
VERB = [
    ("tildeling", r"(?:been|was|were|be|is|are) (?:granted|awarded|allocated|allotted|assigned|offered)|(?:has|have) (?:today )?(?:received|been granted)|(?:granted|awarded|allocated|allotted) to|received|tildelt|mottatt|får tildelt|fått tildelt"),
    ("tegning", r"subscribed(?: for)?|subscribes for|tegnet|tegner"),
    ("kjøp", r"purchased?|bought|buys|acquired|acquires|has purchased|kjøpt|kjøper|kjøpte|(?<=har i dag )kjøp|(?<=har )kjøp|(?<=i dag )kjøp|ervervet|erverver|kjøp av|purchase of|acquisition of"),
    ("salg", r"sold|sells|disposed of|divested|solgt|selger|solgte|avhendet|salg av|sale of|disposal of"),
    ("innløsning", r"exercised?|exercises|innløst|utøvd|utøvet|exercise of"),
    ("overføring", r"transferred|transfers|overført|overfører|lent|redelivered|utlånt|transfer of"),
]
VALUTA = r"(?:NOK|USD|EUR|SEK|DKK|GBP|kr\.?|\$|€)"
BELOP = r"\d{1,3}(?:[ ,\u00a0]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?"
PRIS = re.compile(
    rf"(?:(?:average |weighted average |gjennomsnittlig |snitt)?(?:share |subscription |purchase |sale |exercise |strike |aksje|tegnings|snitt|gjennomsnitts)?(?:price|kurs|pris)(?:en)?(?: per share| pr\.? aksje| per aksje)?(?: of| på| at| er| was| equal to)?(?: approximately| ca\.?)? ?(?P<v1>{VALUTA}) ?(?P<p1>{BELOP}))"
    rf"|(?:(?:at|for|til|of|à|a) (?:an average of |a price of |gjennomsnittlig )?(?P<v2>{VALUTA}) ?(?P<p2>{BELOP})(?: ?kroner)?,? ?(?:per|pr\.?|each|a|in average per) ?(?:share|aksje|stk|new share|offer share)?)"
    rf"|(?:(?:kurs|pris|price|til)(?: på| of)? (?P<p3>{BELOP}) ?(?P<v3>kroner|NOK|kr)\b)"
    rf"|(?:(?:til|for) (?:en )?(?:gjennomsnitts|gjennomsnittlig )?(?:kurs|pris)(?: på| av)? (?P<p5>\d+[.,]\d{{1,4}})(?= |$))"
    rf"|(?:(?P<v4>{VALUTA}) ?(?P<p4>{BELOP}) (?:per|pr\.?) (?:share|aksje|egenkapitalbevis|equity certificate|new share))", re.I)
ROLLER = [
    (r"chief executive officer|\bCEO\b|daglig leder|administrerende direktør|adm\.? ?dir\.?|konsernsjef|managing director|president and ceo", "Daglig leder"),
    (r"chief financial officer|\bCFO\b|finansdirektør|økonomidirektør|finance director", "Finansdirektør"),
    (r"(?<!vice )(?<!deputy )\bchair(?:man|woman|person)?\b(?: of the (?:supervisory )?board)?|styre(?:ts )?leder|styreformann", "Styreleder"),
    (r"board member|member of the (?:supervisory )?board|(?:non-executive |independent |employee[- ]elected |deputy employee elected )?director\b(?! of)|styremedlem|board observer|varamedlem|director of the (?:board|company)|board of directors", "Styremedlem"),
    (r"chief operating officer|\bCOO\b|driftsdirektør", "Driftsdirektør"),
    (r"chief (?:\w+ ){1,3}officer|\bC[A-Z]O\b|executive vice president|\bEVP\b|\bSVP\b|senior vice president|vice president|konserndirektør|direktør|group management|executive management|konsernledelsen|general counsel|head of|leder", "Ledelsen"),
    (r"primary insider|primærinnsider|PDMR|person discharging", "Primærinnsider"),
]
NAER = re.compile(r"close(?:ly)? associat\w*|closely related|related part(?:y|ies)|nærstående|nært tilknyttet|wholly[- ]owned|controlled by|owned by|kontrollert av|eid av|eiet av|aksjonær i|on behalf of", re.I)
SEL = r"(?:AS|ASA|A/S|ApS|AB|Ltd\.?|Limited|GmbH|Inc\.?|LLC|L\.P\.|LP|plc|PLC|Spf\.?|ehf\.?|hf\.?|ANS|DA|KS|B\.V\.|BV|N\.V\.|SA|S\.A\.|Holdings?|Invest|Capital|Stiftelsen|Trust|Foundation|SE|Oy|AG|S\.à r\.l\.)"
ORD = r"[A-ZÆØÅÖÄÜÁÍÓÚÞÉ][\wæøåöäüáíóúýþðé'’&/.-]*"
MND = "January|February|March|April|May|June|July|August|September|October|November|December|januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember"
NAVN = re.compile(rf"(?:{ORD}|\d+)(?: (?:{ORD}|&|van|von|de|der|af|og|[A-Z]\.|\d+)){{1,6}}")
IKKE_NAVN = re.compile(r"^(?:The|Company|Selskapet|Following|After|Etter|Reference|Under|On|Den|In|As|Board|Chief|Member|Director|Chair|Primary|Mandatory|Oslo|Bergen|Trondheim|Stavanger|London|Norway|Euronext|Stock|Exchange|Please|Per|Mr|Mrs|Ms|Dr|Executive|Senior|Vice|President|CEO|CFO|COO|"
                       r"Restricted|Share|Shares|Options|NOK|USD|EUR|January|February|March|April|May|June|July|August|September|October|November|December|Januar|Februar|Mars|Mai|Juni|Juli|Oktober|Desember|Monday|Tuesday|Wednesday|Thursday|Friday|PDMR|MAR|Market|Norwegian|Securities|This|That|He|She|It|His|Her|Hun|Han|Transaction|Notification|Long|Term|Incentive|Employee|Offer|Price|For|Det|De|Ved|Gjennom|Through|Subsequent|Total|Both|All|Each|Head|Managing|Group|General|Independent|Adm|Styremedlem|Styreleder|Daglig|Konsernsjef|Primærinnsider|Close|Associate|Officer|People|Operations?|Technology|Product|Commercial|Financial|Human|Resources|Saving|Savings|Plan|Program|Programme|Matching|Performance|Annual|General|Meeting|Equity|Certificates?|New|Warrants?|Private|Placement|Rights|Issue|Subscription|Banksjef|Direktør|Settlement|Date|Average|Volume|Total|Number|Name|Position|Norges|Sales|Marketing|Legal|Counsel|Company|Secretary|Board-member|CTO|CCO|CMO|EVP|SVP|CIRO|CHRO|CPO|CSO|CLO|Deputy|Elected|Aksjer|Kjøp|Salg|Styret|Sparebank|Banken)$")


def rens(body: str) -> str:
    t = html.unescape(re.sub(r"<[^>]+>", " ", body or ""))
    t = re.sub(r"(\w)-\s*\n\s*(\w)", r"\1-\2", t)
    t = re.sub(r"\n\s*(?:[-–•*·]|\d{1,2}[.)])\s+", " ¶ ", t)      # punktlister blir egne setninger
    t = re.sub(r"\n\s*\n", " ¶ ", t)
    t = re.sub(r"\s+", " ", t).strip(" ¶")
    # «Oslo, 3 December 2026:» foran teksten er sted og dato, ikke et navn
    t = re.sub(rf"^\(?(?:{ORD}[ ,/]*){{0,4}}\(?(?:the )?\d{{1,2}}(?:st|nd|rd|th|\.)? (?:{MND})[ ,]*(?:\d{{4}})?\)?[ ,]*(?:\d\d[:.]\d\d[ \w]*)?[:;–—-]* ?", "", t, flags=re.I)
    t = re.sub(rf"^\((?:{ORD}[ ,/]*){{1,4}}(?:{MND}) \d{{1,2}},? \d{{4}}\)[:;–—-]* ?", "", t)
    m = STOPP.search(t, 40)
    return (t[:m.start()] if m else t).strip()


def setninger(t: str) -> list[str]:
    t = re.sub(r"\b(Mr|Mrs|Ms|Dr|Ltd|Inc|No|nr|St|Jr|Spf|ehf|hf|Corp|Co|adm|dir|pr|ca|kr|approx|resp|Nos|[A-ZÆØÅ])\.(?= )", r"\1․", t)
    d = [x.strip(" .") for x in re.split(r"¶|(?<=[a-zæøå0-9)\"»”%A-Z])\.(?= +[A-ZÆØÅÖÄ(\"“«])|;", t)]
    return [x.replace("․", ".") for x in d if len(x) > 12]


def heltall(s: str) -> int | None:
    s = re.sub(r"[ .,'\u00a0]", "", s)
    return int(s) if s.isdigit() and 0 < int(s) < 10**11 else None


def desimal(s: str) -> float | None:
    s = s.replace("\u00a0", " ").strip()
    if re.fullmatch(r"\d{1,3}(?:[ ,]\d{3})+(?:\.\d+)?", s):
        s = re.sub(r"[ ,]", "", s)
    elif re.fullmatch(r"\d{1,3}(?: \d{3})+,\d+", s):
        s = s.replace(" ", "").replace(",", ".")
    else:
        s = s.replace(" ", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def pris_i(t: str) -> tuple[float, str] | None:
    for m in PRIS.finditer(t):
        p = next((m[k] for k in ("p1", "p2", "p3", "p5", "p4") if m[k]), None)
        v = next((m[k] for k in ("v1", "v2", "v3", "v4") if m[k]), "NOK").upper().rstrip(".")
        x = desimal(p) if p else None
        etter = t[m.end():m.end() + 14].lower()
        if x and x < 100000 and not re.match(r"\s*(?:million|mill|billion|mrd)", etter):
            return x, {"KR": "NOK", "KRONER": "NOK", "$": "USD", "€": "EUR"}.get(v, v)
    return None


def _liten(o: str) -> str:
    o = o.strip(".,")
    return o.capitalize() if o.isupper() and len(o) > 4 else o


def _navn(t: str, selskap: str) -> list[str]:
    ut = []
    kort = selskap.lower().split()[0] if selskap else ""
    for m in NAVN.finditer(t):
        ord_ = m[0].strip(" .,-").split(" ")
        while ord_ and (ord_[0] in ("&", "og") or IKKE_NAVN.match(_liten(ord_[0]))  or ord_[0].isdigit() and len(ord_[0]) > 2):
            ord_.pop(0)
        while ord_ and (IKKE_NAVN.match(_liten(ord_[-1])) or ord_[-1].lower() in ("og", "&", "de", "van", "von")):
            ord_.pop()
        n = " ".join(ord_)
        if len(ord_) < 2 or len(n) > 60 or re.match(r"\d", n) and not re.search(rf"\b{SEL}$", n) or re.search(rf"\b(?:{MND})\b \d", n):
            continue
        if kort and len(kort) > 2 and re.search(rf"(?:^|\s){re.escape(kort)}", n.lower()) and not re.search(r"\b(?:Invest|Holding)", n):
            continue  # selve selskapet, ikke en person
        ut.append(n)
    return ut


def _rolle(t: str) -> str | None:
    beste = None
    for monster, navn in ROLLER:
        m = re.search(monster, t, re.I if not monster.startswith(r"\bC") else 0) or re.search(monster, t, re.I)
        if m and (beste is None or m.start() < beste[0]):
            beste = (m.start(), navn)
    return beste[1] if beste else None


def les(tittel: str, body: str, selskap: str = "") -> list[dict]:
    """Én rad per handel. Tom liste når meldingen ikke kan leses sikkert."""
    t = rens(body)
    felles = pris_i(t)
    ut, sist_navn, sist_rolle = [], None, None
    for s in setninger(t):
        treff = None
        for typ, v in VERB:
            for m in re.finditer(rf"\b(?:{v})\b", s, re.I):
                # Antallet skal stå like etter verbet, eller like før («417 shares were allocated to …», «5 000 aksjer kjøpt»)
                etter = re.match(rf"(?P<mellom>[^.;]{{0,70}}?)(?<![\d.,])(?P<n>{TALL}) {PAPIR}", s[m.end():], re.I)
                if etter and not re.search(rf"\b(?:holds?|owns?|holding|eier|eide|beholdning)\b|{VALUTA} ?$", etter["mellom"], re.I):
                    treff = (typ, etter["n"], etter["papir"], m.start(), m.end() + etter.end())
                else:
                    for_ = re.search(rf"(?<![\d.,])(?P<n>{TALL}) {PAPIR}(?: [^.;]{{0,45}})?$", s[:m.start()].rstrip() , re.I)
                    if for_ and typ in ("tildeling", "salg", "kjøp", "overføring", "tegning"):
                        treff = (typ, for_["n"], for_["papir"], for_.start(), m.end())
                if treff:
                    break
            if treff:
                break
        # «sold 44,687 and acquired 44,687 shares»: to handler i ett, og bare den ene lar seg lese. Da er det riktigere å vise meldingen
        if treff and treff[0] in ("kjøp", "salg") and re.search(r"\b(?:sold|solgt)\b", s, re.I) and re.search(r"\b(?:acquired|bought|purchased|kjøpt)\b", s, re.I):
            return []
        navn = _navn(s, selskap)
        if not treff:
            if navn and _rolle(s):
                sist_navn, sist_rolle = navn[0], _rolle(s)
            continue
        typ, antall, papir, a, b = treff
        n = heltall(antall)
        if not n or n < 2 or (1990 < n < 2040 and len(antall) == 4):
            continue
        # Hypotetisk eller om selskapets eget program: ikke en handel fra en innsider
        if re.search(r"\b(?:total of|i alt|totalt)\b[^.]{0,30}$", s[max(0, a - 40):a], re.I) and re.search(r"employees|ansatte|participants", s, re.I) or re.search(r"\b(?:employees|ansatte|medarbeidere|participants|deltakere)\b[^.]{0,40}$", s[:a], re.I):
            continue
        if re.search(r"[Bb]ook ?building|Selling Shareholders|stabili[sz]ation|stabilisering|share buy-?back|tilbakekjøp", s):
            continue
        if re.search(r"\b(?:may|can|kan|will be entitled|right to|rett til)\b", s[max(0, a - 30):a + 10]):
            continue
        for_navn, etter_navn = _navn(s[:a], selskap), _navn(s[b:], selskap)
        if re.search(r"allocated to|granted to|awarded to|allotted to|sold to|tildelt$", s[a:b + 4], re.I) and etter_navn and typ == "tildeling":
            hvem = etter_navn[0]
        elif for_navn:
            hvem = for_navn[0]
        elif re.match(r"\s*(?:He|She|Mr|Ms|Mrs|Han|Hun|The (?:shares|transaction|purchase|sale))\b", s) and sist_navn:
            hvem = sist_navn
        else:
            hvem = (navn[0] if navn and typ == "tildeling" else None) or (sist_navn if not ut else None)
        rolle = _rolle(s) or (sist_rolle if hvem == sist_navn else None)
        naer = bool(NAER.search(s))
        p = pris_i(s[a:]) or pris_i(s)
        papir = papir.lower()
        slag = "aksjer" if re.search(r"share|aksje|certificate|egenkapital|ecs", papir) and not re.search(r"option|opsjon|unit", papir) else "obligasjoner" if re.search(r"bond|obligasjon", papir) else "rettigheter" if re.search(r"rsu|psu|unit", papir) else "opsjoner"
        if typ == "tildeling" and slag == "aksjer" and re.search(r"\boptions?\b|opsjon", s, re.I):
            slag = "opsjoner"
        if slag != "aksjer" and typ in ("kjøp", "tildeling", "tegning"):
            p = None  # kursen i slike setninger er gjerne innløsningskursen
        ut.append({"hvem": hvem, "rolle": rolle, "naer": naer, "type": typ, "slag": slag, "antall": n, "kurs": p[0] if p else None, "valuta": p[1] if p else None})
        if hvem:
            sist_navn, sist_rolle = hvem, rolle
    # Én felles kurs for alle radene («at the Offer Price»), bare når meldingen har nøyaktig én kurs og ingen rad har sin egen
    if ut and felles and all(x["kurs"] is None for x in ut) and len({p.group(0) for p in PRIS.finditer(t)}) == 1:
        for x in ut:
            if x["slag"] == "aksjer" and x["type"] in ("kjøp", "salg", "tildeling", "tegning"):
                x["kurs"], x["valuta"] = felles
    # Rader uten navn er som regel samletall for et helt program
    if any(x["hvem"] for x in ut):
        ut = [x for x in ut if x["hvem"]]
    sett, rene = set(), []
    for x in ut:
        k = (x["hvem"], x["type"], x["antall"])
        if k not in sett:
            sett.add(k)
            rene.append(x)
    return rene[:25]


def tittel_type(t: str) -> str | None:
    """Det overskriften alene sier. Brukes når teksten ikke kan leses."""
    t = t.lower()
    for typ, m in (("tildeling", r"grant|allocat|award|tildel"), ("kjøp", r"purchase|buy|bought|acqui|kjøp"), ("salg", r"\bsale\b|sold|sells|salg|solgt"), ("innløsning", r"exercise|innløs")):
        if re.search(m, t):
            return typ
    return None


def run(conn, backfill: bool = False, quick: bool = False) -> int:
    """Leser nye meldinger i kategorien meldepliktig handel for aksjene i spillet, aksjene dine og rederiene."""
    from announcements import BASE, _get

    with conn.cursor() as cur:
        cur.execute(
            """SELECT m.id, m.symbol, m.title, m.published, coalesce(nullif(m.body, ''), ''), coalesce(s.name, f.name, '')
               FROM (SELECT id, symbol, title, published, body FROM announcements WHERE kind = 'Innsidehandel'
                     UNION SELECT id, symbol, title, published, NULL FROM spill_meldinger WHERE kind = 'Innsidehandel'
                       AND id NOT IN (SELECT id FROM announcements WHERE kind = 'Innsidehandel')) m
               LEFT JOIN spill_stocks s USING (symbol) LEFT JOIN followed f USING (symbol)
               WHERE m.published > now() - interval '400 days' AND m.id NOT IN (SELECT id FROM term_innside)
               ORDER BY m.published DESC LIMIT %s""", (600 if backfill else 25 if quick else 120,))
        rader = cur.fetchall()
    lest, t0 = 0, time.time()
    for mid, sym, tittel, tid, body, navn in rader:
        if time.time() - t0 > (420 if backfill else 90):
            break
        if not body:
            try:
                body = (((_get(f"{BASE}/message", {"messageId": mid}).get("data") or {}).get("message")) or {}).get("body") or ""
            except requests.RequestException:
                continue
            time.sleep(0.12)
        handler = les(tittel or "", body, navn or "")
        lest += bool(handler)
        if not handler:
            handler = [{"hvem": None, "rolle": None, "naer": False, "type": tittel_type(tittel or ""), "slag": None, "antall": None, "kurs": None, "valuta": None}]
        with conn.cursor() as cur:
            for nr, h in enumerate(handler):
                verdi = h["antall"] * h["kurs"] if h["antall"] and h["kurs"] and h["slag"] == "aksjer" else None
                cur.execute(
                    """INSERT INTO term_innside (id, nr, symbol, tid, tittel, hvem, rolle, naer, type, slag, antall, kurs, valuta, verdi, lest)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (id, nr) DO NOTHING""",
                    (mid, nr, sym, tid, (tittel or "")[:300], h["hvem"], h["rolle"], h["naer"], h["type"], h["slag"], h["antall"], h["kurs"], h["valuta"], verdi, h["antall"] is not None))
        conn.commit()
    with conn.cursor() as cur:
        cur.execute("DELETE FROM term_innside WHERE tid < now() - interval '500 days'")
    conn.commit()
    print(f"  {len(rader)} nye meldinger, {lest} lest med antall")
    return len(rader)
