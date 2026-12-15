# Gnomon

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://www.apache.org/licenses/LICENSE-2.0)

Gnomon is an open template that measures ad attention. A small JavaScript tag records time on a live impression. A Cloudflare Worker stores each beacon. A Python scanner can score a page before a campaign runs.

The core idea is simple. Count the seconds, in public, before you score them. A second that the tag counted is a fact that anyone can check. A score is a weighting of facts, and the weights are a choice. When you know the measures, you can build your own score. When you only receive a score, you cannot.

The main measure is **focused in-view seconds**. It is the time that an advertisement is at least 75% in view, in an active tab, with the window in focus. The code and this README also call it **attentive seconds**. The two names mean the same measure. The database field is `attentive_seconds`. Focused in-view seconds measure the state of a browser. They do not measure gaze.

Gnomon has two arms:

- The **live arm** is the JavaScript tag. It records measured data from real browsers.
- The **modelled arm** is the scanner. It estimates values from the position of each advertisement on the page. Scanner data are modelled, not measured.

The 0–100 figure is the **Gnomon Score**. It is an optional default score. APT is focused in-view seconds × 1,000. The quality bands are Premium, High, Moderate, Low, and Negligible.

You can fork this repository. Then set your own Worker and database, and change the score weights.

Repository: https://github.com/Krillit/Gnomon

Code at the commit used for this manual: [27b2d03](https://github.com/Krillit/Gnomon/tree/27b2d03).

## The manual

This manual explains how the mechanisms work, who pays for what, and which information each party can see. Read it in order, or go to the chapter that you need.

| Chapter | What it explains |
| --- | --- |
| [00 Glossary](docs/00-glossary.md) | The terms that this manual uses |
| [01 How an impression is bought, served and counted](docs/01-impression-path.md) | The auction path, and where counts diverge |
| [02 Where viewability and attention metrics come from](docs/02-metrics-and-payment.md) | The standards, and who pays for measurement |
| [03 Information asymmetries](docs/03-information-asymmetries.md) | Who sees what, and the rules that limit tags |
| [04 Unwritten rules and common misunderstandings](docs/04-unwritten-rules.md) | Scores, denominators, rates and modelled shares |
| [05 What Gnomon measures and how](docs/05-what-gnomon-measures.md) | The tag, the Worker, the database and the scanner |
| [06 The score: weights, gates and bands](docs/06-score.md) | The default values, and how to change them |
| [07 Leverage points](docs/07-leverage-points.md) | What you can do with open measures |
| [08 Limits of this method](docs/08-limits.md) | What Gnomon cannot show |
| [09 Consent and privacy](docs/09-consent-and-privacy.md) | The consent gate, the page address, the pixel and retention |
| [10 Set-up, deployment and operations](docs/10-setup-and-operations.md) | Commands, variables and deployment |
| [Sources](docs/sources.md) | The public sources for the industry chapters |

## Quick start

Requirements:

- Node.js, to rebuild the snippet with `terser`
- A Cloudflare account, for the Worker
- Python 3, if you use the scanner (`psycopg2-binary`, `python-dotenv`, and either Playwright or Chrome)

```bash
git clone https://github.com/Krillit/Gnomon.git
cd Gnomon
cp .env.example .env
```

Fill in `.env`. Do not commit it.

Open `test/test-page.html` in a browser. The page loads `src/gnomon.js`. Click **Allow measurement**. Then scroll the sample ad. Switch tabs. Watch the debug panel.

Consent details are in [Chapter 09](docs/09-consent-and-privacy.md).

For deployment, the Worker routes, and the scanner, see [Chapter 10](docs/10-setup-and-operations.md).

## Licence

Copyright 2026 Gnomon contributors.

Gnomon is released under the [Apache License, Version 2.0](LICENSE). The attribution is in [NOTICE](NOTICE).
