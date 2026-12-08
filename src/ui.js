// ---------------------------------------------------------------------------
// Lantern Chess: screens
// ---------------------------------------------------------------------------

const LOGO = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M26 10a6 6 0 0 1 12 0" fill="none" stroke="#f3c35a" stroke-width="4" stroke-linecap="round"/><rect x="19" y="11" width="26" height="7" rx="3" fill="#f3c35a"/><rect x="17" y="18" width="30" height="33" rx="7" fill="#ffe3a0" stroke="#f3c35a" stroke-width="3"/><path d="M32 25c5 6 7 9 7 13a7 7 0 0 1-14 0c0-4 2-7 7-13z" fill="#ea7d2c"/><path d="M32 33c2 3 3 4 3 6a3 3 0 0 1-6 0c0-2 1-3 3-6z" fill="#ffd25e"/><rect x="19" y="51" width="26" height="7" rx="3" fill="#f3c35a"/></svg>';

const ALL_LESSONS = [];
for (const u of UNITS) for (const l of u.lessons) ALL_LESSONS.push({ unit: u, lesson: l });
function doneSet() { return store.get('done', {}); }
function markDone(id) { const d = doneSet(); d[id] = Date.now(); store.set('done', d); recordPractice(); }
function scenDone() { return store.get('scen-done', {}); }
function markScenario(id) { const d = scenDone(); if (!d[id]) { d[id] = Date.now(); store.set('scen-done', d); } recordPractice(); }
function scenSolved() { const d = scenDone(); return ALL_SCENARIOS.filter(x => d[x.item.id]).length; }
// The first one not yet solved, so the Practice tile can point somewhere.
function nextScenario() { const d = scenDone(); return ALL_SCENARIOS.find(x => !d[x.item.id]) || null; }
function nextLesson() { const d = doneSet(); return ALL_LESSONS.find(x => !d[x.lesson.id]) || null; }

// Days the child did something, kept as local dates so 'today' means their
// today. This is not a streak: a streak makes the day you miss into a
// failure, and nothing here should do that. It just shows the week.
function todayKey(d) {
  d = d || new Date();
  const p2 = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
function recordPractice() {
  const k = todayKey();
  const days = store.get('days', []);
  if (days[days.length - 1] === k) return;
  if (!days.includes(k)) days.push(k);
  store.set('days', days.slice(-180));
}
// The last seven days, oldest first, each marked done or not.
function practiceWeek() {
  const days = new Set(store.get('days', []));
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push({ key: todayKey(d), label: ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()],
      full: d.toLocaleDateString(undefined, { weekday: 'long' }), done: days.has(todayKey(d)), today: i === 0 });
  }
  return out;
}
let main, headerTitle, backBtn, current = null;

function boot() {
  store.probe();
  Think.start();
  applyTheme();
  const app = document.getElementById('app');
  backBtn = h('a', { class: 'back', href: '#/', 'aria-label': 'Back' }, h('span', { html: '&larr;' }), h('span', { class: 'back-text' }, 'Back'));
  headerTitle = h('span', { class: 'htitle' });
  const header = h('header', { class: 'top' },
    backBtn,
    h('a', { class: 'brand', href: '#/' }, h('span', { class: 'logo', html: LOGO }), h('span', { class: 'brand-name' }, 'Lantern Chess')),
    headerTitle,
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Settings', onclick: openSettings, html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm8.94 4.56-1.67 1.3.04 2.1-2.08.5-1.07 1.81-2.02-.62L12 19.6l-1.14-1.45-2.02.62-1.07-1.81-2.08-.5.04-2.1-1.67-1.3 1.03-1.84L3.06 9.4l1.67-1.3-.04-2.1 2.08-.5 1.07-1.81 2.02.62L12 2.86l1.14 1.45 2.02-.62 1.07 1.81 2.08.5-.04 2.1 1.67 1.3-1.03 1.84z"/></svg>' }));
  main = h('main', { id: 'main', tabindex: '-1' });
  app.append(header, main);
  // Navigation keeps its own record of where we are, so it still works where the
  // address bar can't be changed (for example inside an embedded viewer).
  window.addEventListener('hashchange', () => { const h2 = location.hash || '#/'; if (h2 !== here) { here = h2; route(); } });
  window.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    e.preventDefault();
    go(a.getAttribute('href'));
  }, true);
  route();
}

let here = location.hash || '#/';
function go(hash) {
  here = hash || '#/';
  try { if (location.hash !== here) location.hash = here; } catch (e) { /* address bar not available */ }
  setTimeout(route, 0);
}

function setHeader(title, back) {
  headerTitle.textContent = title || '';
  document.title = title ? `${title} · Lantern Chess` : 'Lantern Chess';
  backBtn.style.display = back ? '' : 'none';
  document.querySelector('.top').classList.toggle('home', !back);
  if (back) backBtn.setAttribute('href', back);
}

