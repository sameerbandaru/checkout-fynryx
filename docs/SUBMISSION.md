# Submission drafts

## Project description (for the submission form)

**CHECKOUT by Fynryx — Know what it costs to leave before you move in.**

Students pick a PG on monthly rent and deposit, then discover the real cost when they leave early. CHECKOUT compares two PG offers before a rupee is paid: it reads the listing, the operator’s Telugu-English voice note and the photographed agreement, and shows what each offer really costs to leave — including what is unresolved.

In the sample, Sai Krupa PG looks cheaper every month, and its operator promises on a voice note that a four-month stay gets the full deposit back. Clause 13 of the agreement says the deposit is forfeited before six months. CHECKOUT refuses to pick a side: under the written terms Lakeview PG is cheaper by ₹7,200; if the promise holds, Sai Krupa PG is cheaper by ₹2,800. It finds the break-even (₹2,800), shows the lock-in cliff (six months costs ₹2,000 less than five), and drafts one precise question in Telugu for the operator. When the operator sends a revised written offer (₹2,500 deduction, scoped to the stay), the student can apply it — Sai Krupa PG now wins by ₹300, with the original clause preserved and the history intact.

Sarvam APIs used: Saaras v4 (code-mixed speech with word timestamps), Document AI Extract (clauses with page regions), Dictate (spoken stay dates with structured JSON output; operator voice replies), Clef on Token Factory (image triage: document kind and legibility), Sarvam 105B (structured extraction, conflict explanations, reply classification, follow-up drafting), Sarvam Prism (calibrated conflict and reply signals), Mayura (Telugu/Hindi/English), Bulbul v4 Flash (spoken summaries, question playback, synthetic sample voice note). All money maths, scenarios, break-even and question selection run in deterministic integer-paise code; model outputs are schema-validated and quotes verified verbatim.

- Live: https://checkout-fynryx.vercel.app
- Code: https://github.com/sameerbandaru/checkout-fynryx
- Tests: 46 unit/integration, 20 live Sarvam (pipeline + adversarial + Dictate/Clef), 12 Playwright E2E (journey, own inputs, Telugu/Hindi UI, voice inputs, security) — all passing.
- Full interface in Telugu, Hindi and English; dynamic explanations localized via Mayura with number-preservation checks.
- Synthetic sample data, clearly labelled. Not legal advice.

## Honest Sarvam feedback (grounded in live testing)

**What worked really well**
- **Saaras v4 code-mix with word timestamps** handled natural Telugu-English speech, numbers and self-corrections (“Deposit 5000, sorry, 15,000”) with accurate word timings — playing back the exact phrase behind a claim is the feature judges respond to most.
- **Document AI Extract** returned clause text, confidence and page regions in one job; `bbox_norm` for short values and `region_norm` for clauses made precise highlighting possible without a custom OCR stack.
- **Prism** is fast (~70 ms) and well calibrated: 0.95–0.97 on the core contradiction and 0.65 conflict / 0.27 conditional when one statement was conditioned on notice — it noticed the condition. We show probabilities as a signal, never as proof.
- **Mayura** translated the decisive question and summaries into Telugu and Hindi naturally, keeping amounts.
- **Bulbul v4 Flash** produced a convincing Telugu voice note and clear spoken summaries in under a second.

**Friction / suggestions**
1. **`sarvam-105b` reasoning tokens by default.** With default settings, thinking tokens consumed the whole `max_tokens` budget (768 of 806) and `content` came back empty. The model metadata lists `reasoning_effort: none` as the way to disable it; the chat docs mention reasoning mostly for other models. It would help to call this out on the Sarvam 105B model page and in chat examples, or to return a clearer error when `content` is empty because of reasoning.
2. **Structured-output reliability.** JSON sometimes arrives in ```json fences, `confidence` is sometimes omitted, and a few semantic labels were wrong (“full deposit return” → forfeiture; “refunded in full after completing 3 months” → forfeiture). We added deterministic guards from the verbatim quote, but a strict `response_format`/JSON-schema mode (or a documented grammar mode) for `sarvam-105b` would remove most of this.
3. **Document AI schema ergonomics.** Missing numbers came back as `null` in some responses and `-1` in others when the schema asked for `-1`; `early_exit_applies_before_months` was filled with the offered stay length instead of the lock-in on a revised offer. Clearer guidance on nullable fields and on distinguishing “lock-in length” from “stay length” would help.
4. **No image-quality signal from Document AI Extract.** A heavily blurred photo still returned confident fields with one wrong amount. A per-document quality/legibility signal (or per-field confidence that reflects blur) would let apps warn earlier; we added a browser-side Laplacian sharpness check and surface mismatches as competing readings.
5. **Mayura dropped a parenthetical** (“(4 months)”) in one question translation. Our number-preservation check caught it. A flag or note when content is dropped, or stricter numerals preservation for amounts/dates, would make translation safer for financial text.
6. **Prism docs**: `choice` criteria worked exactly as documented; a small cookbook for “classify a claim as conflict/compatible/conditional/incomplete” would help teams adopt it faster.
7. **Key rotation**: when our key was rotated, every endpoint returned 403 with a clear message — good. A “credits remaining” endpoint for dashboards would help hackathon teams watch the shared budget.

**Overall:** the combination of Saaras v4 word timestamps, Document AI page regions, Prism probabilities and 105B explanations made a connected evidence → decision → question → revision flow possible in a weekend. The biggest wins would be a strict JSON mode for 105B and a document-quality signal from Document AI.
