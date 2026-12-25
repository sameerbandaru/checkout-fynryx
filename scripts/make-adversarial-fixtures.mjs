/**
 * Creates synthetic adversarial fixtures for testing honest failure handling:
 *  - missing-clause-page.png : agreement page 1 with no early-exit clause (simulates a missing page)
 *  - blurry-terms.png        : heavily blurred photo of the terms (simulates an unreadable photo)
 * These are test fixtures, clearly labelled synthetic. Run: node scripts/make-adversarial-fixtures.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const OUT = path.resolve('fixtures/adversarial');
fs.mkdirSync(OUT, { recursive: true });

const css = `body { font-family: Georgia, serif; margin: 70px 80px; color: #241f1a; background: #f4eedf; font-size: 18px; line-height: 1.55; }
h1 { text-align: center; letter-spacing: .1em; font-size: 26px; margin-bottom: 4px; } .sub { text-align: center; font-size: 14px; margin-bottom: 20px; }
ol { padding-left: 28px; } li { margin-bottom: 12px; } .wm { position: fixed; top: 24px; right: 30px; font-family: monospace; font-size: 11px; color: #8a7a60; }`;

const page1 = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
<div class="wm">SAMPLE · SYNTHETIC · CHECKOUT TEST</div>
<h1>LICENCE AGREEMENT</h1><div class="sub">SAI KRUPA PG · PAGE 1 OF 2</div>
<ol>
<li><b>PREMISES.</b> One single-occupancy room at Sai Krupa PG, Madhapur, Hyderabad.</li>
<li><b>TERM.</b> Eleven (11) months from the date of check-in.</li>
<li><b>RENT.</b> The Tenant shall pay rent of ₹8,000 (Rupees Eight Thousand only) per calendar month.</li>
<li><b>SECURITY DEPOSIT.</b> The Tenant shall pay a refundable security deposit of ₹10,000 (Rupees Ten Thousand only) at check-in.</li>
<li><b>MINIMUM STAY.</b> The minimum stay is six (6) months from the date of check-in.</li>
<li><b>NOTICE.</b> The Tenant shall give thirty (30) days' written notice before vacating.</li>
<li><b>INCLUDED SERVICES.</b> Electricity, water and Wi-Fi are included in the rent. No other charges are payable.</li>
<li><b>RULES.</b> Silence hours are 10:00 PM to 7:00 AM.</li>
<li><b>MAINTENANCE.</b> The Tenant shall keep the room in good condition.</li>
<li><b>DECLARATION.</b> The Tenant confirms the information provided is true.</li>
</ol>
<p><i>[Page 2 — clauses 11 to 15 — is not included in this photo.]</i></p>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 1300 }, deviceScaleFactor: 1.3 });
await page.setContent(page1, { waitUntil: 'load' });
await page.screenshot({ path: path.join(OUT, 'missing-clause-page.png'), fullPage: true });
await browser.close();

// Blur + rotate the agreement photo to simulate an unreadable phone photo.
const py = `
from PIL import Image, ImageFilter
img = Image.open(r"fixtures/sample/agreement-A.png").convert("RGB")
img = img.rotate(4.5, expand=True, fillcolor=(225, 219, 205))
img = img.filter(ImageFilter.GaussianBlur(radius=9))
img.save(r"fixtures/adversarial/blurry-terms.png")
`;
execFileSync('python', ['-c', py], { stdio: 'inherit' });
console.log('wrote fixtures/adversarial/missing-clause-page.png and blurry-terms.png');
