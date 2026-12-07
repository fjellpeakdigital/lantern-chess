const E = require('./load')(['engine.js','search.js','coach.js']);
const { Position, START_FEN, chooseMove, threatsTo, matesInOne, WHITE, BLACK } = E;
function huntPosition(kind) {
  let tries = 0, plies = 0;
  for (let attempt = 0; attempt < 40; attempt++) {
    tries++;
    const pos = new Position(START_FEN);
    const n = 8 + Math.floor(Math.random() * 22);
    for (let i = 0; i < n; i++) {
      const m = chooseMove(pos.clone(), Math.random() < 0.5 ? 0 : 1); plies++;
      if (!m) break; pos.make(m); if (pos.status()) break;
      if (i >= 7 && pos.turn === WHITE && !pos.inCheck()) {
        const mine = threatsTo(pos, WHITE, 200), theirs = threatsTo(pos, BLACK, 200);
        if (kind === 'win' && theirs.length && !mine.length && !matesInOne(pos).length) return { tries, plies };
        if (kind === 'save' && mine.length && !theirs.length && !matesInOne(pos).length) return { tries, plies };
      }
    }
  }
  return { tries, plies, fail: true };
}
for (let k = 0; k < 6; k++) { const t = Date.now(); const r = huntPosition(k % 2 ? 'save' : 'win'); console.log(JSON.stringify(r), Date.now() - t, 'ms'); }
