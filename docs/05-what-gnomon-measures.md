# 05 What Gnomon measures and how

## The measure

Gnomon measures **focused in-view seconds**. The tag adds time, on a 250 ms ticker, only when all three conditions are true:

1. The advertisement is at least 75% in view. The default `visibilityThreshold` is 0.75. You can change it.
2. The tab is active.
3. The window has focus.

The code calls this measure "attentive seconds". The database field is `attentive_seconds`. The names mean the same measure. The measure describes the state of a browser. It does not describe gaze.

APT is focused in-view seconds × 1,000.

## The two arms

| Arm | Component | Data | Label |
| --- | --- | --- | --- |
| Live | JavaScript tag `src/gnomon.js` (v0.4.0) | Measured in real browsers | Live |
| Modelled | Scanner `scanner/scanner_v2.py` (v2.1) | Estimated from page geometry and device priors | Modelled (`measurement_method` default `modeled`) |

## The live arm

1. The tag loads beside the advertisement.
2. The tag creates an `impression_id`. The id starts with `gnm_`.
3. An IntersectionObserver reports the visible share of the advertisement.
4. The Page Visibility API and focus events report the tab and window state.
5. The tag counts focused in-view seconds and visible sessions. It records the peak continuous view and the maximum visibility.
6. The tag evaluates viewability:
   - MRC: maximum visibility at least 50%, and peak continuous view at least 1 s (display) or 2 s (video).
   - Gnomon Premium: maximum visibility at least 75%, and peak continuous view at least 2 s (display) or 3 s (video).
7. The tag calculates the optional Gnomon Score (see [Chapter 06](06-score.md)).
8. The tag sends beacons to the Worker.

### Beacons

- The tag sends a heartbeat every 30 seconds (`heartbeatInterval: 30000`).
- The tag sends a final beacon on `beforeunload`, on `pagehide`, or when the tab becomes hidden.
- The tag uses `navigator.sendBeacon`, with a `fetch` keepalive fallback.

Each beacon is a separate insert into the Supabase table `raw_data`. The Worker does not update an existing row. So one impression can create several rows. `attentive_seconds` is the total so far, not the new seconds only. Delivered, measured and impression counts are one per distinct `impression_id`. The view `impressions_v` keeps that one row, and it keeps the greatest `attentive_seconds`. The dashboard functions use this view.

### The flags

| Field | Value | Meaning |
| --- | --- | --- |
| `delivered_impression` | Always 1 | The tag ran for this impression. |
| `measured_impression` | 1 if the browser supports IntersectionObserver and Page Visibility, else 0 | The browser could measure. Not that the advertisement was seen. |
| `beacon_type` | `heartbeat`, `final`, or `pixel` | The type of beacon. |
| `page_url` | Origin and path by default | `pageUrlMode` can be `path`, `full` or `none`. See [Chapter 09](09-consent-and-privacy.md). |

The measurement rate is the count of measured impressions divided by the count of delivered impressions, from `impressions_v`.

The tag uses no cookies, no `localStorage` and no `sessionStorage`.

## The Worker

The Cloudflare Worker (`worker/index.js`) has three routes:

| Route | Purpose |
| --- | --- |
| `/snippet` | The measurement tag |
| `/beacon` | `POST` from the tag. Returns 204 |
| `/pixel` | A 1×1 image for platforms that cannot run JavaScript |

The Worker requires `impression_id`, `campaign_id`, `placement_id`, `creative_id` and `timestamp_served`. The `impression_id` must start with `gnm_` or `gnp_`. A pixel row has `measured_impression` 0 and `beacon_type` `pixel`.

The Worker writes to Supabase with the secrets `SUPABASE_URL` and `SUPABASE_ANON_KEY`.

## The modelled arm

The scanner opens pages in headless Chrome through the `browser-harness` CLI. It finds the advertisement slots and estimates the measures from the slot geometry.

The scanner differs from the tag in several ways:

| Item | Tag | Scanner |
| --- | --- | --- |
| Visibility | Observed continuously | Estimated from the slot height and the viewport height, then put in a bucket: 25, 50, 75 or 100 |
| Visibility score | Linear between the breakpoints | Steps: 0, 30, 60 or 100 |
| Time | Measured | A fixed dwell prior for each device and format |
| Active and session parts | Observed | Fixed at 100 |
| Extra rules | None | A density penalty, and caps for some video |

Device profiles:

| Device | Viewport | Dwell, display (s) | Dwell, video (s) | Scroll decay | Muted video cap |
| --- | --- | --- | --- | --- | --- |
| Desktop | 1280×720 | 4.0 | 5.0 | 0.70 | 50 |
| Mobile | 390×844 | 3.0 | 4.0 | 0.60 | 35 |
| Tablet | 768×1024 | 3.5 | 4.5 | 0.65 | 40 |

A code comment says that the scanner formula is an "exact replica" of the tag at v0.3.1. The table shows that the two formulas are not the same. Treat scanner scores and tag scores as different measures.

`scanner/README.md` calls the modelled score "a ceiling estimate". Use modelled scores to compare pages before a campaign. Do not use them as a record of what users did.

The scanner does not suppress a consent notice unless you set `--simulate-consent`. See [Chapter 09](09-consent-and-privacy.md).

The campaign view `v_delivery_vs_gnomon` joins delivery data to modelled scores. The column `attention_impressions` is delivered impressions × modelled average score / 100. It is a modelled figure.

## Sources

- Gnomon code at f8036ed: `src/gnomon.js`, `worker/index.js`, `dashboard/supabase-setup.sql`, `scanner/scanner_v2.py`, `scanner/README.md`, `scanner/update_view.sql`.
- W3C, Intersection Observer: https://www.w3.org/TR/intersection-observer/
- W3C, Page Visibility: https://www.w3.org/TR/page-visibility-2/

Next: [06 The score: weights, gates and bands](06-score.md)
