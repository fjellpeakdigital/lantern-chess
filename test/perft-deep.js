const E = require('./load')(['engine.js']);
const cases = [
  [E.START_FEN, 5, 4865609],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 4, 4085603],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 4, 2103487],
  ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', 4, 3894594],
];
for (const [fen, d, n] of cases) { const t=Date.now(); const got = new E.Position(fen).perft(d); console.log(got===n?'PASS':'FAIL', d, got, n, (Date.now()-t)+'ms'); }
