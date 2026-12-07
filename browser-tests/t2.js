// Walk through every lesson like a user would, solving each step.
const URL = 'file:///home/user/chess/dist/index.html';
module.exports = async (browser) => {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 860 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); });
  await page.goto(URL);
  const lessons = await page.evaluate(() => ALL_LESSONS.map(x => [x.unit.id, x.lesson.id, x.lesson.steps.map(s => s.task.type)]));
  const clickSq = async n => { await page.click(`.sq[data-sq="${n}"]`); await page.waitForTimeout(60); };
  let solvedSteps = 0, problems = [];
  for (const [u, l, types] of lessons) {
    await page.goto(`${URL}#/lesson/${u}/${l}`);
    await page.waitForTimeout(150);
    for (let i = 0; i < types.length; i++) {
      const tp = types[i];
      const info = await page.evaluate(([u, l, i]) => {
        const step = UNITS.find(x => x.id === u).lessons.find(x => x.id === l).steps[i];
        const pos = new Position(step.fen), t = step.task;
        const r = { type: t.type };
        if (t.type === 'move') {
          const g = pos.legalMoves().find(m => !gradeMove(pos, m, pos.turn, t.rules, t.params || {}));
          r.move = g ? [g.from, g.to, g.promo] : null;
          const bad = pos.legalMoves().find(m => gradeMove(pos, m, pos.turn, t.rules, t.params || {}));
          r.bad = bad ? [bad.from, bad.to, bad.promo] : null;
        }
        if (t.type === 'pick' || t.type === 'squares') r.answer = answerSquares(pos, t.answer);
        if (t.type === 'choice') r.ok = t.options.findIndex(o => o.ok);
        if (t.type === 'targets') {
          // BFS path
          const me = pos.turn, tset = t.targets.map(sqFrom), full = (1 << tset.length) - 1;
          let frontier = [{ p: forcedTurn(pos, me), mask: 0, path: [] }]; const seen = new Set(); let found = null;
          for (let d = 0; d < 14 && !found; d++) {
            const next = [];
            for (const f of frontier) { for (const m of forcedTurn(f.p, me).legalMoves()) {
              const q = forcedTurn(f.p, me); q.make(m); q.turn = me; q.ep = -1;
              let nm = f.mask; const k = tset.indexOf(m.to); if (k >= 0) nm |= 1 << k;
              const path = f.path.concat([[m.from, m.to]]);
              if (nm === full) { found = path; break; }
              const key = q.fen().split(' ')[0] + nm; if (seen.has(key)) continue; seen.add(key);
              next.push({ p: q, mask: nm, path });
            } if (found) break; }
            frontier = next;
          }
          r.path = found;
        }
        return r;
      }, [u, l, i]);
      if (info.type === 'move') {
        if (info.bad && i % 2 === 0) { // try a wrong move first sometimes
          await clickSq(info.bad[0]); await clickSq(info.bad[1]);
          if (info.bad[2]) await page.click('.promo-btn');
          await page.waitForTimeout(250);
          const fb = await page.textContent('.feedback');
          if (!fb) problems.push(`${u}/${l}#${i + 1} no feedback for wrong move`);
          await page.waitForTimeout(1400);
        }
        await clickSq(info.move[0]); await clickSq(info.move[1]);
        if (info.move[2]) await page.click('.promo-btn');
        await page.waitForTimeout(200);
      } else if (info.type === 'pick') { await clickSq(info.answer[0]); }
      else if (info.type === 'squares') { for (const s of info.answer) await clickSq(s); await page.click('.panel .actions button:has-text("Check")'); }
      else if (info.type === 'choice') { await page.click(`.choices .choice >> nth=${info.ok}`); }
      else if (info.type === 'targets') { for (const [f, t] of info.path) { await clickSq(f); await clickSq(t); } await page.waitForTimeout(100); }
      else if (info.type === 'find') {
        for (let k = 0; k < 12; k++) {
          const done = await page.evaluate(() => !!document.querySelector('.panel .actions .btn.primary'));
          if (done) break;
          const name = await page.textContent('.big-prompt b').catch(() => null);
          if (!name) break;
          const n = await page.evaluate(nm => sqFrom(nm), name.trim());
          await clickSq(n); await page.waitForTimeout(100);
        }
      } else if (info.type === 'name') {
        for (let k = 0; k < 12; k++) {
          const done = await page.evaluate(() => !!document.querySelector('.panel .actions .btn.primary'));
          if (done) break;
          const name = await page.evaluate(() => { const e = document.querySelector('.sq.t-chosen'); return e ? sqName(+e.dataset.sq) : null; });
          await page.click(`.name-opts button:has-text("${name}")`); await page.waitForTimeout(80);
        }
      } else if (info.type === 'play') {
        // played separately in t3
        await page.click('.panel .actions .skip');
        continue;
      }
      const btn = await page.$('.panel .actions .btn.primary');
      if (!btn) { const fb = await page.textContent('.feedback').catch(() => ''); problems.push(`${u}/${l}#${i + 1} (${tp}) not completed. Feedback: ${fb}`); await page.screenshot({ path: `/tmp/fail-${l}-${i + 1}.png` }); await page.click('.panel .actions .skip'); continue; }
      solvedSteps++;
      if (l === 'knight' && i === 2) await page.screenshot({ path: '/tmp/s-knight-done.png' });
      if (l === 'control' && i === 4) await page.screenshot({ path: '/tmp/s-control.png' });
      if (l === 'castling' && i === 4) await page.screenshot({ path: '/tmp/s-castle-choice.png' });
      await btn.click();
      await page.waitForTimeout(120);
    }
    const complete = await page.$('.complete');
    if (!complete) problems.push(`${u}/${l}: no completion card`);
  }
  console.log('steps solved', solvedSteps);
  console.log('problems', problems);
  console.log('errors', errs);
  await page.goto(URL + '#/learn'); await page.waitForTimeout(200);
  await page.screenshot({ path: '/tmp/s-learn-done.png', fullPage: true });
  await ctx.close();
};
