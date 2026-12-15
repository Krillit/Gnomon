# 10 Set-up, deployment and operations

The sections below come from the repository README at commit f8036ed. The commands, variable names, paths and tables are unchanged.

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

Open `test/test-page.html` in a browser. The page loads `src/gnomon.js`. Click **Allow measurement**. Then scroll the sample ad. Switch tabs. Watch the debug panel. On that page, `debug` is true and `consentMode` is `custom`. Consent details are in [Chapter 09](09-consent-and-privacy.md).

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

## Scoring configuration

To change the weights, see [Chapter 06](06-score.md).

## Operations checklist

- Count distinct `impression_id` values for impression counts. See [Chapter 05](05-what-gnomon-measures.md).
- Record the commit and the scoring defaults with each report.
- Mark live data and modelled data separately.
- Review the consent and privacy points in [Chapter 09](09-consent-and-privacy.md) before you deploy.
- Keep `.env` and the dashboard secrets out of git.

## Other documents in the repository

| File | Content |
| --- | --- |
| `AD_OPS_GUIDE.md` | Tag formats for ad servers and exchanges |
| `test/TESTING.md` | Test notes |
| `worker/README.md`, `worker/QUICKSTART.md` | Worker notes |
| `worker/GOOGLE_SHEET_SETUP.md` | Optional Google Sheet set-up |
| `scanner/README.md` | Scanner notes |

## Sources

- Gnomon README at f8036ed: https://github.com/Krillit/Gnomon/tree/f8036ed
