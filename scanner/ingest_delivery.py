#!/usr/bin/env python3
"""
Gnomon — Delivery Data Ingester
-------------------------------------
Ingests Ad-Ops weekly domain report CSV into Railway PostgreSQL.

Handles a weekly domain delivery CSV:
  Domain, Impressions, Clicks, Video Complete, Video Complete %

Features:
  - Skips UNKNOWN and Total rows automatically
  - Deduplicates domain rows (sums impressions/clicks/video completes)
  - Strips www. prefix for consistent domain matching
  - Handles comma-formatted numbers ("786,958")
  - Shows delivery vs Gnomon Score table immediately after ingestion

Usage:
  python3 ingest_delivery.py report.csv campaign_id [week_start YYYY-MM-DD]

Examples:
  python3 ingest_delivery.py weekly-delivery.csv advertiser_a_campaign 2026-04-21
  python3 ingest_delivery.py delivery.csv advertiser_a_campaign
"""

import os, sys, csv
from datetime import date, timedelta
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from scoring import load_scoring
SCORING = load_scoring()
from collections import defaultdict

import psycopg2
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")
DATABASE_URL = os.environ["DATABASE_URL"]

SKIP_DOMAINS = {"unknown", "total", ""}


def last_monday():
    today = date.today()
    return today - timedelta(days=today.weekday())


def clean_domain(d):
    d = d.strip().lower()
    d = d.replace("https://", "").replace("http://", "")
    d = d.lstrip("www.").rstrip("/")
    return d


def clean_int(s):
    try:
        return int(str(s).strip().replace(",", "").replace(" ", "").split(".")[0])
    except (ValueError, AttributeError):
        return 0


def clean_pct(s):
    try:
        return float(str(s).strip().replace("%", ""))
    except (ValueError, AttributeError):
        return 0.0


