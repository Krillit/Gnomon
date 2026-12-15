# Gnomon Score Scanner — Modelled Attention at Scale

## Overview

This scanner is the second measurement path for the Gnomon Score.

There are two ways Gnomon Score data is collected:

| Path | Method | Data Store | Coverage |
|------|--------|------------|----------|
| **Path A — Live JS Tag** | gnomon.min.js fires on real user impressions | **Supabase** (raw_data table) | Campaigns with JS tag deployed |
| **Path B — Modelled Scanner** | Headless Playwright browser visits publisher pages, detects slots, applies Gnomon Score formula | **Railway PostgreSQL** | Any web publisher, pre-campaign or pixel-only |

These two paths are complementary — not competing. Together they give you full coverage.

---

## Path A — Live JS Tag (Supabase)

### How it works

The JS snippet (`dist/gnomon.min.js`) is embedded alongside the ad creative on the publisher page. It runs in the real user's browser and measures actual attention signals in real time:

```
Real User Browser
  └── gnomon.min.js
        ├── Intersection Observer   → exact visibility % as user scrolls
        ├── Page Visibility API     → tab active / hidden (did user switch tabs?)
        ├── Focus/Blur events       → window focused / blurred
        ├── Time-in-view calculator → accumulates only when all signals are true
        └── sendBeacon() on unload  → POST to Cloudflare Worker
                │
                ▼
        Cloudflare Worker
                │
                ▼
        Supabase PostgreSQL
        └── raw_data table (one row per beacon; impressions_v is one row per impression)
```

### What Supabase raw_data contains

One row per beacon. A long view adds heartbeat rows. Count impressions from `impressions_v` (one row per `impression_id`, greatest `attentive_seconds`). Key columns:

| Column | Description |
|--------|-------------|
| impression_id | Unique ID per impression (alp_xxxxx) |
| campaign_id | Campaign the impression belongs to |
| placement_id | Specific placement / IO |
| creative_id | Creative served |
| publisher_domain | Domain where the ad ran |
| timestamp_served | When the ad was served |
| total_time_in_view_sec | Actual measured seconds in view |
| max_visibility_pct | Peak visibility % recorded |
| tab_active | Was the tab active? |
| window_focused | Was the window focused? |
| viewable_mrc | Met MRC standard (50% for 1s)? |
| viewable_gnomon_premium | Met Gnomon Premium (75% for 2s)? |
| attention_score | Final Gnomon Score 0–100 |
| attention_band | Premium / High / Moderate / Low / Negligible |
| beacon_type | js (measured) or pixel (delivery only) |
| delivered_impression | 1 on every beacon. Summing it counts beacons, not impressions. |
| measured_impression | 1 only for JS tag beacons (0 for pixel). Take one value per impression_id. |

### Limitations of Path A

- Only works on domains where the JS tag has been deployed
- No data before the campaign goes live — cannot score publishers pre-campaign
- Pixel-only publishers (e.g. The Times) send beacons with `measured_impression = 0` — delivery tracked, no attention data
- Dependent on Ad Ops deploying Format A or B tags, not the pixel (Format C)
- ~5% measurement rate currently due to some campaigns using pixel tags — see AD_OPS_GUIDE.md

---

## Path B — Modelled Scanner (Railway)

### How it works

A headless Playwright browser visits each publisher page, scrolls to trigger lazy-loaded ads, then runs JavaScript to detect every ad slot on the page. The Gnomon Score formula is then applied using device-based priors (dwell time, scroll decay) to produce a modelled score.

```
Scanner (your laptop or VPS)
  └── Playwright headless Chromium
        ├── Navigate to publisher URL
        ├── Scroll page (triggers lazy-load ads)
        ├── Inject slot scanner JS
        │     ├── Strategy 1: style-dimension matching (970x250, 300x600, etc.)
        │     ├── Strategy 2: GPT div ID prefix (div-gpt-ad*)
        │     ├── Strategy 3: custom IDs (aps-, dfp-, ad-slot-)
        │     └── Strategy 4: video element detection (ratio heuristics)
        └── Apply Gnomon Score formula to each slot
                │
                ▼
        Railway PostgreSQL
        └── modeled_placements table (one row per slot)
```

### What Railway modeled_placements contains

One row per ad slot per scan. Key columns:

