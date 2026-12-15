-- Delivery compared with the Gnomon Score.
CREATE OR REPLACE VIEW v_delivery_vs_gnomon AS
SELECT
    d.campaign_id,
    c.campaign_name,
    c.advertiser,
    c.brand,
    d.week_start,
    d.publisher_domain,
    d.device,
    d.impressions,
    d.clicks,
    d.video_completes,
    d.video_complete_pct,
    ROUND((100.0 * d.impressions::numeric) /
        NULLIF(SUM(d.impressions) OVER (PARTITION BY d.campaign_id, d.week_start, d.device), 0), 1
    ) AS impression_share_pct,
    COALESCE(m.avg_gnomon_overall,       0) AS gnomon_score,
    COALESCE(m.avg_gnomon_video,         0) AS gnomon_video,
    COALESCE(m.avg_gnomon_display,       0) AS gnomon_display,
    COALESCE(m.avg_gnomon_reach_adjusted,0) AS gnomon_score_reach_adjusted,
    CASE
        WHEN COALESCE(m.avg_gnomon_overall,0) >= 80 THEN 'Premium'
        WHEN COALESCE(m.avg_gnomon_overall,0) >= 60 THEN 'High'
        WHEN COALESCE(m.avg_gnomon_overall,0) >= 30 THEN 'Moderate'
        WHEN COALESCE(m.avg_gnomon_overall,0) >= 10 THEN 'Low'
        ELSE 'Negligible'
    END AS gnomon_band,
    COALESCE(m.pct_gnomon_premium, 0) AS pct_gnomon_premium,
    COALESCE(m.pct_mrc_viewable,   0) AS pct_mrc_viewable,
    ROUND((d.impressions::numeric * COALESCE(m.avg_gnomon_overall,0)) / 100, 0) AS attention_impressions,
    ROUND(
        (100.0 * (d.impressions::numeric * COALESCE(m.avg_gnomon_overall,0)) / 100) /
        NULLIF(
            SUM((d.impressions::numeric * COALESCE(m.avg_gnomon_overall,0)) / 100)
            OVER (PARTITION BY d.campaign_id, d.week_start, d.device),
        0), 1
    ) AS attention_share_pct,
    COALESCE(m.total_slots, 0) AS slots_scanned,
    m.last_scanned,
    m.device_matched
FROM live_delivery d
LEFT JOIN campaigns c ON c.campaign_id = d.campaign_id
LEFT JOIN (
    SELECT
        campaign_id,
        REPLACE(publisher_domain, 'www.', '') AS publisher_domain,
        device,
        TRUE AS device_matched,
        COUNT(*) AS total_slots,
        ROUND(AVG(gnomon_score), 1) AS avg_gnomon_overall,
        ROUND(AVG(CASE WHEN ad_format = 'VIDEO'   THEN gnomon_score END), 1) AS avg_gnomon_video,
        ROUND(AVG(CASE WHEN ad_format = 'DISPLAY' THEN gnomon_score END), 1) AS avg_gnomon_display,
        ROUND(AVG(gnomon_score_reach_adjusted), 1) AS avg_gnomon_reach_adjusted,
        ROUND(100.0 * SUM(CASE WHEN viewable_gnomon_premium THEN 1 ELSE 0 END)::numeric / COUNT(*), 1) AS pct_gnomon_premium,
        ROUND(100.0 * SUM(CASE WHEN viewable_mrc           THEN 1 ELSE 0 END)::numeric / COUNT(*), 1) AS pct_mrc_viewable,
        MAX(crawled_at) AS last_scanned
    FROM modeled_placements
    GROUP BY campaign_id, REPLACE(publisher_domain, 'www.', ''), device
) m ON (
    m.campaign_id = d.campaign_id
    AND m.publisher_domain = d.publisher_domain
    AND m.device = d.device
)
ORDER BY d.week_start DESC, d.device, d.impressions DESC;
