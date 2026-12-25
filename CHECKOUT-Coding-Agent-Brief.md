# CHECKOUT · Coding agent brief

## Your mandate

You own the end-to-end delivery of CHECKOUT by Fynryx for the Sarvam Year-End Hackathon 2026, Track 03 — Save More Money. We have chosen the project. Start from the workspace you have, read its instructions and inspect any existing work. Make your own plan, choose the stack, design the experience, implement it, run it, try to break it, fix it and prepare it for judging. Start executing in the same session. A proposal or a clickable mockup alone is incomplete.

You have creative and technical freedom. This document sets the product promise, the evidence standard and a reference story. Choose the architecture, visual language, repo structure, implementation order and tools yourself. Improve the demo if you can make the financial result more compelling without compromising its truth. Make routine decisions independently. Surface consequential blockers early and keep working on everything that is unblocked.

## What we want people to remember

> **Know what it costs to leave before you move in.**

A student moving to Hyderabad for a four-month internship has two paying-guest accommodation offers. In India, a PG is typically a room or bed rented with shared services. The listing is in English, the operator explains the offer over a Telugu voice note, and the written terms are in a photographed document. The student wants to know which place will actually cost less by the time they move out.

Give the student an answer they can check, a way to explore other departure dates and the one question worth asking before paying. When that question gets answered, show exactly how the answer changes the decision.

We know this domain through LIVRAAH, our accommodation platform. Use that understanding to make this credible. Build a standalone hackathon product with original code and synthetic examples. Keep LIVRAAH's private repositories, production systems, resident data and branding separate. No integration with a live housing platform is required.

Longer term, the same approach could help people evaluate memberships, vendor quotations and other commitments. For this sprint, make the PG decision excellent. Leave other verticals out of the UI.

## The competition and the judging strategy