// Element.append() turns a null into the literal text "null"; h() already
// filters those out, so do the same for anything going straight into main.
// Player names are typed in, and a couple of status lines are built as HTML.
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function addToMain(...kids) { for (const k of kids.flat(3)) if (k != null && k !== false) main.append(k); }
function route() {
  if (current && current.destroy) current.destroy();
  current = null;
  main.textContent = '';
  main.className = '';
  window.scrollTo(0, 0);
  const parts = here.replace(/^#\/?/, '').split('/').filter(Boolean);
  switch (parts[0]) {
    case 'learn': current = screenLearn(); break;
    case 'lesson': current = screenLesson(parts[1], parts[2]); break;
    case 'play': current = screenPlaySetup(); break;
    case 'game': current = screenGame(false); break;
    case 'friend': current = screenFriendSetup(); break;
    case 'friendgame': current = screenGame(true); break;
    case 'review': current = screenReview(); break;
    case 'practice':
      if (parts[1] === 'squares') current = screenSquareDrill();
      else if (parts[1] === 'hunt') current = screenHunt();
      else if (parts[1] === 'scenarios') current = screenScenarioList();
      else if (parts[1] === 'scenario') current = screenScenario(parts[2], parts[3]);
      else current = screenPractice();
      break;
    default: current = screenHome();
  }
  if (routed) main.focus();
  routed = true;
}
let routed = false;

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Carrying progress between computers
//
// Needed because storage is not guaranteed when the page is opened straight
// from a USB stick. A file the player saves themselves always works.
// ---------------------------------------------------------------------------
function saveProgressFile() {
  const blob = new Blob([JSON.stringify(progressFile(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: progressFileName() });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Calls back with the number of things restored, or -1 if the file was not ours.
function loadProgressFile(done) {
  const input = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
  const finish = n => { input.remove(); done(n); };
  input.onchange = () => {
    const file = input.files && input.files[0];
    if (!file) { input.remove(); return; }
    const reader = new FileReader();
    reader.onload = () => { let n = -1; try { n = store.importAll(JSON.parse(reader.result)); } catch (e) { n = -1; } finish(n); };
    reader.onerror = () => finish(-1);
    reader.readAsText(file);
  };
  document.body.append(input);
  input.click();
}

function openSettings() {
  const dlg = h('dialog', { class: 'settings', 'aria-label': 'Settings' });
  const row = (label, input) => h('label', { class: 'set-row' }, h('span', null, label), input);
  const sound = h('input', { type: 'checkbox' }); sound.checked = settings.sound;
  sound.onchange = () => { settings.sound = sound.checked; saveSettings(); };
  const theme = h('select', null, ['auto', 'light', 'dark'].map(v => h('option', { value: v }, { auto: 'Match my device', light: 'Light', dark: 'Dark' }[v])));
  theme.value = settings.theme;
  theme.onchange = () => { settings.theme = theme.value; saveSettings(); };
  let armed = false;
  const reset = h('button', { type: 'button', class: 'btn ghost small', onclick: () => {
    if (!armed) { armed = true; reset.textContent = 'Tap again to clear everything'; reset.classList.add('danger'); return; }
    store.del('done'); store.del('game'); store.del('game2'); store.del('scen-done'); store.del('best-squares'); store.del('best-hunt'); dlg.close(); route();
  } }, 'Reset progress');
  const note = h('p', { class: 'muted small' });
  const saveBtn = h('button', { type: 'button', class: 'btn ghost small', onclick: saveProgressFile }, 'Save to a file');
  const loadBtn = h('button', { type: 'button', class: 'btn ghost small', onclick: () => loadProgressFile(n => {
    if (n < 0) { note.textContent = "That file wasn't a Lantern Chess progress file."; note.className = 'small warn-text'; return; }
    dlg.close();
    route();
  }) }, 'Load from a file');
  if (store.ok) {
    note.textContent = 'Your progress is saved in this browser. Save it to a file to carry it to another computer.';
  } else {
    note.textContent = "This browser won't let the page save anything, so your progress will be lost when you close it. Save it to a file to keep it.";
    note.className = 'small warn-text';
  }
  dlg.append(
    h('h2', null, 'Settings'),
    row('Sounds', sound),
    row('Theme', theme),
    h('div', { class: 'set-row' }, h('span', null, 'Lesson progress'), reset),
    h('div', { class: 'set-row' }, h('span', null, 'Progress file'), h('span', { class: 'set-pair' }, saveBtn, loadBtn)),
    note,
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary', onclick: () => dlg.close() }, 'Done')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------
// A quiet seven-day strip. No count, no streak, no nagging on an empty day.
function weekStrip() {
  const week = practiceWeek();
  if (!week.some(d => d.done)) return null;
  const n = week.filter(d => d.done).length;
  return h('section', { class: 'week' },
    h('span', { class: 'week-label muted small' }, n === 1 ? 'You played once this week' : `You played on ${n} days this week`),
    h('div', { class: 'week-dots' }, week.map(d => h('span', {
      class: 'week-dot' + (d.done ? ' on' : '') + (d.today ? ' today' : ''),
      title: d.full + (d.done ? ': you played' : ''),
    }, h('span', { class: 'sr-only' }, d.full + (d.done ? ': you played' : ': nothing yet')), h('span', { 'aria-hidden': 'true' }, d.label)))));
}
// Your own best scores, shown where you decide what to do next. Yours only:
// nothing here compares one child with another.
function bestLine() {
  const bs = store.get('best-squares', null), bh = store.get('best-hunt', null);
  const parts = [];
  if (bs) parts.push(`${bs} squares`);
  if (bh) parts.push(`${bh} of 10 spotted`);
  const best = parts.length ? 'Your best: ' + parts.join(' · ') : null;
  // Scenarios are not a score, so they are not part of "your best".
  const scen = scenSolved();
  if (!scen) return best;
  const line = `${scen} of ${ALL_SCENARIOS.length} scenarios solved`;
  return best ? line + ' · ' + best : line;
}
function screenHome() {
  setHeader('', null);
  const d = doneSet(), total = ALL_LESSONS.length, done = ALL_LESSONS.filter(x => d[x.lesson.id]).length;
  const next = nextLesson();
  const saved = store.get('game', null);
  const ongoing = saved && !saved.over;
  const friend = store.get('game2', null);
  const friendOn = friend && !friend.over;
  const tile = (href, title, text, sub, icon) => h('a', { class: 'tile', href },
    h('span', { class: 'tile-icon', html: pieceSvg(icon) }),
    h('span', { class: 'tile-body' }, h('strong', null, title), h('span', null, text), sub ? h('span', { class: 'tile-sub' }, sub) : null));
  addToMain(
    store.ok ? null : h('div', { class: 'storage-warn' },
      h('strong', null, 'Nothing can be saved here.'),
      ' This browser blocks saving when the page is opened straight from a file. You can still play and do every lesson, but your progress goes away when you close the tab. Open Settings to save it to a file first.'),
    h('section', { class: 'hero' },
      h('div', { class: 'hero-logo', html: LOGO }),
      h('h1', null, 'Learn chess with a coach at your side'),
      h('p', null, 'Short lessons teach how the pieces move, how to read the board, how to make a plan and how to spot danger. Then play the computer while the coach warns you before mistakes.'),
      done ? h('div', { class: 'hero-progress' },
        h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': done, 'aria-label': `${done} of ${total} lessons done` }, h('span', { style: `width:${Math.round((done / total) * 100)}%` })),
        h('span', { class: 'muted small' }, `${done} of ${total} lessons`)) : null,
      h('div', { class: 'hero-actions' },
        next ? h('a', { class: 'btn primary big', href: `#/lesson/${next.unit.id}/${next.lesson.id}` }, done ? `Continue: ${next.lesson.title}` : 'Start the first lesson') : null,
        h('a', { class: 'btn big' + (next ? '' : ' primary'), href: ongoing ? '#/game' : '#/play' }, ongoing ? 'Continue your game' : 'Play the computer'))),
    weekStrip(),
    h('div', { class: 'tiles' },
      tile('#/learn', 'Lessons', 'Four units: the rules, reading the board, making a plan, spotting danger.', next ? `Next up: ${next.lesson.title}` : 'All done! Revisit any lesson.', WHITE | KNIGHT),
      tile('#/play', 'Play the computer', 'Five levels, from first game to a real fight.', ongoing ? 'You have a game in progress.' : 'The coach explains as you play.', BLACK | KING),
      tile(friendOn ? '#/friendgame' : '#/friend', 'Play a friend', 'Two players, one screen. Sit across from each other and the board turns round after each move.', friendOn ? 'You have a game in progress.' : null, WHITE | QUEEN),
      tile('#/practice', 'Practice', 'Scenarios to work through, and quick drills against the clock.', bestLine(), WHITE | ROOK)));
  return null;
}

// ---------------------------------------------------------------------------
// Lesson list
// ---------------------------------------------------------------------------
function screenLearn() {
  setHeader('Lessons', '#/');
  const d = doneSet();
  addToMain(h('h1', { class: 'page-title' }, 'Lessons'));
  UNITS.forEach((u, ui) => {
    const n = u.lessons.filter(l => d[l.id]).length;
    addToMain(h('section', { class: 'unit' },
      h('div', { class: 'unit-head' },
        h('span', { class: 'unit-num' }, ui + 1),
        h('div', null, h('h2', null, u.title), h('p', { class: 'muted' }, u.blurb)),
        h('span', { class: 'unit-count' + (n === u.lessons.length ? ' all' : '') }, `${n}/${u.lessons.length}`)),
      h('div', { class: 'bar unit-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': u.lessons.length, 'aria-valuenow': n, 'aria-label': `${u.title}: ${n} of ${u.lessons.length} done` },
        h('span', { class: n === u.lessons.length ? 'all' : '', style: `width:${Math.round((n / u.lessons.length) * 100)}%` })),
      h('ol', { class: 'lesson-list' }, u.lessons.map(l => h('li', null,
        h('a', { href: `#/lesson/${u.id}/${l.id}`, class: (d[l.id] ? 'done' : '') + (l.check ? ' is-check' : '') },
          h('span', { class: 'tick', 'aria-hidden': 'true', html: d[l.id] ? '&#10003;' : '' }),
          h('span', null, l.title),
          l.check ? h('span', { class: 'check-badge' }, 'Check') : null,
          h('span', { class: 'sr-only' }, d[l.id] ? ' (done)' : '')))))));
  });
  return null;
}

// ---------------------------------------------------------------------------
// One lesson
// ---------------------------------------------------------------------------
function screenLesson(uid, lid) {
  const unit = UNITS.find(u => u.id === uid), lesson = unit && unit.lessons.find(l => l.id === lid);
  if (!lesson) { go('#/learn'); return null; }
  setHeader(lesson.title, '#/learn');
  const board = new Board();
  const panel = h('section', { class: 'panel', 'aria-live': 'polite' });
  const below = h('div', { class: 'below-board' });
  main.className = 'with-board';
  addToMain(h('div', { class: 'stage' }, h('div', { class: 'board-col' }, board.el, below), panel));
  let idx = 0, runner = null;
  const S = { board, panel, below };

  function show(i) {
    if (runner && runner.destroy) runner.destroy();
    idx = i;
    const step = lesson.steps[i];
    panel.textContent = ''; below.textContent = '';
    const dots = h('div', { class: 'step-dots', role: 'progressbar', 'aria-valuemin': 1, 'aria-valuemax': lesson.steps.length, 'aria-valuenow': i + 1, 'aria-label': `Step ${i + 1} of ${lesson.steps.length}` },
      lesson.steps.map((_, k) => h('span', { class: k < i ? 'past' : k === i ? 'now' : '' })));
    const text = h('div', { class: 'lesson-text', html: step.text || '' });
    const task = h('div', { class: 'task' });
    const fb = h('div', { class: 'feedback', role: 'status' });
    const actions = h('div', { class: 'actions' });
    panel.append(h('div', { class: 'kicker' }, `${unit.title} · Step ${i + 1} of ${lesson.steps.length}`), dots, text, task, fb, actions);
    const ctx = {
      step, board, task, fb, actions, below, done: false, extra: [],
      feedback(msg, kind) { fb.className = 'feedback' + (kind ? ' ' + kind : ''); fb.innerHTML = msg || ''; },
      complete(msg) {
        if (msg !== undefined) ctx.feedback(msg, 'ok');
        if (!ctx.done) { ctx.done = true; Sound.play('good'); }
        renderActions();
      },
      renderActions: () => renderActions(),
    };
    function renderActions() {
      actions.textContent = '';
      const last = i === lesson.steps.length - 1;
      if (i > 0) actions.append(h('button', { type: 'button', class: 'btn ghost', onclick: () => show(i - 1) }, 'Back'));
      for (const b of ctx.extra) actions.append(b);
      const label = last ? 'Finish' : 'Next';
      if (ctx.done) actions.append(h('button', { type: 'button', class: 'btn primary', onclick: () => (last ? finish() : show(i + 1)) }, label));
      else if (!gated(step)) actions.append(h('button', { type: 'button', class: 'btn ghost skip', onclick: () => (last ? finish() : show(i + 1)) }, 'Skip'));
      else actions.append(h('span', { class: 'muted small gate-note' }, 'Finish this one to go on. Use "Show me" if you are stuck.'));
    }
    runner = makeRunner(ctx);
    renderActions();
    if (i > 0) { const t = panel.querySelector('.lesson-text'); if (t && window.innerWidth < 860) { /* keep board in view on phones */ } }
  }

  function finish() {
    if (runner && runner.destroy) runner.destroy();
    runner = null;
    markDone(lesson.id);
    Sound.play('end');
    const pos = ALL_LESSONS.findIndex(x => x.lesson.id === lesson.id);
    const nxt = ALL_LESSONS[pos + 1];
    panel.textContent = ''; below.textContent = '';
    board.marks = {}; board.render();
    const d = doneSet();
    const unitLeft = unit.lessons.filter(l => !d[l.id]).length;
    const total = ALL_LESSONS.length, doneN = ALL_LESSONS.filter(x => d[x.lesson.id]).length;
    panel.append(h('div', { class: 'complete' },
      h('div', { class: 'complete-logo', html: LOGO }),
      h('h2', null, unitLeft === 0 ? `${unit.title}: all done!` : lesson.check ? 'Check passed!' : 'Lesson complete!'),
      h('p', null, unitLeft === 0 ? `Every lesson in "${unit.title}" is finished.` : lesson.check ? `You showed you can do everything in "${unit.title}".` : `You finished "${lesson.title}".`),
      h('div', { class: 'complete-bar' },
        h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': doneN, 'aria-label': `${doneN} of ${total} lessons done` },
          h('span', { class: doneN === total ? 'all' : '', style: `width:${Math.round((doneN / total) * 100)}%` })),
        h('span', { class: 'muted small' }, doneN === total ? 'Every lesson done.' : `${doneN} of ${total} lessons`)),
      h('div', { class: 'actions' },
        nxt ? h('a', { class: 'btn primary', href: `#/lesson/${nxt.unit.id}/${nxt.lesson.id}` }, `Next: ${nxt.lesson.title}`) : h('a', { class: 'btn primary', href: '#/play' }, 'Play a game'),
        h('a', { class: 'btn ghost', href: '#/learn' }, 'All lessons'))));
  }

  show(0);
  return { destroy() { if (runner && runner.destroy) runner.destroy(); } };
}

// A step that cannot be skipped. Never a 'play' task: losing a game you are
// asked to win is not something 'Show me' can rescue.
const GATEABLE = ['move', 'pick', 'choice', 'predict', 'targets', 'squares'];
function gated(step) { return !!step.mustPass && GATEABLE.includes(step.task.type); }

function stepMarks(step, pos) {
  const mk = step.marks || {}, out = { arrows: [], rings: [] };
  if (mk.circles) out.rings.push(...mk.circles.map(s => ({ sq: sqFrom(s), c: 'a' })));
  if (mk.arrows) out.arrows.push(...mk.arrows.map(a => [sqFrom(a[0]), sqFrom(a[1]), a[2]]));
  if (mk.showMoves) {
    const s = sqFrom(mk.showMoves), p = forcedTurn(pos, pos.board[s] & 8);
    const seen = new Set();
    out.dots = [];
    for (const m of p.legalMoves()) if (m.from === s && !seen.has(m.to)) { seen.add(m.to); out.dots.push({ sq: m.to, cap: !!m.captured }); }
    out.sel = s;
  }
  if (mk.attackedBy) {
    const c = mk.attackedBy === 'b' ? BLACK : WHITE;
    out.atk = new Set();
    for (let s = 0; s < 64; s++) if ((!pos.board[s] || (pos.board[s] & 8) !== c) && attackersOn(pos.board, s, c).length) out.atk.add(s);
  }
  if (mk.labels) out.names = true;
  if (mk.control) out.control = controlMap(pos, WHITE);
  return out;
}

function makeRunner(ctx) {
  const { step } = ctx;
  const t = step.task;
  const orient = step.orient === 'b' ? BLACK : WHITE;
  ctx.board.orient = orient; ctx.board._layout();
  const R = { info: runInfo, choice: runChoice, predict: runPredict, pick: runPick, squares: runSquares, move: runMove, targets: runTargets, find: runFind, name: runName, play: runPlay }[t.type] || runInfo;
  return R(ctx, t);
}

function staticBoard(ctx, pos, extra) {
  ctx.board.handlers = {};
  ctx.board.pos = pos;
  ctx.board.marks = Object.assign(stepMarks(ctx.step, pos), extra || {});
  ctx.board.render();
}

function runInfo(ctx, t) {
  const pos = new Position(ctx.step.fen);
  staticBoard(ctx, pos);
  ctx.done = true;
  if (t.cta === 'play') ctx.extra.push(h('a', { class: 'btn', href: '#/play' }, 'Play a game'));
  return null;
}

function runChoice(ctx, t) {
  const pos = new Position(ctx.step.fen);
  staticBoard(ctx, pos);
  const base = stepMarks(ctx.step, pos);
  ctx.task.append(h('p', { class: 'question' }, t.q));
  const list = h('div', { class: 'choices' });
  const btns = t.options.map(o => {
    const b = h('button', { type: 'button', class: 'choice', onclick: () => {
      btns.forEach(x => x.classList.remove('picked-bad'));
      if (o.arrows) { ctx.board.marks = Object.assign({}, base, { arrows: base.arrows.concat(o.arrows.map(a => [sqFrom(a[0]), sqFrom(a[1]), a[2]])) }); ctx.board.render(); }
      if (o.ok) { b.classList.add('picked-ok'); btns.forEach(x => { x.disabled = true; }); ctx.complete(o.why); }
      else { b.classList.add('picked-bad'); ctx.feedback(o.why, 'bad'); Sound.play('bad'); }
    } }, o.t);
    return b;
  });
  list.append(...btns);
  ctx.task.append(list);
  return null;
}

// Predict, then watch it happen.
//
// The coach normally warns a player before a mistake. That is the right thing
// during a game, but it means the child is told the answer before they have
// had to think of one. Here the order is reversed: commit to what you think a
// move will do, and only then does the board play it out. Being wrong in front
// of a board that then shows you why is the part that sticks.
function runPredict(ctx, t) {
  const pos = new Position(ctx.step.fen);
  const legal = pos.legalMoves();
  const plain = s => String(s).replace(/[+#]/g, '');
  const mv = legal.find(m => plain(pos.san(m, legal)) === plain(t.move));
  const base = stepMarks(ctx.step, pos);
  const shown = Object.assign({}, base, { arrows: base.arrows.concat(mv ? [[mv.from, mv.to, 'a']] : []) });
  ctx.board.handlers = {};
  ctx.board.pos = pos;
  ctx.board.marks = shown;
  ctx.board.render();

  ctx.task.append(h('p', { class: 'question' }, t.q || `${colorName(pos.turn)} plays ${t.move}. What happens?`));
  let revealed = false;
  ctx.timers = ctx.timers || [];
  const reveal = () => {
    if (revealed || !mv) return;
    revealed = true;
    const after = pos.clone();
    after.make(mv);
    const marks = { arrows: [[mv.from, mv.to, 'a']], rings: [{ sq: mv.to, c: 'a' }] };
    ctx.board.pos = after;
    ctx.board.marks = marks;
    ctx.board.render(moveAnim(mv));
    // Where a step names the opponent's answer, play that too after a beat:
    // the punishment is the half of it worth seeing.
    if (t.reply) {
      const rl = after.legalMoves();
      const rm = rl.find(m => plain(after.san(m, rl)) === plain(t.reply));
      if (rm) ctx.timers.push(setTimeout(() => {
        const after2 = after.clone();
        after2.make(rm);
        ctx.board.pos = after2;
        ctx.board.marks = { arrows: [[rm.from, rm.to, 'r']], rings: [{ sq: rm.to, c: 'r' }] };
        ctx.board.render(moveAnim(rm));
      }, 900));
    }
  };
  const list = h('div', { class: 'choices' });
  const btns = t.options.map(o => {
    const b = h('button', { type: 'button', class: 'choice', onclick: () => {
      btns.forEach(x => x.classList.remove('picked-bad'));
      if (o.ok) {
        b.classList.add('picked-ok');
        btns.forEach(x => { x.disabled = true; });
        reveal();
        ctx.complete(o.why);
      } else {
        b.classList.add('picked-bad');
        ctx.feedback(o.why, 'bad');
        Sound.play('bad');
      }
    } }, o.t);
    return b;
  });
  list.append(...btns);
  ctx.task.append(list);
  // A way through for a child who is stuck, which still shows them the answer.
  ctx.extra.push(h('button', { type: 'button', class: 'btn ghost small', onclick: () => {
    const right = t.options.find(o => o.ok);
    btns.forEach((x, i) => { x.disabled = true; if (t.options[i].ok) x.classList.add('picked-ok'); });
    reveal();
    ctx.complete(right ? right.why : '');
  } }, 'Show me'));
  return { destroy() { ctx.timers.forEach(clearTimeout); ctx.timers.length = 0; } };
}

function runPick(ctx, t) {
  const pos = new Position(ctx.step.fen);
  const answer = answerSquares(pos, t.answer);
  const tint = {};
  const paint = extra => { ctx.board.pos = pos; ctx.board.marks = Object.assign(stepMarks(ctx.step, pos), { tint }, extra || {}); ctx.board.render(); };
  ctx.board.handlers = {
    tap(sq) {
      if (ctx.done) return;
      if (answer.includes(sq)) { tint[sq] = 'ok'; paint(); ctx.complete(t.ok || 'Right!'); return; }
      tint[sq] = 'bad'; Sound.play('bad');
      const p = pos.board[sq];
      ctx.feedback(t.wrong && p ? t.wrong : p ? `That's ${p & 8 ? 'Black' : 'White'}'s ${pName(p)} on ${sqName(sq)}. Try again.` : `That's an empty square, ${sqName(sq)}. Try again.`, 'bad');
      paint();
      setTimeout(() => { if (tint[sq] === 'bad') { delete tint[sq]; paint(); } }, 900);
    },
  };
  ctx.extra.push(h('button', { type: 'button', class: 'btn ghost', onclick: () => { paint({ rings: answer.map(s => ({ sq: s, c: 'g' })) }); ctx.feedback('The circled square' + (answer.length > 1 ? 's are' : ' is') + ' the answer. Tap ' + (answer.length > 1 ? 'one' : 'it') + '.', 'info'); } }, 'Show me'));
  paint();
  return null;
}

function runSquares(ctx, t) {
  const pos = new Position(ctx.step.fen);
  const answer = new Set(answerSquares(pos, t.answer));
  const chosen = new Set();
  let checked = false;
  const paint = () => {
    const tint = {}, label = {};
    for (const s of chosen) tint[s] = checked ? (answer.has(s) ? 'ok' : 'bad') : 'chosen';
    if (checked) for (const s of answer) if (!chosen.has(s)) tint[s] = 'missing';
    for (const s of chosen) if (checked && !answer.has(s)) label[s] = '&#10007;';
    const base = stepMarks(ctx.step, pos);
    ctx.board.pos = pos;
    ctx.board.marks = Object.assign(base, { tint, label });
    ctx.board.render();
  };
  ctx.board.handlers = {
    tap(sq) {
      if (ctx.done) return;
      if (checked) { checked = false; ctx.feedback('', ''); }
      if (chosen.has(sq)) chosen.delete(sq); else chosen.add(sq);
      paint();
    },
  };
  const check = h('button', { type: 'button', class: 'btn', onclick: () => {
    if (ctx.done) return;
    checked = true;
    const right = [...chosen].filter(s => answer.has(s)).length, wrong = chosen.size - right;
    if (right === answer.size && !wrong) { paint(); ctx.complete(`All ${answer.size} squares. Well done.`); return; }
    Sound.play('bad');
    let msg = `You found ${right} of ${answer.size}.`;
    if (wrong) msg += ` ${wrong} square${wrong > 1 ? 's are' : ' is'} marked with an X: ${wrong > 1 ? 'those aren\'t' : 'that isn\'t'} right.`;
    if (right < answer.size) msg += ' The dashed squares are the ones you missed.';
    ctx.feedback(msg + ' Tap squares to fix it, then press Check again.', 'bad');
    paint();
  } }, 'Check');
  const show = h('button', { type: 'button', class: 'btn ghost', onclick: () => { chosen.clear(); answer.forEach(s => chosen.add(s)); checked = true; paint(); ctx.complete('Here are all the squares.'); } }, 'Show answer');
  ctx.extra.push(show, check);
  paint();
  return null;
}

function runMove(ctx, t) {
  const start = new Position(ctx.step.fen);
  let pos = start.clone();
  const me = start.turn;
  let solved = false, busy = false, arrows = [], last = null, anim = null, timer = 0;
  const paint = () => {
    const base = stepMarks(ctx.step, pos);
    const m = Object.assign(base, { arrows: base.arrows.concat(arrows) });
    if (last) m.last = last;
    if (pos.inCheck()) m.check = pos.kings[pos.turn >> 3];
    input.marks(m);
    ctx.board.pos = pos; ctx.board.marks = m; ctx.board.render(anim); anim = null;
  };
  const safeDotsOn = () => !!(ctx.step.marks && ctx.step.marks.safeDots);
  const input = new MoveInput(ctx.board, {
    getPos: () => pos,
    side: () => me,
    canMove: () => !solved && !busy,
    safeDots: safeDotsOn,
    onChange: paint,
    onIllegal: why => { ctx.feedback(why, 'bad'); Sound.play('bad'); },
    onMove(m, animate) {
      const res = gradeMove(start, m, me, t.rules, t.params || {});
      const after = start.clone(); after.make(m);
      pos = after; last = [m.from, m.to]; anim = animate ? moveAnim(m) : null;
      soundFor(m, after);
      if (!res) {
        solved = true; arrows = [];
        paint();
        ctx.complete(t.ok || 'Correct!');
        return;
      }
      arrows = res.arrows || [];
      busy = true;
      paint();
      ctx.feedback(res.msg, 'bad');
      Sound.play('bad');
      timer = setTimeout(() => { pos = start.clone(); last = null; busy = false; paint(); }, 1500);
    },
  });
  const showMe = h('button', { type: 'button', class: 'btn ghost', onclick: () => {
    if (solved) return;
    ctx.feedback('Looking…', 'info');
    setTimeout(() => {
      const legal = start.legalMoves();
      const good = legal.filter(m => !gradeMove(start, m, me, t.rules, t.params || {}));
      if (!good.length) { ctx.feedback('Hmm, I couldn\'t find one. Skip this step.', 'info'); return; }
      const pick = good[0];
      clearTimeout(timer); busy = false; pos = start.clone(); last = null;
      arrows = [[pick.from, pick.to, 'g']];
      paint();
      ctx.feedback(`Try ${start.san(pick, legal)}: follow the green arrow.`, 'info');
    }, 30);
  } }, 'Show me');
  ctx.extra.push(showMe);
  paint();
  return { destroy() { clearTimeout(timer); } };
}

function runTargets(ctx, t) {
  const start = new Position(ctx.step.fen);
  const me = start.turn;
  const targets = t.targets.map(sqFrom);
  let pos, lit, moves, last, anim, finished, par = null;
  const reset = () => { pos = forcedTurn(start, me); lit = new Set(); moves = 0; last = null; finished = false; ctx.feedback('', ''); };
  reset();
  const counter = h('div', { class: 'counter' });
  ctx.task.append(counter);
  const paint = () => {
    const base = stepMarks(ctx.step, pos);
    base.lanterns = targets.map(s => ({ sq: s, lit: lit.has(s) }));
    if (last) base.last = last;
    input.marks(base);
    ctx.board.pos = pos; ctx.board.marks = base; ctx.board.render(anim); anim = null;
    counter.textContent = `Moves: ${moves} · Lanterns lit: ${lit.size} of ${targets.length}`;
  };
  const input = new MoveInput(ctx.board, {
    getPos: () => pos,
    side: () => me,
    canMove: () => !finished,
    onChange: paint,
    onIllegal: why => { ctx.feedback(why, 'bad'); Sound.play('bad'); },
    onMove(m, animate) {
      const p = forcedTurn(pos, me); p.make(m); p.turn = me; p.ep = -1;
      pos = p; moves++; last = [m.from, m.to]; anim = animate ? moveAnim(m) : null;
      if (targets.includes(m.to) && !lit.has(m.to)) { lit.add(m.to); Sound.play(m.captured ? 'capture' : 'move'); }
      else Sound.play(m.captured ? 'capture' : 'move');
      ctx.feedback('', '');
      if (lit.size === targets.length) {
        finished = true;
        if (par == null) par = targetsPar(ctx.step.fen, t.targets);
        paint();
        if (par != null && moves <= par) ctx.complete(`All lit in ${moves} move${moves === 1 ? '' : 's'}. That's the fewest possible!`);
        else ctx.complete(`All lit in ${moves} moves.${par != null ? ` It can be done in ${par}. Press Reset to try for that, or go on.` : ''}`);
        return;
      }
      paint();
    },
  });
  ctx.extra.push(h('button', { type: 'button', class: 'btn ghost', onclick: () => { reset(); input.sel = -1; input.dots = []; paint(); } }, 'Reset'));
  paint();
  return null;
}

function randomSquare(avoid) {
  let s;
  do { s = Math.floor(Math.random() * 64); } while (avoid && avoid.includes(s));
  return s;
}

function runFind(ctx, t) {
  const pos = new Position(ctx.step.fen);
  let target = randomSquare(), right = 0, misses = 0, recent = [target], timer = 0;
  const tint = {};
  const prompt = h('div', { class: 'big-prompt', 'aria-live': 'assertive' });
  const counter = h('div', { class: 'counter' });
  ctx.task.append(prompt, counter);
  const paint = () => {
    ctx.board.pos = pos;
    ctx.board.marks = Object.assign(stepMarks(ctx.step, pos), { tint });
    ctx.board.render();
    prompt.innerHTML = ctx.done ? 'Done!' : `Find <b>${sqName(target)}</b>`;
    counter.textContent = `${right} of ${t.count} found` + (misses ? ` · ${misses} miss${misses === 1 ? '' : 'es'}` : '');
  };
  ctx.board.handlers = {
    tap(sq) {
      if (ctx.done) return;
      clearTimeout(timer);
      for (const k in tint) delete tint[k];
      if (sq === target) {
        right++; tint[sq] = 'ok'; Sound.play('move');
        ctx.feedback('', '');
        if (right >= t.count) { paint(); ctx.complete(misses ? `All ${t.count} found, with ${misses} miss${misses === 1 ? '' : 'es'}. Square names get faster with practice.` : `All ${t.count}, no misses!`); paint(); return; }
        target = randomSquare(recent); recent = recent.concat(target).slice(-8);
      } else {
        misses++; tint[sq] = 'bad'; tint[target] = 'missing'; Sound.play('bad');
        ctx.feedback(`That's ${sqName(sq)}. ${sqName(target)} is outlined: file ${sqName(target)[0]}, rank ${sqName(target)[1]}.`, 'bad');
      }
      paint();
      timer = setTimeout(() => { for (const k in tint) delete tint[k]; paint(); }, 900);
    },
  };
  paint();
  return { destroy() { clearTimeout(timer); } };
}

function runName(ctx, t) {
  const pos = new Position(ctx.step.fen);
  let target, right = 0, misses = 0;
  const prompt = h('div', { class: 'big-prompt' }, 'What is the name of the circled square?');
  const opts = h('div', { class: 'name-opts' });
  const counter = h('div', { class: 'counter' });
  ctx.task.append(prompt, opts, counter);
  const nextQ = () => {
    target = randomSquare();
    const f = target & 7, r = target >> 3;
    const cand = new Set([target]);
    const tries = [r * 8 + (7 - f), (7 - r) * 8 + f, r * 8 + ((f + 1) % 8), ((r + 1) % 8) * 8 + f, (7 - r) * 8 + (7 - f)];
    for (const s of tries) { if (cand.size >= 4) break; cand.add(s); }
    while (cand.size < 4) cand.add(randomSquare());
    const list = [...cand].sort(() => Math.random() - 0.5);
    opts.textContent = '';
    for (const s of list) opts.append(h('button', { type: 'button', class: 'choice short', onclick: e => answer(s, e.currentTarget) }, sqName(s)));
    paint();
  };
  const paint = () => {
    ctx.board.pos = pos;
    ctx.board.marks = Object.assign(stepMarks(ctx.step, pos), { rings: [{ sq: target, c: 'a' }], tint: { [target]: 'chosen' } });
    ctx.board.render();
    counter.textContent = `${right} of ${t.count}` + (misses ? ` · ${misses} miss${misses === 1 ? '' : 'es'}` : '');
  };
  const answer = (s, btn) => {
    if (ctx.done) return;
    if (s === target) {
      right++; Sound.play('move'); ctx.feedback('', '');
      if (right >= t.count) { opts.textContent = ''; paint(); ctx.complete(`All ${t.count} named.`); return; }
      nextQ();
    } else {
      misses++; btn.classList.add('picked-bad'); btn.disabled = true; Sound.play('bad');
      ctx.feedback(`Not ${sqName(s)}. Read the letter below the square's column, then the number beside its row.`, 'bad');
    }
  };
  ctx.board.handlers = {};
  nextQ();
  return null;
}

function runPlay(ctx, t) {
  let ses = null;
  const status = h('div', { class: 'status' });
  const warnBox = h('div', { class: 'warn-box' });
  const hintBox = h('div', { class: 'hint-box' });
  const tools = h('div', { class: 'tools' });
  ctx.task.append(status, warnBox, hintBox, tools);
  const start = () => {
    if (ses) ses.destroy();
    ctx.feedback('', '');
    ses = new PlaySession({
      fen: ctx.step.fen, me: new Position(ctx.step.fen).turn, level: t.level == null ? 2 : t.level, coach: 'guide', goal: t.goal, maxMoves: t.maxMoves,
      board: ctx.board, onChange: render,
      onEnd: s => { if (s.over.win) ctx.complete(t.ok || s.over.text); else { ctx.feedback(s.over.text, 'bad'); } },
    });
    window.__lanternSession = ses; // handy for testing
    ses.start();
  };
  const render = s => {
    const { pos, m } = s.boardMarks();
    ctx.board.pos = pos; ctx.board.marks = m; ctx.board.render(s.anim);
    const mine = s.myMoveCount();
    status.innerHTML = s.over ? (s.over.win ? '<b>Done!</b>' : '<b>Not this time.</b>') : s.thinking ? 'The computer is thinking…' : `Your move.${t.maxMoves ? ` Moves used: ${mine} of ${t.maxMoves}.` : ''}`;
    renderWarn(warnBox, s);
    renderHint(hintBox, s);
    if (s.flash) ctx.feedback(s.flash.text, s.flash.kind);
    tools.textContent = '';
    tools.append(
      h('button', { type: 'button', class: 'btn small', disabled: !!(s.over || s.thinking || s.warn), onclick: () => s.requestHint() }, s.hint && s.hint.stage === 1 ? 'Show the move' : 'Hint'),
      h('button', { type: 'button', class: 'btn ghost small', disabled: !s.canTakeBack(), onclick: () => s.takeBack() }, 'Take back'),
      h('button', { type: 'button', class: 'btn ghost small', onclick: start }, 'Try again'));
  };
  start();
  return { destroy() { if (ses) ses.destroy(); } };
}

function renderWarn(box, s) {
  box.textContent = '';
  if (!s.warn) return;
  const w = s.warn.w;
  box.append(h('div', { class: 'note danger warn', role: 'alert' },
    h('strong', null, w.title || 'Hold on!'),
    h('p', null, w.text),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn primary small', onclick: () => s.rejectWarn() }, 'Take it back'),
      h('button', { type: 'button', class: 'btn ghost small', onclick: () => s.acceptWarn() }, 'Play it anyway'))));
}

function renderHint(box, s) {
  box.textContent = '';
  if (!s.hint) return;
  if (s.hint.stage === 0) { box.append(h('div', { class: 'note plan' }, h('p', null, 'Thinking about a hint…'))); return; }
  const d = s.hint.data;
  box.append(h('div', { class: 'note plan' },
    h('strong', null, 'Hint'),
    h('p', null, s.hint.stage === 1 ? d.nudge : d.text),
    s.hint.stage === 1 ? h('p', { class: 'muted small' }, 'Press "Show the move" to see the move itself.') : null));
}

// ---------------------------------------------------------------------------
// Play: setup
// ---------------------------------------------------------------------------
// A row of big labelled choices, used wherever a game is being set up.
function seg(name, options, value, onPick) {
  const wrap = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': name });
  const btns = options.map(([v, label, note]) => {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), class: 'seg-btn' + (v === value ? ' on' : ''), onclick: () => {
      btns.forEach(x => { x.classList.remove('on'); x.setAttribute('aria-checked', 'false'); });
      b.classList.add('on'); b.setAttribute('aria-checked', 'true'); onPick(v);
    } }, h('strong', null, label), note ? h('span', null, note) : null);
    return b;
  });
  wrap.append(...btns);
  return wrap;
}

function screenPlaySetup() {
  setHeader('Play the computer', '#/');
  const saved = store.get('game', null);
  const prefs = Object.assign({ color: 'w', level: 0, coach: 'guide' }, store.get('play-prefs', {}));
  addToMain(h('h1', { class: 'page-title' }, 'Play the computer'));
  if (saved && !saved.over) {
    addToMain(h('div', { class: 'card resume' },
      h('div', null, h('strong', null, 'You have a game in progress'), h('p', { class: 'muted' }, `${saved.me === WHITE ? 'White' : 'Black'} vs ${LEVELS[saved.level].name} · move ${Math.floor((saved.moves || []).length / 2) + 1}`)),
      h('a', { class: 'btn primary', href: '#/game' }, 'Continue')));
  }
  addToMain(h('div', { class: 'card setup' },
    h('h2', null, 'You play'),
    seg('Your color', [['w', 'White', 'You move first'], ['b', 'Black', 'Computer moves first'], ['r', 'Random', null]], prefs.color, v => { prefs.color = v; }),
    h('h2', null, 'Computer level'),
    seg('Computer level', LEVELS.map((L, i) => [i, L.name, L.blurb]), prefs.level, v => { prefs.level = v; }),
    h('h2', null, 'Coach'),
    seg('Coach', [
      ['guide', 'Guide me', 'Warns you before a move that loses material, and explains every computer move.'],
      ['tips', 'Tips only', 'Explains the computer\'s moves and points out dangers, but lets you make mistakes.'],
      ['off', 'Off', 'Just play. Hints still work.'],
    ], prefs.coach, v => { prefs.coach = v; }),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary big', onclick: () => {
      store.set('play-prefs', prefs);
      const me = prefs.color === 'r' ? (Math.random() < 0.5 ? WHITE : BLACK) : prefs.color === 'b' ? BLACK : WHITE;
      store.set('game', { me, level: prefs.level, coach: prefs.coach, fen: START_FEN, moves: [], over: false });
      go('#/game');
    } }, saved && !saved.over ? 'Start a new game' : 'Start the game'))));
  return null;
}

