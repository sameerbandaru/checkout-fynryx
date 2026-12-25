# Judge walkthrough

**Live:** https://checkout-fynryx.vercel.app · **Reset:** open the landing page and press *Open the ₹2,800 sample* again (every visit creates a fresh private session), or use *Delete everything* at the bottom of a comparison.

## The two-minute path

1. **0–10s — the question.** Landing page. Press **Open the ₹2,800 sample**. The verdict card opens with *“No winner yet — one number decides it.”* Two outcomes are shown side by side: Lakeview PG by ₹7,200 under the written agreement; Sai Krupa PG by ₹2,800 if the voice promise holds. The break-even is **₹2,800**. The bill underneath shows the arithmetic for both readings (rent + charges + deposit deduction; the refundable deposit is not a cost).
2. **10–30s — the evidence.** Under *What each PG says*, Sai Krupa PG’s “Deposit if you leave early” is stamped **Conflict**. Tap the spoken-promise row: the audio player opens at the phrase (*claim at 0:10–0:13*), the Telugu words highlight as it plays, and the English translation sits beside the original. Tap the written row: the agreement page opens with the clause highlighted where Document AI found it. Both cards show confidence and the Sarvam Prism conflict signal (≈96%, labelled “a signal, not proof”).
3. **30–50s — the contradiction.** The drawer explains it in one sentence: one source promises a full refund for four months; the other forfeits the deposit before six months.
4. **50–70s — departure.** Scroll to *If you leave earlier or later*. Press **6**. The verdict flips to *Sai Krupa PG costs less by ₹4,200*. The table marks the row **↓ ₹2,000 vs 5**, and the detail panel explains why: the ₹10,000 forfeiture stops applying while one more month costs ₹8,000. Press **5** to see B win by ₹6,500, then **4** to return.
5. **70–90s — the one question.** Press **Ask Sai Krupa PG the question** (or scroll to *The one question*). The Telugu question is drafted with the exact dates and deposit; the English version is shown underneath; **Listen** plays it. Press **Create operator link** — a link and QR appear.
6. **90–110s — the operator.** Open the link in a second browser or incognito window (or scan the QR). The operator sees only the question, their PG’s name and the stay dates. Try a vague reply (*“Don’t worry, we’ll adjust.”*) → back in the student tab, refresh: the reply is classified **Vague reply** and the comparison is unchanged. Then use *Ask again for the exact amount*, create a new link, and on the operator page press **Use sample revised offer** (₹2,500 in writing, valid 1 Jan → 1 May 2027).
7. **110–120s — close the loop.** Back in the student tab, refresh: **Use this revised offer as the basis** → the verdict becomes *Sai Krupa PG costs less by ₹300*, stamped **Decided**. The original clause is still on record (open the term → “All sources”). Press **5** months: the revision covers only 1 Jan → 1 May, so the app says so and reverts to the original terms. Press **4** again, then **Share & export** → printable report, JSON download and a redacted read-only share link.

## Challenges that test whether it is real

| Try this | Expected |
|---|---|
| Threshold lab: ₹2,800 / ₹3,000 / ₹10,000 / ₹2,500 | Exact tie / B by ₹200 / B by ₹7,200 / A by ₹300 |
| Leave after 1 or 2 months | *Can’t compare* — Lakeview’s terms only say the deposit is returned after 3 months; earlier is not addressed |
| Leave after 6+ months | Both readings agree: Sai Krupa PG wins (no question needed) |
| Move check-out mid-month (e.g. 16 May) | Prorated by days, flagged as an assumption |
| Correct PG A’s rent to ₹8,500 | Threshold moves to ₹800; history records it; revert restores ₹2,800 |
| Rename a PG, reverse offers by starting your own comparison | Same maths, symmetric behaviour |
| Operator replies “₹2,500 will be deducted” as a message | Extra scenario: *Using Sai Krupa PG’s message* → A by ₹300 — but not treated as a written term |
| Operator sends a revised offer, then you change dates | Reply flagged “for a different stay” / revision “does not apply to these dates” |
| Ask the same operator to reply twice (same idempotency key) | One reply stored |
| Open the operator link after 72 h or with a wrong token | Expired / “link isn’t valid” |
| Open someone else’s `/c/<id>` or media URL without their cookie | 404 |
| Start your own stay and add a blurry photo | Warning before upload + “Blurry photo — verify” badge on the evidence card |
| Upload a missing-clause page (no early-exit clause) | Term stays *Not stated*; the app refuses to compare rather than invent a rule |
| Turn off the network / provider outage on the sample | Saved real run loads, clearly labelled “Saved real run, not live processing” |

## What is synthetic

The sample PG names, listings, voice note (generated with Bulbul TTS from a script), agreement images and revised offer are fictional and labelled. Every artifact passes through the same ingestion pipeline as a real upload; the app does not recognise filenames or hardcode answers.
