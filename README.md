# Gnomon

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://www.apache.org/licenses/LICENSE-2.0)

Gnomon is an open template for measuring ad attention. A small JavaScript tag records attentive seconds on a live impression. A Cloudflare Worker stores each beacon. A Python scanner can score a page before a campaign runs.

The 0–100 figure is the **Gnomon Score**. Attentive seconds and APT (attentive seconds × 1,000) are the time-based numbers. Quality bands are Premium, High, Moderate, Low, and Negligible.

Anyone can fork this repository, set their own Worker and database, and change the score weights.

Repository: https://github.com/Krillit/Gnomon

## Requirements

- Node.js, for rebuilding the snippet with `terser`
- A Cloudflare account, for the Worker
- Python 3, if you use the scanner (`psycopg2-binary`, `python-dotenv`, and either Playwright or Chrome)

## Set up

```bash
git clone https://github.com/Krillit/Gnomon.git
cd Gnomon
cp .env.example .env
```

Fill in `.env`. Do not commit it. The names are:

| Variable | Used by |
| --- | --- |
| `DATABASE_URL` | Scanner, against your Postgres |
| `GNOMON_SCORING_FILE` | Optional path to a scoring JSON file |
| `GNOMON_SNIPPET_URL` | Docs and tag generator host |
| `GNOMON_BEACON_URL` | Same host, `/beacon` |
| `GNOMON_PIXEL_URL` | Same host, `/pixel` |
| `SUPABASE_URL` | Worker secret and dashboard placeholder |
| `SUPABASE_ANON_KEY` | Worker secret and dashboard placeholder |
| `DASHBOARD_PASSWORD` | Dashboard gate placeholder |

Set the Worker secrets in the shell, not in git:

```bash
cd worker
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
```

The dashboard is a static page. Paste `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `DASHBOARD_PASSWORD` into the empty placeholders in `dashboard/index.html` when you deploy it, and do not commit those values.

## Run locally

Open `test/test-page.html` in a browser. The page loads `src/gnomon.js`. Scroll the sample ad, switch tabs, and watch the debug panel. Set `debug: true` in `window.GNOMON_CONFIG` on that page.

Point `beaconEndpoint` at your Worker, or leave the `YOUR_SUBDOMAIN` placeholder while you only want console output.

Rebuild the minified tag after you edit the source:

```bash
npx terser src/gnomon.js -o dist/gnomon.min.js -c -m
```

Copy the minified file into `SNIPPET_JS` in `worker/index.js` if the Worker should serve the new tag at `/snippet`.

## Deploy the Worker

```bash
cd worker
npx wrangler deploy
```

`wrangler.toml` names the Worker `gnomon`. Cloudflare serves it at `https://gnomon.<your-account-subdomain>.workers.dev`.

| Route | Purpose |
| --- | --- |
| `/snippet` | The measurement tag |
| `/beacon` | `POST` from the tag |
| `/pixel` | A 1×1 image for platforms that cannot run JavaScript |

Replace `YOUR_SUBDOMAIN` in tags with that host. `tools/tag-generator.html` builds a tag from `window.GNOMON_CONFIG`. `AD_OPS_GUIDE.md` describes the CM360, DV360, and exchange formats.

For modelled scores, apply `scanner/railway-schema.sql` to your Postgres, put `DATABASE_URL` in `.env` or `~/gnomon/.env`, and run:

```bash
python3 scanner/scanner_v2.py example-news.co.uk advertiser_a_campaign --device desktop
```

## Weights and bands

Defaults are in `config/scoring.defaults.json`. The tag copies those defaults into `defaultConfig.scoring` so it does not need to fetch a file on the publisher page. The scanner reads the JSON file. Set `GNOMON_SCORING_FILE` to use a different file.

Override the tag in the page config:

```html
<script>
window.GNOMON_CONFIG = {
  beaconEndpoint: 'https://YOUR_SUBDOMAIN.workers.dev/beacon',
  campaignId: 'advertiser_a_spring_202604',
  placementId: 'plc_example',
  creativeId: 'crv_example',
  adSize: '300x250',
  scoring: {
    weights: { time: 0.40, visibility: 0.25, active: 0.20, session: 0.10, premium: 0.05 },
    bands: { premium: 80, high: 60, moderate: 30, low: 10 }
  }
};
</script>
<script src="https://YOUR_SUBDOMAIN.workers.dev/snippet" async></script>
```

| Key | Default | Meaning |
| --- | --- | --- |
| `weights.time` | 0.40 | Time-in-view |
| `weights.visibility` | 0.25 | Average visibility |
| `weights.active` | 0.20 | Tab active and window focused |
| `weights.session` | 0.10 | How many times the ad entered view |
| `weights.premium` | 0.05 | Met the premium viewability standard |
| `bands.premium` | 80 | Score at or above this is Premium |
| `bands.high` | 60 | High |
| `bands.moderate` | 30 | Moderate |
| `bands.low` | 10 | Low. Below this is Negligible |
| `floors.notMrc` | 0 | Score when the MRC viewability standard is not met |
| `floors.mrcNotPremiumCap` | 40 | Cap when MRC is met and the premium standard is not |
| `timeCurveSeconds` | 5 | Divisor in the time-in-view curve |
| `visibilityScore.lowCutoff` | 50 | Visibility percent where the visibility score leaves zero |
| `visibilityScore.midCutoff` | 75 | Visibility percent of the middle breakpoint |
| `visibilityScore.atLow` | 30 | Score at `lowCutoff` |
| `visibilityScore.atMid` | 60 | Score at `midCutoff` |
| `visibilityScore.atHigh` | 100 | Score at 100% visibility |
| `sessionScores.one` | 100 | One view session |
| `sessionScores.two` | 70 | Two view sessions |
| `sessionScores.many` | 40 | Three or more |

## About the method

### What Gnomon measures

Gnomon measures focused in-view seconds. The tag adds time only when the advertisement is at least 75% in view, the tab is active, and the window has focus. You can change the 75% threshold. This measures the state of a browser, not gaze.

### The two arms

The live arm is a JavaScript tag that runs beside the advertisement. It records measured data: focused in-view seconds, visible share, tab and focus state, and visible sessions.

The modelled arm is a scanner. It opens the page in headless Chrome, finds the advertisement slots, and estimates the measures and the score from slot position and device priors, with a separate output for each device. Scanner data are modelled, not measured.

### The optional score

The measures are the primary output. The score is optional.

The default score has five parts: time in view, visibility, tab and window state, visible sessions, and the premium standard. The default weights are 0.40, 0.25, 0.20, 0.10 and 0.05. These defaults are an example only, and they are not validated.

Two gates apply. If the advertisement fails the MRC viewability standard, the score is 0. If it meets the MRC standard but not the premium standard, the score is not more than 40. The default band limits are 80 (premium), 60 (high), 30 (moderate) and 10 (low). Below 10, the band is negligible.

### Configuration

The defaults are in `config/scoring.defaults.json`. The scanner reads this file; set `GNOMON_SCORING_FILE` to use another file. The tag keeps a copy of the same defaults and does not read the file. To change the tag, set `scoring` in `window.GNOMON_CONFIG`, or change the copy and the file together.

### The reporting rule

Report the measures first. Report the measurement rate: measured impressions divided by delivered impressions. Mark each figure as live or modelled. If you report a score, publish its weights, gates and band limits with it.

### The paper

The paper *Advertising and Attention* gives the full method, its limits and a proposed calibration protocol. The protocol has not been run. A link to the paper will be added here when it is published.

## Licence

Copyright 2026 Gnomon contributors.

Gnomon is released under the [Apache License, Version 2.0](LICENSE). Attribution is in [NOTICE](NOTICE).