// ---------------------------------------------------------------------------
// Scenarios: a position with a job to do
//
// Both kinds of scenario are run by the lesson engine, which needs nothing
// more than a step to work on and somewhere to put its feedback. So this is
// mostly a list screen and a context object; the chess is all borrowed.
// ---------------------------------------------------------------------------
function screenScenarioList() {
  setHeader('Scenarios', '#/practice');
  const d = scenDone();
  const total = ALL_SCENARIOS.length, done = ALL_SCENARIOS.filter(x => d[x.item.id]).length;
  addToMain(h('h1', { class: 'page-title' }, 'Scenarios'),
    h('p', { class: 'muted' }, 'Each one is a position and a job. Some want a single move; some you play out against the computer until the job is done. Nothing is timed, and you can retry as often as you like.'),
    done ? h('div', { class: 'hero-progress' },
      h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': done, 'aria-label': `${done} of ${total} scenarios solved` },
        h('span', { class: done === total ? 'all' : '', style: `width:${Math.round((done / total) * 100)}%` })),
      h('span', { class: 'muted small' }, `${done} of ${total} solved`)) : null);
  SCENARIO_SETS.forEach(set => {
    const n = set.items.filter(i => d[i.id]).length;
    addToMain(h('section', { class: 'unit' },
      h('div', { class: 'unit-head' },
        h('span', { class: 'unit-icon', html: pieceSvg(set.icon()) }),
        h('div', null, h('h2', null, set.title), h('p', { class: 'muted' }, set.blurb)),
        h('span', { class: 'unit-count' + (n === set.items.length ? ' all' : '') }, `${n}/${set.items.length}`)),
      h('div', { class: 'bar unit-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': set.items.length, 'aria-valuenow': n, 'aria-label': `${set.title}: ${n} of ${set.items.length} solved` },
        h('span', { class: n === set.items.length ? 'all' : '', style: `width:${Math.round((n / set.items.length) * 100)}%` })),
      h('ol', { class: 'lesson-list' }, set.items.map(i => h('li', null,
        h('a', { href: `#/practice/scenario/${set.id}/${i.id}`, class: d[i.id] ? 'done' : '' },
          h('span', { class: 'tick', 'aria-hidden': 'true', html: d[i.id] ? '&#10003;' : '' }),
          h('span', null, i.title),
          h('span', { class: 'scen-kind' }, i.task.type === 'play' ? 'play it out' : 'one move'),
          h('span', { class: 'sr-only' }, d[i.id] ? ' (solved)' : '')))))));
  });
  return null;
}

