const URL = 'file:///home/user/chess/dist/index.html';
module.exports = async (browser) => {
  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true, colorScheme: 'dark' });
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push('pageerror ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); });
  await page.goto(URL + '#/practice/hunt'); await page.waitForTimeout(500);
  const kinds = {};
  for (let r = 0; r < 10; r++) {
    for (let w = 0; w < 30; w++) { const ready = await page.evaluate(() => !!window.__lanternHunt && !/Setting up/.test(document.querySelector('.big-prompt').textContent)); if (ready) break; await page.waitForTimeout(100); }
    const info = await page.evaluate(() => { const c = window.__lanternHunt; const occupied = []; for (let s = 0; s < 64; s++) if (c.pos.board[s]) occupied.push(s); return { kind: c.kind, ans: c.answer.map(a => a.sq), occupied, fen: c.pos.fen() }; });
    kinds[info.kind] = (kinds[info.kind] || 0) + 1;
    if (r === 0) {
      const wrong = info.occupied.find(s => !info.ans.includes(s));
      await page.tap(`.sq[data-sq="${wrong}"]`); await page.waitForTimeout(80);
      console.log('wrong tap fb:', (await page.textContent('.feedback')).trim());
      await page.screenshot({ path: '/tmp/shots/h0-wrong.png' });
    }
    await page.tap(`.sq[data-sq="${info.ans[0]}"]`); await page.waitForTimeout(80);
    const fb = (await page.textContent('.feedback')).trim();
    if (r < 3) console.log(`round ${r + 1} ${info.kind} ${info.fen} -> ${fb}`);
    if (r === 1) await page.screenshot({ path: '/tmp/shots/h1-right.png', fullPage: true });
    await page.tap('.panel .actions .btn.primary'); await page.waitForTimeout(200);
  }
  console.log('kinds', JSON.stringify(kinds), '| end:', (await page.textContent('.panel')).replace(/\s+/g, ' ').slice(0, 120));
  await page.screenshot({ path: '/tmp/shots/h2-end.png', fullPage: true });
  console.log('ERRORS', JSON.stringify(errs));
};
