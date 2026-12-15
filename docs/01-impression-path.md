# 01 How an impression is bought, served and counted

## The path

1. A user opens a page. The page, or the advertisement slot, sends an ad request.
2. The publisher's ad server or SSP offers the impression to buyers. In programmatic buying, it sends a bid request to DSPs.
3. Each DSP decides whether to bid, and how much.
4. The auction selects a winner. The SSP or the exchange returns the winning advertisement, or a reference to it.
5. The browser loads and renders the advertisement.
6. Tracking calls record events: the win, the render, the viewable moment, clicks.

Each step can count a different event. This is the first reason that counts diverge.

## Where counts diverge

OpenRTB, the standard protocol for real-time bidding, defines several notice URLs. Each URL fires at a different moment:

- The **win notice** (`nurl`) fires when a bid wins the auction. A win is not a served impression. The OpenRTB implementation guidance says that win notices should never count impressions, because a won auction often does not become an impression.
- The **billing notice** (`burl`) fires when the win becomes billable. The guidance recommends that exchanges send it from their servers, to reduce discrepancies.
- A **client-side pixel** fires from the browser when the advertisement loads or renders. It can fail to fire, for example when the user leaves early or a browser blocks it.
- A **VAST event** counts video impressions and playback events.

So the same impression can be counted at the auction, at the bill, or at the render. Two systems that count at different points will report different totals. A discrepancy is often a difference of definition, not an error.

Other causes of divergence are also structural:

- Invalid traffic filters remove impressions in one system and not in another.
- Time zones and reporting windows differ.
- A tag inside a cross-domain iframe cannot always see the page around it (see [Chapter 03](03-information-asymmetries.md)).
- Pixels and scripts can be blocked.

## Delivery, viewability and attention

Three claims hide inside the word "impression":

| Claim | What it says | What it does not say |
| --- | --- | --- |
| Delivery | The advertisement was served. | That it appeared on the screen. |
| Viewability | The advertisement could have been seen. | That a person looked at it. |
| Attention | A person was present and took it in. | — |

Each claim is stricter than the one before it. A report that mixes the three claims in one number hides which claim it supports.

## The economic point

The buyer pays for delivery, but the buyer wants attention. The unit of trade is the impression, because the impression is easy to count at the point of sale. Attention is harder to count, and no single definition is agreed.

This is a structural incentive. A unit that is easy to count and hard to verify suits the party that sells it. It does not follow that any party designed it this way. The unit also has real advantages: it is standard, cheap to audit, and accepted by contracts.

The leverage for a buyer is to ask which event each count records, and to ask for delivery, viewability and attention in separate fields.

## Sources

- IAB Tech Lab, OpenRTB 2.x implementation guidance, section 7.8, counting billable events: https://github.com/InteractiveAdvertisingBureau/openrtb2.x/blob/develop/implementation.md
- MRC and IAB, Viewable Ad Impression Measurement Guidelines: https://www.mediaratingcouncil.org/

Next: [02 Where viewability and attention metrics come from](02-metrics-and-payment.md)
