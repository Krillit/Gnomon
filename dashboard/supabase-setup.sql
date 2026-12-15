-- ============================================================
-- Gnomon Dashboard — Supabase SQL Setup
-- ============================================================
-- Run sql/raw_data.sql first so the raw_data table exists.
-- Run this ONCE in your Supabase SQL Editor before using the dashboard.
-- How: supabase.com → your project → SQL Editor → New query → paste → Run
-- ============================================================


-- 1. SUMMARY STATS
CREATE OR REPLACE FUNCTION get_dashboard_summary(start_ts timestamptz, end_ts timestamptz)
RETURNS json AS $func$
  SELECT json_build_object(
    'total_beacons',    COUNT(*),
    'total_delivered',  SUM(delivered_impression),
    'total_measured',   SUM(measured_impression),
    'measurement_rate', ROUND(
      SUM(measured_impression)::numeric / NULLIF(SUM(delivered_impression), 0) * 100, 1
    ),
    'avg_gnomon_score', ROUND(
      AVG(CASE WHEN measured_impression = 1 THEN attention_score END)::numeric, 1
    ),
    'mrc_viewability', ROUND(
      SUM(CASE WHEN viewable_mrc = true THEN 1 ELSE 0 END)::numeric
      / NULLIF(SUM(measured_impression), 0) * 100, 1
    )
  )
  FROM raw_data
  WHERE timestamp_served >= start_ts
    AND timestamp_served < end_ts
$func$ LANGUAGE sql SECURITY DEFINER;


-- 2. BEACON VOLUME OVER TIME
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
CREATE OR REPLACE FUNCTION get_gnomon_distribution(start_ts timestamptz, end_ts timestamptz)
RETURNS json AS $func$
  SELECT json_agg(row_to_json(t))
  FROM (
    SELECT
      attention_band,
      COUNT(*) AS count
    FROM raw_data
    WHERE timestamp_served >= start_ts
      AND timestamp_served < end_ts
      AND measured_impression = 1
    GROUP BY attention_band
    ORDER BY count DESC
  ) t
$func$ LANGUAGE sql SECURITY DEFINER;


-- 4. TAG HEALTH PER CAMPAIGN
CREATE OR REPLACE FUNCTION get_tag_health(start_ts timestamptz, end_ts timestamptz)
RETURNS json AS $func$
  SELECT json_agg(row_to_json(t))
  FROM (
    SELECT
      campaign_id,
      SUM(delivered_impression)  AS delivered,
      SUM(measured_impression)   AS measured,
      ROUND(
        SUM(measured_impression)::numeric / NULLIF(SUM(delivered_impression), 0) * 100, 1
      ) AS measurement_rate,
      MAX(timestamp_served)      AS last_beacon,
      SUM(CASE WHEN beacon_type = 'pixel'  THEN 1 ELSE 0 END) AS pixel_count,
      SUM(CASE WHEN beacon_type != 'pixel' THEN 1 ELSE 0 END) AS js_count,
      SUM(CASE
        WHEN campaign_id  IN ('camp_unknown', 'unknown')
          OR placement_id IN ('plc_unknown',  'unknown')
        THEN 1 ELSE 0
      END) AS unknown_ids,
      ROUND(
        SUM(CASE WHEN browser_support = true THEN 1 ELSE 0 END)::numeric
        / NULLIF(SUM(measured_impression), 0) * 100, 1
      ) AS browser_support_rate
    FROM raw_data
    WHERE timestamp_served >= start_ts
      AND timestamp_served < end_ts
    GROUP BY campaign_id
    ORDER BY SUM(delivered_impression) DESC
  ) t
$func$ LANGUAGE sql SECURITY DEFINER;


-- Grant the anon role permission to call these functions
GRANT EXECUTE ON FUNCTION get_dashboard_summary    TO anon;
GRANT EXECUTE ON FUNCTION get_beacon_volume        TO anon;
GRANT EXECUTE ON FUNCTION get_gnomon_distribution  TO anon;
GRANT EXECUTE ON FUNCTION get_tag_health           TO anon;
