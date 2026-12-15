-- Gnomon modelled-scanner schema.
-- Apply once to a new database. Scoring weights live in config/scoring.defaults.json.
-- ============================================================
-- GNOMON — RAILWAY POSTGRES SCHEMA v1.0
-- ============================================================
-- Purpose:   Modelled scanner data (headless browser)
-- Companion: Supabase PostgreSQL (live JS tag beacons → raw_data)
--
-- Cross-system join keys: campaign_id + publisher_domain
-- These two fields exist in both databases and allow direct
-- comparison of modelled vs live Gnomon Scores per domain.
--
-- How to apply:
--   psql $DATABASE_URL -f railway-schema.sql
--   or paste into TablePlus SQL editor and run
-- ============================================================


-- ============================================================
-- 1. DOMAINS — master publisher registry
-- ============================================================
-- Every domain you want to scan should be registered here first.
-- scan_method controls how the scanner handles each domain:
--   web          → headless browser scan (default)
--   app_only     → native app, no web inventory — skip scanner
--   bot_protected → Cloudflare/bot wall blocks headless — skip scanner
--   canvas_app   → web app drawn in a canvas — DOM scanner blind
--   manual       → manually entered scores, no automated scan
-- ============================================================
CREATE TABLE IF NOT EXISTS domains (
  id                  SERIAL PRIMARY KEY,
  domain              TEXT NOT NULL UNIQUE,
  display_name        TEXT,
  vertical            TEXT,            -- news | finance | sport | entertainment | tech | tools
  scan_method         TEXT NOT NULL DEFAULT 'web',
  priority_tier       INTEGER DEFAULT 2,  -- 1=top, 2=standard, 3=long-tail
  correct_url         TEXT,            -- override if ads live on subpage, not homepage
  custom_slot_ids     TEXT[],          -- e.g. {slot_top_rectangle, slot_bottom_rectangle}
  notes               TEXT,
  active              BOOLEAN DEFAULT TRUE,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 2. SCAN_RUNS — one row per batch job
-- ============================================================
-- Tracks every scan run so you can monitor health over time.
-- status: running → complete | failed
-- ============================================================
CREATE TABLE IF NOT EXISTS scan_runs (
  id                  SERIAL PRIMARY KEY,
  run_id              TEXT NOT NULL UNIQUE,  -- e.g. run_20260427_midday_desktop
  campaign_id         TEXT NOT NULL,
  time_window         TEXT,                  -- morning | midday | evening
  device              TEXT DEFAULT 'desktop',
  started_at          TIMESTAMPTZ DEFAULT NOW(),
  finished_at         TIMESTAMPTZ,
  total_domains       INTEGER DEFAULT 0,
  domains_scanned     INTEGER DEFAULT 0,
  domains_failed      INTEGER DEFAULT 0,
  domains_no_slots    INTEGER DEFAULT 0,
  total_slots_found   INTEGER DEFAULT 0,
  total_rows_saved    INTEGER DEFAULT 0,
  status              TEXT DEFAULT 'running'
);

-- ============================================================
-- 3. SCAN_ERRORS — failed crawl log
-- ============================================================
-- Every domain that fails gets logged here with reason.
-- error_type: timeout | bot_blocked | ssl_error | no_slots | dns_error | exception
-- ============================================================
CREATE TABLE IF NOT EXISTS scan_errors (
  id                  SERIAL PRIMARY KEY,
  run_id              TEXT REFERENCES scan_runs(run_id),
  domain              TEXT,
  page_url            TEXT,
  error_type          TEXT,
  error_message       TEXT,
  crawled_at          TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- 4. MODELED_PLACEMENTS — slot-level Gnomon Score results
-- ============================================================
-- Core data table. One row per ad slot per scan.
-- Extended with run_id and Supabase-aligned fields for cross-system joins.
-- ============================================================
CREATE TABLE IF NOT EXISTS modeled_placements (
  id                      BIGSERIAL PRIMARY KEY,
  crawled_at              TIMESTAMPTZ NOT NULL,
  run_id                  TEXT,
  campaign_id             TEXT NOT NULL,
  placement_id            TEXT DEFAULT 'plc_unknown',  -- aligns with Supabase raw_data.placement_id
  creative_id             TEXT DEFAULT 'crv_unknown',  -- aligns with Supabase raw_data.creative_id
  crawl_time_window       TEXT,
  publisher_domain        TEXT,
  page_url                TEXT,
  slot_id                 TEXT,
  ad_format               TEXT,           -- DISPLAY | VIDEO
  ad_format_raw           TEXT,           -- raw type from scanner (style-dim | gpt | custom-id | video)
  ad_size                 TEXT,
  video_context           TEXT,
  muted_observed          TEXT,
  fold_position           TEXT,
  top_px                  INT,
  fold_depth_pct          NUMERIC(5,1),
  page_depth_ratio        NUMERIC(5,1),
  ad_density              INT,
  dwell_sec               NUMERIC(4,1),
  time_score              NUMERIC(5,1),
  max_visibility_pct      INT,
  vis_score               INT,
  tab_active              BOOLEAN,
  window_focused          BOOLEAN,
  active_score            INT,
  visibility_sessions     INT,
  session_score           INT,
  gnomon_premium_met      BOOLEAN,
  premium_bonus           INT,
  viewable_mrc            BOOLEAN,
  viewable_gnomon_premium BOOLEAN,
  viewable_groupm         BOOLEAN,
  gnomon_score_raw                 NUMERIC(5,1),
  video_cap_applied       TEXT,
  density_penalty         NUMERIC(5,1),
  gnomon_score               NUMERIC(5,1),
  gnomon_score_reach_adjusted      NUMERIC(5,1),
  scroll_reach_prob       NUMERIC(5,3),
  gnomon_band                TEXT,
  device                  TEXT,
  viewport_width          INT,
  viewport_height         INT,
  measurement_method      TEXT DEFAULT 'modeled'
);

-- ============================================================
-- 5. DOMAIN_SCORES_DAILY — daily aggregated roll-up
-- ============================================================
-- Pre-aggregated table to avoid re-querying raw slot data.
-- Populated by the scanner at end of each run.
-- ============================================================
CREATE TABLE IF NOT EXISTS domain_scores_daily (
  id                      SERIAL PRIMARY KEY,
  score_date              DATE NOT NULL,
  publisher_domain        TEXT NOT NULL,
  campaign_id             TEXT NOT NULL,
  device                  TEXT NOT NULL,
  total_slots             INTEGER,
  display_slots           INTEGER,
  video_slots             INTEGER,
  avg_gnomon_display         NUMERIC(5,1),
  avg_gnomon_video           NUMERIC(5,1),
  avg_gnomon_overall         NUMERIC(5,1),
  avg_gnomon_reach_adjusted  NUMERIC(5,1),
  pct_premium             NUMERIC(5,1),
  pct_high                NUMERIC(5,1),
  pct_moderate            NUMERIC(5,1),
  pct_low                 NUMERIC(5,1),
  pct_negligible          NUMERIC(5,1),
  pct_mrc_viewable        NUMERIC(5,1),
  pct_gnomon_premium      NUMERIC(5,1),
  created_at              TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(score_date, publisher_domain, campaign_id, device)
);

-- ============================================================
-- 6. INDEXES — keep queries fast at 100+ domains × 30 days
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_mp_domain        ON modeled_placements(publisher_domain);
CREATE INDEX IF NOT EXISTS idx_mp_campaign       ON modeled_placements(campaign_id);
CREATE INDEX IF NOT EXISTS idx_mp_crawled_at     ON modeled_placements(crawled_at);
CREATE INDEX IF NOT EXISTS idx_mp_gnomon_score      ON modeled_placements(gnomon_score);
CREATE INDEX IF NOT EXISTS idx_mp_ad_format      ON modeled_placements(ad_format);
CREATE INDEX IF NOT EXISTS idx_mp_run_id         ON modeled_placements(run_id);
CREATE INDEX IF NOT EXISTS idx_dsd_date_domain   ON domain_scores_daily(score_date, publisher_domain);
CREATE INDEX IF NOT EXISTS idx_se_run_id         ON scan_errors(run_id);

-- ============================================================
-- 7. REPORTING VIEWS
-- ============================================================

-- Cross-domain ranking by Gnomon Score (last 7 days).
CREATE OR REPLACE VIEW v_domain_ranking AS
SELECT
  publisher_domain,
  COUNT(DISTINCT crawled_at::date)           AS days_scanned,
  COUNT(*)                                   AS total_slots,
  ROUND(AVG(gnomon_score)::numeric, 1)          AS avg_gnomon_score,
  ROUND(AVG(gnomon_score_reach_adjusted)::numeric, 1) AS avg_gnomon_reach_adj,
  ROUND(AVG(CASE WHEN ad_format='DISPLAY' THEN gnomon_score END)::numeric, 1) AS avg_display_gnomon,
  ROUND(AVG(CASE WHEN ad_format='VIDEO'   THEN gnomon_score END)::numeric, 1) AS avg_video_gnomon,
  MODE() WITHIN GROUP (ORDER BY gnomon_band)    AS dominant_band,
  ROUND(100.0 * SUM(CASE WHEN viewable_gnomon_premium THEN 1 ELSE 0 END)
        / NULLIF(COUNT(*), 0), 1)            AS pct_gnomon_premium,
  ROUND(100.0 * SUM(CASE WHEN viewable_mrc THEN 1 ELSE 0 END)
        / NULLIF(COUNT(*), 0), 1)            AS pct_mrc_viewable,
  MAX(crawled_at)                            AS last_scanned
FROM modeled_placements
WHERE crawled_at >= NOW() - INTERVAL '7 days'
GROUP BY publisher_domain
ORDER BY avg_gnomon_score DESC;

-- Device comparison (desktop vs mobile vs tablet) per domain
CREATE OR REPLACE VIEW v_device_comparison AS
SELECT
  publisher_domain,
  device,
  COUNT(*)                                   AS slots,
  ROUND(AVG(gnomon_score)::numeric, 1)          AS avg_gnomon_score,
  ROUND(AVG(gnomon_score_reach_adjusted)::numeric, 1) AS avg_gnomon_reach_adj
FROM modeled_placements
WHERE crawled_at >= NOW() - INTERVAL '7 days'
GROUP BY publisher_domain, device
ORDER BY publisher_domain, device;

-- Time window comparison (morning / midday / evening)
CREATE OR REPLACE VIEW v_time_window_comparison AS
SELECT
  publisher_domain,
  crawl_time_window,
  COUNT(*)                           AS slots,
  ROUND(AVG(gnomon_score)::numeric, 1)  AS avg_gnomon_score
FROM modeled_placements
WHERE crawled_at >= NOW() - INTERVAL '7 days'
GROUP BY publisher_domain, crawl_time_window
ORDER BY publisher_domain, crawl_time_window;

-- Railway side of cross-system comparison vs Supabase live data
-- To compare: JOIN this on campaign_id + publisher_domain against Supabase raw_data
CREATE OR REPLACE VIEW v_modelled_for_comparison AS
SELECT
  publisher_domain,
  campaign_id,
  COUNT(*)                           AS modelled_slots,
  ROUND(AVG(gnomon_score)::numeric, 1)  AS modelled_avg_gnomon,
  MAX(crawled_at)                    AS last_modelled_at
FROM modeled_placements
GROUP BY publisher_domain, campaign_id
ORDER BY publisher_domain;

-- Scan run health dashboard
CREATE OR REPLACE VIEW v_scan_health AS
SELECT
  r.run_id,
  r.campaign_id,
  r.time_window,
  r.device,
  r.started_at,
  r.finished_at,
  r.status,
  r.total_domains,
  r.domains_scanned,
  r.domains_failed,
  r.total_slots_found,
  r.total_rows_saved,
  COUNT(e.id) AS error_count
FROM scan_runs r
LEFT JOIN scan_errors e ON e.run_id = r.run_id
GROUP BY r.id
ORDER BY r.started_at DESC;


-- ============================================================
-- 6. CAMPAIGNS TABLE
-- ============================================================
CREATE TABLE IF NOT EXISTS campaigns (
  id              SERIAL PRIMARY KEY,
  campaign_id     TEXT NOT NULL UNIQUE,
  campaign_name   TEXT,
  advertiser      TEXT,
  brand           TEXT,
  ad_format       TEXT,
  start_date      DATE,
  end_date        DATE,
  dsps            TEXT[],
  notes           TEXT,
  active          BOOLEAN DEFAULT TRUE,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_campaigns_id ON campaigns(campaign_id);

-- ============================================================
-- 7. LIVE DELIVERY TABLE
-- Ad-Ops weekly domain + impression report
-- ============================================================
CREATE TABLE IF NOT EXISTS live_delivery (
  id                  SERIAL PRIMARY KEY,
  campaign_id         TEXT NOT NULL,
  publisher_domain    TEXT NOT NULL,
  impressions         BIGINT NOT NULL DEFAULT 0,
  clicks              BIGINT DEFAULT 0,
  video_completes     BIGINT DEFAULT 0,
  video_complete_pct  NUMERIC(5,2) DEFAULT 0,
  week_start          DATE NOT NULL,
  uploaded_at         TIMESTAMPTZ DEFAULT NOW(),
  notes               TEXT,
  UNIQUE(campaign_id, publisher_domain, week_start)
);

CREATE INDEX IF NOT EXISTS idx_ld_campaign ON live_delivery(campaign_id);
CREATE INDEX IF NOT EXISTS idx_ld_domain   ON live_delivery(publisher_domain);
CREATE INDEX IF NOT EXISTS idx_ld_week     ON live_delivery(week_start);

-- ============================================================
-- v_campaign_summary — impression-weighted Gnomon Score per campaign
-- ============================================================
-- gnomon_score_weighted: campaign Gnomon Score weighted by actual delivered impressions
-- Each domain's score is multiplied by its impression volume then divided
-- by total impressions. High-volume low-Gnomon Score domains drag it down correctly.
-- gnomon_score_unweighted: simple slot average kept for reference only.
-- ============================================================
-- (See full view definition applied directly to Railway PostgreSQL)
-- Run: SELECT * FROM v_campaign_summary;
