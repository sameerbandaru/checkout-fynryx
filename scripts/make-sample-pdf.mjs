/**
 * Generates a PDF version of the synthetic revised written offer (for PDF pipeline testing).
 * Run: node scripts/make-sample-pdf.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = path.resolve('fixtures/sample');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  body { font-family: Georgia, 'Times New Roman', serif; color: #241f1a; margin: 56px 64px; font-size: 15px; line-height: 1.55; }
  h1 { text-align: center; letter-spacing: 0.1em; font-size: 22px; margin-bottom: 2px; }
  .sub { text-align: center; letter-spacing: 0.06em; font-size: 12px; margin-bottom: 18px; color: #4a4238; }
  .rule { height: 2px; background: #2a241d; margin: 10px 0 16px; }
  .box { border: 1.5px solid #2a241d; padding: 12px 16px; margin: 14px 0; }
  .small { font-size: 11px; color: #5a5045; margin-top: 28px; }
</style></head><body>
  <h1>REVISED WRITTEN OFFER</h1>
  <div class="sub">SAI KRUPA PG · MADHAPUR, HYDERABAD · SAMPLE · SYNTHETIC</div>
  <div class="rule"></div>
  <p><b>Date:</b> 27 December 2026<br/><b>To:</b> [Student Name]<br/><b>Subject:</b> Revised terms for a four-month stay from 1 January 2027 to 1 May 2027</p>
  <p>Further to your enquiry, for a stay of <b>four (4) months from 1 January 2027 to 1 May 2027 (check-out on 1 May 2027)</b>, Clause 13 (Early Vacation) of the Licence Agreement dated 20 December 2026 is replaced as follows:</p>
  <div class="box"><b>“13. EARLY VACATION (REVISED).</b> If the Tenant vacates the premises on 1 May 2027 after giving thirty (30) days' written notice, a total deduction of <b>₹2,500 (Rupees Two Thousand Five Hundred only)</b> shall be made from the security deposit of ₹10,000, and the balance of ₹7,500 shall be refunded within seven (7) days.”</div>
  <p>All other terms of the Licence Agreement, including the monthly rent of ₹8,000 and the security deposit of ₹10,000, remain unchanged.</p>
  <p><b>This revision applies only to the stay from 1 January 2027 to 1 May 2027.</b> For any other stay dates or duration, the original Clause 13 continues to apply.</p>
  <p style="margin-top:34px">For Sai Krupa PG · R. Srinivas Rao</p>
  <p class="small">SAMPLE COPY · NOT A REAL CONTRACT · Generated for the CHECKOUT demo.</p>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({ path: path.join(OUT, 'revised-offer-A.pdf'), format: 'A4', printBackground: true, margin: { top: '20mm', bottom: '20mm', left: '20mm', right: '20mm' } });
await browser.close();
console.log('wrote fixtures/sample/revised-offer-A.pdf');
