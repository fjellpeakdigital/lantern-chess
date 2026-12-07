const E = require('./load')(['engine.js']);
const cases = [
  [E.START_FEN, [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238, 674624]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467, 422333]],
  ['r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]],
];
let ok = true;
for (const [fen, exp] of cases) {
  const p = new E.Position(fen);
  exp.forEach((n, i) => {
    const t = Date.now(); const got = p.perft(i + 1);
    const pass = got === n; ok = ok && pass;
    console.log((pass ? 'PASS' : 'FAIL'), fen.slice(0, 30), 'd' + (i + 1), got, n, (Date.now() - t) + 'ms');
  });
  if (p.fen() !== fen) { console.log('FEN roundtrip changed:', fen, '->', p.fen()); }
}
console.log(ok ? 'ALL PERFT PASS' : 'PERFT FAILURES');
