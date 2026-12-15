# Gnomon

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://www.apache.org/licenses/LICENSE-2.0)

Gnomon is an open template that measures ad attention. A small JavaScript tag records attentive seconds on a live impression. A Cloudflare Worker stores each beacon. A Python scanner can score a page before a campaign runs.

The 0–100 figure is the **Gnomon Score**. Attentive seconds and APT (attentive seconds × 1,000) are the time-based numbers. The quality bands are Premium, High, Moderate, Low, and Negligible.

You can fork this repository. Then set your own Worker and database, and change the score weights.

Repository: https://github.com/Krillit/Gnomon

## Requirements

- Node.js, to rebuild the snippet with `terser`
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

Set the Worker secrets in the shell. Do not set them in git:

```bash
cd worker
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
```

The dashboard is a static page. When you deploy it, paste `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `DASHBOARD_PASSWORD` into the empty placeholders in `dashboard/index.html`. Do not commit those values.

## Run locally

Open `test/test-page.html` in a browser. The page loads `src/gnomon.js`. Click **Allow measurement**. Then scroll the sample ad. Switch tabs. Watch the debug panel. On that page, `debug` is true and `consentMode` is `custom`.

Point `beaconEndpoint` at your Worker. Alternatively, if you only want console output, keep the `YOUR_SUBDOMAIN` placeholder.

Rebuild the minified tag after you edit the source:

```bash
npx terser src/gnomon.js -o dist/gnomon.min.js -c -m
```

If the Worker must serve the new tag at `/snippet`, copy the minified file into `SNIPPET_JS` in `worker/index.js`.

## Deploy the Worker

```bash
cd worker
npx wrangler deploy
```

`wrangler.toml` gives the Worker the name `gnomon`. Cloudflare serves it at `https://gnomon.<your-account-subdomain>.workers.dev`.

| Route | Purpose |
| --- | --- |
| `/snippet` | The measurement tag |
| `/beacon` | `POST` from the tag |
| `/pixel` | A 1×1 image for platforms that cannot run JavaScript |

In tags, replace `YOUR_SUBDOMAIN` with that host. `tools/tag-generator.html` builds a tag from `window.GNOMON_CONFIG`. `AD_OPS_GUIDE.md` describes the CM360, DV360, and exchange formats.

For modelled scores, apply `scanner/railway-schema.sql` to your Postgres. Put `DATABASE_URL` in `.env` or `~/gnomon/.env`. Then run:

```bash
python3 scanner/scanner_v2.py example-news.co.uk advertiser_a_campaign --device desktop
```

## Consent and privacy

The tag does not record attentive seconds until you give consent.

The default `consentMode` is `tcf`.

In `tcf` mode, the tag waits for a TCF 2.2 signal.

The tag starts when purpose 1 and purpose 7 are true.

The tag also starts when `gdprApplies` is false.

If this signal does not arrive in 3 seconds, the tag does not start.

You can change this wait with `consentTimeoutMs`.

If the user gives consent after the wait, the tag starts at that time.

The tag does not count attentive seconds before consent.

After consent, the tag records the same signals as before.

In `custom` mode, the tag waits for `GNOMON_CONFIG.consent()`.

This function returns true, or a promise that resolves to true.

In `off` mode, the tag starts at once.

Use `off` only when GDPR and PECR do not apply.

You are responsible for that choice.

The tag stores the page origin and the page path.

The tag does not store the query or the fragment.

Set `pageUrlMode` to `full` to store the full address.

Set `pageUrlMode` to `none` to store no address.

The pixel always returns an image.

The pixel reads `consent`, `gdpr`, and `gdpr_consent`.

The pixel stores a row only when consent is valid, or when GDPR does not apply.

`PIXEL_REQUIRE_CONSENT` is true by default.

Set `PIXEL_REQUIRE_CONSENT` to `false` to store every pixel row.

Apply `sql/raw_data.sql` before the first beacon.

The default retention is 13 months.

You can change the retention interval.

The scanner does not send a consent signal.

The flag `--simulate-consent` sends a false consent signal.

Do not use this flag on a page where a person must choose.

The test page uses `custom` mode.

Click **Allow measurement** on the test page to start the tag.

## Weights and bands

The defaults are in `config/scoring.defaults.json`. The tag copies those defaults into `defaultConfig.scoring`. Thus, the tag does not fetch a file on the publisher page. The scanner reads the JSON file. To use a different file, set `GNOMON_SCORING_FILE`.

To override the tag, use the page config:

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

The modelled arm is a scanner. It opens the page in headless Chrome and finds the advertisement slots. It estimates the measures and the score from the slot position and the device priors. It gives a separate output for each device. Scanner data are modelled, not measured.

### The optional score

The measures are the primary output. The score is optional.

The default score has five parts: time in view, visibility, tab and window state, visible sessions, and the premium standard. The default weights are 0.40, 0.25, 0.20, 0.10 and 0.05. These defaults are an example only, and they are not validated.

Two gates apply. If the advertisement fails the MRC viewability standard, the score is 0. If it meets the MRC standard but not the premium standard, the score is not more than 40. The default band limits are 80 (premium), 60 (high), 30 (moderate) and 10 (low). Below 10, the band is negligible.

### Configuration

The defaults are in `config/scoring.defaults.json`. The scanner reads this file. To use another file, set `GNOMON_SCORING_FILE`. The tag keeps a copy of the same defaults and does not read the file. To change the tag, set `scoring` in `window.GNOMON_CONFIG`. Alternatively, change the copy and the file together.

### The reporting rule

Report the measures first. Report the measurement rate: measured impressions divided by delivered impressions. Mark each figure as live or modelled. If you report a score, publish its weights, gates and band limits with it.

## Licence

Copyright 2026 Gnomon contributors.

Gnomon is released under the [Apache License, Version 2.0](LICENSE). The attribution is in [NOTICE](NOTICE).