function screenScenario(setId, itemId) {
  const set = SCENARIO_SETS.find(x => x.id === setId);
  const item = set && set.items.find(x => x.id === itemId);
  if (!item) { go('#/practice/scenarios'); return null; }
  setHeader(item.title, '#/practice/scenarios');
  const board = new Board();
  const panel = h('section', { class: 'panel', 'aria-live': 'polite' });
  const below = h('div', { class: 'below-board' });
  main.className = 'with-board';
  addToMain(h('div', { class: 'stage' }, h('div', { class: 'board-col' }, board.el, below), panel));
  const idx = set.items.indexOf(item), next = set.items[idx + 1] || null;
  const already = !!scenDone()[item.id];
  const text = h('div', { class: 'lesson-text', html: item.text || '' });
  const task = h('div', { class: 'task' });
  const fb = h('div', { class: 'feedback', role: 'status' });
  const actions = h('div', { class: 'actions' });
  panel.append(h('div', { class: 'kicker' }, `${set.title} \u00b7 ${idx + 1} of ${set.items.length}` + (already ? ' \u00b7 solved before' : '')), text, task, fb, actions);
  const ctx = {
    step: item, board, task, fb, actions, below, done: false, extra: [],
    feedback(msg, kind) { fb.className = 'feedback' + (kind ? ' ' + kind : ''); fb.innerHTML = msg || ''; },
    complete(msg) {
      if (msg !== undefined) ctx.feedback(msg, 'ok');
      if (!ctx.done) { ctx.done = true; Sound.play('good'); markScenario(item.id); }
      renderActions();
    },
    renderActions: () => renderActions(),
  };
  function renderActions() {
    actions.textContent = '';
    for (const b of ctx.extra) actions.append(b);
    if (ctx.done && next) actions.append(h('a', { class: 'btn primary', href: `#/practice/scenario/${set.id}/${next.id}` }, `Next: ${next.title}`));
    actions.append(h('a', { class: 'btn' + (ctx.done && !next ? ' primary' : ' ghost'), href: '#/practice/scenarios' }, ctx.done ? 'All scenarios' : 'Leave this one'));
  }
  const runner = makeRunner(ctx);
  renderActions();
  return { destroy() { if (runner && runner.destroy) runner.destroy(); } };
}

