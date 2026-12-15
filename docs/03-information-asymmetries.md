# 03 Information asymmetries

An information asymmetry exists when one party in a trade can see something that another party cannot. In advertising, each party sees a different slice of the same impression.

## Who sees what

| Party | Usually sees | Usually does not see |
| --- | --- | --- |
| Advertiser or buyer | Its own campaign reports, and the verification reports that it buys | The auction mechanics of each SSP, and the publisher's full logs |
| DSP | Its bid requests, its bids, its wins and its billing notices | What happened on the page after the render, unless it measures it |
| SSP or exchange | Its auctions, its clearing prices and its delivery counts | The buyer's campaign goals, and other SSPs' auctions |
| Publisher | Its page, its ad server logs and its revenue | The buyer's reports, unless the buyer shares them |
| Verification vendor | The signals that its tag can collect where it is permitted to run | Signals that tag rules or browser limits block |

No party sees everything. The result is that each party reports from its own slice. When reports disagree, the cause can be the slice, not the conduct.

## What the browser allows a tag to see

Browser security limits what a measurement tag can observe. The most important limit is the cross-domain iframe.

- An advertisement often renders inside an iframe. If the iframe comes from a different domain than the page, the tag inside it cannot read the page around it.
- A tag inside such an iframe cannot always see how much of the iframe is on the screen, or whether another element covers it.
- A **SafeFrame** is a standard, controlled iframe. It gives the advertisement a defined way to ask the page for geometry data, such as its position in the viewport.
- The **Intersection Observer** API can report the share of an element that is in view, inside the frame where the observer runs.
- A **pixel** can record that a request happened. It cannot record visibility or time, because it runs no measurement code.

These are technical limits. They are not secrets. But they explain why two tags on the same impression can report different viewability.

## Tag permission rules

Publishers and platforms decide which third-party tags can run on their pages. Common rules include:

- **Allowlists.** Only approved vendors can add a tag.
- **Limits on JavaScript wrapping.** Some environments do not let a third party wrap or rewrite the advertisement code.
- **SafeFrame or iframe requirements.** Some environments render advertisements only inside controlled frames.
- **Pixel-only tracking.** Some environments accept only pixels. A pixel cannot measure visibility or time.

These rules have legitimate reasons: security, performance, privacy and control of the page. They also reduce what an outside tag can measure. The structural effect is that the party that controls the page also controls which measurements are possible on it.

The counter-view: tag rules protect users and publishers from slow or unsafe code. A rule that limits measurement is not evidence that anyone wants to hide a result.

## The measured and modelled blend

When a vendor cannot measure an impression, it can model it. A report can then blend measured values and modelled values. The blend is rarely shown as two numbers.

Ask three questions:

1. Which share of the impressions was measured?
2. Which share was modelled?
3. Which method supplied each modelled value?

## Gnomon and these rules

Gnomon has the same limits as other tags. If the tag cannot run, it cannot measure. The tag sets `measured_impression` to 1 only when the browser supports IntersectionObserver and Page Visibility. That flag shows that the browser could measure. It does not show that the advertisement was seen.

The scanner models values for pages before a campaign runs. It labels those rows as modelled. See [Chapter 05](05-what-gnomon-measures.md).

## Sources

- IAB Tech Lab, SafeFrame specification: https://iabtechlab.com/standards/safeframe/
- W3C, Intersection Observer: https://www.w3.org/TR/intersection-observer/
- IAB Tech Lab, OpenRTB: https://github.com/InteractiveAdvertisingBureau/openrtb2.x

Next: [04 Unwritten rules and common misunderstandings](04-unwritten-rules.md)
