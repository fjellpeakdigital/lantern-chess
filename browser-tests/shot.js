// Usage: node shot.js <script.js>  (the script exports async function(page, ctx))
const chromium = (require('@sparticuz/chromium').default || require('@sparticuz/chromium'));
const { chromium: pw } = require('playwright-core');
(async () => {
  const exe = await chromium.executablePath();
  const browser = await pw.launch({ executablePath: exe, args: chromium.args, headless: true });
  const run = require(require('path').resolve(process.argv[2]));
  try { await run(browser); } catch (e) { console.error('ERROR', e); process.exitCode = 1; }
  await browser.close();
})();
