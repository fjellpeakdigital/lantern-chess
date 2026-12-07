// How long the Danger hunt takes to set a position up. This is the longest
// single stretch of thinking in the whole app, which is why huntFen runs in
// the worker rather than on the page's own thread.
//
// It calls the shipped huntFen rather than keeping its own copy, so the number
// it prints is the number the drill will actually wait for.
const E = require('./load')(['engine.js', 'search.js', 'coach.js']);
const { Position, huntFen, threatsTo, matesInOne, WHITE, BLACK } = E;

let worst = 0, fails = 0;
for (let k = 0; k < 6; k++) {
  const kind = k % 2 ? 'save' : 'win';
  const t = Date.now();
  const fen = huntFen(kind, Math.random);
  const ms = Date.now() - t;
  if (ms > worst) worst = ms;
  if (!fen) { fails++; console.log(kind + ': gave up after 40 tries, ' + ms + ' ms'); continue; }

  // The screen rebuilds the answer from the FEN alone, so check that it can.
  const pos = new Position(fen);
  const answer = threatsTo(pos, kind === 'win' ? BLACK : WHITE, 200);
  const other = threatsTo(pos, kind === 'win' ? WHITE : BLACK, 200);
  const ok = answer.length && !other.length && !matesInOne(pos).length;
  console.log(kind + ': ' + ms + ' ms, ' + answer.length + ' target(s)' + (ok ? '' : '  <-- WRONG'));
  if (!ok) { console.error('FAIL: ' + fen + ' does not match what ' + kind + ' promises'); process.exit(1); }
}
console.log('worst ' + worst + ' ms, ' + fails + ' gave up');
if (fails > 2) { console.error('FAIL: gave up too often'); process.exit(1); }