| Column | Description |
|--------|-------------|
| campaign_id | Campaign or discovery scan ID |
| publisher_domain | Domain scanned |
| ad_format | DISPLAY or VIDEO |
| ad_size | e.g. 300x600, 970x250 |
| fold_position | above / below the fold |
| fold_depth_pct | How far down the page (0% = top, 100% = bottom) |
| gnomon_score | Modelled Gnomon Score 0–100 |
| gnomon_score_reach_adjusted | Gnomon Score × scroll reach probability (most honest number) |
| gnomon_band | Premium / High / Moderate / Low / Negligible |
| viewable_mrc | Would it meet MRC standard? |
| viewable_gnomon_premium | Would it meet Gnomon Premium? |
| measurement_method | Always 'modeled' — never conflate with live data |
| run_id | Links back to scan_runs table for job tracking |

### Gnomon Score Formula (exact — same as JS tag v0.3.1)

```
time_score       = min(100, (1 - exp(-time/5)) * 100)    weight: 40%
visibility_score = <50%→0, 50%→30, 75%→60, 100%→100     weight: 25%
active_score     = tab_active AND window_focused ? 100:0  weight: 20%
session_score    = 1 session→100, 2→70, 3+→40            weight: 10%
premium_bonus    = gnomon premium met ? 100 : 0           weight:  5%

Floors:
  Not MRC viewable (vis<50% or time<1s display/<2s video) → Gnomon Score = 0
  MRC met but not Gnomon Premium                          → Gnomon Score capped at 40
  Gnomon Premium met (vis≥75%, time≥2s display/3s video) → uncapped

Video caps (outstream autoplay muted = lower attention):
  Muted confirmed → Gnomon Score ≤ 35
  Muted unknown   → Gnomon Score ≤ 50
  Instream user-initiated → no cap

Density penalty:
  Gnomon Score -= min(25, (num_ads - 1) × 3) × 0.3
```

### What modelled scores mean vs live scores

| Dimension | Live (Supabase) | Modelled (Railway) |
|-----------|----------------|-------------------|
| Data source | Real user browser | Headless bot browser |
| Dwell time | Actually measured (seconds) | Prior estimate (4s display, 5s video) |
| Visibility | Intersection Observer — exact % | Estimated from element dimensions |
| Tab/window state | Real user behaviour | Assumed active (best case) |
| Session context | Real session depth | Always 1 (first session) |
| Scroll depth | Real user scroll | Decay probability model |
| Accuracy | Ground truth | Directional benchmark |
| Use case | Campaign reporting | Pre-campaign scoring, supply curation |

**The modelled score is a ceiling estimate.** Real users scroll faster on mobile, switch tabs, and leave pages early. The `gnomon_score_reach_adjusted` column applies scroll decay to give the most honest modelled number.

### When to use which path

- **Evaluating a new publisher before buying** → Path B (modelled)
- **Reporting campaign attention to a client** → Path A (live JS tag)
- **Pixel-only publisher — no JS tag possible** → Path B (modelled, label clearly)
- **Comparing modelled prediction vs actual delivery** → join both on campaign_id + publisher_domain
- **Scaling to 100+ publishers for supply curation** → Path B (batch scanner)

---

## Cross-System Join (Modelled vs Live)

The two databases can be compared using two shared keys:

```sql
-- Example: compare modelled Gnomon Score vs live Gnomon Score for the same campaign + domain
-- Run this with a Postgres foreign data wrapper or in your reporting layer

-- Railway (modelled):
SELECT publisher_domain, campaign_id, AVG(gnomon_score) AS modelled_aas
FROM modeled_placements
WHERE campaign_id = 'your_campaign_id'
GROUP BY publisher_domain, campaign_id;

-- Supabase (live). impressions_v is one row per impression_id.
-- attentive_seconds there is the greatest value, not a sum of heartbeats.
SELECT publisher_domain, campaign_id, AVG(attention_score) AS live_score
FROM impressions_v
WHERE campaign_id = 'your_campaign_id'
  AND measured_impression = 1
GROUP BY publisher_domain, campaign_id;

-- Join key: campaign_id + publisher_domain
```

This comparison tells you:
- How accurate modelled scores are as predictors of real attention
- Which publishers over-perform vs their modelled baseline
- Which publishers under-perform (potentially fraudulent or low-quality traffic)

---

## Railway Database Schema

Five tables + five reporting views:

```
domains                 — master publisher registry
scan_runs               — job-level tracking per batch
scan_errors             — failed crawl log with reason
modeled_placements      — slot-level Gnomon Score results (core data)
domain_scores_daily     — daily aggregated roll-up per domain

v_domain_ranking        — all domains ranked by Gnomon Score, last 7 days
v_device_comparison     — desktop vs mobile vs tablet per domain
v_time_window_comparison — morning vs midday vs evening
v_modelled_for_comparison — Railway side ready for Supabase join
v_scan_health           — scan run health dashboard
```

