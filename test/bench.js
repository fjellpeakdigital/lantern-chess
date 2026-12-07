// Engine strength benchmark.
//
//   node test/bench.js nodes            search efficiency: nodes and ms to a fixed depth
//   node test/bench.js match [openings] [depth]  head-to-head at a fixed depth
//   node test/bench.js timed [openings] [ms]     head-to-head at equal thinking time
//
// `match` plays the working tree's engine against the one from a git ref
// (default: the engine-baseline tag), colours alternating, and reports the
// score. That is the only measure of strength that cannot fool itself.
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), vm = require('vm');

// Builds one isolated engine from source text, the way test/load.js does.
function build(files) {
  let code = files.join('\n;\n');
  const names = [];
  for (const m of code.matchAll(/^(?:const|let|class|function)\s+([A-Za-z_$][\w$]*)/gm)) names.push(m[1]);
  for (const line of code.split('\n')) if (/^const /.test(line)) for (const m of line.matchAll(/\b([A-Z][A-Z0-9_]*)\s*=\s/g)) names.push(m[1]);
  code += '\n;globalThis.__x = {' + [...new Set(names)].join(',') + '};';
  const ctx = { console, Math, Date, performance: require('perf_hooks').performance };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.__x;
}
const SRC = path.join(__dirname, '..', 'src');
const readNow = f => fs.readFileSync(path.join(SRC, f), 'utf8');
const readRef = (ref, f) => execFileSync('git', ['show', `${ref}:src/${f}`], { cwd: path.join(__dirname, '..'), encoding: 'utf8', maxBuffer: 1 << 24 });
const current = () => build([readNow('engine.js'), readNow('search.js')]);
const baseline = ref => build([readRef(ref, 'engine.js'), readRef(ref, 'search.js')]);

// A spread of middlegame and endgame positions, plus the opening.
const POSITIONS = [
  ['opening', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
  ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'],
  ['midgame', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 1'],
  ['tactical', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8'],
  ['endgame', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'],
  ['pawns', '8/5k2/8/1P6/8/8/5K2/8 w - - 0 1'],
];

function nodesMode() {
  const E = current();
  console.log('depth  position     nodes      ms    nodes/ms');
  for (const depth of [3, 4, 5]) {
    let totN = 0, totMs = 0;
    for (const [name, fen] of POSITIONS) {
      // A warm table from an earlier position or depth would make the next
      // measurement a lie, so every run starts from an empty one.
      if (E.ttClear) E.ttClear();
      const s = new E.Searcher({ timeLimit: 1e9, quiescence: true });
      s.deadline = Infinity; s.stop = false; s.nodes = 0;
      const t = Date.now();
      s.rootScores(new E.Position(fen), depth, 0);
      const ms = Date.now() - t;
      totN += s.nodes; totMs += ms;
      console.log(`  ${depth}    ${name.padEnd(10)} ${String(s.nodes).padStart(9)} ${String(ms).padStart(7)}  ${(s.nodes / Math.max(1, ms)).toFixed(0).padStart(8)}`);
    }
    console.log(`  ${depth}    ${'TOTAL'.padEnd(10)} ${String(totN).padStart(9)} ${String(totMs).padStart(7)}\n`);
  }
}

// Deterministic benchmarking needs the randomness out of the way.
const EXACT = { noise: 0, random: 0, time: 1e9, q: true };
// 'timed' is the measure that matters: a faster search spends the same
// milliseconds reaching a greater depth, which fixed-depth games cannot show.

// A spread of openings, grown from the start position with a fixed seed so the
// set is the same on every run. Both engines face each one from both sides.
function openings(E, count, plies) {
  let s = 20250101 >>> 0;
  const rnd = n => ((s = (s * 1664525 + 1013904223) >>> 0) % n);
  const out = [];
  while (out.length < count) {
    const p = new E.Position(E.START_FEN);
    let ok = true;
    for (let i = 0; i < plies; i++) {
      const ms = p.legalMoves();
      if (!ms.length) { ok = false; break; }
      p.make(ms[rnd(ms.length)]);
    }
    if (ok && !p.status(null)) out.push(p.fen());
  }
  return out;
}

// Plays one game from `fen`, engine A to move first. 1 = A won, 0 = draw, -1 = lost.
function playGame(A, B, fen, level) {
  const pos = new A.Position(fen);
  const first = pos.turn;
  const keys = [pos.key()];
  for (let ply = 0; ply < 300; ply++) {
    const st = pos.status(keys);
    if (st === 'checkmate') return pos.turn === first ? -1 : 1;
    if (st) return 0;
    const side = pos.turn === first ? A : B;
    const own = new side.Position(pos.fen());
    const saved = side.LEVELS[3];
    side.LEVELS[3] = Object.assign({}, saved, EXACT, level);
    let mv;
    try { mv = side.chooseMove(own, 3, () => 0.5, null); } finally { side.LEVELS[3] = saved; }
    if (!mv) return 0;
    const here = pos.moveFromUci(side.uci(mv));
    if (!here) throw new Error('engine returned a move the referee rejected: ' + side.uci(mv));
    pos.make(here);
    keys.push(pos.key());
  }
  return 0;
}

// Each opening is played twice with the engines swapped, so a colour or
// first-move advantage cancels exactly. Identical engines must score 50.0%.
function matchMode(pairs, level, ref, label) {
  const A = current(), B = baseline(ref);
  const book = openings(A, pairs, 4);
  let w = 0, d = 0, l = 0;
  for (let i = 0; i < book.length; i++) {
    for (const swap of [false, true]) {
      const r = swap ? -playGame(B, A, book[i], level) : playGame(A, B, book[i], level);
      if (r > 0) w++; else if (r < 0) l++; else d++;
    }
    process.stdout.write(`\r  ${i + 1}/${book.length} openings: +${w} =${d} -${l}   `);
  }
  const games = w + d + l, score = (w + d / 2) / games;
  console.log(`\ncurrent vs ${ref}: +${w} =${d} -${l} of ${games} at ${label}`);
  const elo = score > 0 && score < 1 ? `  (~${Math.round(-400 * Math.log10(1 / score - 1))} Elo)` : '';
  console.log(`score ${(score * 100).toFixed(1)}%${elo}`);
}

const mode = process.argv[2] || 'nodes';
if (mode === 'nodes') nodesMode();
else if (mode === 'match') { const d = +(process.argv[4] || 4); matchMode(+(process.argv[3] || 12), { depth: d }, process.argv[5] || 'engine-baseline', 'fixed depth ' + d); }
else if (mode === 'timed') { const t = +(process.argv[4] || 300); matchMode(+(process.argv[3] || 12), { depth: 64, time: t }, process.argv[5] || 'engine-baseline', t + 'ms a move'); }
else { console.error('usage: bench.js nodes | bench.js match [openings] [depth] [ref] | bench.js timed [openings] [ms] [ref]'); process.exit(1); }
