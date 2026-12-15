# 08 Limits of this method

Read this chapter before you use Gnomon results in a decision.

## Browser state, not gaze

Focused in-view seconds record that an advertisement was in view, in an active tab, with the window in focus. A person can look away from a window that has focus. A person can look at an advertisement that is less than 75% in view. The measure is a proxy for the opportunity to attend. It is not a measure of attention.

## The tag cannot run everywhere

Some platforms accept only pixels. Some render advertisements in cross-domain iframes. Some allow only listed vendors. Where the tag cannot run, Gnomon has no live data.

## The measured flag is about support

`measured_impression` is 1 when the browser supports IntersectionObserver and Page Visibility. It does not show that the advertisement was observed on the screen. The measurement rate can therefore be higher than the share of impressions that were actually observed.

## Rows are not impressions

The tag sends a heartbeat every 30 seconds and a final beacon. Each beacon is a separate row in `raw_data`. Impression counts do not add those rows. `impressions_v` keeps one row per `impression_id`, and attentive seconds are the greatest value on that impression, not a sum.

## Scanner differences

The scanner estimates visibility in buckets and uses fixed dwell priors. It fixes the active and session parts at 100. It also adds a density penalty and video caps. A code comment calls its formula an "exact replica" of the tag at v0.3.1, but the formulas differ. Do not compare a scanner score with a tag score as if they came from one method.

## Modelled is modelled

Scanner data are estimates from page geometry and device priors. `scanner/README.md` calls the modelled score "a ceiling estimate". The campaign view calculates `attention_impressions` from delivery and the modelled average score. Mark these figures as modelled.

## The scanner and consent notices

The scanner suppresses a consent notice only when you set `--simulate-consent`. That flag can change which advertisements load. See [Chapter 09](09-consent-and-privacy.md).

## The default score is not validated

The default weights, gates and bands are an example. No validation shows that they match human attention.

## Calibration has not been run

Gnomon has no calibration against observations of people. Until a calibration runs, and is tested on a holdout, treat the score as a relative index of browser state.

## Two copies of the defaults

The tag and the scanner can drift apart if someone changes one copy and not the other.

## Sources

- Gnomon code at f8036ed: `src/gnomon.js`, `worker/index.js`, `dashboard/supabase-setup.sql`, `scanner/scanner_v2.py`, `scanner/README.md`, `scanner/update_view.sql`.

Next: [09 Consent and privacy](09-consent-and-privacy.md)
