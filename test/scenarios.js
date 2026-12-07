// Checks every practice scenario against the engine. A position where the
// promised checkmate is not mate, or where the "find the one good capture"
// has two good captures, or where every legal move passes, is worse than no
// scenario at all: it teaches the wrong thing and the child has no way to
// know. So each one is replayed here and has to earn its place.
const E = require('./load')(['engine.js', 'search.js', 'coach.js', 'lessons.js', 'scenarios.js', 'board.js', 'play.js']);
const { Position, SCENARIO_SETS, ALL_SCENARIOS, gradeMove, mateForce } = E;

let fails = 0;
function ok(cond, what) {
  if (!cond) { console.log('    FAIL ' + what); fails++; }
  return cond;
}

const seen = new Set();
for (const set of SCENARIO_SETS) {
  console.log(`\n${set.title} (${set.id})`);
  ok(!seen.has(set.id), `set id ${set.id} is unique`);
  seen.add(set.id);
  for (const item of set.items) {
    ok(!seen.has(item.id), `id ${item.id} is unique`);
    seen.add(item.id);

    let pos = null;
    try { pos = new Position(item.fen); } catch (e) { ok(false, `${item.id}: FEN does not parse (${e.message})`); continue; }
    ok(pos.fen().split(' ')[0] === item.fen.split(' ')[0], `${item.id}: FEN survives a round trip`);
    ok(!pos.status([pos.key()]), `${item.id}: the game is not already over`);
    ok(/<p>/.test(item.text), `${item.id}: has a brief`);
    ok(!!item.title, `${item.id}: has a title`);

    const t = item.task;
    const me = pos.turn;
    const legal = pos.legalMoves();
    ok(legal.length > 0, `${item.id}: somebody can move`);

    if (t.type === 'move') {
      const good = legal.filter(m => !gradeMove(pos, m, me, t.rules, t.params || {}));
      const sans = good.map(m => pos.san(m, legal));
      ok(good.length >= 1, `${item.id}: has at least one solution`);
      ok(good.length < legal.length, `${item.id}: not every legal move passes`);
      ok(!!t.ok, `${item.id}: has something to say when it is solved`);
      // A one-move challenge wants a small answer set. Several right answers is
      // fine where the brief asks for a kind of move ("stop the mate"); a dozen
      // means the rules are not really testing anything.
      const loose = ['stopsMate', 'noHanging', 'solid', 'safePiece'].some(r => t.rules.includes(r));
      ok(loose || good.length <= 3, `${item.id}: ${good.length} solutions is few enough to be a puzzle`);
      console.log(`  ${item.id.padEnd(16)} ${good.length}/${legal.length} moves pass` +
        (good.length <= 6 ? `  [${sans.join(' ')}]` : ''));
      if (t.rules.includes('san')) {
        const want = (t.params || {}).san || [];
        ok(want.length > 0, `${item.id}: san rule needs a move to look for`);
        for (const w of want) {
          const bare = w.replace(/[+#]/g, '');
          ok(legal.some(m => pos.san(m, legal).replace(/[+#]/g, '') === bare), `${item.id}: ${w} is a legal move here`);
        }
      }
      if (t.rules.includes('mate')) {
        for (const m of good) {
          const after = pos.clone(); after.make(m);
          ok(after.inCheck() && after.legalMoves().length === 0, `${item.id}: ${pos.san(m, legal)} really is checkmate`);
        }
      }
    } else if (t.type === 'play') {
      ok(['mate', 'promote'].includes(t.goal), `${item.id}: goal "${t.goal}" is one the session knows`);
      ok(!!t.ok, `${item.id}: has something to say when it is solved`);
      ok(typeof t.level === 'number', `${item.id}: names a computer level`);
      if (t.goal === 'mate') {
        const force = mateForce(pos, me);
        ok(!!force, `${item.id}: the player has something to mate with`);
        // Nothing to take: these endings are about technique, and a scenario
        // where the opponent can win material is a different exercise.
        let theirs = 0;
        for (let s = 0; s < 64; s++) { const x = pos.board[s]; if (x && (x & 8) !== me && (x & 7) !== 6) theirs++; }
        ok(theirs === 0, `${item.id}: the defender is a bare king`);
        console.log(`  ${item.id.padEnd(16)} play to mate with the ${force}`);
      } else {
        console.log(`  ${item.id.padEnd(16)} play to ${t.goal}`);
      }
    } else {
      ok(false, `${item.id}: task type "${t.type}" is not one a scenario should use`);
    }
  }
}

// A 'mate' challenge used to assume you were mating with a queen, and declared
// the game lost the moment you had none -- which made every king-and-rook
// scenario unplayable from move one. Check both the detection and the wording.
console.log('\nlosing the piece you were mating with');
{
  const { PlaySession, WHITE, BLACK } = E;
  const session = fen => new PlaySession({
    board: {}, fen, me: new Position(fen).turn, goal: 'mate', level: 0, coach: 'off', onChange() {}, onEnd() {},
  });
  const after = (startFen, nowFen) => {
    const s = session(startFen);
    s.pos = new Position(nowFen);
    s.checkGoal({}, WHITE, s.pos.status([s.pos.key()]));
    return s;
  };
  ok(session('8/8/8/4k3/8/8/8/R3K3 w - - 0 1').force === 'rook', 'king and rook: mating with the rook');
  ok(session('4k3/8/8/8/8/8/8/R6R w - - 0 1').force === 'rooks', 'two rooks: mating with the rooks');
  ok(session('8/8/8/8/4k3/8/8/3QK3 w - - 0 1').force === 'queen', 'king and queen: mating with the queen');

  const noRook = after('8/8/8/4k3/8/8/8/R3K3 w - - 0 1', '8/8/8/8/3k4/8/8/4K3 w - - 0 1');
  ok(noRook.over && !noRook.over.win, 'losing the rook ends the challenge');
  ok(/rook is gone/.test(noRook.over.text), `and says which piece went (got "${noRook.over.text}")`);

  const noQueen = after('8/8/8/8/4k3/8/8/3QK3 w - - 0 1', '8/8/8/8/8/8/3k4/4K3 w - - 0 1');
  ok(/queen was captured/.test(noQueen.over.text), 'the queen wording is unchanged');

  const stillGoing = after('8/8/8/4k3/8/8/8/R3K3 w - - 0 1', '8/8/8/4k3/8/8/8/R3K3 w - - 0 1');
  ok(!stillGoing.over, 'a rook still on the board is not a loss');
}

console.log(`\n${ALL_SCENARIOS.length} scenarios in ${SCENARIO_SETS.length} sets`);
console.log(fails ? `${fails} failed` : 'all good');
process.exit(fails ? 1 : 0);