// ---------------------------------------------------------------------------
// Play a friend: setup
//
// Two children and one tablet. Chess hides nothing, so there is no need for
// a 'pass the device' screen between turns -- the only real question is which
// way up the board should be, and that depends on where they are sitting.
// ---------------------------------------------------------------------------
function screenFriendSetup() {
  setHeader('Play a friend', '#/');
  const saved = store.get('game2', null);
  const prefs = Object.assign({ white: '', black: '', flip: true, coach: 'tips' }, store.get('friend-prefs', {}));
  const nameBox = (key, placeholder, swatch) => {
    const id = 'nm-' + key;
    const input = h('input', { type: 'text', id, maxlength: '12', placeholder, autocomplete: 'off', value: prefs[key] || '' });
    input.oninput = () => { prefs[key] = input.value.trim(); };
    return h('label', { for: id }, h('span', null, h('span', { class: 'swatch ' + swatch }), placeholder), input);
  };
  addToMain(h('h1', { class: 'page-title' }, 'Play a friend'));
  if (saved && !saved.over) {
    const who = (saved.names || []).filter(Boolean);
    addToMain(h('div', { class: 'card resume' },
      h('div', null, h('strong', null, 'You have a game in progress'),
        h('p', { class: 'muted' }, (who.length === 2 ? who.join(' vs ') : 'White vs Black') + ' · move ' + (Math.floor((saved.moves || []).length / 2) + 1))),
      h('a', { class: 'btn primary', href: '#/friendgame' }, 'Continue')));
  }
  addToMain(h('div', { class: 'card setup' },
    h('h2', null, 'Who is playing?'),
    h('p', { class: 'muted small' }, 'Names are optional. Leave them blank and the board just says White and Black.'),
    h('div', { class: 'name-row' }, nameBox('white', 'White', 'w'), nameBox('black', 'Black', 'b')),
    h('h2', null, 'How are you sitting?'),
    seg('How are you sitting', [
      [true, 'Facing each other', 'The board turns round after each move, so it is never upside down for the player to move.'],
      [false, 'Side by side', 'White stays at the bottom. Use Flip board whenever you want.'],
    ], prefs.flip !== false, v => { prefs.flip = v; }),
    h('h2', null, 'Coach'),
    seg('Coach', [
      ['tips', 'Tips only', 'Points out pieces in danger and talks about the move just played.'],
      ['guide', 'Guide us', 'Also stops the player on move before a move that gives a piece away.'],
      ['off', 'Off', 'Just play. Hints still work.'],
    ], prefs.coach, v => { prefs.coach = v; }),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary big', onclick: () => {
      store.set('friend-prefs', prefs);
      store.set('game2', { two: true, names: [prefs.white, prefs.black], flip: prefs.flip !== false, coach: prefs.coach, fen: START_FEN, moves: [], over: false });
      go('#/friendgame');
    } }, saved && !saved.over ? 'Start a new game' : 'Start the game'))));
  return null;
}