def ingest(csv_path, campaign_id, week_start):

    # Aggregate by domain (handles duplicate rows = multiple formats)
    agg = defaultdict(lambda: {"impressions": 0, "clicks": 0,
                                "video_completes": 0, "video_complete_pct_vals": []})
    skipped = []
    raw_rows = 0

    with open(csv_path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        # Normalise column names — strip spaces, lowercase
        reader.fieldnames = [c.strip().lower().replace(" ", "_")
                             for c in (reader.fieldnames or [])]

        for row in reader:
            raw_rows += 1
            # Map flexible column names
            domain_raw = (row.get("domain") or row.get("site") or row.get("url") or "").strip()
            domain     = clean_domain(domain_raw)

            if domain in SKIP_DOMAINS or domain_raw.lower() in SKIP_DOMAINS:
                skipped.append(f"'{domain_raw}' — skipped (system row)")
                continue

            impr  = clean_int(row.get("impressions") or row.get("impression") or 0)
            clicks= clean_int(row.get("clicks") or row.get("click") or 0)
            vc    = clean_int(row.get("video_complete") or row.get("video_completes")
                              or row.get("completions") or 0)
            vc_pct= clean_pct(row.get("video_complete_%") or row.get("video_complete_pct")
                              or row.get("completion_rate") or 0)

            agg[domain]["impressions"]      += impr
            agg[domain]["clicks"]           += clicks
            agg[domain]["video_completes"]  += vc
            if vc_pct > 0:
                agg[domain]["video_complete_pct_vals"].append(vc_pct)

    if not agg:
        print("No valid rows found. Check CSV format.")
        sys.exit(1)

    # Write to Railway
    conn = psycopg2.connect(DATABASE_URL)
    cur  = conn.cursor()

    inserted = updated = 0

    for domain, vals in agg.items():
        # Average the VC% across duplicate rows
        vc_pct_list = vals["video_complete_pct_vals"]
        vc_pct_avg  = round(sum(vc_pct_list) / len(vc_pct_list), 2) if vc_pct_list else 0.0

        cur.execute("""
            INSERT INTO live_delivery
              (campaign_id, publisher_domain, impressions, clicks,
               video_completes, video_complete_pct, week_start)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (campaign_id, publisher_domain, week_start)
            DO UPDATE SET
              impressions        = EXCLUDED.impressions,
              clicks             = EXCLUDED.clicks,
              video_completes    = EXCLUDED.video_completes,
              video_complete_pct = EXCLUDED.video_complete_pct,
              uploaded_at        = NOW()
            RETURNING (xmax = 0) AS is_insert
        """, (campaign_id, domain,
              vals["impressions"], vals["clicks"],
              vals["video_completes"], vc_pct_avg,
              week_start))

        is_insert = cur.fetchone()[0]
        if is_insert: inserted += 1
        else:         updated  += 1

    conn.commit()

    # ============================================================
    # RESULTS — delivery vs Gnomon Score
    # ============================================================
    bands = SCORING["bands"]
    cur.execute(f"""
        SELECT
          d.publisher_domain,
          d.impressions,
          d.clicks,
          d.video_completes,
          d.video_complete_pct,
          ROUND(100.0 * d.impressions /
            NULLIF(SUM(d.impressions) OVER (PARTITION BY d.campaign_id, d.week_start),0),1)
                                                              AS impression_share_pct,
          m.avg_gnomon_overall,
          m.avg_gnomon_video,
          CASE
            WHEN COALESCE(m.avg_gnomon_overall,0) >= {int(bands['premium'])} THEN 'Premium'
            WHEN COALESCE(m.avg_gnomon_overall,0) >= {int(bands['high'])} THEN 'High'
            WHEN COALESCE(m.avg_gnomon_overall,0) >= {int(bands['moderate'])} THEN 'Moderate'
            WHEN COALESCE(m.avg_gnomon_overall,0) >= {int(bands['low'])} THEN 'Low'
            ELSE 'Negligible'
          END                                                  AS gnomon_band,
          ROUND((d.impressions * COALESCE(m.avg_gnomon_overall,0) / 100)::numeric, 0)
                                                              AS attention_impressions,
          ROUND(100.0 * (d.impressions * COALESCE(m.avg_gnomon_overall,0) / 100) /
            NULLIF(SUM(d.impressions * COALESCE(m.avg_gnomon_overall,0) / 100)
              OVER (PARTITION BY d.campaign_id, d.week_start),0),1)
                                                              AS attention_share_pct
        FROM live_delivery d
        LEFT JOIN (
          SELECT
            campaign_id,
            publisher_domain,
            ROUND(AVG(gnomon_score)::numeric,1)                  AS avg_gnomon_overall,
            ROUND(AVG(CASE WHEN ad_format='VIDEO' THEN gnomon_score END)::numeric,1) AS avg_gnomon_video
          FROM modeled_placements
          GROUP BY campaign_id, publisher_domain
        ) m ON m.campaign_id = d.campaign_id
           AND (m.publisher_domain = d.publisher_domain
             OR m.publisher_domain = 'www.' || d.publisher_domain
             OR 'www.' || m.publisher_domain = d.publisher_domain)
        WHERE d.campaign_id = %s AND d.week_start = %s
        ORDER BY d.impressions DESC
    """, (campaign_id, week_start))

    rows = cur.fetchall()

    # Totals
    cur.execute("""
        SELECT SUM(impressions), SUM(clicks), SUM(video_completes),
               COUNT(DISTINCT publisher_domain)
        FROM live_delivery
        WHERE campaign_id=%s AND week_start=%s
    """, (campaign_id, week_start))
    totals = cur.fetchone()
    cur.close(); conn.close()

    # ── PRINT ──
    print(f"\nIngested: {inserted} new | {updated} updated | {len(skipped)} skipped")
    for s in skipped: print(f"  SKIP: {s}")

    print(f"\n{'═'*100}")
    print(f"  {campaign_id.upper()} — DELIVERY vs GNOMON SCORE  |  w/c {week_start}")
    print(f"{'═'*100}")
    print(f"{'Domain':<35} {'Impressions':>12} {'Impr%':>6} {'Clicks':>7} {'VidComp':>8} {'VC%':>5} {'Gnomon Score':>5} {'Band':<12} {'Attn Impr':>10} {'Attn%':>6}")
    print(f"{'─'*100}")

    for r in rows:
        dom, impr, clicks, vc, vc_pct, impr_pct, score, score_video, band, attn_impr, attn_pct = r
        print(
            f"{dom:<35}"
            f" {impr:>12,}"
            f" {str(impr_pct or '—'):>6}"
            f" {clicks:>7,}"
            f" {vc:>8,}"
            f" {str(vc_pct)+'%':>5}"
            f" {str(score or '—'):>5}"
            f" {str(band):<12}"
            f" {f'{int(attn_impr):,}' if attn_impr else '—':>10}"
            f" {str(attn_pct or '—'):>6}"
        )

    print(f"{'─'*100}")
    print(f"  TOTAL{' '*30}{totals[0]:>12,}{'':>6}{totals[1]:>7,}{totals[2]:>9,}{'':>50}")
    print(f"{'═'*100}")
    print(f"\n  Domains: {totals[3]}  |  Raw CSV rows: {raw_rows}  |  Deduplicated: {len(agg)}")
    print(f"  Impressions = delivered  |  Attn Impr = Impressions × Gnomon Score/100  |  Attn% = share of campaign attention")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python3 ingest_delivery.py report.csv campaign_id [week_start YYYY-MM-DD]")
        sys.exit(1)

    csv_path    = sys.argv[1]
    campaign_id = sys.argv[2]
    week_start  = sys.argv[3] if len(sys.argv) > 3 else str(last_monday())

    print(f"Loading: {csv_path}")
    print(f"Campaign: {campaign_id}  |  Week: {week_start}")
    ingest(csv_path, campaign_id, week_start)
