# 09 Consent and privacy

This chapter describes the consent behaviour on `main` at commit [27b2d03](https://github.com/Krillit/Gnomon/tree/27b2d03). It is not legal advice. The operator of a deployment decides which legal basis applies.

## Storage on the device

The tag uses no cookies, no `localStorage` and no `sessionStorage`. It creates an `impression_id` in memory for each page load.

No storage does not by itself settle every privacy question. A beacon still sends data to a server.

## The consent gate

The tag does not record attentive seconds until consent allows it. After consent, the tag uses the same observers and the same score as before. The clock starts at the moment of consent. Time before consent is not counted.

`consentMode` in `window.GNOMON_CONFIG` has three values. The default is `tcf`.

### `tcf`

The tag waits for the TCF v2.2 `addEventListener` signal.

The tag starts when purpose 1 and purpose 7 are true.

The tag also starts when `gdprApplies` is false.

A signal with `eventStatus` `cmpuishown` does not start the tag.

If this signal does not arrive in 3 seconds, the tag does not start. You can change this wait with `consentTimeoutMs`.

If `__tcfapi` is already present, a later consent signal still starts the tag. If the CMP script itself appears only after the wait, the tag does not keep looking for it.

### `custom`

The tag waits for `GNOMON_CONFIG.consent()`.

This function returns true, or a promise that resolves to true.

The test page uses this mode. Click **Allow measurement** to start the tag.

### `off`

The tag starts at once.

Use `off` only when GDPR and PECR do not apply.

You are responsible for that choice.

## Page address

The default `pageUrlMode` is `path`. The tag stores the page origin and the path. It does not store the query or the fragment.

Set `pageUrlMode` to `full` to store the full address, cut at 200 characters.

Set `pageUrlMode` to `none` to store no address.

The pixel uses the same rule for the `url` parameter. The optional `pum` parameter selects `path`, `full` or `none`. The default is `path`.

## The pixel

The pixel always returns the image.

The pixel reads `consent`, `gdpr` and `gdpr_consent`.

The pixel stores a row only when consent is valid, or when GDPR does not apply. A missing `gdpr` value is treated as GDPR applying. `consent=0` does not store a row, even when the TC string would allow it.

`PIXEL_REQUIRE_CONSENT` is true by default. Set it to `false` to store every pixel row. Use `false` only when GDPR and PECR do not apply to that deployment.

## Retention

`sql/raw_data.sql` creates the `raw_data` table and the function `gnomon_delete_expired_raw_data`. The default retention is 13 months. You can pass another interval.

The pg_cron schedule in that file is commented out. The function does not run until you enable pg_cron and run the schedule statement.

## The scanner

The scanner does not set consent cookies and does not inject a consent stub.

`--simulate-consent` is off by default. The flag writes a false consent signal. Do not use it on a page where a person must choose.

## Sources

- IAB Europe, Transparency and Consent Framework: https://iabeurope.eu/transparency-consent-framework/
- IAB Europe, TCF v2.2 implementation FAQs: https://iabeurope.eu/tcf-faqs/
- Gnomon code at 27b2d03: `src/gnomon.js`, `src/consent-rules.js`, `worker/index.js`, `sql/raw_data.sql`, `scanner/scanner_v2.py`.

Next: [10 Set-up, deployment and operations](10-setup-and-operations.md)
