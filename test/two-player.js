// Two players on one device. The whole mode rests on one idea: "me" follows
// the turn instead of naming a fixed colour. These checks pin down what that
// is supposed to buy -- either player may move, either player may take back,
// the coach speaks to whoever is on move, and the winner is named -- and that
// the one-human game against the computer still behaves as it did.
const E = require('./load')(['engine.js', 'search.js', 'coach.js', 'board.js', 'play.js']);
const { Position, PlaySession, START_FEN, WHITE, BLACK } = E;

let fails = 0;
function ok(cond, what) {
  if (cond) console.log('  ok   ' + what);
  else { console.log('  FAIL ' + what); fails++; }
}
function eq(got, want, what) { ok(got === want, `${what} (got ${JSON.stringify(got)})`); }

// A PlaySession wants a board to hang move input on, but nothing it does in
// these tests touches the DOM.
function session(opts) {
  const board = {};
  return new PlaySession(Object.assign({ board, coach: 'off', onChange() {}, onEnd() {} }, opts));
}
function playUci(ses, ...ucis) {
  for (const u of ucis) {
    const m = ses.pos.moveFromUci(u);
    if (!m) throw new Error('no such move: ' + u);
    ses.play(m, false);
  }
}

console.log('whose turn it is, is whose move it is');
{
  const ses = session({ two: true, fen: START_FEN });
  eq(ses.me, WHITE, 'White is "me" at the start');
  eq(ses.input.side(), WHITE, 'move input offers White the pieces');
  ok(ses.input.o.canMove(), 'White may move');
  playUci(ses, 'e2e4');
  eq(ses.me, BLACK, 'after White moves, Black is "me"');
  eq(ses.input.side(), BLACK, 'move input hands over to Black');
  ok(ses.input.o.canMove(), 'Black may move without waiting for anyone');
  ok(!ses.thinking, 'nothing is thinking: there is no computer in this game');
  playUci(ses, 'e7e5');
  eq(ses.me, WHITE, 'and back to White');
}

console.log('the player on move may take their own move back');
{
  const ses = session({ two: true, fen: START_FEN });
  ok(!ses.canTakeBack(), 'nothing to take back before a move is made');
  playUci(ses, 'e2e4');
  ok(ses.canTakeBack(), 'White can take back the move just played');
  ses.takeBack();
  eq(ses.history.length, 0, 'one ply came off, not two');
  eq(ses.me, WHITE, 'and it is White to move again');
  playUci(ses, 'e2e4', 'e7e5');
  ses.takeBack();
  eq(ses.history.length, 1, 'Black takes back only Black\'s move');
  eq(ses.me, BLACK, 'leaving Black to try something else');
}

console.log('the coach talks to whoever is on move');
{
  const ses = session({ two: true, fen: START_FEN, coach: 'tips' });
  playUci(ses, 'e2e4');
  ok(Array.isArray(ses.notes), 'Black gets a report after White moves');
  playUci(ses, 'e7e5');
  ok(Array.isArray(ses.notes), 'and White gets one after Black moves');
}

console.log('checkmate names the winner');
{
  const ses = session({ two: true, fen: START_FEN, names: ['Maya', 'Sam'] });
  playUci(ses, 'f2f3', 'e7e5', 'g2g4', 'd8h4');
  ok(!!ses.over, 'the game is over');
  eq(ses.over.st, 'checkmate', 'by checkmate');
  eq(ses.over.winner, BLACK, 'Black delivered it');
  eq(ses.over.text, 'Checkmate! Sam wins.', 'and the winner is named');
  ok(ses.over.win, 'somebody won, so it counts as a win');
}
{
  const ses = session({ two: true, fen: START_FEN });
  playUci(ses, 'f2f3', 'e7e5', 'g2g4', 'd8h4');
  eq(ses.over.text, 'Checkmate! Black wins.', 'with no names typed in, the colour is the name');
  eq(ses.nameOf(WHITE), 'White', 'nameOf falls back to the colour');
}
{
  const ses = session({ two: true, fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' });
  ok(!!ses.over || ses.pos.status(ses.keys) === 'stalemate', 'a stalemate position is recognised');
}

console.log('a draw is still a draw');
{
  const ses = session({ two: true, fen: '7k/8/8/8/8/8/8/6KB w - - 0 1' });
  playUci(ses, 'g1g2');
  eq(ses.over && ses.over.st, 'insufficient', 'king and bishop against king is a draw');
  eq(ses.over.winner, undefined, 'and nobody is named the winner');
  ok(ses.over.draw, 'it is flagged as a draw');
}

console.log('the game against the computer is unchanged');
// Set up with the computer already on move rather than playing a move to get
// there: computerTurn() reaches for requestAnimationFrame, which a bare Node
// context does not have. What it then does is covered by smoke.js and goals.js.
const BLACK_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';
{
  const ses = session({ fen: BLACK_TO_MOVE, me: WHITE, level: 0 });
  eq(ses.two, false, 'two-player mode is off unless asked for');
  eq(ses.me, WHITE, '"me" stays the colour the player chose');
  eq(ses.pos.turn, BLACK, 'even with the other side to move');
  ok(!ses.input.o.canMove(), 'so the player cannot move on the computer\'s turn');
  ok(!ses.canTakeBack(), 'and with no moves of their own yet, nothing to take back');
}
{
  const ses = session({ fen: START_FEN, me: BLACK, level: 0 });
  eq(ses.me, BLACK, 'playing Black works the same way');
  ok(!ses.input.o.canMove(), 'White to move is not this player\'s turn');
}

console.log(fails ? `\n${fails} failed` : '\nall good');
process.exit(fails ? 1 : 0);
