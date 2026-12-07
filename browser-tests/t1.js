const path = require('path');
const URL = 'file:///home/user/chess/dist/index.html';
module.exports = async (browser) => {
  for (const [name, vp, scheme] of [['desk', { width: 1280, height: 800 }, 'light'], ['phone', { width: 375, height: 760 }, 'dark']]) {
    const ctx = await browser.newContext({ viewport: vp, colorScheme: scheme, hasTouch: name === 'phone', isMobile: name === 'phone', deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push('pageerror ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); });
    await page.goto(URL);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `/tmp/s-${name}-home.png`, fullPage: true });
    await page.goto(URL + '#/learn'); await page.waitForTimeout(300);
    await page.screenshot({ path: `/tmp/s-${name}-learn.png`, fullPage: true });
    await page.goto(URL + '#/lesson/rules/rook'); await page.waitForTimeout(300);
    await page.screenshot({ path: `/tmp/s-${name}-lesson.png`, fullPage: true });
    const sw = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    console.log(name, 'scrollWidth', sw, 'errors', errs);
    await ctx.close();
  }
};
