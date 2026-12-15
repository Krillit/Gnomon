# 00 Glossary

This manual uses these terms with these meanings.

| Term | Meaning |
| --- | --- |
| Impression | One advertisement served to one browser or device. An impression records delivery. It does not record that a person saw the advertisement. |
| Served impression | An impression that the ad server or the exchange counted as delivered. |
| Billable event | The event that the parties agreed to pay for. It can be a served impression, a rendered impression, or another event. |
| Discrepancy | A difference between the impression counts of two systems for the same campaign. |
| Viewability | The opportunity to see an advertisement. Under the MRC standard, at least 50% of a display advertisement is in view for one continuous second, or two continuous seconds for video. |
| Measurable impression | An impression on which the measurement method could run. |
| Measurement rate | Measured impressions divided by delivered impressions. |
| Focused in-view seconds | The time that an advertisement is at least 75% in view, in an active tab, with the window in focus. This is the main measure of Gnomon. |
| Attentive seconds | Another name for focused in-view seconds. The code, the field `attentive_seconds`, and the README use this name. |
| APT | Focused in-view seconds × 1,000. |
| Attention | A person being present and taking in an advertisement. Attention is a property of a person, not of a browser. |
| Live data | Data that the Gnomon tag recorded in a real browser, beside a real impression. |
| Modelled data | Data that the Gnomon scanner estimated from page and placement geometry and from device priors. |
| Gnomon Score | The optional default score, from 0 to 100, that the tag and the scanner calculate. |
| Weight | The share of a score that comes from one measure. |
| Gate | A rule that sets a score to a fixed value, or limits it, when a condition fails. |
| Band | A label for a range of the score. |
| DSP | Demand-side platform. Software that bids for impressions for advertisers. |
| SSP | Supply-side platform. Software that sells impressions for publishers. It often runs the auction. |
| Ad server | Software that selects and delivers the advertisement, and counts delivery. |
| Exchange | A marketplace that connects buyers and sellers of impressions. |
| Verification vendor | A company that measures viewability, invalid traffic, brand safety or attention for buyers or sellers. |
| CMP | Consent management platform. Software that shows the consent notice and records the user's choice. |
| TCF | The IAB Europe Transparency and Consent Framework. It defines standard purposes and a standard signal for consent. |
| Holdout | Data that you keep out of model fitting, and use only to test the model. |

Next: [01 How an impression is bought, served and counted](01-impression-path.md)
