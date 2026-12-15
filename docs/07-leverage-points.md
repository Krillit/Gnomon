# 07 Leverage points

A leverage point is a place where a small change gives a large improvement in what you know. The points below come from the mechanisms in the earlier chapters. None of them needs a new standard.

## For buyers

1. **Ask for the measures, not only the score.** Focused in-view seconds, visible share and sessions are observations. A score is a weighting of them. With the measures, you can check the score.
2. **Ask for the measurement rate and its definition.** A result describes only the impressions that were measured.
3. **Ask for the label: live or modelled.** Ask for the modelled share.
4. **Ask for the denominator.** Write it next to each rate.
5. **Set your own weights.** If the measures are open, you can score them with weights that match your campaign goal. Publish your weights with your results.
6. **Calibrate with a small human sample.** Compare the browser measure with a small set of observations of people. Record the error. Keep a holdout to test the calibration.
7. **Keep holdouts.** Keep part of the data out of any model fitting. Use it only to test.

## For publishers

1. **Measure on your own pages.** A publisher can run an open tag and know its own numbers.
2. **Report measures with their rates.** A report with the measurement rate is easier to trust than a score alone.
3. **State your tag rules.** Tell buyers which measurement is possible on your pages, and why.
4. **Separate live and modelled data.** Do not present a scanner estimate as a record of user behaviour.

## For analysts

1. **Count impressions, not rows.** When a tag sends heartbeats, count distinct impression ids.
2. **Compare like with like.** Compare scores only when the weights, gates, bands and denominators are the same.
3. **Check the code.** In an open system, you can read the formula. Do this before you trust a label.
4. **Record the version.** Scores can change when the code or the defaults change.

## Why open measures are the lever

Complexity protects the party that defines the metric, because the other parties cannot rebuild it. Open measures remove that protection. This is a structural point about information, not a claim about intent.

The counter-view: a vendor can keep a method private to protect its investment, and still be accurate and audited. Openness is not proof of accuracy. A closed method can be audited, and an open method can be wrong. Openness makes checking possible. It does not replace checking.

## Limits of leverage

- Open measures do not show gaze.
- A calibration with a small sample has a wide error.
- A tag cannot measure where it cannot run.

See [Chapter 08](08-limits.md).

## Sources

- MRC, Attention Measurement Guidelines: https://www.mediaratingcouncil.org/
- Gnomon code at f8036ed: `src/gnomon.js`, `config/scoring.defaults.json`.

Next: [08 Limits of this method](08-limits.md)
