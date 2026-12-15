# 04 Unwritten rules and common misunderstandings

These rules are not secret. They follow from how metrics are defined and sold. They are easy to miss, because reports rarely state them.

## Rule 1: A score is a weighting choice

A composite score combines several measures with weights. The measures are observations. The weights are a decision.

Change the weights, and the score changes, while the observations stay the same. Two vendors can record the same seconds and report different scores.

**What to do:** Ask for the measures behind the score. Ask for the weights, the gates and the band limits. Then you can rebuild the score, or build your own.

## Rule 2: Viewability is a necessary condition, not attention

An advertisement that was not viewable could not have been seen. An advertisement that was viewable could have been seen. Neither statement says that a person looked at it.

The MRC standard describes an opportunity to see. Attention needs more evidence, and that evidence is harder to collect.

**What to do:** Treat viewability as a filter. Do not treat it as a result for attention.

## Rule 3: The measurement rate matters

A result is valid only for the impressions that were measured. If a method measures 40% of the impressions, the result describes those 40%. The other 60% are unknown.

Unmeasured impressions are not random in every case. A tag can fail more often in some environments, such as cross-domain iframes or pixel-only platforms (see [Chapter 03](03-information-asymmetries.md)).

**What to do:** Ask for the measurement rate with every result. Ask how the rate is defined. In Gnomon, the rate is measured impressions divided by delivered impressions, and "measured" means that the browser supported the APIs.

## Rule 4: The modelled share matters

A report can mix measured values and modelled values. The modelled share tells you how much of the result is an estimate.

**What to do:** Ask for live and modelled values in separate columns. Ask which model supplied the modelled values.

## Rule 5: The denominator changes the rate

A rate needs a denominator. Common denominators are:

- All served impressions.
- Measurable impressions.
- Measured impressions.
- Viewable impressions.

The same numerator gives a different rate for each denominator. A viewable rate over measurable impressions is usually higher than a viewable rate over served impressions, because unmeasurable impressions leave the denominator.

**What to do:** Write the denominator next to every rate. Compare rates only when they use the same denominator.

## Rule 6: A count is only as good as its counting point

As [Chapter 01](01-impression-path.md) shows, a win, a billable event and a render are different events. Counts from different points differ.

**What to do:** Ask which event a count records. Expect small discrepancies. Investigate large ones.

## Rule 7: Heartbeats can multiply rows

A tag can send more than one beacon for one impression. The Gnomon tag sends a heartbeat every 30 seconds and a final beacon. Each beacon becomes a separate row in `raw_data`. `attentive_seconds` on each row is the total so far.

The dashboard does not count those rows as impressions. The view `impressions_v` keeps one row per `impression_id`. It keeps the greatest `attentive_seconds`. Delivered and measured counts use that view.

**What to do:** Count distinct `impression_id` values when you need a count of impressions. See [Chapter 05](05-what-gnomon-measures.md).

## Why these rules stay unwritten

Each rule needs an explanation, and an explanation takes space in a report. A single score is easy to read and easy to sell. This is a structural reason for short reports. It is not evidence of intent. Short reports also help readers who do not need the detail.

The cost falls on the reader who must compare results. That reader needs the measures, the rates, the denominators and the labels.

## Sources

- MRC and IAB, Viewable Ad Impression Measurement Guidelines: https://www.mediaratingcouncil.org/
- IAB Tech Lab, OpenRTB 2.x implementation guidance, section 7.8: https://github.com/InteractiveAdvertisingBureau/openrtb2.x/blob/develop/implementation.md
- Gnomon code at f8036ed: `src/gnomon.js`, `dashboard/supabase-setup.sql`.

Next: [05 What Gnomon measures and how](05-what-gnomon-measures.md)
