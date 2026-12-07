const E = require('./load')(['engine.js','search.js','coach.js']);
const { Position, START_FEN, chooseMove, coachReport, getHint, WHITE } = E;
for (const [a, b] of [[0, 3], [1, 2], [3, 0], [2, 2]]) {
  const pos = new Position(START_FEN), keys = [pos.key()];
  let st = null, n = 0; const t = Date.now();
  while (n < 160) {
    st = pos.status(keys); if (st) break;
    const m = chooseMove(pos.clone(), pos.turn === WHITE ? a : b, Math.random, keys);
    if (!m) { st = 'nomove?'; break; }
    if (n % 10 === 0) { const prev = pos.clone(); pos.make(m); coachReport(pos, pos.turn, { san: prev.san(m), move: m }, prev); if (n % 30 === 0) getHint(pos, pos.turn, keys); }
    else pos.make(m);
    keys.push(pos.key()); n++;
  }
  console.log(`W=${a} B=${b}: ${st || 'unfinished'} after ${n} plies, ${((Date.now() - t) / 1000).toFixed(1)}s, material W${pos.material(0)} B${pos.material(8)}`);
}
