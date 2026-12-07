// The search runs in a Worker so the page does not freeze. This checks the
// other half of that: what happens on a browser that will not give us one.
//
// Node has no Worker, no Blob and no URL.createObjectURL, so simply loading
// think.js here puts it in exactly the state we care about -- every lane
// broken, every call falling back to the page's own thread. The answers must
// still be right, because a browser that refuses workers is a browser a child
// is sitting in front of.
const assert = require('assert');
const E = require('./load')(['engine.js', 'search.js', 'coach.js', 'think.js']);
const { Position, START_FEN, Think, thinkMove, thinkHint, thinkHunt, threatsTo, matesInOne, WHITE, BLACK } = E;

(async () => {
  assert.ok(Think, 'think.js did not load');

  // Nothing here should throw just because Worker is missing.
  Think.start();
  const main = Think.lanes.get('main');
  assert.ok(main && !main.worker, 'expected no worker in Node');
  console.log('PASS no worker, and asking for one did not throw');

  // --- a move -------------------------------------------------------------
  const pos = new Position('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 1');
  const mv = await thinkMove(pos, 1, null);
  assert.ok(mv, 'no move came back');
  const legal = pos.legalMoves();
  assert.ok(legal.some(m => m.from === mv.from && m.to === mv.to && m.promo === mv.promo),
    'the move it gave is not legal in the position it was given');
  console.log('PASS move falls back and is legal: ' + pos.san(mv));

  // The move must belong to the caller's position, not a copy: the caller
  // plays it straight onto the board it passed in.
  const before = pos.key();
  pos.make(mv); pos.unmake(mv);
  assert.strictEqual(pos.key(), before, 'making and unmaking the move changed the position');
  console.log('PASS the move can be played on the position that was passed in');

  // --- no legal move at all -------------------------------------------------
  const mated = new Position('7k/5KQ1/8/8/8/8/8/8 b - - 0 1');
  assert.strictEqual(mated.legalMoves().length, 0, 'test position should be checkmate');
  assert.strictEqual(await thinkMove(mated, 1, null), null, 'expected null in a finished position');
  console.log('PASS null when there is nothing to play');

  // --- a hint --------------------------------------------------------------
  const hp = new Position('6k1/5ppp/8/8/8/8/8/R6K w - - 0 1');
  const hint = await thinkHint(hp, WHITE, null);
  assert.ok(hint && hint.text, 'no hint came back');
  assert.strictEqual(hint.kind, 'mate', 'should have found the back-rank mate, got ' + hint.kind);
  console.log('PASS hint falls back and still finds mate in one: ' + hint.san);

  // --- a Danger hunt position ----------------------------------------------
  for (const kind of ['win', 'save']) {
    const fen = await thinkHunt(kind);
    assert.ok(fen, 'no ' + kind + ' position came back');
    const p = new Position(fen);
    const answer = threatsTo(p, kind === 'win' ? BLACK : WHITE, 200);
    const other = threatsTo(p, kind === 'win' ? WHITE : BLACK, 200);
    assert.ok(answer.length, kind + ': nothing to find in it');
    assert.ok(!other.length, kind + ': the other side has something to find too');
    assert.ok(!matesInOne(p).length, kind + ': there is a mate in one, which the drill does not want');
    assert.strictEqual(p.turn, WHITE, kind + ': should be White to move');
    console.log('PASS hunt falls back and gives a usable ' + kind + ' position');
  }

  // --- dropping a lane that was never there --------------------------------
  Think.drop('bg');
  Think.drop('nonsense');
  console.log('PASS dropping a lane that does not exist is harmless');

  console.log('ALL THINK FALLBACKS OK');
})().catch(e => { console.error('FAIL ' + (e && e.message || e)); process.exit(1); });
