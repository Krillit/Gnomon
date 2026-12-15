# 06 The score: weights, gates and bands

The Gnomon Score is optional. The measures are the primary output. The default score is an example, and it is not validated.

## The parts

The tag calculates five parts, each from 0 to 100:

| Part | How the tag calculates it |
| --- | --- |
| Time | (1 − e^(−t / `timeCurveSeconds`)) × 100, where t is focused in-view seconds. Maximum 100. |
| Visibility | From the average visibility, with linear interpolation between the breakpoints below. |
| Active | 100 if the tab is active and the window has focus, else 0. |
| Session | 100 for one visible session, 70 for two, 40 for three or more. |
| Premium | 100 if the impression met the Gnomon Premium standard, else 0. |

The score is the weighted sum of the five parts, rounded to an integer. Then the gates apply.

## The defaults

The defaults are in `config/scoring.defaults.json`.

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

## The gates

1. If the impression does not meet the MRC standard, the score is `floors.notMrc` (default 0).
2. If the impression meets the MRC standard but not the Gnomon Premium standard, the score is not more than `floors.mrcNotPremiumCap` (default 40).

The gates make viewability a condition for the score. They are also a weighting choice.

## The bands

| Band | Default range |
| --- | --- |
| Premium | 80 and above |
| High | 60 to 79 |
| Moderate | 30 to 59 |
| Low | 10 to 29 |
| Negligible | Below 10 |

Note: `scanner/update_view.sql` writes the band limits into the view. These limits are 80, 60, 30 and 10. `scanner/ingest_delivery.py` rebuilds the view. It uses the band limits from the scoring file. If you change the bands, run `scanner/ingest_delivery.py` to apply them to the view.

## How to change the weights

**Scanner.** The scanner reads `config/scoring.defaults.json` through `scanner/scoring.py`. To use another file, set `GNOMON_SCORING_FILE` to its path.

**Tag.** The tag does not read the file. It keeps a copy in `defaultConfig.scoring` in `src/gnomon.js`. To override it for one page, set `scoring` in `window.GNOMON_CONFIG`:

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

## Keep the tag and the scanner in sync

The file and the copy in the tag are kept in sync by hand. When you change one, change the other. Then rebuild the minified tag:

```bash
npx terser src/gnomon.js -o dist/gnomon.min.js -c -m
```

If the Worker serves the tag at `/snippet`, copy the minified file into `SNIPPET_JS` in `worker/index.js`, and deploy the Worker again.

Even with the same weights, the scanner and the tag calculate parts differently (see [Chapter 05](05-what-gnomon-measures.md)).

## The reporting rule

- Report the measures first.
- Report the measurement rate.
- Mark each figure as live or modelled.
- If you report a score, publish its weights, gates and band limits with it.

## Sources

- Gnomon code at f8036ed: `config/scoring.defaults.json`, `src/gnomon.js`, `scanner/scoring.py`, `scanner/scanner_v2.py`, `scanner/update_view.sql`, `scanner/ingest_delivery.py`, README.

Next: [07 Leverage points](07-leverage-points.md)
