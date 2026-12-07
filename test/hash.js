// The Zobrist hash is kept up to date by make() and unmake(). If it ever
// drifts from a fresh computeHash(), the transposition table starts answering
// questions about the wrong position, which is a very hard bug to see from the
// board. So walk every position of a perft and check the hash at each one.
const E = require('./load')(['engine.js']);
const { Position } = E;

let checked = 0, bad = 0;
function walk(pos, depth) {
  const lo = pos.hlo, hi = pos.hhi;
  pos.computeHash();
  checked++;
  if (pos.hlo !== lo || pos.hhi !== hi) {
    bad++;
    if (bad < 6) console.log('  MISMATCH at', pos.fen());
  }
  pos.hlo = lo; pos.hhi = hi;
  if (depth === 0) return;
  for (const m of pos.legalMoves()) {
    pos.make(m);
    walk(pos, depth - 1);
    pos.unmake(m);
  }
}

// The same positions perft uses: between them they cover castling, en passant,
// promotion, and captures of rooks that change castling rights.
const CASES = [
  ['start', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 4],
  ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3],
  ['endgame', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4],
  ['promotion', 'n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1', 4],
  ['castling', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3],
];

for (const [name, fen, depth] of CASES) {
  const before = bad;
  walk(new Position(fen), depth);
  console.log(`${bad === before ? 'PASS' : 'FAIL'} ${name} to depth ${depth}`);
}

// Unmake must restore the hash exactly, including after a null move.
const p = new Position('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
const k0 = p.key();
for (const m of p.legalMoves()) { p.make(m); p.unmake(m); }
p.makeNull(); p.unmakeNull();
console.log(`${p.key() === k0 ? 'PASS' : 'FAIL'} unmake and unmakeNull restore the hash`);

// Two routes to the same position must hash the same.
const a = new Position(E.START_FEN), b = new Position(E.START_FEN);
const route = (pos, ucis) => { for (const u of ucis) pos.make(pos.moveFromUci(u)); };
route(a, ['g1f3', 'g8f6', 'b1c3', 'b8c6']);
route(b, ['b1c3', 'b8c6', 'g1f3', 'g8f6']);
console.log(`${a.key() === b.key() ? 'PASS' : 'FAIL'} transpositions hash alike`);

console.log(`${bad ? 'FAIL' : 'ALL HASH OK'}: ${checked} positions checked, ${bad} mismatched`);
if (bad) process.exit(1);
