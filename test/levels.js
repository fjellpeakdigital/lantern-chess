// The levels are a teaching ladder, so they have to be a ladder: each one
// should beat the one below it. Nothing checked that before, and the slip
// model makes it easy to get wrong -- a level that slips too rarely or too
// cheaply quietly becomes as strong as the next one up.
//
//   node test/levels.js [games-per-pair] [ms-per-move]
const E = require('./load')(['engine.js', 'search.js']);
const { Position, START_FEN, LEVELS, WHITE, uci } = E;

const PAIR_GAMES = +(process.argv[2] || 4);
const MS = +(process.argv[3] || 40);

function play(a, b, seed) {
  let s = seed >>> 0;
  const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pos = new Position(START_FEN);
  const keys = [pos.key()];
  const saved = LEVELS.map(L => L.time);
  LEVELS.forEach(L => { L.time = MS; });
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
