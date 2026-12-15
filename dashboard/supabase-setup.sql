-- ============================================================
-- Gnomon Dashboard — Supabase SQL Setup
-- ============================================================
-- Run sql/raw_data.sql first so the raw_data table exists.
-- Run this in the Supabase SQL Editor. Run it again after you pull
-- this impression-count fix. It replaces the summary functions.
-- How: supabase.com → your project → SQL Editor → New query → paste → Run
--
-- raw_data stores one row per beacon. A long view sends a heartbeat
-- every 30 seconds and a final beacon. Each row repeats
-- delivered_impression = 1 and the cumulative attentive_seconds.
-- Do not count those rows as impressions. Do not sum attentive_seconds.
--
-- impressions_v keeps one row per impression_id. It keeps the row with
-- the greatest attentive_seconds. On a tie it keeps a final beacon,
-- then the latest timestamp_served.
-- ============================================================


-- One row per impression. attentive_seconds is a running total.
CREATE OR REPLACE VIEW impressions_v AS
SELECT DISTINCT ON (impression_id) *
FROM raw_data
ORDER BY
  impression_id,
  attentive_seconds DESC NULLS LAST,
  CASE WHEN beacon_type = 'final' THEN 0 ELSE 1 END,
  timestamp_served DESC NULLS LAST;

GRANT SELECT ON impressions_v TO anon, authenticated;


-- 1. SUMMARY STATS
-- total_beacons counts beacon rows. Delivered, measured, the score,
-- and MRC viewability count impressions.
CREATE OR REPLACE FUNCTION get_dashboard_summary(start_ts timestamptz, end_ts timestamptz)
RETURNS json AS $func$
  SELECT json_build_object(
    'total_beacons', (
      SELECT COUNT(*)
      FROM raw_data
      WHERE timestamp_served >= start_ts
        AND timestamp_served < end_ts
    ),
    'total_delivered', COUNT(*) FILTER (WHERE delivered_impression = 1),
    'total_measured',  COUNT(*) FILTER (WHERE measured_impression = 1),
    'measurement_rate', ROUND(
      COUNT(*) FILTER (WHERE measured_impression = 1)::numeric
      / NULLIF(COUNT(*) FILTER (WHERE delivered_impression = 1), 0) * 100, 1
    ),
    'avg_gnomon_score', ROUND(
      AVG(attention_score) FILTER (WHERE measured_impression = 1)::numeric, 1
    ),
    'mrc_viewability', ROUND(
      COUNT(*) FILTER (WHERE measured_impression = 1 AND viewable_mrc = true)::numeric
      / NULLIF(COUNT(*) FILTER (WHERE measured_impression = 1), 0) * 100, 1
    )
  )
  FROM impressions_v
  WHERE timestamp_served >= start_ts
    AND timestamp_served < end_ts
$func$ LANGUAGE sql SECURITY DEFINER;


-- 2. BEACON VOLUME OVER TIME
-- This chart counts beacon rows. It does not count impressions.
CREATE OR REPLACE FUNCTION get_beacon_volume(start_ts timestamptz, end_ts timestamptz, bucket text DEFAULT 'hour')
RETURNS json AS $func$
  SELECT json_agg(row_to_json(t) ORDER BY t.period)
  FROM (
    SELECT
      DATE_TRUNC(bucket, timestamp_served) AS period,
      COUNT(*) AS count
    FROM raw_data
    WHERE timestamp_served >= start_ts
      AND timestamp_served < end_ts
    GROUP BY DATE_TRUNC(bucket, timestamp_served)
  ) t
$func$ LANGUAGE sql SECURITY DEFINER;


-- 3. GNOMON SCORE BAND DISTRIBUTION
-- One impression, from the row that impressions_v kept.
CREATE OR REPLACE FUNCTION get_gnomon_distribution(start_ts timestamptz, end_ts timestamptz)
RETURNS json AS $func$
  SELECT json_agg(row_to_json(t))
  FROM (
    SELECT
      attention_band,
      COUNT(*) AS count
    FROM impressions_v
    WHERE timestamp_served >= start_ts
      AND timestamp_served < end_ts
      AND measured_impression = 1
    GROUP BY attention_band
    ORDER BY count DESC
  ) t
$func$ LANGUAGE sql SECURITY DEFINER;


-- 4. TAG HEALTH PER CAMPAIGN
-- Delivered and measured are impression counts. Pixel and JS counts
-- are also impression counts, from the row that impressions_v kept.
CREATE OR REPLACE FUNCTION get_tag_health(start_ts timestamptz, end_ts timestamptz)
RETURNS json AS $func$
  SELECT json_agg(row_to_json(t))
  FROM (
    SELECT
      campaign_id,
      COUNT(*) FILTER (WHERE delivered_impression = 1) AS delivered,
      COUNT(*) FILTER (WHERE measured_impression = 1)  AS measured,
      ROUND(
        COUNT(*) FILTER (WHERE measured_impression = 1)::numeric
        / NULLIF(COUNT(*) FILTER (WHERE delivered_impression = 1), 0) * 100, 1
      ) AS measurement_rate,
      MAX(timestamp_served) AS last_beacon,
      COUNT(*) FILTER (WHERE beacon_type = 'pixel') AS pixel_count,
      COUNT(*) FILTER (WHERE beacon_type IS DISTINCT FROM 'pixel') AS js_count,
      COUNT(*) FILTER (WHERE
        campaign_id  IN ('camp_unknown', 'unknown')
        OR placement_id IN ('plc_unknown', 'unknown')
      ) AS unknown_ids,
      ROUND(
        COUNT(*) FILTER (WHERE measured_impression = 1 AND browser_support = true)::numeric
        / NULLIF(COUNT(*) FILTER (WHERE measured_impression = 1), 0) * 100, 1
      ) AS browser_support_rate
    FROM impressions_v
    WHERE timestamp_served >= start_ts
      AND timestamp_served < end_ts
    GROUP BY campaign_id
    ORDER BY COUNT(*) FILTER (WHERE delivered_impression = 1) DESC
  ) t
$func$ LANGUAGE sql SECURITY DEFINER;


-- Grant the anon role permission to call these functions
GRANT EXECUTE ON FUNCTION get_dashboard_summary    TO anon;
GRANT EXECUTE ON FUNCTION get_beacon_volume        TO anon;
GRANT EXECUTE ON FUNCTION get_gnomon_distribution  TO anon;
GRANT EXECUTE ON FUNCTION get_tag_health           TO anon;
