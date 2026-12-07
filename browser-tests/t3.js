// Game screen, lesson play tasks and practice drills.
const URL = 'file:///home/user/chess/dist/index.html';
module.exports = async (browser) => {
  const out = [], errs = [];
  const log = (...a) => { out.push(a.join(' ')); console.log(...a); };
  async function newPage(w, h, dark) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light', hasTouch: w < 600 });
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(`[${w}] pageerror ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errs.push(`[${w}] console ${m.text()}`); });
    await page.goto(URL); await page.waitForTimeout(100);
    return { ctx, page };
  }
  const S = page => page.evaluate(() => { const s = window.__lanternSession; return s ? { n: s.history.length, turn: s.pos.turn, me: s.me, over: s.over && s.over.text, warn: !!s.warn, hint: s.hint && s.hint.stage, thinking: s.thinking, viewing: s.viewing, fen: s.pos.fen() } : null; });
  const waitMine = async page => { for (let i = 0; i < 80; i++) { const s = await S(page); if (s && (s.over || (!s.thinking && s.turn === s.me))) return s; await page.waitForTimeout(100); } return S(page); };
  const click = async (page, sq) => { await page.click(`.sq[data-sq="${sq}"]`); await page.waitForTimeout(50); };
  const scrollW = page => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  // ---------- Desktop: a normal game as White on Beginner with Guide me ----------
  {
    const { ctx, page } = await newPage(1200, 860, false);
    await page.goto(URL + '#/play'); await page.waitForTimeout(150);
    await page.click('.seg-btn:has-text("White")');
    await page.click('.seg-btn:has-text("Beginner")');
    await page.click('.seg-btn:has-text("Guide me")');
    await page.screenshot({ path: '/tmp/shots/g0-setup.png', fullPage: true });
    await page.click('button:has-text("Start the game")');
    await page.waitForTimeout(250);
    let s = await S(page); log('start', JSON.stringify(s));
    await click(page, 12); await click(page, 28); // e2-e4
    s = await waitMine(page); log('after e4', s.n, 'moves');
    // Play some safe moves, then find a move the guide warns about
    let warned = false;
    for (let k = 0; k < 10 && !warned; k++) {
      const cand = await page.evaluate(() => {
        const s = window.__lanternSession, pos = s.pos.clone();
        const bad = pos.legalMoves().find(m => checkMove(pos, m, s.me));
        const good = pos.legalMoves().find(m => !checkMove(pos, m, s.me));
        return { bad: bad ? [bad.from, bad.to, bad.promo] : null, good: good ? [good.from, good.to] : null };
      });
      if (cand.bad) {
        await click(page, cand.bad[0]); await click(page, cand.bad[1]);
        await page.waitForTimeout(200);
        s = await S(page);
        const wtxt = await page.textContent('.warn-box').catch(() => '');
        log('warn shown:', s.warn, '|', wtxt.replace(/\s+/g, ' ').slice(0, 200));
        await page.screenshot({ path: '/tmp/shots/g1-warn.png' });
        const before = s.n;
        await page.click('.warn-box button:has-text("Take it back")'); await page.waitForTimeout(150);
        s = await S(page); log('after Take it back: warn', s.warn, 'moves', s.n, '(was', before + ')');
        await click(page, cand.bad[0]); await click(page, cand.bad[1]); await page.waitForTimeout(150);
        await page.click('.warn-box button:has-text("Play it anyway")'); await page.waitForTimeout(150);
        s = await waitMine(page); log('after Play it anyway: moves', s.n);
        warned = true;
      } else if (cand.good) { await click(page, cand.good[0]); await click(page, cand.good[1]); s = await waitMine(page); }
    }
    if (!warned) log('NO WARNING FOUND');
    await page.screenshot({ path: '/tmp/shots/g2-after.png' });
    // Hint
    s = await S(page);
    if (!s.over) {
      await page.click('.tools button:has-text("Hint")');
      for (let i = 0; i < 40; i++) { s = await S(page); if (s.hint === 1) break; await page.waitForTimeout(100); }
      log('hint stage', s.hint, '|', (await page.textContent('.hint-box')).replace(/\s+/g, ' ').slice(0, 200));
      await page.click('.tools button:has-text("Show the move")'); await page.waitForTimeout(200);
      s = await S(page);
      const arrows = await page.$$eval('.board svg.arrows path, .board svg path.arrow, .arrows *', e => e.length).catch(() => -1);
      log('hint stage after show', s.hint, 'arrow elements', arrows);
      await page.screenshot({ path: '/tmp/shots/g3-hint.png' });
    }
    // Take back
    const n0 = (await S(page)).n;
    await page.click('.tools button:has-text("Take back")'); await page.waitForTimeout(200);
    log('take back:', n0, '->', (await S(page)).n);
    // Toggles
    for (const t of ['Show danger', 'Safe-move colors', 'Control map', 'Square names']) { await page.click(`.toggle:has-text("${t}")`); await page.waitForTimeout(80); }
    await click(page, 6); await page.waitForTimeout(100); // select knight g1 to show safe dots
    await page.screenshot({ path: '/tmp/shots/g4-toggles.png' });
    for (const t of ['Show danger', 'Safe-move colors', 'Control map', 'Square names']) { await page.click(`.toggle:has-text("${t}")`); await page.waitForTimeout(50); }
    await page.click('.toggles button:has-text("Flip board")'); await page.waitForTimeout(100);
    await page.click('.toggles button:has-text("Flip board")'); await page.waitForTimeout(100);
    // History view
    await page.click('.move-list .mv >> nth=0'); await page.waitForTimeout(150);
    s = await S(page); log('viewing', s.viewing, 'banner', (await page.textContent('.view-banner')).trim());
    await page.screenshot({ path: '/tmp/shots/g5-view.png' });
    await page.click('.view-banner button'); await page.waitForTimeout(100);
    log('viewing after back', (await S(page)).viewing);
    // Illegal move message
    s = await waitMine(page);
    const illegal = await page.evaluate(() => { const s = window.__lanternSession, p = s.pos; for (let f = 0; f < 64; f++) { const pc = p.board[f]; if (!pc || (pc & 8) !== s.me) continue; const legal = new Set(p.legalMoves().filter(m => m.from === f).map(m => m.to)); for (let t = 0; t < 64; t++) if (t !== f && !legal.has(t) && (!p.board[t] || (p.board[t] & 8) !== s.me)) return [f, t]; } return null; });
    if (illegal) { await click(page, illegal[0]); await click(page, illegal[1]); await page.waitForTimeout(100); log('illegal msg:', (await page.textContent('.game-panel .feedback')).trim().slice(0, 160)); }
    await page.mouse.click(5, 5);
    // Drag and drop a legal move
    s = await waitMine(page);
    const dm = await page.evaluate(() => { const s = window.__lanternSession; const m = s.pos.legalMoves().find(m => !checkMove(s.pos, m, s.me) && !m.promo) || s.pos.legalMoves()[0]; return [m.from, m.to]; });
    const a = await page.$eval(`.sq[data-sq="${dm[0]}"]`, e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const b = await page.$eval(`.sq[data-sq="${dm[1]}"]`, e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const nBefore = s.n;
    await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 5 }); await page.mouse.move(b[0], b[1], { steps: 5 }); await page.mouse.up();
    await page.waitForTimeout(200);
    s = await S(page); log('drag move: moves', nBefore, '->', s.n, s.warn ? '(warned)' : '');
    if (s.warn) await page.click('.warn-box button:has-text("Play it anyway")');
    await waitMine(page);
    // Reload keeps the game
    const nKeep = (await S(page)).n; await page.reload(); await page.waitForTimeout(300);
    log('reload keeps game:', nKeep, '->', (await S(page)).n);
    await page.screenshot({ path: '/tmp/shots/g6-desktop.png' });
    await ctx.close();
  }

  // ---------- Promotion and checkmate from set positions ----------
  {
    const { ctx, page } = await newPage(1200, 860, false);
    await page.evaluate(() => localStorage.setItem('lantern-chess:game', JSON.stringify({ me: 0, level: 0, coach: 'tips', fen: '7k/P7/8/8/8/8/8/K7 w - - 0 1', moves: [], over: false })));
    await page.goto(URL + '#/game'); await page.waitForTimeout(200);
    await click(page, 48); await click(page, 56); await page.waitForTimeout(150);
    const promoBtns = await page.$$eval('.promo-btn', e => e.length);
    log('promotion buttons', promoBtns);
    await page.screenshot({ path: '/tmp/shots/g7-promo.png' });
    await page.click('.promo-btn >> nth=0'); await page.waitForTimeout(150);
    let s = await S(page); log('after promo fen', s.fen);
    await page.evaluate(() => localStorage.setItem('lantern-chess:game', JSON.stringify({ me: 0, level: 0, coach: 'guide', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', moves: [], over: false })));
    await page.goto(URL + '#/'); await page.goto(URL + '#/game'); await page.waitForTimeout(200);
    await click(page, 0); await click(page, 56); await page.waitForTimeout(300);
    s = await S(page); log('mate over:', s.over, '| end card:', (await page.textContent('.game-panel .end').catch(() => 'NONE')).replace(/\s+/g, ' ').slice(0, 120));
    await page.screenshot({ path: '/tmp/shots/g8-mate.png' });
    await page.click('.end button:has-text("Play again")'); await page.waitForTimeout(250);
    s = await S(page); log('play again fen', s.fen, 'moves', s.n);
    await ctx.close();
  }

  // ---------- Phone, dark: play as Black ----------
  {
    const { ctx, page } = await newPage(375, 740, true);
    await page.goto(URL + '#/play'); await page.waitForTimeout(150);
    log('phone setup overflow', await scrollW(page));
    await page.screenshot({ path: '/tmp/shots/p0-setup.png', fullPage: true });
    await page.click('.seg-btn:has-text("Black")');
    await page.click('.seg-btn:has-text("Casual")');
    await page.click('button:has-text("Start the game")');
    let s = await waitMine(page); log('black: computer moved first, moves', s.n, 'me', s.me);
    const orient = await page.evaluate(() => { const a = document.querySelector('.sq[data-sq="0"]').getBoundingClientRect(), h8 = document.querySelector('.sq[data-sq="63"]').getBoundingClientRect(); return a.y < h8.y ? 'a1 at top (black view)' : 'a1 at bottom'; });
    log('orientation', orient);
    for (let k = 0; k < 4; k++) {
      s = await waitMine(page); if (s.over) break;
      const mv = await page.evaluate(() => { const s = window.__lanternSession; const m = s.pos.legalMoves().find(m => !checkMove(s.pos, m, s.me) && !m.promo); return m ? [m.from, m.to] : null; });
      if (!mv) break;
      await page.tap(`.sq[data-sq="${mv[0]}"]`); await page.waitForTimeout(60); await page.tap(`.sq[data-sq="${mv[1]}"]`); await page.waitForTimeout(100);
    }
    s = await waitMine(page); log('phone moves', s.n);
    log('phone game overflow', await scrollW(page));
    await page.screenshot({ path: '/tmp/shots/p1-game.png' });
    await page.screenshot({ path: '/tmp/shots/p1-game-full.png', fullPage: true });
    await page.tap('.tools button:has-text("Hint")');
    for (let i = 0; i < 40; i++) { s = await S(page); if (s.hint === 1) break; await page.waitForTimeout(100); }
    await page.screenshot({ path: '/tmp/shots/p2-hint-full.png', fullPage: true });
    await ctx.close();
  }

  // ---------- Lesson play tasks ----------
  {
    const { ctx, page } = await newPage(1200, 860, false);
    const lessons = await page.evaluate(() => ALL_LESSONS.flatMap(x => x.lesson.steps.map((st, i) => st.task.type === 'play' ? [x.unit.id, x.lesson.id, i] : null).filter(Boolean)));
    log('play tasks', JSON.stringify(lessons));
    for (const [u, l, i] of lessons) {
      await page.goto(`${URL}#/learn`); await page.waitForTimeout(100);
      await page.goto(`${URL}#/lesson/${u}/${l}`); await page.waitForTimeout(150);
      for (let k = 0; k < i; k++) { await page.click('.panel .actions .skip, .panel .actions .btn.primary'); await page.waitForTimeout(150); }
      let s = await S(page); let moves = 0;
      for (let k = 0; k < 40; k++) {
        s = await waitMine(page); if (s.over) break;
        // Use the hint engine to pick each move, like a user pressing Hint twice
        await page.click('.tools button:has-text("Hint")');
        for (let w = 0; w < 50; w++) { s = await S(page); if (s.hint === 1 || s.hint == null) break; await page.waitForTimeout(100); }
        const mv = await page.evaluate(() => { const s = window.__lanternSession; return s.hint && s.hint.data && s.hint.data.move ? [s.hint.data.move.from, s.hint.data.move.to, s.hint.data.move.promo] : null; });
        if (!mv) { log('no hint move'); break; }
        await click(page, mv[0]); await click(page, mv[1]);
        if (mv[2]) { await page.waitForTimeout(100); const btns = await page.$$('.promo-btn'); if (btns.length) await btns[0].click(); }
        await page.waitForTimeout(100);
        s = await S(page); if (s.warn) { log('hint move was warned about!'); await page.click('.warn-box button:has-text("Play it anyway")'); }
        moves++;
      }
      s = await S(page);
      const fb = (await page.textContent('.panel .feedback')).trim();
      const doneBtn = !!(await page.$('.panel .actions .btn.primary'));
      log(`lesson ${l}#${i + 1}: over=${s.over} myMoves=${moves} completed=${doneBtn} feedback="${fb.slice(0, 100)}"`);
      await page.screenshot({ path: `/tmp/shots/l-${l}-${i + 1}.png` });
    }
    await ctx.close();
  }

  // ---------- Practice drills (phone) ----------
  {
    const { ctx, page } = await newPage(375, 740, false);
    await page.goto(URL + '#/practice'); await page.waitForTimeout(150);
    await page.screenshot({ path: '/tmp/shots/p3-practice.png', fullPage: true });
    await page.goto(URL + '#/practice/squares'); await page.waitForTimeout(150);
    await page.click('.panel .actions button:has-text("Start")'); await page.waitForTimeout(100);
    let hits = 0;
    for (let k = 0; k < 8; k++) {
      const name = (await page.textContent('.big-prompt')).trim();
      const sq = await page.evaluate(n => sqFrom(n), name);
      if (sq == null || sq < 0) { log('bad prompt', name); break; }
      await page.tap(`.sq[data-sq="${sq}"]`); await page.waitForTimeout(60); hits++;
    }
    await page.tap(`.sq[data-sq="0"]`); await page.waitForTimeout(60);
    log('square drill counter:', (await page.textContent('.counter')).trim(), '| fb:', (await page.textContent('.feedback')).trim());
    log('drill overflow', await scrollW(page));
    await page.screenshot({ path: '/tmp/shots/p4-squares.png', fullPage: true });
    await page.goto(URL + '#/practice/hunt'); await page.waitForTimeout(600);
    let right = 0;
    for (let r = 0; r < 10; r++) {
      const ans = await page.evaluate(() => { const e = document.querySelector('.big-prompt'); return e ? e.textContent : ''; });
      // pick answer squares from the generated position via the board's danger rings is not exposed; try every own/enemy piece until correct
      const squares = await page.$$eval('.sq', els => els.map(e => +e.dataset.sq));
      let solved = false;
      for (const sq of squares) {
        const hasPiece = await page.evaluate(n => !!document.querySelector(`.pieces [data-sq="${n}"], .pc[data-sq="${n}"]`), sq);
        if (!hasPiece) continue;
        await page.tap(`.sq[data-sq="${sq}"]`); await page.waitForTimeout(40);
        const fb = await page.getAttribute('.feedback', 'class');
        if (/ok/.test(fb)) { solved = true; break; }
      }
      if (r === 0) { log('hunt prompt:', ans.trim().slice(0, 120)); await page.screenshot({ path: '/tmp/shots/p5-hunt.png', fullPage: true }); }
      if (!solved) { log('hunt round', r + 1, 'not solved by tapping pieces'); break; }
      right++;
      const nb = await page.$('.panel .actions .btn.primary'); if (nb) await nb.tap(); await page.waitForTimeout(400);
    }
    log('hunt rounds solved', right, '| final:', (await page.textContent('.panel')).replace(/\s+/g, ' ').slice(0, 160));
    await page.screenshot({ path: '/tmp/shots/p6-hunt-end.png', fullPage: true });
    await ctx.close();
  }
  console.log('ERRORS', JSON.stringify(errs, null, 1));
};
