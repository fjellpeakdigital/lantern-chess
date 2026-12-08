// The levels are a teaching ladder, so they have to be a ladder: each one
// should beat the one below it. Nothing checked that before, and the slip
// model makes it easy to get wrong -- a level that slips too rarely or too
// cheaply quietly becomes as strong as the next one up.
//
// Four games a pair was enough when every rung beat the one below it 100% of
// the time. The rungs are deliberately close now, around 70-80%, so a four
// game sample says almost nothing: a rung that truly wins 7 games in 10 comes
// out at or below half the points often enough to fail this on a good build.
// Hence twelve. It takes a few minutes, which is why CI runs it in a job of
// its own that does not hold up a deploy.
//
// The levels are told to think for a tenth of their real time rather than all
// being flattened to one budget. Thinking time is one of the three things that
// separate the rungs, alongside the depth cap and slip, and flattening it hid
// the difference: Beginner and Casual came out level because Casual could not
// use the 500 ms it really gets. The floor is low for the same reason: at 40 ms
// the bottom two rungs both hit it and came out level again.
//
//   node test/levels.js [games-per-pair] [time-divisor]
const E = require('./load')(['engine.js', 'search.js']);
const { Position, START_FEN, LEVELS, WHITE, uci } = E;

const PAIR_GAMES = +(process.argv[2] || 12);
const SCALE = +(process.argv[3] || 10);

function play(a, b, seed) {
  let s = seed >>> 0;
  const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pos = new Position(START_FEN);
  const keys = [pos.key()];
  const saved = LEVELS.map(L => L.time);
  LEVELS.forEach((L, i) => { L.time = Math.max(25, Math.round(saved[i] / SCALE)); });
  try {
    for (let ply = 0; ply < 220; ply++) {
      const st = pos.status(keys);
      if (st === 'checkmate') return pos.turn === WHITE ? -1 : 1;
      if (st) return 0;
      const mv = E.chooseMove(pos.clone(), pos.turn === WHITE ? a : b, rng, keys);
      if (!mv) return 0;
      pos.make(pos.moveFromUci(uci(mv)));
      keys.push(pos.key());
    }
  } finally { LEVELS.forEach((L, i) => { L.time = saved[i]; }); }
  return 0;
}

// Each neighbouring pair plays both colours, so no level always has White.
let bad = 0;
for (let i = 0; i < LEVELS.length - 1; i++) {
  const j = i + 1;
  let points = 0;
  for (let g = 0; g < PAIR_GAMES; g++) {
    // r is from the stronger level's point of view: +1 won, 0 drew, -1 lost.
    const r = g % 2 === 0 ? play(j, i, g + 1) : -play(i, j, g + 1);
    points += r > 0 ? 1 : r < 0 ? 0 : 0.5;
  }
  const pct = (points / PAIR_GAMES) * 100;
  const ok = pct >= 50;
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${LEVELS[j].name.padEnd(9)} vs ${LEVELS[i].name.padEnd(9)}: ${pct.toFixed(0).padStart(3)}% over ${PAIR_GAMES} games`);
}
console.log(bad ? `${bad} rung(s) out of order` : 'LADDER OK');
if (bad) process.exit(1);
