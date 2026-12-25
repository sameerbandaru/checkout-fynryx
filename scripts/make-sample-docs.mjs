/**
 * Generates the synthetic sample documents (agreement scans) as PNG images.
 * All names, properties and figures are fictional and created for the CHECKOUT demo.
 * Run: node scripts/make-sample-docs.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = path.resolve('fixtures/sample');
fs.mkdirSync(OUT, { recursive: true });

const baseCss = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #d9d2c3; }
  .page {
    width: 1000px; min-height: 1414px; padding: 84px 92px 96px;
    background:
      radial-gradient(1200px 700px at 18% 8%, rgba(255,252,240,0.92), rgba(255,252,240,0) 60%),
      radial-gradient(900px 600px at 92% 96%, rgba(120,100,70,0.16), rgba(120,100,70,0) 65%),
      repeating-linear-gradient(0deg, rgba(90,70,40,0.018) 0 1px, transparent 1px 3px),
      #f4eedf;
    color: #241f1a;
    font-family: "Georgia", "Times New Roman", serif;
    font-size: 20px; line-height: 1.58;
    position: relative;
    filter: contrast(0.97) saturate(0.9);
  }
  .page::after {
    content: ""; position: absolute; inset: 0; pointer-events: none;
    box-shadow: inset 0 0 140px rgba(70,50,20,0.22);
    background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/><feColorMatrix values='0 0 0 0 0.35 0 0 0 0 0.3 0 0 0 0 0.2 0 0 0 0.05 0'/></filter><rect width='160' height='160' filter='url(%23n)'/></svg>");
    opacity: 0.55;
  }
  h1 { font-size: 30px; letter-spacing: 0.12em; text-align: center; margin: 0 0 6px; font-weight: 700; }
  .sub { text-align: center; font-size: 17px; letter-spacing: 0.06em; margin-bottom: 26px; color: #4a4238; }
  .rule { height: 2px; background: #2a241d; margin: 14px 0 22px; opacity: 0.75; }
  .parties { margin: 0 0 18px; }
  .parties b { font-weight: 700; }
  h2 { font-size: 19px; margin: 26px 0 8px; letter-spacing: 0.08em; }
  ol.clauses { padding-left: 30px; margin: 0; }
  ol.clauses > li { margin-bottom: 13px; }
  .clause-no { font-weight: 700; }
  .stamp {
    display: inline-block; margin-top: 30px; padding: 7px 16px; border: 3px double #8a2a1d; color: #8a2a1d;
    font-family: "Courier New", monospace; font-weight: 700; letter-spacing: 0.16em; font-size: 15px; transform: rotate(-2.4deg);
    opacity: 0.82;
  }
  .sign { margin-top: 42px; display: flex; justify-content: space-between; font-size: 18px; }
  .sign .line { border-top: 1px solid #2a241d; width: 250px; padding-top: 6px; }
  .strike { text-decoration: line-through; opacity: 0.75; }
  .revised-box { border: 1.5px solid #2a241d; padding: 16px 20px; margin: 16px 0; background: rgba(255,250,235,0.45); }
  .small { font-size: 16px; color: #4a4238; }
  .watermark {
    position: absolute; right: 40px; top: 34px; font-family: "Courier New", monospace; font-size: 13px;
    color: rgba(90,70,40,0.55); letter-spacing: 0.12em; transform: rotate(1.5deg);
  }
`;

function agreementA() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss}</style></head><body>
  <div class="page">
    <div class="watermark">SAMPLE · SYNTHETIC · CHECKOUT DEMO</div>
    <h1>LICENCE AGREEMENT</h1>
    <div class="sub">PAYING GUEST ACCOMMODATION · SAI KRUPA PG, MADHAPUR, HYDERABAD</div>
    <div class="rule"></div>
    <div class="parties">
      This Licence Agreement is made at Hyderabad on 20 December 2026 between
      <b>Mr. R. Srinivas Rao</b>, Proprietor, Sai Krupa PG, Plot 14, Ayyappa Society, Madhapur, Hyderabad
      (the <b>“Operator”</b>) and <b>[Student Name]</b>, a student intern (the <b>“Tenant”</b>).
    </div>
    <ol class="clauses">
      <li><span class="clause-no">PREMISES.</span> One single-occupancy non-AC room with attached bathroom at Sai Krupa PG, Madhapur, Hyderabad.</li>
      <li><span class="clause-no">TERM.</span> Eleven (11) months commencing from the date of check-in, renewable by mutual consent.</li>
      <li><span class="clause-no">RENT.</span> The Tenant shall pay rent of <b>₹8,000 (Rupees Eight Thousand only)</b> per calendar month, in advance before the 5th day of each month.</li>
      <li><span class="clause-no">SECURITY DEPOSIT.</span> The Tenant shall pay a <b>refundable security deposit of ₹10,000 (Rupees Ten Thousand only)</b> at the time of check-in. The deposit is refundable subject to the terms of this Agreement.</li>
      <li><span class="clause-no">MINIMUM STAY.</span> The minimum stay (lock-in period) is <b>six (6) months</b> from the date of check-in.</li>
      <li><span class="clause-no">NOTICE.</span> The Tenant shall give thirty (30) days' written notice to the Operator before vacating the room.</li>
      <li><span class="clause-no">INCLUDED SERVICES.</span> Electricity, water, Wi-Fi and housekeeping are included in the monthly rent. No maintenance charges, registration fee or one-time charges are payable.</li>
      <li><span class="clause-no">USE OF PREMISES.</span> The room shall be used only for residential purposes by the Tenant. Guests are not permitted to stay overnight.</li>
      <li><span class="clause-no">MAINTENANCE.</span> The Tenant shall keep the room and fittings in good condition. Damage caused by the Tenant shall be recoverable from the deposit.</li>
      <li><span class="clause-no">RULES.</span> Silence hours are 10:00 PM to 7:00 AM. Entry is restricted to the Tenant only.</li>
      <li><span class="clause-no">TERMINATION BY OPERATOR.</span> The Operator may terminate this Agreement for breach of rules with fifteen (15) days' written notice.</li>
      <li><span class="clause-no">GOVERNING LAW.</span> This Agreement is governed by the laws of India and subject to the jurisdiction of courts at Hyderabad.</li>
      <li><span class="clause-no">EARLY VACATION.</span> <b>If the Tenant vacates the premises before completing the six (6) month lock-in period, the entire security deposit shall stand forfeited to the Operator.</b></li>
      <li><span class="clause-no">REFUND OF DEPOSIT.</span> Subject to Clause 13, the security deposit shall be refunded within seven (7) days of the Tenant vacating the room, after deduction of any unpaid rent or dues.</li>
      <li><span class="clause-no">DECLARATION.</span> The Tenant confirms that the information provided at the time of booking is true and correct.</li>
    </ol>
    <div class="sign">
      <div><div class="line">Tenant signature</div></div>
      <div><div class="line">For Sai Krupa PG · Operator</div></div>
    </div>
    <div class="stamp">SAMPLE COPY · NOT A REAL CONTRACT</div>
  </div></body></html>`;
}

function agreementB() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss}</style></head><body>
  <div class="page">
    <div class="watermark">SAMPLE · SYNTHETIC · CHECKOUT DEMO</div>
    <h1>ACCOMMODATION TERMS</h1>
    <div class="sub">LAKEVIEW PG · GACHIBOWLI, HYDERABAD</div>
    <div class="rule"></div>
    <div class="parties">
      These terms form the accommodation agreement between <b>Lakeview Living LLP</b>, operating Lakeview PG, Gachibowli, Hyderabad
      (the <b>“Operator”</b>) and <b>[Student Name]</b> (the <b>“Resident”</b>).
    </div>
    <ol class="clauses">
      <li><span class="clause-no">ROOM.</span> One premium single room with attached bathroom and balcony access.</li>
      <li><span class="clause-no">RENT.</span> The Resident shall pay <b>₹8,700 (Rupees Eight Thousand Seven Hundred only)</b> per month, payable in advance on or before the 3rd of each month.</li>
      <li><span class="clause-no">SECURITY DEPOSIT.</span> The Resident shall pay a security deposit of <b>₹5,000 (Rupees Five Thousand only)</b> at the time of check-in.</li>
      <li><span class="clause-no">MINIMUM STAY.</span> The minimum stay is <b>three (3) months</b> from the date of check-in.</li>
      <li><span class="clause-no">NOTICE.</span> The Resident shall give thirty (30) days' written notice before check-out.</li>
      <li><span class="clause-no">REFUND OF DEPOSIT.</span> <b>The security deposit is refunded in full on check-out after completing three (3) months from the date of check-in.</b> No deduction is made from the deposit for a stay of three months or more.</li>
      <li><span class="clause-no">INCLUDED SERVICES.</span> Power, water, Wi-Fi and laundry are included in the monthly rent. No other charges apply.</li>
      <li><span class="clause-no">RULES.</span> Quiet hours are 11:00 PM to 7:00 AM. Visitors are permitted in common areas only.</li>
      <li><span class="clause-no">DAMAGES.</span> Any damage to the room or common areas caused by the Resident shall be charged separately.</li>
    </ol>
    <div class="sign">
      <div><div class="line">Resident signature</div></div>
      <div><div class="line">For Lakeview Living LLP</div></div>
    </div>
    <div class="stamp">SAMPLE COPY · NOT A REAL CONTRACT</div>
  </div></body></html>`;
}

function revisedOfferA() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss}</style></head><body>
  <div class="page">
    <div class="watermark">SAMPLE · SYNTHETIC · CHECKOUT DEMO</div>
    <h1>REVISED WRITTEN OFFER</h1>
    <div class="sub">SAI KRUPA PG · MADHAPUR, HYDERABAD</div>
    <div class="rule"></div>
    <div class="parties">
      <b>Date:</b> 27 December 2026<br/>
      <b>To:</b> [Student Name]<br/>
      <b>Subject:</b> Revised terms for a four-month stay from 1 January 2027 to 1 May 2027
    </div>
    <p>Further to your enquiry, for a stay of <b>four (4) months from 1 January 2027 to 1 May 2027 (check-out on 1 May 2027)</b>, Clause 13 (Early Vacation) of the Licence Agreement dated 20 December 2026 is replaced as follows:</p>
    <div class="revised-box">
      <b>“13. EARLY VACATION (REVISED).</b> If the Tenant vacates the premises on 1 May 2027 after giving thirty (30) days' written notice, a total deduction of <b>₹2,500 (Rupees Two Thousand Five Hundred only)</b> shall be made from the security deposit of ₹10,000, and the balance of ₹7,500 shall be refunded within seven (7) days.”
    </div>
    <p>All other terms of the Licence Agreement, including the monthly rent of ₹8,000 and the security deposit of ₹10,000, remain unchanged.</p>
    <p><b>This revision applies only to the stay from 1 January 2027 to 1 May 2027.</b> For any other stay dates or duration, the original Clause 13 continues to apply.</p>
    <div class="sign">
      <div><div class="line">For Sai Krupa PG · R. Srinivas Rao</div></div>
    </div>
    <div class="stamp">SAMPLE COPY · NOT A REAL CONTRACT</div>
  </div></body></html>`;
}

const docs = [
  ['agreement-A.png', agreementA()],
  ['agreement-B.png', agreementB()],
  ['revised-offer-A.png', revisedOfferA()],
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 1414 }, deviceScaleFactor: 1.35 });
for (const [name, html] of docs) {
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: path.join(OUT, name), fullPage: true, type: 'png' });
  console.log('wrote', name);
}
await browser.close();
