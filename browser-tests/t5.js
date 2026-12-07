// Inside a sandboxed frame with no storage (like an embedded viewer)
module.exports = async (browser) => {
  const ctx = await browser.newContext({ viewport: { width: 1120, height: 840 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); });
  await page.goto('file:///home/user/chess-test/frame.html'); await page.waitForTimeout(500);
  const f = page.frames().find(x => x !== page.mainFrame());
  const title = async () => (await f.textContent('.htitle')).trim() || '(home)';
  console.log('start', await title(), await f.evaluate(() => { try { localStorage.length; return 'storage ok'; } catch (e) { return 'storage blocked'; } }));
  await f.click('a.tile[href="#/learn"], a[href="#/learn"]'); await f.waitForTimeout(200); console.log('learn ->', await title());
  await f.click('.lesson-list a >> nth=0'); await f.waitForTimeout(200); console.log('lesson ->', await title(), (await f.textContent('.kicker')).trim());
  await f.click('.panel .actions .btn.primary'); await f.waitForTimeout(150); console.log('next ->', (await f.textContent('.kicker')).trim());
  await f.click('a.back'); await f.waitForTimeout(200); console.log('back ->', await title());
  await f.click('a.brand'); await f.waitForTimeout(200); console.log('brand ->', await title());
  await f.click('.hero-actions a.btn >> nth=1'); await f.waitForTimeout(200); console.log('play ->', await title());
  await f.click('button:has-text("Start the game")'); await f.waitForTimeout(300); console.log('start game ->', await title(), !!(await f.$('.game-panel')));
  await f.click('.sq[data-sq="12"]'); await f.click('.sq[data-sq="28"]'); await f.waitForTimeout(1500);
  console.log('moves after e4:', await f.$$eval('.move-list .mv', e => e.map(x => x.textContent).join(' ')));
  await f.click('.tools button:has-text("New game")'); await f.waitForTimeout(200); console.log('new game ->', await title(), (await f.textContent('main')).includes('game in progress') ? 'resume offered' : 'no resume');
  await f.click('.icon-btn[aria-label="Settings"]'); await f.waitForTimeout(100);
  await f.click('dialog button:has-text("Reset progress")'); await f.waitForTimeout(80);
  console.log('reset btn:', (await f.textContent('dialog .btn.danger')).trim());
  await f.click('dialog .btn.danger'); await f.waitForTimeout(200);
  console.log('after reset ->', await title(), (await f.textContent('main')).includes('game in progress') ? 'resume still offered' : 'cleared');
  await page.screenshot({ path: '/tmp/shots/frame.png' });
  console.log('ERRORS', JSON.stringify(errs));
};
