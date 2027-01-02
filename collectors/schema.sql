-- FUGLESANG: databaseskjema. Kjøres automatisk av innsamlerne (trygt å kjøre flere ganger).

-- Siste kurs per aksje/valuta (oppdateres hvert 15. minutt i børstiden)
CREATE TABLE IF NOT EXISTS quotes (
  symbol      TEXT PRIMARY KEY,          -- f.eks. MOWI.OL, EURNOK=X
  name        TEXT NOT NULL,
  price       NUMERIC,
  prev_close  NUMERIC,
  change_pct  NUMERIC,
  volume      BIGINT,
  currency    TEXT,
  market_time TIMESTAMPTZ,               -- tidspunktet kursen gjelder
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Sluttkurs per dag (historikk til grafer)
CREATE TABLE IF NOT EXISTS price_daily (
  symbol TEXT NOT NULL,
  day    DATE NOT NULL,
  close  NUMERIC,
  volume BIGINT,
  PRIMARY KEY (symbol, day)
);

-- Kurser per 15 minutter (siste ca. 10 dager, til 1D/1U-grafer)
CREATE TABLE IF NOT EXISTS price_intraday (
  symbol TEXT NOT NULL,
  ts     TIMESTAMPTZ NOT NULL,
  price  NUMERIC,
  PRIMARY KEY (symbol, ts)
);

-- SSB tabell 03024: eksportpris og mengde for oppdrettslaks per uke
CREATE TABLE IF NOT EXISTS ssb_salmon (
  period        TEXT PRIMARY KEY,         -- f.eks. 2026U47
  year          INT NOT NULL,
  week          INT NOT NULL,
  fresh_price   NUMERIC,                  -- kr/kg, fersk eller kjølt
  fresh_tonnes  NUMERIC,
  frozen_price  NUMERIC,
  frozen_tonnes NUMERIC,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Status for hver datakilde (vises under Systemstatus)
CREATE TABLE IF NOT EXISTS source_status (
  source    TEXT PRIMARY KEY,
  last_run  TIMESTAMPTZ,
  last_ok   TIMESTAMPTZ,
  ok        BOOLEAN,
  rows      INT,
  message   TEXT
);

-- Sperre for innlogging (én rad)
CREATE TABLE IF NOT EXISTS login_guard (
  id           INT PRIMARY KEY DEFAULT 1,
  fails        INT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ
);
INSERT INTO login_guard (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ===== Fase 2 =====

-- Shortposisjoner fra Finanstilsynet (sum av offentlige posisjoner per dag)
CREATE TABLE IF NOT EXISTS shorts (
  symbol  TEXT NOT NULL,
  day     DATE NOT NULL,
  pct     NUMERIC,
  holders INT,
  PRIMARY KEY (symbol, day)
);

-- Fôrråvarer fra IMF (via FRED), USD per tonn, månedlig
CREATE TABLE IF NOT EXISTS feed_raw (
  series TEXT NOT NULL,
  month  DATE NOT NULL,
  usd    NUMERIC,
  PRIMARY KEY (series, month)
);

-- Ferdig beregnet fôrråvareindeks (januar 2026 = 100)
CREATE TABLE IF NOT EXISTS feed_index (
  month     DATE PRIMARY KEY,
  index_usd NUMERIC,
  index_nok NUMERIC
);

-- Biomasse av laks per produksjonsområde, ved utgangen av hver måned
CREATE TABLE IF NOT EXISTS biomass (
  month   DATE NOT NULL,
  po      INT NOT NULL,
  name    TEXT,
  count_k NUMERIC,
  tonnes  NUMERIC,
  PRIMARY KEY (month, po)
);

-- Terminpriser for laks (Euronext Salmon Futures), EUR per tonn
CREATE TABLE IF NOT EXISTS futures (
  snapshot DATE NOT NULL,
  contract DATE NOT NULL,
  settle   NUMERIC,
  open_int INT,
  PRIMARY KEY (snapshot, contract)
);

-- Lus og sykdom per uke, hele landet (BarentsWatch)
CREATE TABLE IF NOT EXISTS lice_week (
  year        INT NOT NULL,
  week        INT NOT NULL,
  avg_lice    NUMERIC,
  reported    INT,
  over_limit  INT,
  ila         INT,
  pd          INT,
  localities  INT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (year, week)
);

-- Nyheter (fase 3)
CREATE TABLE IF NOT EXISTS news (
  id         TEXT PRIMARY KEY,
  title_key  TEXT,
  title      TEXT NOT NULL,
  url        TEXT,
  source     TEXT,
  published  TIMESTAMPTZ,
  excerpt    TEXT,
  summary    TEXT,
  category   TEXT,
  companies  TEXT[],
  feed       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS news_published_idx ON news (published DESC);

-- Antall stoppede analytikeranbefalinger per dag
CREATE TABLE IF NOT EXISTS news_blocked (
  day DATE PRIMARY KEY,
  n   INT NOT NULL DEFAULT 0
);

-- Fase 4
ALTER TABLE news ADD COLUMN IF NOT EXISTS body TEXT;
ALTER TABLE news ADD COLUMN IF NOT EXISTS body_status TEXT;
ALTER TABLE news ADD COLUMN IF NOT EXISTS final_url TEXT;
ALTER TABLE news ADD COLUMN IF NOT EXISTS image TEXT;
ALTER TABLE news ADD COLUMN IF NOT EXISTS fetch_tries INT NOT NULL DEFAULT 0;
ALTER TABLE lice_week ADD COLUMN IF NOT EXISTS avg_w REAL;
CREATE TABLE IF NOT EXISTS lice_company (year INT NOT NULL, week INT NOT NULL, symbol TEXT NOT NULL, localities INT, reported INT, avg_lice REAL, avg_w REAL, over_limit INT, ila INT, pd INT, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (year, week, symbol));
CREATE TABLE IF NOT EXISTS announcements (id BIGINT PRIMARY KEY, symbol TEXT NOT NULL, title TEXT NOT NULL, category TEXT, kind TEXT, published TIMESTAMPTZ, body TEXT, attachments INT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS announcements_sym_idx ON announcements (symbol, published DESC);
CREATE TABLE IF NOT EXISTS fundamentals (symbol TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS note_folders (id SERIAL PRIMARY KEY, name TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS notes (id SERIAL PRIMARY KEY, folder_id INT REFERENCES note_folders(id) ON DELETE SET NULL, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', symbol TEXT, pinned BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());

-- Shipping
CREATE TABLE IF NOT EXISTS freight (series TEXT NOT NULL, day DATE NOT NULL, value DOUBLE PRECISION NOT NULL, unit TEXT, source TEXT, note TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (series, day));
CREATE TABLE IF NOT EXISTS chokepoints (day DATE NOT NULL, portid TEXT NOT NULL, name TEXT, n_total INT, n_tanker INT, n_container INT, n_dry_bulk INT, n_cargo INT, n_roro INT, capacity DOUBLE PRECISION, cap_tanker DOUBLE PRECISION, cap_container DOUBLE PRECISION, cap_dry_bulk DOUBLE PRECISION, PRIMARY KEY (day, portid));
CREATE TABLE IF NOT EXISTS ais_ships (mmsi BIGINT PRIMARY KEY, name TEXT, ship_type INT, dest TEXT, draught REAL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS ais_positions (mmsi BIGINT PRIMARY KEY, name TEXT, lat DOUBLE PRECISION, lon DOUBLE PRECISION, sog REAL, zone TEXT, kind TEXT, seen TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS ais_zone (ts TIMESTAMPTZ NOT NULL, zone TEXT NOT NULL, total INT, tankers INT, cargo INT, PRIMARY KEY (ts, zone));
CREATE TABLE IF NOT EXISTS alerts (key TEXT PRIMARY KEY, kind TEXT, symbol TEXT, title TEXT NOT NULL, body TEXT, url TEXT, level INT NOT NULL DEFAULT 1, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS alerts_created_idx ON alerts (created_at DESC);
CREATE TABLE IF NOT EXISTS briefs (day DATE PRIMARY KEY, text TEXT NOT NULL DEFAULT '', model TEXT, snapshot TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS currency TEXT;
-- KI-rapportleser: én rad per selskap og kvartal
CREATE TABLE IF NOT EXISTS reports (key TEXT PRIMARY KEY, symbol TEXT NOT NULL, period TEXT NOT NULL, published TIMESTAMPTZ, title TEXT,
  message_ids BIGINT[] NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'pending', tries INT NOT NULL DEFAULT 0, data JSONB, model TEXT,
  source_chars INT, error TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS reports_sym_idx ON reports (symbol, published DESC);
-- Kilder fra laksterminalen som ikke lenger hentes
DELETE FROM source_status WHERE source IN ('SSB laksepris', 'Fiskeridirektoratet (biomasse)', 'BarentsWatch (lus og sykdom)', 'Euronext (terminkurve)', 'IMF/FRED (fôrråvarer)', 'Yahoo Finance (kurser)', 'Yahoo Finance (konsensus og nøkkeltall)');
-- Engangsopprydding etter overgangen fra laks til shipping (trygt å kjøre flere ganger)
DELETE FROM quotes WHERE symbol IN ('MOWI.OL', 'SALM.OL', 'BAKKA.OL', 'LSG.OL', 'GSF.OL');
DELETE FROM price_intraday WHERE symbol IN ('MOWI.OL', 'SALM.OL', 'BAKKA.OL', 'LSG.OL', 'GSF.OL', 'EURNOK=X');
DELETE FROM fundamentals WHERE symbol IN ('MOWI.OL', 'SALM.OL', 'BAKKA.OL', 'LSG.OL', 'GSF.OL');
DELETE FROM announcements WHERE symbol IN ('MOWI.OL', 'SALM.OL', 'BAKKA.OL', 'LSG.OL', 'GSF.OL');
DELETE FROM shorts WHERE symbol IN ('MOWI.OL', 'SALM.OL', 'BAKKA.OL', 'LSG.OL', 'GSF.OL');
DELETE FROM news WHERE created_at < '2026-11-22T10:24:00Z';

-- Global AIS: mer skipsdata, kurs, størrelse og lastet/ballast, stillestående skip per område
ALTER TABLE ais_ships ADD COLUMN IF NOT EXISTS length REAL;
ALTER TABLE ais_ships ADD COLUMN IF NOT EXISTS imo BIGINT;
ALTER TABLE ais_positions ADD COLUMN IF NOT EXISTS cog REAL;
ALTER TABLE ais_positions ADD COLUMN IF NOT EXISTS size TEXT;
ALTER TABLE ais_positions ADD COLUMN IF NOT EXISTS laden BOOLEAN;
ALTER TABLE ais_positions ADD COLUMN IF NOT EXISTS dest TEXT;
ALTER TABLE ais_zone ADD COLUMN IF NOT EXISTS still INT;
ALTER TABLE ais_zone ADD COLUMN IF NOT EXISTS still_tank INT;
ALTER TABLE ais_zone ADD COLUMN IF NOT EXISTS still_last INT;
CREATE INDEX IF NOT EXISTS ais_positions_seen_idx ON ais_positions (seen DESC);

-- Bunkerpriser per havn (USD/tonn)
CREATE TABLE IF NOT EXISTS bunkers (day DATE NOT NULL, port TEXT NOT NULL, grade TEXT NOT NULL, price REAL, change REAL, source TEXT,
  PRIMARY KEY (day, port, grade));

-- Havneaktivitet fra IMF PortWatch (anløp per skipstype og anslått import/eksport i tonn)
CREATE TABLE IF NOT EXISTS port_activity (day DATE NOT NULL, portid TEXT NOT NULL, portname TEXT, country TEXT,
  calls INT, calls_tanker INT, calls_dry_bulk INT, calls_container INT, import REAL, export REAL,
  import_tanker REAL, export_tanker REAL, import_dry_bulk REAL, export_dry_bulk REAL, PRIMARY KEY (day, portid));

-- Vær: tropiske stormer (GDACS) og Panamakanalen
CREATE TABLE IF NOT EXISTS weather_events (id TEXT PRIMARY KEY, name TEXT, alert TEXT, country TEXT, lat REAL, lon REAL,
  from_date TIMESTAMPTZ, to_date TIMESTAMPTZ, near TEXT, near_km REAL, url TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS panama (day DATE PRIMARY KEY, gatun_ft REAL, draft_neo_ft REAL, draft_panamax_ft REAL, surcharge_pct REAL);

-- Meglerrapporter lest av KI
CREATE TABLE IF NOT EXISTS broker_reports (url TEXT PRIMARY KEY, title TEXT, broker TEXT, published TIMESTAMPTZ, status TEXT NOT NULL DEFAULT 'pending',
  tries INT NOT NULL DEFAULT 0, data JSONB, model TEXT, error TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS broker_reports_pub_idx ON broker_reports (published DESC);

-- Dine egne justeringer i bookingtabellen (lages også av nettsiden)
CREATE TABLE IF NOT EXISTS booking_inputs (symbol TEXT NOT NULL, segment TEXT NOT NULL, vessels REAL, rest_rate REAL, breakeven REAL, util REAL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (symbol, segment));

-- Kunnskapsbanken: kilder i kø og notatene den lokale KI-modellen har skrevet (søkbare med fulltekstsøk)
CREATE TABLE IF NOT EXISTS kb_sources (url TEXT PRIMARY KEY, kind TEXT, title TEXT, topic TEXT, priority INT NOT NULL DEFAULT 5,
  status TEXT NOT NULL DEFAULT 'pending', tries INT NOT NULL DEFAULT 0, chars INT, error TEXT,
  added TIMESTAMPTZ NOT NULL DEFAULT now(), done_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS knowledge (id SERIAL PRIMARY KEY, url TEXT NOT NULL, kind TEXT NOT NULL, topic TEXT, title TEXT NOT NULL,
  body TEXT NOT NULL, facts JSONB, symbols TEXT[] NOT NULL DEFAULT '{}', source_title TEXT, model TEXT, checked INT, unverified INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('norwegian'::regconfig, coalesce(title, '') || ' ' || coalesce(topic, '') || ' ' || body)) STORED);
CREATE INDEX IF NOT EXISTS knowledge_tsv_idx ON knowledge USING gin (tsv);
CREATE INDEX IF NOT EXISTS knowledge_url_idx ON knowledge (url);

-- Ukens samfunnssituasjon (skrives lørdager av KI ut fra kunnskapsbanken, nyheter og markedsdata)
CREATE TABLE IF NOT EXISTS society_reports (week TEXT PRIMARY KEY, text TEXT NOT NULL, model TEXT, sources JSONB, removed INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
-- Troverdighet per notat: A offisiell kilde/primærkilde, B forskning/fagmiljø, C oppslagsverk (Wikipedia)
ALTER TABLE knowledge ADD COLUMN IF NOT EXISTS credibility TEXT;

-- Terminalens egne utregninger (intern:) merkes «egen beregning» (E), ikke «offisiell kilde» (28.11.2026)
UPDATE knowledge SET credibility = 'E' WHERE url LIKE 'intern:%' AND url NOT LIKE 'intern:hendelser:%' AND url NOT LIKE 'intern:syntese:%' AND credibility IS DISTINCT FROM 'E';
UPDATE knowledge SET credibility = 'B' WHERE url LIKE 'intern:syntese:%' AND credibility = 'A';

-- Verdens- og finansnyheter (nyhetssiden)
CREATE TABLE IF NOT EXISTS world_news (id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT, source TEXT, grade TEXT, category TEXT,
  published TIMESTAMPTZ, excerpt TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS world_news_pub_idx ON world_news (published DESC);
CREATE TABLE IF NOT EXISTS world_brief (id SERIAL PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), model TEXT, n_items INT, data JSONB NOT NULL);

-- Logg over hver henting (for 24-timers-stripen på Datakilder). Ryddes etter 7 dager.
CREATE TABLE IF NOT EXISTS source_runs (id BIGSERIAL PRIMARY KEY, ts TIMESTAMPTZ NOT NULL DEFAULT now(), source TEXT NOT NULL, ok BOOLEAN, rows INT, message TEXT);
CREATE INDEX IF NOT EXISTS source_runs_ts_idx ON source_runs (ts DESC);

-- Aksjeterminal: selskaper du følger (watchlist). Aksjer du eier legges inn her automatisk når du registrerer et kjøp.
-- targets: kursmål du har lagt inn selv fra analytikere [{price, who, date, note}]
CREATE TABLE IF NOT EXISTS followed (symbol TEXT PRIMARY KEY, name TEXT, sector TEXT, industry TEXT, exchange TEXT, currency TEXT,
  targets JSONB NOT NULL DEFAULT '[]', added_at TIMESTAMPTZ NOT NULL DEFAULT now());
-- Innstillinger, f.eks. hvilke sektorpakker som er slått på: key='sector_packs', value={"shipping": false}
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
-- KI-selskapssider: siste oppsummering per aksje. tier = eier (dyp, 4 ganger om dagen) eller folger (enklere, 2 ganger)
CREATE TABLE IF NOT EXISTS company_ai (symbol TEXT PRIMARY KEY, tier TEXT, model TEXT, data JSONB NOT NULL, context_chars INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
-- Nyhetsoverskrifter per fulgt selskap (Google News). Ryddes etter 30 dager.
CREATE TABLE IF NOT EXISTS company_news (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, title TEXT NOT NULL, url TEXT, source TEXT, grade TEXT,
  published TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS company_news_sym_idx ON company_news (symbol, published DESC);
-- KI-porteføljeoppsummering. Bare andeler i prosent, aldri beløp. Ryddes etter 14 dager.
CREATE TABLE IF NOT EXISTS portfolio_ai (id SERIAL PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), model TEXT, data JSONB NOT NULL);

-- ===== Aksjespillet (/spill) =====
-- Bare markedsdata her. Konto, handler, kjøpskort og vurderinger lages av nettsiden (web/lib/spill/base.ts) og ligger bare i databasen.
CREATE TABLE IF NOT EXISTS spill_stocks (symbol TEXT PRIMARY KEY, name TEXT NOT NULL, sector TEXT, industry TEXT, tier INT NOT NULL DEFAULT 2,
  turnover REAL, mcap DOUBLE PRECISION, active BOOLEAN NOT NULL DEFAULT true, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS spill_quotes (symbol TEXT PRIMARY KEY, price REAL, prev_close REAL, open REAL, high REAL, low REAL, volume BIGINT,
  market_time TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS spill_ticks (symbol TEXT NOT NULL, ts TIMESTAMPTZ NOT NULL, price REAL NOT NULL, PRIMARY KEY (symbol, ts));
CREATE TABLE IF NOT EXISTS spill_daily (symbol TEXT NOT NULL, day DATE NOT NULL, open REAL, high REAL, low REAL, close REAL NOT NULL, volume BIGINT,
  PRIMARY KEY (symbol, day));
CREATE TABLE IF NOT EXISTS spill_actions (symbol TEXT NOT NULL, day DATE NOT NULL, kind TEXT NOT NULL, value DOUBLE PRECISION NOT NULL, PRIMARY KEY (symbol, day, kind));
CREATE TABLE IF NOT EXISTS spill_fund (symbol TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
-- Regnskapstall per periode. Yahoo gir bare noen få år, så historikken bygges opp ved at gamle perioder aldri slettes.
CREATE TABLE IF NOT EXISTS spill_hist (symbol TEXT NOT NULL, freq TEXT NOT NULL, period_end DATE NOT NULL, data JSONB NOT NULL,
  first_seen TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (symbol, freq, period_end));
CREATE TABLE IF NOT EXISTS spill_rates (day DATE PRIMARY KEY, rate REAL NOT NULL);
CREATE TABLE IF NOT EXISTS spill_meldinger (id BIGINT PRIMARY KEY, symbol TEXT NOT NULL, title TEXT NOT NULL, kind TEXT, published TIMESTAMPTZ,
  body TEXT, files JSONB NOT NULL DEFAULT '[]', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS spill_meldinger_sym_idx ON spill_meldinger (symbol, published DESC);
CREATE TABLE IF NOT EXISTS spill_tmdata (id TEXT PRIMARY KEY, version INT NOT NULL, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());

-- Panelene i terminalen (kommandolinjen): indekser, valuta og råvarer fra Yahoo, makrotall som JSON, innsidehandel lest fra Newsweb og egne varsler
CREATE TABLE IF NOT EXISTS term_kurs (symbol TEXT PRIMARY KEY, gruppe TEXT NOT NULL, kode TEXT NOT NULL, navn TEXT NOT NULL, enhet TEXT, desimaler INT NOT NULL DEFAULT 2, rekke INT NOT NULL DEFAULT 0,
  pris DOUBLE PRECISION, forrige DOUBLE PRECISION, hoy DOUBLE PRECISION, lav DOUBLE PRECISION, valuta TEXT, sone TEXT, tid TIMESTAMPTZ, oppdatert TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS term_dag (symbol TEXT NOT NULL, dag DATE NOT NULL, aapen REAL, hoy REAL, lav REAL, slutt REAL NOT NULL, volum BIGINT, PRIMARY KEY (symbol, dag));
CREATE TABLE IF NOT EXISTS term_data (nokkel TEXT PRIMARY KEY, data JSONB NOT NULL, merknad TEXT, hentet TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS term_innside (id BIGINT NOT NULL, nr INT NOT NULL, symbol TEXT NOT NULL, tid TIMESTAMPTZ NOT NULL, tittel TEXT, hvem TEXT, rolle TEXT, naer BOOLEAN NOT NULL DEFAULT false,
  type TEXT, slag TEXT, antall BIGINT, kurs DOUBLE PRECISION, valuta TEXT, verdi DOUBLE PRECISION, lest BOOLEAN NOT NULL DEFAULT false, PRIMARY KEY (id, nr));
CREATE INDEX IF NOT EXISTS term_innside_symbol ON term_innside (symbol, tid DESC);
CREATE TABLE IF NOT EXISTS term_varsel (id SERIAL PRIMARY KEY, symbol TEXT NOT NULL, navn TEXT, type TEXT NOT NULL, verdi DOUBLE PRECISION NOT NULL, notat TEXT, aktiv BOOLEAN NOT NULL DEFAULT true,
  utlost TIMESTAMPTZ, laget TIMESTAMPTZ NOT NULL DEFAULT now());
