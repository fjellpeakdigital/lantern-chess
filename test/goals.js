// Lesson mini-games: following the Hint button should reach the goal in time.
const E = require('./load')(['engine.js','search.js','coach.js']);
function run(fen, goal, max, level) {
  const p = new E.Position(fen); const me = p.turn; let mine = 0; const keys = [p.key()];
  for (let ply = 0; ply < 200; ply++) {
    if (p.turn === me) {
      const h = E.getHint(p, me, keys); const w = E.checkMove(p, h.move, me);
      if (w && w.kind !== 'missed-mate') console.log('  hint move warned!', h.san, w.text);
      if (h.move.promo && goal === 'promote') return 'promoted in ' + (mine + 1);
      p.make(h.move); mine++; keys.push(p.key());
    } else { const m = E.chooseMove(p, level, Math.random, keys); p.make(m); keys.push(p.key()); }
    const st = p.status(keys);
    if (st === 'checkmate') return 'mate after ' + mine + ' of my moves';
    if (st) return 'ended: ' + st + ' after ' + mine;
    if (mine >= max && p.turn !== me) return 'ran out after ' + mine;
  }
}
for (let i = 0; i < 12; i++) console.log('KQK', run('8/8/8/4k3/8/8/8/3QK3 w - - 0 1', 'mate', 50, 3));
console.log('pawn race', run('8/5k2/8/1P6/8/8/5K2/8 w - - 0 1', 'promote', 6, 3));