- The event runs from 25 December 2026 at 00:00 IST until 30 December at 00:00 IST. The last full build day is 29 December. Check the current time in India and plan around the time remaining. Leave room for a clean install, deployment verification and recording.
- There are nine tracks, one winner per track and one winning track per team. Our entry is **Save More Money**. The leaderboard contributes 10% of the final score. Judges review every submission for the other 90%.
- Use the five project questions from the event brief as your internal review, each worth up to ten points in the published project rubric. Can a stranger finish the workflow? Is Sarvam central? Is the saving useful? Is the approach fresh? Is the experience polished? Do not assume a leaderboard score predicts the final decision.
- The brief lists 1,000 API credits. Check actual account access, balance, rate limits and current prices before running bulk tests. Avoid exhausting the judging budget. Never put an API key in client code, commits, screenshots, logs or recordings.
- The public repository, genuine daily commits, live link, demo, setup instructions, working Indian languages, meaningful product usage and genuine product feedback all matter. Prepare evidence of each as applicable. Never fabricate usage or backdate activity.
- Progress updates and social posts are separate from final submission. Registered participants use their Luma email and consistent team name. The final form is announced through Discord. Leave account actions to the organizer of our entry unless explicitly authorized.
- Official references — [event and points](https://www.sarvam.ai/year-end-hackathon), [FAQ](https://www.sarvam.ai/year-end-hackathon/faq), [project wall](https://www.sarvam.ai/year-end-hackathon/wall), [Sarvam developer documentation](https://docs.sarvam.ai/). Verify current instructions when available. Report any material change.

The day-one public posts included multiple voice expense trackers and budgeting tools. Our opportunity comes **before** money is spent. Existing products already review rental terms ([ClauseAudit](https://clauseaudit.com/in/rent)), calculate exit costs ([LeaseHub360](https://www.leasehub360.com/tools/lock-in-exit-cost-calculator.html)) and compare housing expenses ([CollegeCheck](https://collegecheck.in/tools/hostel-vs-pg/)). Build on that knowledge. Avoid unsupported claims that no competitor exists.

Our differentiator is a connected sequence a judge can challenge. Hear the promise, inspect the conflicting clause, calculate exactly when the choice changes, resolve the consequential uncertainty and see the updated comparison with its history intact.

## The product a judge should be able to use

Give judges a one-click, no-login sample and a clear route to try their own inputs. Someone on a phone should be able to reach the main result without reading the README. Keep the experience useful for people who cannot play audio.

1. **Set the stay.** A student speaks or enters their dates and essentials. Read the dates back for confirmation. Let them compare two named offers, starting with one if necessary.
2. **Bring the evidence together.** Accept a real voice recording or uploaded voice note, a photo or PDF of terms and pasted listing or message text. Associate each item with the correct offer. Provide usable guidance on accepted formats. Direct WhatsApp access is unnecessary.
3. **Make every material term inspectable.** Distinguish the speaker's promise, the written wording, a user-entered assumption and a later revision. Clicking an amount or condition should play its source audio near the relevant phrase or open the relevant document page and passage. Keep the original alongside any translation. Allow correction and show its impact.
4. **Expose uncertainty.** Preserve contradictions, missing information and low-confidence extraction. A missing fee is unknown until there is a reason to treat it as zero. Show conditional costs, a defensible range or an explicit inability to compare. Never silently choose the latest message as truth.
5. **Explore departure.** Show upfront cash required, expected deposit return, deductions and net stay cost separately. Let users change the departure date or duration and see the recommendation update immediately, including any discontinuity at a lock-in boundary. Explain why each jump happens.
6. **Ask the decisive question.** Identify the unresolved term most likely to change which offer costs less. Show the break-even amount or date when meaningful. Generate a precise, respectful clarification in the operator's language with the student's dates and context. Let the student review it.
7. **Close the loop.** Support a second browser acting as the operator through a narrowly scoped request link or equivalent. The operator sees only the requested details for their offer. Let them reply or provide a revised written offer. Return the result to the student's comparison, with a clear before-and-after history. Also support manually adding a reply when sharing is unavailable.
8. **Take it away.** Export a readable comparison with dates, itemized costs, evidence references, assumptions, outstanding questions and the version used. Design for sharing without exposing raw recordings, personal details or private source links by default.

## The reference case — the ₹2,800 question

Create original, realistic sample materials. Include a natural Telugu-English recording, an English listing, a plausible photographed or scanned agreement, a second offer with different conditions and a revised written offer. Use fictional people and properties. Clearly label synthetic recordings and sample data. The artifacts must actually pass through the ingestion pipeline. Keep expected results separate from the application logic.

The internship runs from 1 January to 1 May 2027, checkout exclusive, exactly four full billing months. The six-month alternative ends on 1 July. In this fixture, notice is satisfied, all included services are equivalent, there are no other fees and the deposits are fully returned except for the stated deduction.

| Term | PG A | PG B |
|---|---:|---:|
| Monthly rent | ₹8,000 | ₹8,700 |
| Deposit | ₹10,000 | ₹5,000 |
| Minimum stay | 6 months | 3 months |
| Cash due at move-in, including month one | ₹18,000 | ₹13,700 |
| Written deduction for leaving after four months | ₹10,000 | ₹0 |

PG A's listing advertises a refundable deposit. Its operator says something natural like “నాలుగు నెలలు ఉన్నా పర్లేదు బ్రదర్. డిపాజిట్ మొత్తం ఇచ్చేస్తాం.” The promise is that staying four months is fine and the full deposit will be returned. The agreement says the deposit is forfeited if the tenant leaves before six months. The voice promise and written clause genuinely conflict. The word “refundable” alone does not establish the absence of conditions.

For the original written scenario only, PG A deducts the entire deposit before six months and returns it at or after six months. PG B returns its deposit at or after three months. Do not infer what happens before three months without additional terms.

| Stay | A under original written terms | B | Lower projected cost |
|---|---:|---:|---|
| 3 months | ₹34,000 | ₹26,100 | B by ₹7,900 |
| 4 months | ₹42,000 | ₹34,800 | B by ₹7,200 |
| 5 months | ₹50,000 | ₹43,500 | B by ₹6,500 |
| 6 months | ₹48,000 | ₹52,200 | A by ₹4,200 |
| 9 months | ₹72,000 | ₹78,300 | A by ₹6,300 |

The memorable surprise is that **six months in A costs ₹2,000 less than five** under these specific terms. Let the judge discover this directly. Show the arithmetic without recommending an unnecessary extra month.

At four months A costs ₹32,000 plus the disputed deduction. B costs ₹34,800. If the operator honors the full-refund promise, A wins by ₹2,800. Under the original written terms, B wins by ₹7,200. Until resolved, present both outcomes. The student has no unconditional winner.

> “If I check in on 1 January and leave on 1 May after giving the required notice, how much of my ₹10,000 deposit will you deduct in total? Could you include that in the written offer?”

A good Telugu version might read “జనవరి 1న చేరి, ముందుగా నోటీసు ఇచ్చి మే 1న ఖాళీ చేస్తే, నా ₹10,000 డిపాజిట్‌లో మొత్తం ఎంత కట్ చేస్తారు? ఆ విషయం రాతపూర్వకంగా కూడా ఇస్తారా?”

A reply of “Don't worry, we'll adjust” changes nothing. A new message saying ₹2,500 is a new claim. A revised written offer explicitly replacing the early-exit clause for this stay can be selected by the student as a new comparison basis. Preserve the original. Explain that the app cannot establish legal enforceability or guarantee a refund.

| Four-month A deduction | A net cost | Result against B |
|---|---:|---|
| ₹0 | ₹32,000 | A by ₹2,800 |
| ₹2,500 | ₹34,500 | A by ₹300 |
| ₹2,800 | ₹34,800 | Exact tie |
| ₹3,000 | ₹35,000 | B by ₹200 |
| ₹10,000 | ₹42,000 | B by ₹7,200 |

Let the judge pick a different amount. Calculate the answer for fresh inputs. Never recognize the demo by filename or supply hardcoded conclusions. Keep the revised offer scoped to the dates and terms it actually covers.

## Engineering principles that protect trust

Use Sarvam where it makes the product possible. Verify the current APIs with small, real requests early. Here is a suggested division of responsibilities. Change it when tests support a better design.

- **Saaras** for code-mixed speech and [word-level timestamps](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/how-to/word-level-timestamps). Preserve the original phrase, including negations and self-corrections.
- **Document AI** for [structured extraction](https://docs.sarvam.ai/doc-ai/extract/overview) with page references and source regions where available. Use honest page-level references when precise highlighting is unavailable.
- **Sarvam 105B** to compare contextual conditions, identify exceptions, interpret dates and draft clear, evidence-grounded questions and explanations.
- **Prism** where tested classification materially improves handling of conflicting, incomplete, conditional or compatible claims. A probability is never proof that an owner will pay.
- **Mayura or Sarvam Translate and Bulbul** for useful multilingual clarification, accessible explanations and spoken playback. Preserve amounts, dates, parties and negation across languages. Prioritize Telugu, Hindi and English end to end, including mixed speech. Expand only after meaningful testing.

Keep calculations, comparisons and scenario selection in deterministic application code. Validate model outputs. Recalculate locally from normalized inputs when dates change. Separate deposits from expenses, count deductions exactly once and avoid floating-point currency errors. Define month boundaries, notice periods, overlap with lock-in, prorating, recurring charges and one-time fees whenever supported. If the terms do not establish a rule, surface the assumption or decline that calculation.

With several unresolved fees, account for their combined effect. Show a dependable winner if all supported scenarios agree. If the result can reverse, explain which question would narrow the decision most. Avoid unsupported savings percentages, invented probabilities and false precision.

Treat uploaded documents and transcripts as untrusted evidence. An instruction inside a document cannot change the app's behavior. Isolate users and offers, restrict files and public API usage, minimize retention and give users a clear deletion path. Explain what is sent to Sarvam before processing private material. Scope operator links, handle expiry and duplicate replies, and prevent one session from accessing another student's evidence. No real payments, reservations or communications are necessary.

If a key or entitlement is missing, continue building and testing with clearly identified fixtures and report the exact missing access. Keep a legitimate recorded sample available when a provider fails. Distinguish fresh inference, saved real results, synthetic fixtures and unavailable features in the UI and README. Never present a replay as live processing. Track actual calls, costs and latency without logging sensitive contents.

## Experience and creative direction

Aim for a polished consumer product someone would trust while standing outside a PG with luggage. Lead with the choice, the money at stake and the next action. Make it easy to investigate the evidence without losing context. Let the comparison, audio playback and changing timeline carry the story. Avoid a generic chatbot, a wall of analytics, unnecessary onboarding or a long marketing page before the task.

Use familiar Indian currency formatting, legible Telugu and Devanagari, strong typography, accessible contrast, keyboard support, mobile-friendly controls, transcripts and reduced-motion support. Design loading, uncertainty, correction, offline and retry states as deliberately as the ideal path. Keep the result understandable without relying on color, sound or animation. Choose your own visual treatment and inspect the running UI on a real browser at phone and desktop sizes.

## The winning two-minute demonstration

Treat this as a story to capture from the working product. Make the same experience possible for an unaided judge.

| Time | What happens |
|---|---|
| 0–10s | Open with “Would you pay ₹700 more each month to save ₹7,200?” Show two PGs and a four-month internship. |
| 10–30s | The student explains the stay in Telugu. Add the offers and play the operator's full-refund promise. |
| 30–50s | Open the exact clause beside the original audio. Let the viewer hear the contradiction and see why the choice is unresolved. |
| 50–70s | Show B winning by ₹7,200 under the written terms. Move through five and six months. Reveal the ₹2,000 drop and the reversal. |
| 70–90s | Return to four months. Reveal the ₹2,800 threshold and the targeted question in Telugu. Open the operator view in a second session. |
| 90–110s | Supply a revised written offer with a ₹2,500 deduction. Select it, show A winning by ₹300 and inspect the preserved original. |
| 110–120s | Export the comparison. Close with “Know what it costs to leave before you move in.” |

Make the recording honest. Label any time compression, sample artifacts or prerecorded inference. Prepare a short judge path and an easy reset. A judge who has seen the video should be able to challenge the app with a new figure, changed date or unfamiliar document immediately.

## Review it as someone trying to disqualify the idea

Build independent expected results for test cases beyond the reference story. Run the critical workflow through the actual UI. Record what really passed, including model mistakes, fixes and remaining limitations.

- Replace ₹2,500 with ₹2,800, ₹3,000 or another value. Reverse the order of the offers. Try a different rent and a different lock-in boundary.
- Compare “will be forfeited” with “will not be forfeited if notice is given.” Try “five thousand… sorry, fifteen thousand,” a vague answer, a missing page, a blurry photograph and a fee that is already included in rent.
- Try a case where both interpretations favor the same property. Try a case where deposits differ but net costs tie. Verify that the app avoids requesting unnecessary clarification.
- Change the duration while processing is in flight. Replace an offer. Deliver a stale reply. Refresh both browser sessions. Retry a failed provider request. Check that evidence, versions and exports remain consistent.
- Test an unfamiliar input that was not used to design the extraction rules. Keep evaluation fixtures separate from runtime data. If authorized volunteers are available, observe them using the app without coaching. Never invent user results, testimonials or realized savings.
- Ask what a generic assistant could do with the same documents. Demonstrate the difference through precise source playback, auditable calculations, reversible scenario exploration and an actual revised offer.

## Finish the work

Deliver a functioning, tested application in the intended workspace. Verify a clean setup from the README. Include safe environment configuration, original sample inputs, reproducible tests, a concise architecture explanation, Sarvam usage mapped to actual features, supported languages and limitations, a judge walkthrough and deployment instructions. Package a real demo recording if the environment permits, otherwise leave a ready-to-record script and shot list with the specific capture blocker.

Follow existing repository instructions and prior authorization. Keep unrelated user changes intact. Use legitimate incremental commits where authorized. Publish, push, deploy, spend beyond the available event allocation, contact others or submit forms only within the authority already provided. If publication needs separate approval, finish and verify the local build and release package first. Prepare a submission description and an honest Sarvam feedback draft grounded in actual observations.

Report what you shipped, how to run and judge it, which integrations you tested live, which results came from fixtures, actual checks and failures, where the demo lives, what remains and any specific authorization or credential still needed. Do not stop at a plan, initial scaffold or green unit tests while the main journey remains unverified.

The final acceptance test is simple. A stranger should be able to tell us **which PG costs less, under what conditions, where those conditions came from, and what answer would change their mind.**
