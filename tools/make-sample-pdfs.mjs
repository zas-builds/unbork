// Prints the two sample reports on /sample to PDF, with every fold open, so
// the downloads match the page exactly. Needs the dev server running:
//   node tools/dev-server.mjs 8787 &
//   node tools/make-sample-pdfs.mjs [playwright module path]
import { pathToFileURL } from 'node:url';

const pw = process.argv[2] || '/opt/node-tools/node_modules/playwright/index.mjs';
const { chromium } = await import(pathToFileURL(pw).href);
const base = process.env.BASE || 'http://127.0.0.1:8787';
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [doc, file] of [['free', 'unbork-free-report-sample.pdf'], ['unborked', 'unbork-unborked-report-sample.pdf']]) {
  await page.emulateMedia({ media: 'screen' });
  await page.goto(`${base}/sample?doc=${doc}&print=1`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.paper', { state: 'attached' });
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: `public/samples/${file}`, format: 'A4', printBackground: true, margin: { top: '14mm', bottom: '14mm', left: '12mm', right: '12mm' } });
  console.log('wrote', file);
}
await browser.close();
