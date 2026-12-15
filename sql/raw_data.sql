-- Gnomon raw_data table.
-- Run this once in Supabase (SQL Editor) before the Worker writes a beacon.
-- Columns match the tag payload in src/gnomon.js (buildPayload)
-- and the pixel payload in worker/index.js.
-- Pixel rows leave attentive_seconds, snippet_version, tab_active,
-- and window_focused null.

CREATE TABLE IF NOT EXISTS raw_data (
  id                        bigserial PRIMARY KEY,
  impression_id             text,
  campaign_id               text,
  placement_id              text,
  creative_id               text,
  publisher_domain          text,
  device_type               text,
  page_url                  text,
  timestamp_served          timestamptz,
  timestamp_first_view      timestamptz,
  timestamp_last_view       timestamptz,
  total_time_in_view_sec    double precision,
  peak_continuous_view_sec  double precision,
  max_visibility_pct        double precision,
  avg_visibility_pct        double precision,
  visibility_sessions       integer,
  tab_active                boolean,
  tab_hidden_duration_sec   double precision,
  window_focused            boolean,
  viewable_mrc              boolean,
  viewable_gnomon_premium   boolean,
  viewable_groupm           boolean,
  attention_score           double precision,
  attention_band            text,
  attentive_seconds         double precision,
  ad_load_type              text,
  beacon_type               text,
  browser_support           boolean,
  consent_status            text,
  snippet_version           text,
  delivered_impression      integer,
  measured_impression       integer,
  ad_size                   text,
  time_to_first_view_sec    double precision,
  received_at               timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS raw_data_received_at_idx ON raw_data (received_at);
CREATE INDEX IF NOT EXISTS raw_data_campaign_id_idx ON raw_data (campaign_id);

-- Delete rows older than the retention interval.
-- Default is 13 months. Pass another interval to change it:
--   SELECT gnomon_delete_expired_raw_data(interval '6 months');
CREATE OR REPLACE FUNCTION gnomon_delete_expired_raw_data(
  retention interval DEFAULT interval '13 months'
) RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
  deleted_count bigint;
BEGIN
  DELETE FROM raw_data
  WHERE received_at < now() - retention;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

-- Example schedule. Enable pg_cron in the database first, then run:
--
-- SELECT cron.schedule(
--   'gnomon-raw-data-retention',
--   '0 3 * * *',
--   $$SELECT gnomon_delete_expired_raw_data(interval '13 months');$$
-- );
--
-- Change the interval in that statement to keep rows for a different period.
-- Supabase: Database → Extensions → pg_cron, then run the statement in the SQL Editor.
