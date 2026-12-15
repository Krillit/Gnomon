# 02 Where viewability and attention metrics come from, and who pays for them

## Viewability: a public standard

The Media Rating Council (MRC) and the IAB published the Viewable Ad Impression Measurement Guidelines. The standard gives an impression the status "viewable" when:

- **Display:** at least 50% of the pixels are in view for at least one continuous second.
- **Video:** at least 50% of the pixels are in view for at least two continuous seconds of playback.
- **Large display advertisements on desktop** (242,500 pixels or more): at least 30% of the pixels are in view for one continuous second.

The standard measures the opportunity to see. It does not measure attention.

Two details matter in practice:

- The **denominator** is usually the measurable impressions, not all served impressions. A viewable rate of 70% of measurable impressions is not 70% of delivered impressions.
- The **measured share** depends on where the tag can run. Some impressions cannot be measured. They are unmeasured, not non-viewable.

## Attention: no single agreed unit

Attention measurement has several methods:

- **Eye tracking** records where people look, usually in a panel or a laboratory.
- **Browser signals** record visibility, time in view, tab state, focus, scroll and interaction.
- **Panels plus models** calibrate browser signals against a panel, and then predict attention for other impressions.
- **Outcome links** relate a measure to brand or sales results.

The MRC and the IAB have published attention measurement guidelines. The guidelines give a framework and definitions. They do not make one attention metric mandatory.

So each vendor can define its own attention metric. Two metrics with the same name can combine different signals, different thresholds and different weights. A comparison of two scores is valid only when the definitions are the same.

## Who pays

Measurement costs money. The party that pays can shape what is measured and what is reported. The usual arrangements are structural:

| Arrangement | Who pays | Consequence |
| --- | --- | --- |
| Buyer-side verification | The advertiser or its agency | The vendor reports to the buyer. The publisher may not see the same data. |
| Sell-side measurement | The publisher | The publisher can show quality to buyers. The buyer may not be able to check the method. |
| Platform measurement | Included in the platform's service | The platform defines the metric and the report. |

The identity of the payer does not prove bias. Vendors submit to audits and accreditation, and many publish their methods. But the payer usually chooses the vendor, the metric and the scope of the report. The other side of the trade may see only the result.

## Panel plus model

A panel gives direct observation of a small group of people. A model extends the panel result to impressions that the panel did not see. The model is useful, because no panel can watch every impression.

The model is also an estimate. Its accuracy depends on how similar the new impressions are to the panel data. Reports rarely state the share of values that the model supplied, or the error of the model.

This is a point of complexity, and complexity has a cost for the reader. A reader who cannot separate measured values from modelled values cannot judge the result. The counter-view is also real: modelling is often the only practical method at scale, and a disclosed model is a legitimate method.

## Where Gnomon fits

Gnomon uses browser signals only. It records focused in-view seconds on live impressions, and it estimates values with a scanner. It does not use a panel. It reports live data and modelled data with separate labels. See [Chapter 05](05-what-gnomon-measures.md).

## Sources

- MRC and IAB, Viewable Ad Impression Measurement Guidelines: https://www.mediaratingcouncil.org/
- MRC, Attention Measurement Guidelines: https://www.mediaratingcouncil.org/
- IAB, attention resources: https://www.iab.com/

Next: [03 Information asymmetries](03-information-asymmetries.md)