// ---------------------------------------------------------------------------
// Play: the game (against the computer, or against the person opposite)
// ---------------------------------------------------------------------------
function screenGame(two) {
  const KEY = two ? 'game2' : 'game';
  const home = two ? '#/friend' : '#/play';
  const saved = store.get(KEY, null);
  if (!saved) { go(home); return null; }
  setHeader(two ? 'Play a friend' : `vs ${LEVELS[saved.level].name}`, home);
  // Two people facing each other across a flat tablet: the board turns to
  // face whoever is to move, so neither of them ever reads it upside down.
  // Sitting side by side that would only be seasickness, so it is a choice,
  // and one they can change mid-game without losing the position.
  let autoFlip = two && saved.flip !== false;
  const board = new Board();
  board.orient = two ? WHITE : saved.me; board._layout();
  const topBar = h('div', { class: 'player-bar' });
  const botBar = h('div', { class: 'player-bar' });
  const banner = h('div', { class: 'view-banner' });
  const panel = h('section', { class: 'panel game-panel' });
  main.className = 'with-board';
  addToMain(h('div', { class: 'stage' }, h('div', { class: 'board-col' }, topBar, board.el, botBar, banner), panel));

  const statusEl = h('div', { class: 'status', role: 'status' });
  const endBox = h('div');
  const flashBox = h('div', { class: 'feedback' });
  const warnBox = h('div', { class: 'warn-box' });
  const hintBox = h('div', { class: 'hint-box' });
  const notesBox = h('div', { class: 'notes', 'aria-live': 'polite' });
  const tools = h('div', { class: 'tools' });
  const toggles = h('div', { class: 'toggles' });
  const legendBox = h('div', { class: 'legend-box' });
  const movesBox = h('div', { class: 'moves' });
  panel.append(statusEl, endBox, warnBox, flashBox, hintBox, notesBox, tools, toggles, legendBox, h('h3', { class: 'moves-title' }, 'Moves'), movesBox);

  const saveNow = s => store.set(KEY, two
    ? { two: true, names: s.names, flip: autoFlip, coach: s.coach, fen: s.startFen, moves: s.history.map(x => uci(x.move)), over: !!s.over }
    : { me: s.me, level: s.level, coach: s.coach, fen: s.startFen, moves: s.history.map(x => uci(x.move)), over: !!s.over });
  const ses = new PlaySession({
    fen: saved.fen || START_FEN, me: saved.me, two: !!two, names: saved.names || null,
    level: saved.level, coach: saved.coach, board,
    onChange: render,
    onSave: saveNow,
  });
  ses.replay(saved.moves || []);
  // Coming back to a finished game, face the winner: after a live checkmate the
  // board is already turned their way, and the side to move is the one that lost.
  if (autoFlip) { board.orient = ses.over && ses.over.winner != null ? ses.over.winner : ses.pos.turn; board._layout(); }
  window.__lanternSession = ses; // handy for testing

  function toggle(key, label) {
    const id = 'tg-' + key;
    const cb = h('input', { type: 'checkbox', id });
    cb.checked = !!settings[key];
    cb.onchange = () => {
      settings[key] = cb.checked; saveSettings();
      if (key === 'safeDots' && ses.input.sel >= 0) ses.input.select(ses.input.sel); else render(ses);
    };
    return h('label', { class: 'toggle', for: id }, cb, h('span', null, label));
  }
  toggles.append(
    toggle('danger', 'Show danger'),
    toggle('coming', 'Coming danger'),
    toggle('safeDots', 'Safe-move colors'),
    toggle('control', 'Control map'),
    toggle('names', 'Square names'));
  if (two) {
    const cb = h('input', { type: 'checkbox', id: 'tg-autoflip' });
    cb.checked = autoFlip;
    cb.onchange = () => {
      autoFlip = cb.checked;
      const p = store.get('friend-prefs', {}); p.flip = autoFlip; store.set('friend-prefs', p);
      saveNow(ses);
      render(ses);
    };
    toggles.append(h('label', { class: 'toggle', for: 'tg-autoflip' }, cb, h('span', null, 'Turn the board each move')));
  }
  toggles.append(h('button', { type: 'button', class: 'btn ghost small', onclick: () => { board.setOrient(board.orient ^ 8); render(ses); } }, 'Flip board'));

  function bar(el, color, who, active) {
    el.classList.toggle('on', !!active);
    const cl = capturedLists(ses.pos, ses.startFen);
    const lost = cl[color ^ 8]; // pieces this side has captured
    const diff = ses.pos.material(color) - ses.pos.material(color ^ 8);
    el.textContent = '';
    el.append(h('span', { class: 'who' }, h('span', { class: 'swatch ' + (color === WHITE ? 'w' : 'b') }), who),
      h('span', { class: 'caps', 'aria-label': `${lost.length} pieces captured` }, lost.map(p => h('span', { class: 'cap-pc ' + (p & 8 ? 'b' : 'w'), html: pieceSvg(p) }))));
    if (diff > 0) el.append(h('span', { class: 'plus', title: 'Ahead in material' }, '+' + diff));
  }

  function render(s) {
    const { pos, m } = s.boardMarks();
    board.pos = pos; board.marks = m; board.render(s.anim);
    // Turn the board only once the move has finished sliding, so each player
    // watches their own move land the right way up before it hands over.
    if (autoFlip && !s.over && s.viewing == null && board.orient !== s.pos.turn) {
      const want = s.pos.turn;
      s.timers.push(setTimeout(() => {
        if (s.dead || !autoFlip || board.orient === want || s.pos.turn !== want) return;
        board.el.classList.add('turning');
        board.setOrient(want);
        render(s);
        s.timers.push(setTimeout(() => board.el.classList.remove('turning'), 260));
      }, s.anim ? 230 : 0));
    }
    const topColor = board.orient === WHITE ? BLACK : WHITE;
    const label = c => (two ? s.nameOf(c) : c === s.me ? 'You' : `Computer (${LEVELS[s.level].name})`);
    // Only the two-player game marks whose turn it is on the bar. Against the
    // computer the status line already says it, and there is only one of you.
    const live = two && !s.over && s.viewing == null;
    bar(topBar, topColor, label(topColor), live && pos.turn === topColor);
    bar(botBar, topColor ^ 8, label(topColor ^ 8), live && pos.turn === (topColor ^ 8));
    legendBox.textContent = '';
    const key = (cls, style, text) => h('span', null, h('i', { class: cls, style }), text);
    if (settings.control) legendBox.append(h('div', { class: 'legend', 'aria-label': 'Control map key' },
      key('', 'background: rgba(58,118,216,.55)', 'You control'),
      key('', 'background: rgba(232,128,40,.6)', 'Computer controls'),
      key('', 'background: rgba(110,110,125,.55)', 'Both')));
    if (settings.coming) legendBox.append(h('div', { class: 'legend', 'aria-label': 'Coming danger key' },
      key('', 'background: rgba(230,160,40,.88)', 'A move they could play next'),
      key('', 'background: rgba(230,160,40,.35); border: 2px solid #d69a28', 'What it would attack')));
    if (settings.safeDots) legendBox.append(h('div', { class: 'legend', 'aria-label': 'Safe-move colors key' },
      key('dot-i', 'background: rgba(38,150,80,.85)', 'Safe square'),
      key('dot-i', 'background: rgba(48,110,214,.85)', 'An even trade'),
      key('dot-i', 'background: rgba(214,45,35,.85)', 'You could lose the piece there'),
      key('dot-i', 'background: rgba(214,154,40,.9)', 'Leaves another piece in danger')));
    banner.textContent = '';
    if (s.viewing != null) banner.append(h('div', { class: 'viewing' }, h('span', null, `Looking at move ${Math.floor(s.viewing / 2) + 1}`), h('button', { type: 'button', class: 'btn small', onclick: () => { s.viewing = null; render(s); } }, 'Back to the game')));
    // status
    if (s.over && two) { statusEl.innerHTML = `<b>${s.over.winner != null ? esc(s.nameOf(s.over.winner)) + ' won!' : 'Draw'}</b>`; recordPractice(); }
    else if (s.over) { statusEl.innerHTML = `<b>${s.over.win ? 'You won!' : s.over.draw ? 'Draw' : 'Game over'}</b>`; recordPractice(); }
    else if (s.thinking) statusEl.innerHTML = '<span class="spinner" aria-hidden="true"></span> The computer is thinking…';
    else if (s.warn) statusEl.innerHTML = '<b>Check this move first</b>';
    else if (two) statusEl.innerHTML = `<b>${esc(s.nameOf(pos.turn))} to move.</b>` + (pos.inCheck() ? ' In check!' : '');
    else statusEl.innerHTML = pos.inCheck() ? '<b>Your move.</b> You\'re in check!' : '<b>Your move.</b>';
    endBox.textContent = '';
    if (s.over && two) endBox.append(h('div', { class: 'note chance end' },
      h('strong', null, s.over.text),
      h('p', { class: 'small' }, 'Good game. Take back if you want to play the ending again, or start another.'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn small primary', onclick: () => { store.set(KEY, { two: true, names: s.names, flip: autoFlip, coach: s.coach, fen: START_FEN, moves: [], over: false }); route(); } }, 'Play again'),
        h('a', { class: 'btn ghost small', href: '#/friend' }, 'Change players'))));
    else if (s.over) endBox.append(h('div', { class: 'note ' + (s.over.win ? 'chance' : 'info') + ' end' },
      h('strong', null, s.over.text),
      h('p', { class: 'small' }, s.over.win ? 'Nice work. Try the next level when you\'re ready.' : 'Use Take back to try a different move, or start fresh.'),
      h('div', { class: 'actions' },
        h('a', { class: 'btn small' + (s.over.win ? ' ghost' : ' primary'), href: '#/review' }, 'Look back at this game'),
        h('button', { type: 'button', class: 'btn small' + (s.over.win ? ' primary' : ''), onclick: () => { store.set('game', { me: s.me, level: s.level, coach: s.coach, fen: START_FEN, moves: [], over: false }); route(); } }, 'Play again'),
        h('a', { class: 'btn ghost small', href: '#/play' }, 'Change settings'))));
    flashBox.className = 'feedback' + (s.flash ? ' ' + s.flash.kind : '');
    flashBox.textContent = s.flash ? s.flash.text : '';
    renderWarn(warnBox, s);
    renderHint(hintBox, s);
    // coach notes
    notesBox.textContent = '';
    if (!s.over && !s.thinking && !s.warn && s.notes.length) {
      notesBox.append(h('div', { class: 'notes-title' }, 'Coach'));
      for (const n of s.notes) {
        const card = h('div', { class: 'note ' + n.kind + (s.focusNote === n ? ' focus' : '') },
          n.title ? h('strong', null, n.title) : null,
          h('p', null, n.text));
        const hasMarks = (n.squares && n.squares.length) || (n.arrows && n.arrows.length) || (n.hidden && n.hidden.length);
        if (hasMarks) {
          const label = n.hidden ? (n.shown ? 'Hide' : 'Show me') : s.focusNote === n ? 'Hide on board' : 'Show on board';
          card.append(h('button', { type: 'button', class: 'link', onclick: () => {
            if (n.hidden) { n.shown = n.shown ? null : n.hidden; s.focusNote = n.shown ? n : null; }
            else s.focusNote = s.focusNote === n ? null : n;
            render(s);
          } }, label));
        }
        notesBox.append(card);
      }
    }
    // tools
    tools.textContent = '';
    tools.append(
      h('button', { type: 'button', class: 'btn small', disabled: !!(s.over || s.thinking || s.warn || pos.turn !== s.me || s.viewing != null), onclick: () => s.requestHint() }, s.hint && s.hint.stage === 1 ? 'Show the move' : 'Hint'),
      h('button', { type: 'button', class: 'btn ghost small', disabled: !s.canTakeBack(), onclick: () => { s.focusNote = null; s.takeBack(); } }, 'Take back'),
      h('button', { type: 'button', class: 'btn ghost small', onclick: () => go(home) }, 'New game'));
    // moves
    movesBox.textContent = '';
    const first = s.startFen.split(' ')[1] === 'w' ? 0 : 1;
    const list = h('ol', { class: 'move-list' });
    for (let i = 0; i < s.history.length; i++) {
      const ply = i + first;
      if (ply % 2 === 0 || i === 0) {
        const li = h('li', null, h('span', { class: 'mn' }, Math.floor(ply / 2) + 1 + '.'));
        if (ply % 2 === 1) li.append(h('span', { class: 'mv empty' }, '…'));
        list.append(li);
      }
      const li = list.lastChild;
      li.append(h('button', { type: 'button', class: 'mv' + (s.viewing === i ? ' on' : ''), onclick: () => { s.viewing = s.viewing === i ? null : i; render(s); } }, s.history[i].san));
    }
    if (!s.history.length) movesBox.append(h('p', { class: 'muted small' }, 'No moves yet.'));
    else movesBox.append(list);
    movesBox.scrollTop = movesBox.scrollHeight;
  }

  ses.start();
  return { destroy() { ses.destroy(); } };
}