Apply schema:
```bash
psql $DATABASE_URL -f railway-schema.sql
```

---

## Setup

### Requirements

```bash
pip install playwright psycopg2-binary python-dotenv
python3 -m playwright install chromium
```

### Environment

Create a `.env` file in this directory (never commit this):

```
DATABASE_URL=postgresql://postgres:PASSWORD@shuttle.proxy.rlwy.net:PORT/railway
```

### Running the scanner

```bash
# Scan a CSV of domains
python3 scanner.py domains.csv campaign_id_here

# Scan specific domains inline
python3 scanner.py example-news.co.uk,example.org,example.com campaign_id_here

# Discovery scan (no specific campaign)
python3 scanner.py domains.csv discovery_Q2_2026
```

### Consent simulation

The scanner does not set consent cookies. It does not inject a consent stub.

`--simulate-consent` is off by default. Add it only when you need advertisements that stay behind a consent banner.

This flag writes a false consent signal. Do not use it on a page where a real person must choose. Scores from this mode are modelled. They are not a record of user consent.

```bash
python3 scanner_v2.py example-news.co.uk advertiser_a_campaign --device desktop --simulate-consent
```

### CSV format

```
example-news.co.uk
example.org
example.com
example-tools.example
```

One domain per line. No header row needed. `http://` prefix optional — scanner adds it automatically.

---

## Domain Coverage

The scanner works on web inventory only:

| Publisher type | Scanner works? | Notes |
|---------------|----------------|-------|
| Standard web (GPT/GAM) | Yes | Strategy 2: div-gpt-ad detection |
| Custom slot IDs | Yes | Strategy 3: aps-, dfp-, ad-slot- |
| Style-dimension ads | Yes | Strategy 1: inline width/height |
| Video players (outstream/instream) | Yes | Strategy 4: ratio + selector heuristics |
| Bot-protected sites | No | Bot wall blocks the headless browser |
| Canvas-based app | No | Ads drawn inside a canvas — DOM blind |
| Native iOS/Android app | No | No DOM — requires SDK instrumentation |

Domains that can't be scanned should be registered in the `domains` table with the appropriate `scan_method` value so the scanner skips them cleanly.

---

## Viewing Data

Connect to Railway PostgreSQL via TablePlus:

```
Host:     shuttle.proxy.rlwy.net
Port:     [your port]
User:     postgres
Database: railway
```

Start with `v_domain_ranking` — it gives you the full cross-domain attention benchmark at a glance.

---

## Ingesting Ad-Ops Delivery Data

Each week Ad-Ops exports a domain report and sends it as a CSV. Run one command to ingest it:

```bash
python3 ingest_delivery.py "week-18.csv" advertiser_a_campaign 2026-04-28
```

### What Ad-Ops need to send

Two required columns, rest optional:

```
Domain, Impressions, Clicks, Video Complete, Video Complete %
example-news.co.uk, 786958, 616, 671202, 85.29%
example-news.co.uk, 625929, 8, 655715, 104.76%
```

- One row per domain
- Comma-formatted numbers are fine ("786,958")
- Header row optional
- UNKNOWN and Total rows skipped automatically
- Duplicate domain rows (different formats) are summed automatically

### What the ingester does

1. Reads and deduplicates the CSV
2. Writes to `live_delivery` table in Railway (data only, CSV is discarded)
3. Prints the full delivery vs Gnomon Score table immediately:
   - Impressions delivered per domain
   - Gnomon Score from modelled scanner
   - Attention impressions (impressions × Gnomon Score/100)
   - Attention share % (which domains are actually delivering attention)

### Viewing in TablePlus

Open `v_delivery_vs_gnomon` view — this is the main reporting table.
Columns to focus on:
- `impressions` — what was delivered
- `gnomon_score` — modelled attention score
- `gnomon_band` — Premium / High / Moderate / Low / Negligible
- `attention_impressions` — impressions × Gnomon Score/100 (quality-adjusted volume)
- `attention_share_pct` — this domain's share of total campaign attention
- `impression_share_pct` — this domain's share of total impressions

The gap between `impression_share_pct` and `attention_share_pct` is the signal.
A domain with 11% impression share and 0% attention share is burning budget.

---

## Scheduling

To run daily automatically, use the Hermes cron system or deploy as a Railway cron job.

Recommended cadence for production:
- Desktop scan: daily at 09:00
- Mobile scan: daily at 09:30 (when device profiles are extended)
- Evening rescan: 20:00 (highest dwell time window)
