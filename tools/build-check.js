// Builds dist/check.html: a single self-contained page for finding out whether
// Lantern Chess will actually work on a particular machine.
//
// It exists because the things most likely to stop this app working are things
// that cannot be tested from a developer's desk: a managed Chromebook that
// blocks file:// by policy, a browser that refuses local storage, and a slow
// CPU that turns the computer's thinking into a frozen screen. So the page
// carries the real engine and measures the real search on the real device.
//
// It sends nothing anywhere. Everything it finds stays on the machine until
// somebody presses Copy and decides where to paste it.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, 'src', f), 'utf8').replace(/^'use strict';\s*$/m, '');

// Only the engine. No UI, no lessons: this page must stay small enough to be
// obviously harmless and quick to open on a tired old Chromebook.
const engine = ['engine.js', 'search.js'].map(f => `// ---- ${f}\n` + read(f)).join('\n');

const HARNESS = String.raw`
// A middlegame with everything developed: the kind of position the computer
// actually has to think about in a real game, not a quiet opening.
var TEST_FEN = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 1';

var results = [];
var workerOk = false;
function row(label, value, verdict, note) {
  results.push({ label: label, value: value, verdict: verdict, note: note || '' });
  var box = document.getElementById('rows');
  var el = document.createElement('div');
  el.className = 'row ' + (verdict || '');
  el.innerHTML = '<div class="k">' + label + '</div><div class="v">' + value + '</div>'
    + (note ? '<div class="n">' + note + '</div>' : '');
  box.appendChild(el);
}
function say(t) { document.getElementById('doing').textContent = t; }
// Yield, so the page can paint between checks.
//
// A tab the browser is not drawing -- backgrounded, occluded, or on some
// locked-down setups simply never composited -- does not fire
// requestAnimationFrame at all, and waiting only on that leaves this page
// stuck at 'Measuring...' for ever with nothing to explain itself. So race a
// frame against a timer: the timer always arrives, and the frame is only a
// chance to paint first.
function tick() {
  return new Promise(function (r) {
    var done = false;
    var go = function () { if (done) return; done = true; setTimeout(r, 0); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
    setTimeout(go, 120);
  });
}

// --- 1. how the page was opened ------------------------------------------
function checkProtocol() {
  var p = location.protocol;
  if (p === 'file:') {
    row('Opened from', 'a file on this machine (file://)', 'ok',
      'This is how the USB stick will work. The page opened, so the device is not blocking local files.');
  } else if (p === 'http:' || p === 'https:') {
    row('Opened from', 'a web address (' + p + '//)', 'warn',
      'This test says nothing about the USB stick. Copy the file onto a stick, open it from there, and run this page again.');
  } else {
    row('Opened from', p, 'warn', '');
  }
}

// --- 2. saving progress ---------------------------------------------------
function checkStorage() {
  var k = 'lantern-chess:__check';
  try {
    if (typeof localStorage === 'undefined' || !localStorage) {
      row('Saving progress', 'not available', 'bad',
        'Lessons finished and games in progress will be lost when the tab closes. Use Settings to save progress to a file instead.');
      return;
    }
    localStorage.setItem(k, 'y');
    var back = localStorage.getItem(k);
    localStorage.removeItem(k);
    if (back === 'y') row('Saving progress', 'works', 'ok', 'Lessons, games and best scores will be remembered on this machine.');
    else row('Saving progress', 'did not read back', 'bad', 'Use Settings to save progress to a file instead.');
  } catch (e) {
    row('Saving progress', 'blocked by the browser', 'bad',
      'Lessons finished and games in progress will be lost when the tab closes. Use Settings to save progress to a file instead. (' + e.name + ')');
  }
}

// --- 3. could the thinking be moved off the screen's thread? --------------
function checkWorker() {
  return new Promise(function (done) {
    var url = null;
    try {
      var blob = new Blob(['self.onmessage=function(){self.postMessage("pong")}'], { type: 'text/javascript' });
      url = URL.createObjectURL(blob);
      var w = new Worker(url);
      var settled = false;
      var finish = function (ok, why) {
        if (settled) return;
        settled = true;
        try { w.terminate(); } catch (e) {}
        if (url) URL.revokeObjectURL(url);
        workerOk = ok;
        if (ok) row('Background thinking', 'supported', 'ok', 'Lantern Chess will do its thinking off to one side here, so the screen stays alive while the computer decides.');
        else row('Background thinking', 'not available', 'bad', 'Lantern Chess falls back to thinking on the page itself, so the screen will freeze solid while the computer decides. ' + why);
        done();
      };
      w.onmessage = function () { finish(true); };
      w.onerror = function () { finish(false, 'The browser refused to start one.'); };
      setTimeout(function () { finish(false, 'It never answered.'); }, 3000);
      w.postMessage('ping');
    } catch (e) {
      if (url) URL.revokeObjectURL(url);
      row('Background thinking', 'not available', 'bad', 'Lantern Chess falls back to thinking on the page itself, so the screen will freeze solid while the computer decides. (' + e.name + ')');
      done();
    }
  });
}

// --- 4. what this machine is ----------------------------------------------
function checkDevice() {
  var bits = [];
  if (navigator.hardwareConcurrency) bits.push(navigator.hardwareConcurrency + ' cores');
  if (navigator.deviceMemory) bits.push(navigator.deviceMemory + ' GB memory');
  bits.push(screen.width + 'x' + screen.height + ' screen');
  if (window.devicePixelRatio && window.devicePixelRatio !== 1) bits.push(Math.round(window.devicePixelRatio * 100) / 100 + 'x pixel ratio');
  if (navigator.maxTouchPoints > 0) bits.push('touch screen');
  row('This device', bits.join(', '), '', navigator.userAgent);
}

// --- 5. how fast it thinks -------------------------------------------------
// A fixed-depth search with no time limit, so the number means the same thing
// on every machine. This is the one that says whether the device is slow.
async function checkSpeed() {
  say('Measuring how fast this machine thinks. The page will be unresponsive for a moment.');
  await tick();
  var pos = new Position(TEST_FEN);
  var s = new Searcher({ timeLimit: 1e9, quiescence: true });
  var t0 = (performance && performance.now ? performance.now() : Date.now());
  s.analyze(pos, 4, 0);
  var t1 = (performance && performance.now ? performance.now() : Date.now());
  var ms = t1 - t0;
  var nps = Math.round(s.nodes / (ms / 1000));
  // Where the thinking happens off to one side, this number is about playing
  // strength and not about waiting: every level stops at its own time limit
  // either way, so a slow machine answers just as quickly and simply does not
  // see as far while it does. Calling that 'slow, expect long pauses' would
  // contradict the green rows underneath it.
  var verdict, note;
  if (workerOk) {
    verdict = nps >= 80000 ? 'ok' : 'warn';
    note = (nps >= 250000 ? 'A fast machine. Every level plays at its full strength here.'
      : nps >= 80000 ? 'A middling machine. The computer answers just as quickly, it simply sees a little less far while it thinks, so the hardest levels play slightly easier here than on a fast computer. For learning on, that is no bad thing.'
      : 'A slow machine. The computer still answers within the time each level allows, but it sees much less far, so Sharp and Toughest will play noticeably easier here than they would elsewhere.')
      + ' This is the number to compare between machines.';
  } else {
    verdict = nps > 400000 ? 'ok' : nps > 150000 ? 'warn' : 'bad';
    note = (nps > 400000 ? 'A fast machine. The computer will feel quick at every level.'
      : nps > 150000 ? 'A middling machine. The hardest level will take a noticeable pause.'
      : 'A slow machine. Expect long pauses on the harder levels.')
      + ' Because this device will not think in the background, those pauses are frozen screen. They are capped by each level&rsquo;s own time limit, so a slow machine does not freeze for longer than a fast one, it just does not see as far while it does.';
  }
  row('Thinking speed', Math.round(ms) + ' ms to look 4 moves ahead (' + nps.toLocaleString() + ' positions a second)', verdict, note);
  return nps;
}

// --- 6. what that means at each level --------------------------------------
async function checkLevels() {
  var worst = 0;
  for (var i = 0; i < LEVELS.length; i++) {
    var L = LEVELS[i];
    say('Timing the ' + L.name + ' level. The page will freeze while it thinks.');
    await tick();
    var pos = new Position(TEST_FEN);
    var t0 = (performance && performance.now ? performance.now() : Date.now());
    chooseMove(pos, i, Math.random, null);
    var t1 = (performance && performance.now ? performance.now() : Date.now());
    var ms = Math.round(t1 - t0);
    if (ms > worst) worst = ms;
    // The search is told to stop after L.time, so anything much past that is
    // the device being too slow to notice the deadline promptly.
    var over = ms - L.time;
    // With a worker this is just how long the computer takes to reply, which
    // is fine and even desirable. Without one it is dead screen, which is not.
    var verdict = workerOk ? 'ok' : ms < 1200 ? 'ok' : ms < 2500 ? 'warn' : 'bad';
    var note = 'Allowed ' + L.time + ' ms. ' + (over > 400 ? 'Ran ' + over + ' ms over, which means this device struggles to stop on time.' : 'Stopped on time.');
    row('Level ' + (i + 1) + ': ' + L.name, ms + (workerOk ? ' ms to decide' : ' ms of frozen screen'), verdict, note);
    await tick();
  }
  return worst;
}

async function run() {
  checkProtocol();
  checkStorage();
  await checkWorker();
  checkDevice();
  await checkSpeed();
  var worst = await checkLevels();

  say('');
  var v = document.getElementById('verdict');
  v.hidden = false;
  var secs = (worst / 1000).toFixed(1);
  if (workerOk) {
    v.className = 'verdict ok';
    v.textContent = 'Fine on this machine. The computer takes at most about ' + secs + ' seconds to decide on the hardest level, and because this device allows background thinking, the board stays alive the whole time.';
  } else if (worst < 1200) {
    v.className = 'verdict warn';
    v.textContent = 'This device will not allow background thinking, so the screen freezes while the computer decides. At about ' + secs + ' seconds it is short enough that nobody will mind.';
  } else {
    v.className = 'verdict bad';
    v.textContent = 'This device will not allow background thinking, so the screen freezes for about ' + secs + ' seconds on the hardest level, and a child will think it has crashed. Set the level no higher than Steady on these machines.';
  }
  document.getElementById('copy').hidden = false;
}

document.getElementById('copy').onclick = function () {
  var lines = ['Lantern Chess device check', new Date().toString(), ''];
  results.forEach(function (r) {
    lines.push(r.label + ': ' + r.value);
    if (r.note) lines.push('    ' + r.note);
  });
  lines.push('', document.getElementById('verdict').textContent);
  var text = lines.join('\n');
  var ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (e) {}
  document.body.removeChild(ta);
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(function () {});
  document.getElementById('copy').textContent = 'Copied. Paste it wherever you like.';
};

run();
`;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lantern Chess &mdash; will it work here?</title>
<style>
:root { --bg:#f5f0e6; --card:#fffdf8; --ink:#24212b; --muted:#6a6472; --line:#e2d9c8;
  --ok:#2c8754; --ok-bg:#e3f3e8; --warn:#9a6b12; --warn-bg:#fdf1dc; --bad:#c2453a; --bad-bg:#fbe6e3; }
@media (prefers-color-scheme: dark) { :root {
  --bg:#16151b; --card:#211f28; --ink:#ece8f1; --muted:#a69fae; --line:#35323e;
  --ok:#57c486; --ok-bg:#1c3326; --warn:#e0b05a; --warn-bg:#332a18; --bad:#ef7a6e; --bad-bg:#3a2020; } }
* { box-sizing: border-box; }
body { margin:0; padding:24px 16px 48px; background:var(--bg); color:var(--ink);
  font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; }
.wrap { max-width:720px; margin:0 auto; }
h1 { font-size:1.5rem; margin:0 0 .3em; }
.lede { color:var(--muted); margin:0 0 20px; }
.row { background:var(--card); border:1.5px solid var(--line); border-left-width:5px; border-radius:12px;
  padding:12px 14px; margin-bottom:10px; }
.row.ok { border-left-color:var(--ok); } .row.warn { border-left-color:var(--warn); } .row.bad { border-left-color:var(--bad); }
.k { font-weight:700; }
.v { margin-top:2px; }
.n { color:var(--muted); font-size:.88rem; margin-top:5px; word-break:break-word; }
#doing { color:var(--muted); font-style:italic; min-height:1.5em; margin:14px 0; }
.verdict { padding:14px; border-radius:12px; margin-top:18px; font-weight:600; }
.verdict.ok { background:var(--ok-bg); color:var(--ok); } .verdict.warn { background:var(--warn-bg); color:var(--warn); }
.verdict.bad { background:var(--bad-bg); color:var(--bad); }
button { margin-top:16px; font:inherit; font-weight:600; padding:10px 16px; border-radius:10px;
  border:1.5px solid var(--line); background:var(--card); color:var(--ink); cursor:pointer; }
.priv { color:var(--muted); font-size:.85rem; margin-top:22px; }
</style>
</head>
<body>
<div class="wrap">
  <h1>Will Lantern Chess work here?</h1>
  <p class="lede">Open this page on the machine you want to use &mdash; ideally from the USB stick itself &mdash; and leave it alone for about half a minute. It will freeze now and then on purpose: that is what it is measuring.</p>
  <div id="rows"></div>
  <p id="doing">Starting&hellip;</p>
  <div id="verdict" class="verdict" hidden></div>
  <button id="copy" type="button" hidden>Copy these results</button>
  <p class="priv">This page sends nothing anywhere. It makes no network requests of any kind, and nothing leaves the machine unless you press Copy and paste it somewhere yourself.</p>
</div>
<script>
'use strict';
${engine}
</script>
<script>
'use strict';
${HARNESS}
</script>
</body>
</html>
`;

// Same guard as build.js: a page that does not parse is worse than no page.
try {
  new vm.Script(engine, { filename: 'check-engine.js' });
  new vm.Script(HARNESS, { filename: 'check-harness.js' });
} catch (e) {
  console.error('build-check failed: the page has a syntax error');
  console.error('  ' + e.message);
  process.exit(1);
}

const out = path.join(root, 'dist', 'check.html');
fs.writeFileSync(out, html);
console.log('built dist/check.html ' + (Buffer.byteLength(html) / 1024).toFixed(1) + ' KB');