// ---------------------------------------------------------------------------
// Practice
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Looking back at a finished game
//
// Going back over your own mistakes is one of the few things that reliably
// makes a player better, and it is exactly what a child on their own will not
// do. The coach already knows how to judge a move before it is played, so the
// review simply asks it the same question about every move you actually made.
// ---------------------------------------------------------------------------
// The coach's wording is written to stop a move before it happens. After the
// game that reads oddly, so the review restates it in the past.
const REVIEW_TITLE = {
  'missed-mate': 'You had checkmate here',
  stalemate: 'This would have thrown the win away',
};
function pastTense(text) {
  let t = String(text || '').replace(/^If you play [^:]+: /, '');
  t = t.replace(/\s*Want to take [^?]*\?\s*$/, '');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function screenReview() {
  const saved = store.get('game', null);
  if (!saved || !saved.moves || !saved.moves.length) { go('#/'); return null; }
  setHeader('Game review', '#/game');

  const me = saved.me;
  // Replay the game, keeping the position before each move.
  const pos = new Position(saved.fen || START_FEN);
  const plies = [];
  for (const u of saved.moves) {
    const m = pos.moveFromUci(u);
    if (!m) break;
    const before = pos.clone();
    plies.push({ before, move: m, san: before.san(m), mover: before.turn, num: Math.floor(plies.length / 2) + 1 });
    pos.make(m);
  }
  const mine = plies.filter(p => p.mover === me);

  const board = new Board();
  const panel = h('section', { class: 'panel' });
  main.className = 'with-board';
  addToMain(h('div', { class: 'stage' }, h('div', { class: 'board-col' }, board.el), panel));

  const bar = h('div', { class: 'review-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': mine.length }, h('span'));
  const head = h('div', { class: 'review-head', role: 'status' });
  const list = h('div', { class: 'review-list' });
  panel.append(head, bar, list);

  const findings = [];
  let scanned = 0, dead = false, timer = 0;

  const showMoment = (f, el) => {
    [...list.querySelectorAll('.moment')].forEach(x => x.classList.remove('on'));
    if (el) el.classList.add('on');
    const after = f.ply.before.clone();
    after.make(f.ply.move);
    board.pos = after;
    board.marks = {
      last: [f.ply.move.from, f.ply.move.to],
      arrows: (f.warn.arrows || []).map(a => [a[0], a[1], a[2] || 'r']),
    };
    board.render();
  };

  const paintHead = () => {
    head.textContent = '';
    if (scanned < mine.length) {
      head.append(h('p', { class: 'muted' }, `Looking over your ${mine.length} moves…`));
      bar.firstChild.style.width = Math.round((scanned / Math.max(1, mine.length)) * 100) + '%';
      bar.setAttribute('aria-valuenow', scanned);
      return;
    }
    bar.style.display = 'none';
    if (!findings.length) {
      head.append(
        h('h2', null, 'Nothing went badly wrong'),
        h('p', null, `Across ${mine.length} moves the coach did not find a move that gave anything away. That is a clean game.`));
      return;
    }
    const n = findings.length;
    head.append(
      h('h2', null, n === 1 ? 'One moment to look at' : `${n} moments to look at`),
      h('p', null, 'These are the moves where something was given away, or a chance was missed. Tap one to see the board.'));
  };

  const addFinding = f => {
    const el = h('button', { type: 'button', class: 'moment' },
      h('span', { class: 'moment-move' }, `${f.ply.num}. ${f.ply.san}`),
      h('span', { class: 'moment-text' }, REVIEW_TITLE[f.warn.kind] || 'This gave something away'),
      h('span', { class: 'moment-why muted small' }, pastTense(f.warn.text)));
    el.onclick = () => showMoment(f, el);
    list.append(el);
    if (findings.length === 1) showMoment(f, el);
  };

  // One move per tick, so the page stays alive while the coach thinks.
  const step = () => {
    if (dead) return;
    if (scanned >= mine.length) { paintHead(); return; }
    const ply = mine[scanned++];
    let warn = null;
    try { warn = checkMove(ply.before, ply.move, me); } catch (e) { warn = null; }
    if (warn) { findings.push({ ply, warn }); addFinding(findings[findings.length - 1]); }
    paintHead();
    timer = setTimeout(step, 0);
  };

  board.pos = plies.length ? plies[0].before : new Position(saved.fen || START_FEN);
  board.orient = me;
  board._layout();
  board.render();
  paintHead();
  timer = setTimeout(step, 30);

  panel.append(h('div', { class: 'actions' },
    h('a', { class: 'btn', href: '#/game' }, 'Back to the game'),
    h('a', { class: 'btn ghost', href: '#/play' }, 'New game')));

  return { destroy() { dead = true; clearTimeout(timer); } };
}

function screenPractice() {
  setHeader('Practice', '#/');
  const bs = store.get('best-squares', null), bh = store.get('best-hunt', null), scen = scenSolved();
  addToMain(h('h1', { class: 'page-title' }, 'Practice'),
    h('div', { class: 'tiles' },
      h('a', { class: 'tile', href: '#/practice/squares' }, h('span', { class: 'tile-icon', html: pieceSvg(WHITE | KING) }),
        h('span', { class: 'tile-body' }, h('strong', null, 'Find the square'), h('span', null, 'How many squares can you find in 60 seconds?'), bs != null ? h('span', { class: 'tile-sub' }, `Your best: ${bs}`) : null)),
      h('a', { class: 'tile', href: '#/practice/hunt' }, h('span', { class: 'tile-icon', html: pieceSvg(BLACK | KNIGHT) }),
        h('span', { class: 'tile-body' }, h('strong', null, 'Danger hunt'), h('span', null, '10 fresh positions each time. Spot the piece that\'s in trouble.'), bh != null ? h('span', { class: 'tile-sub' }, `Your best: ${bh} of 10`) : null)),
      h('a', { class: 'tile', href: '#/practice/scenarios' }, h('span', { class: 'tile-icon', html: pieceSvg(WHITE | QUEEN) }),
        h('span', { class: 'tile-body' }, h('strong', null, 'Scenarios'), h('span', null, `${ALL_SCENARIOS.length} positions with a job to do: finish the checkmate, win the piece, save the game.`),
          h('span', { class: 'tile-sub' }, scen ? `${scen} of ${ALL_SCENARIOS.length} solved` : 'No clock, no scoring. Take as long as you like.')))));
  return null;
}

function screenSquareDrill() {
  setHeader('Find the square', '#/practice');
  const board = new Board();
  const panel = h('section', { class: 'panel' });
  main.className = 'with-board';
  addToMain(h('div', { class: 'stage' }, h('div', { class: 'board-col' }, board.el), panel));
  const pos = new Position(EMPTY_FEN);
  let running = false, score = 0, misses = 0, target = 0, endAt = 0, tick = 0, timer = 0, side = WHITE, labels = false;
  const tint = {};
  const prompt = h('div', { class: 'big-prompt huge', 'aria-live': 'assertive' });
  const clock = h('div', { class: 'counter' });
  const fb = h('div', { class: 'feedback' });
  const controls = h('div', { class: 'actions' });
  panel.append(h('p', { class: 'lesson-text' }, 'A square name appears. Tap that square as fast as you can. You have 60 seconds.'), prompt, clock, fb, controls);
  const paint = () => { board.pos = pos; board.marks = { tint, names: labels }; board.render(); };
  const setup = () => {
    controls.textContent = '';
    const sideSel = h('select', { 'aria-label': 'Board side' }, h('option', { value: 'w' }, 'From White\'s side'), h('option', { value: 'b' }, 'From Black\'s side'));
    sideSel.value = side === WHITE ? 'w' : 'b';
    sideSel.onchange = () => { side = sideSel.value === 'b' ? BLACK : WHITE; board.setOrient(side); };
    const lab = h('input', { type: 'checkbox', id: 'sd-lab' }); lab.checked = labels;
    lab.onchange = () => { labels = lab.checked; paint(); };
    controls.append(sideSel, h('label', { class: 'toggle', for: 'sd-lab' }, lab, h('span', null, 'Show names on squares')),
      h('button', { type: 'button', class: 'btn primary', onclick: startRun }, 'Start'));
  };
  const startRun = () => {
    running = true; score = 0; misses = 0; endAt = Date.now() + 60000;
    target = randomSquare();
    controls.textContent = ''; fb.textContent = ''; fb.className = 'feedback';
    prompt.textContent = sqName(target);
    clearInterval(tick);
    tick = setInterval(() => {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      clock.textContent = `${left}s left · ${score} found`;
      if (left <= 0) stopRun();
    }, 200);
  };
  const stopRun = () => {
    running = false; clearInterval(tick);
    const best = store.get('best-squares', 0);
    const isBest = score > best && score > 0;
    if (score > best) store.set('best-squares', score);
    recordPractice();
    Sound.play('end');
    prompt.textContent = `${score} square${score === 1 ? '' : 's'}!`;
    clock.textContent = '';
    fb.className = 'feedback ok' + (isBest ? ' is-best' : '');
    fb.textContent = (score > best ? 'A new best score. ' : `Your best is ${Math.max(best, score)}. `) + (misses ? `${misses} miss${misses === 1 ? '' : 'es'}.` : 'No misses!');
    setup();
  };
  board.handlers = {
    tap(sq) {
      if (!running) return;
      clearTimeout(timer);
      for (const k in tint) delete tint[k];
      if (sq === target) { score++; tint[sq] = 'ok'; Sound.play('move'); fb.textContent = ''; fb.className = 'feedback'; target = randomSquare([target]); prompt.textContent = sqName(target); }
      else { misses++; tint[sq] = 'bad'; Sound.play('bad'); fb.className = 'feedback bad'; fb.textContent = `That was ${sqName(sq)}.`; }
      paint();
      timer = setTimeout(() => { for (const k in tint) delete tint[k]; paint(); }, 500);
    },
  };
  prompt.textContent = 'Ready?';
  setup(); paint();
  return { destroy() { clearInterval(tick); clearTimeout(timer); } };
}

// Danger hunt: positions from computer-vs-computer games. The playing-out
// happens in huntFen (coach.js) so it can run off the page thread -- it is
// the longest the app ever blocks for. Here we only unpack the result.
async function huntPosition(kind) {
  const fen = await thinkHunt(kind);
  if (!fen) return null;
  const pos = new Position(fen);
  const answer = threatsTo(pos, kind === 'win' ? BLACK : WHITE, 200);
  return answer.length ? { pos, answer } : null;
}

function screenHunt() {
  setHeader('Danger hunt', '#/practice');
  const board = new Board();
  const panel = h('section', { class: 'panel' });
  main.className = 'with-board';
  addToMain(h('div', { class: 'stage' }, h('div', { class: 'board-col' }, board.el), panel));
  const ROUNDS = 10;
  let round = 0, score = 0, cur = null, solved = false, tries = 0, timer = 0, dead = false, pending = null;
  const head = h('div', { class: 'kicker' });
  const prompt = h('div', { class: 'big-prompt' });
  const fb = h('div', { class: 'feedback' });
  const actions = h('div', { class: 'actions' });
  panel.append(head, prompt, fb, actions);
  const tint = {};
  let extra = {};
  const paint = () => { board.pos = cur ? cur.pos : new Position(START_FEN); board.marks = Object.assign({ tint }, extra); board.render(); };
  // One position, either kind, never null twice for the same reason.
  const makeOne = () => { const k = Math.random() < 0.5 ? 'win' : 'save';
    return huntPosition(k).then(c => c || huntPosition(k === 'win' ? 'save' : 'win')).catch(() => null); };
  const next = () => {
    if (round >= ROUNDS) return finish();
    round++; solved = false; tries = 0; extra = {};
    for (const k in tint) delete tint[k];
    head.textContent = `Position ${round} of ${ROUNDS} · Score ${score}`;
    prompt.textContent = 'Setting up a position…';
    fb.textContent = ''; fb.className = 'feedback'; actions.textContent = '';
    // Usually already waiting: it was started while the last one was on screen.
    const coming = pending || makeOne();
    pending = null;
    timer = setTimeout(async () => {
      if (dead) return;
      cur = await coming;
      // Setting one up takes seconds; the drill may have been left by now.
      if (dead) return;
      if (!cur) { prompt.textContent = 'I couldn\'t set up a position. Try again.'; actions.append(h('button', { type: 'button', class: 'btn', onclick: () => { round--; next(); } }, 'Try again')); return; }
      cur.kind = threatsTo(cur.pos, BLACK, 200).length ? 'win' : 'save';
      window.__lanternHunt = cur; // handy for testing
      if (cur.kind === 'win') prompt.innerHTML = 'You\'re White. Tap a <b>black piece you can win</b>: it\'s attacked and not protected well enough.';
      else prompt.innerHTML = 'You\'re White. One of <b>your pieces is in danger</b>. Tap it.';
      paint();
      // Get the next one under way while they look at this one.
      if (round < ROUNDS) pending = makeOne();
    }, 30);
  };
  const finish = () => {
    cur = null; extra = {};
    for (const k in tint) delete tint[k];
    const best = store.get('best-hunt', 0);
    const isBest = score > best && score > 0;
    if (score > best) store.set('best-hunt', score);
    recordPractice();
    Sound.play('end');
    head.textContent = 'Finished';
    prompt.textContent = `You scored ${score} of ${ROUNDS}.`;
    fb.className = 'feedback ok' + (isBest ? ' is-best' : '');
    fb.textContent = score > best ? 'A new best score!' : `Your best is ${Math.max(best, score)} of ${ROUNDS}.`;
    actions.textContent = '';
    actions.append(h('button', { type: 'button', class: 'btn primary', onclick: () => { round = 0; score = 0; next(); } }, 'Play again'), h('a', { class: 'btn ghost', href: '#/practice' }, 'Back to practice'));
    paint();
  };
  const explain = () => {
    const t = cur.answer[0], pos = cur.pos;
    extra = { arrows: cur.answer.map(a => [a.by, a.sq, cur.kind === 'win' ? 'g' : 'r']) };
    if (cur.kind === 'win') return `${cap(descPiece(pos, t.sq, WHITE))} is attacked by ${thePiece(pos, t.by)}${t.defenders.length ? ', and taking it wins more than you give back' : ' and nothing protects it'}.`;
    return `${cap(descPiece(pos, t.sq, WHITE))} is attacked by ${thePiece(pos, t.by)}${t.defenders.length ? ', and protecting it isn\'t enough' : ' and nothing protects it'}. In a game, you'd move it first.`;
  };
  board.handlers = {
    tap(sq) {
      if (!cur || solved) return;
      clearTimeout(timer);
      const ok = cur.answer.some(a => a.sq === sq);
      for (const k in tint) delete tint[k];
      if (ok) {
        solved = true; tint[sq] = 'ok';
        if (tries === 0) score++;
        Sound.play('good');
        fb.className = 'feedback ok'; fb.textContent = (tries === 0 ? 'Yes! ' : 'Got it. ') + explain();
        head.textContent = `Position ${round} of ${ROUNDS} · Score ${score}`;
        actions.textContent = '';
        actions.append(h('button', { type: 'button', class: 'btn primary', onclick: next }, round >= ROUNDS ? 'See your score' : 'Next position'));
      } else {
        tries++; tint[sq] = 'bad'; Sound.play('bad');
        fb.className = 'feedback bad';
        const p = cur.pos.board[sq];
        fb.textContent = !p ? 'That square is empty. Tap a piece.' : tries >= 2 ? 'Not that one. The answer is circled.' : 'Not that one. Look at what each enemy piece attacks.';
        if (tries >= 2) extra = { rings: cur.answer.map(a => ({ sq: a.sq, c: 'g' })) };
      }
      paint();
    },
  };
  next();
  return { destroy() { dead = true; clearTimeout(timer); pending = null; Think.drop('bg'); } };
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
}
