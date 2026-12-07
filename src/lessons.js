// ---------------------------------------------------------------------------
// Lantern Chess: lessons and the checks that grade them
// ---------------------------------------------------------------------------
'use strict';

const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

// Each rule returns null when the move passes, or {msg, arrows}.
const MOVE_RULES = {
  any: () => null,
  mate(c) {
    if (c.after.inCheck() && c.after.legalMoves().length === 0) return null;
    if (c.after.legalMoves().length === 0) return { msg: "That's stalemate: the king isn't in check, but it has no legal move. Stalemate is a draw, so it throws the win away. Try again." };
    if (c.after.inCheck()) return { msg: "That's check, but the king can still escape or be saved. Find a check that leaves no way out." };
    return { msg: "That's not checkmate. Look for a move that attacks the king and leaves it no escape." };
  },
  san(c, p) { return p.san.some(s => s.replace(/[+#]/g, '') === c.san.replace(/[+#]/g, '')) ? null : { msg: `That's ${c.san}. Look for ${p.san[0]}.` }; },
  capture(c) { return c.move.captured ? null : { msg: "That's not a capture. Look for an enemy piece you can take." }; },
  castle(c) { return c.move.flags & FLAG_CASTLE ? null : { msg: 'Not quite. To castle, move your king two squares toward a rook.' }; },
  castleK(c) { return (c.move.flags & FLAG_CASTLE) && c.move.to > c.move.from ? null : { msg: 'To castle kingside, move your king two squares toward the rook on the right.' }; },
  castleQ(c) { return (c.move.flags & FLAG_CASTLE) && c.move.to < c.move.from ? null : { msg: 'To castle queenside, move your king two squares toward the rook on the left.' }; },
  ep(c) { return c.move.flags & FLAG_EP ? null : { msg: 'Not quite. Move your pawn diagonally onto the square the black pawn skipped over.' }; },
  promote(c) { return c.move.promo ? null : { msg: 'Move the pawn all the way to the last row.' }; },
  pawn(c) { return (c.move.piece & 7) === PAWN ? null : { msg: 'Move the pawn this time.' }; },
  kingMove(c) { return (c.move.piece & 7) === KING ? null : { msg: 'Move your king this time.' }; },
  block(c) {
    const ch = c.before.checkers(c.me);
    if ((c.move.piece & 7) === KING) return { msg: "That works, but it moves the king. This time, block the check with another piece." };
    if (ch.includes(c.move.to)) return { msg: 'That captures the attacker. This time, block the check instead.' };
    return null;
  },
  captureChecker(c) {
    const ch = c.before.checkers(c.me);
    return ch.includes(c.move.to) ? null : { msg: 'That gets out of check, but this time capture the piece that is giving check.' };
  },
  wins(c) {
    if (!c.move.captured) return { msg: "That's not a capture. Look for an enemy piece you can take and come out ahead." };
    const g = seeSwap(c.before.board, c.move.to, c.me, c.move.from);
    if (g >= 200) return null;
    const opp = c.me ^ 8;
    const back = lvaSquare(c.after.board, c.move.to, opp);
    if (g < 0 && back >= 0) return { msg: `${c.san} loses material: ${thePiece(c.after, back)} can capture back. Look for a piece that isn't protected.`, arrows: [[back, c.move.to, 'r']] };
    return { msg: `${c.san} doesn't win anything. Look for a piece that isn't protected.` };
  },
  safePiece(c) {
    const opp = c.me ^ 8;
    if (!c.after.board[c.move.to]) return null;
    if (seeSwap(c.after.board, c.move.to, opp) <= 0) return null;
    const a = lvaSquare(c.after.board, c.move.to, opp);
    return { msg: `On ${sqName(c.move.to)}, your ${pName(c.after.board[c.move.to])} can be captured by ${thePiece(c.after, a)}. Pick a safer square.`, arrows: [[a, c.move.to, 'r']] };
  },
  noHanging(c) {
    const tr = threatsTo(c.after, c.me, 100);
    if (!tr.length) return null;
    const t = tr[0];
    return { msg: `After ${c.san}, your ${pName(t.piece)} on ${sqName(t.sq)} can still be taken by ${thePiece(c.after, t.lva)}.`, arrows: [[t.lva, t.sq, 'r']] };
  },
  stopsMate(c) {
    const m = matesInOne(c.after);
    if (!m.length) return null;
    return { msg: `${colorName(c.me ^ 8)} can still checkmate with ${m[0].san}. Try again.`, arrows: [[m[0].move.from, m[0].move.to, 'r']] };
  },
  solid(c) {
    const w = checkMove(c.before, c.move, c.me);
    if (!w || w.kind === 'missed-mate') return null;
    return { msg: w.text, arrows: w.arrows };
  },
  fork(c) {
    if (isFork(c.after, c.move.to)) return null;
    const n = forkTargets(c.after, c.move.to).length;
    return { msg: n === 1 ? 'That attacks one target. A fork attacks two at once.' : "That doesn't attack two targets at once. Look for a square that hits both." };
  },
  pin(c) {
    return pinsAgainst(c.after, c.me ^ 8).some(p => p.pinner === c.move.to) ? null : { msg: "That doesn't pin anything. Line your piece up with an enemy piece that has its king (or something valuable) behind it." };
  },
  develop(c) {
    const t = c.move.piece & 7, back = c.me === WHITE ? 0 : 7;
    if ((t !== KNIGHT && t !== BISHOP) || (c.move.from >> 3) !== back) return { msg: 'Developing means bringing a knight or bishop off the back row for the first time.' };
    const f = c.move.to & 7;
    if (f === 0 || f === 7) return { msg: 'That piece goes to the edge, where it controls fewer squares. Aim it at the center instead.' };
    return null;
  },
  attacksQueen(c) {
    const q = (c.me ^ 8) | QUEEN;
    return attacksFrom(c.after.board, c.move.to).some(s => c.after.board[s] === q) ? null : { msg: "That develops a piece, but it doesn't attack the queen. Find a square that does both." };
  },
  rookOpenFile(c) {
    if ((c.move.piece & 7) !== ROOK) return { msg: 'Move one of your rooks.' };
    const f = c.move.to & 7;
    for (let r = 0; r < 8; r++) if ((c.after.board[r * 8 + f] & 7) === PAWN) return { msg: `The ${FILES[f]}-file has pawns on it. Find the file with no pawns at all.` };
    return null;
  },
  notKing(c) { return (c.move.piece & 7) === KING ? { msg: 'That stops the mate, but a king walk this early is risky, and your king can no longer castle. Defend f7 with another piece or a pawn.' } : null; },
  pieceFrom(c, p) { return sqName(c.move.from) === p.from ? null : { msg: `Move the piece on ${p.from} this time.` }; },
};

function gradeMove(before, move, me, rules, params = {}) {
  const legal = before.legalMoves();
  const san = before.san(move, legal);
  const after = before.clone(); after.make(move);
  const ctx = { before, after, move, me, san };
  for (const r of rules) {
    const res = MOVE_RULES[r](ctx, params);
    if (res) return res;
  }
  return null;
}

// Legal moves for `color` even when it's not that side's turn
function forcedTurn(pos, color) {
  const p = pos.clone();
  if (p.turn !== color) { p.turn = color; p.ep = -1; }
  return p;
}

function answerSquares(pos, spec) {
  if (spec.attacks) return attacksFrom(pos.board, sqFrom(spec.attacks)).sort((a, b) => a - b);
  if (spec.moves) {
    const s = sqFrom(spec.moves);
    const p = forcedTurn(pos, pos.board[s] & 8);
    return [...new Set(p.legalMoves().filter(m => m.from === s).map(m => m.to))].sort((a, b) => a - b);
  }
  if (spec.hanging) {
    const c = spec.hanging === 'w' ? WHITE : BLACK;
    return threatsTo(pos, c, 100).map(t => t.sq);
  }
  if (spec.pinned) {
    const c = spec.pinned === 'w' ? WHITE : BLACK;
    return pinsAgainst(pos, c).map(p => p.pinned);
  }
  if (spec.squares) return spec.squares.map(sqFrom);
  return [];
}

// Fewest moves to light all targets (breadth-first search over real moves)
function targetsPar(fen, targets) {
  const start = new Position(fen);
  const me = start.turn;
  const tset = targets.map(sqFrom);
  const full = (1 << tset.length) - 1;
  const seen = new Set();
  let frontier = [{ pos: start, mask: 0 }];
  for (let depth = 0; depth < 14; depth++) {
    const next = [];
    for (const { pos, mask } of frontier) {
      for (const m of forcedTurn(pos, me).legalMoves()) {
        const p = forcedTurn(pos, me); p.make(m); p.turn = me; p.ep = -1;
        let nm = mask; const i = tset.indexOf(m.to); if (i >= 0) nm |= 1 << i;
        if (nm === full) return depth + 1;
        const key = p.fen().split(' ')[0] + '|' + nm;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ pos: p, mask: nm });
      }
    }
    frontier = next;
    if (frontier.length > 60000) return null;
  }
  return null;
}

const UNITS = [
  {
    id: 'rules', title: 'How the pieces move', blurb: 'Every piece, plus check, checkmate, castling and the special rules.',
    lessons: [
      {
        id: 'board', title: 'The board and the pieces', steps: [
          { fen: START_FEN, text: '<p>Chess is played on a board of 64 squares. Each side starts with 16 pieces: 8 pawns, 2 rooks, 2 knights, 2 bishops, a queen and a king.</p><p>White moves first. Then the players take turns, one move each.</p>', task: { type: 'info' } },
          { fen: START_FEN, marks: { circles: ['h1', 'd1', 'd8'] }, text: '<p>Two setup tips. The square in each player\'s bottom-right corner is always light: "light on the right."</p><p>Queens start on their own color: the white queen on the light square d1, the black queen on the dark square d8. The kings stand next to them.</p>', task: { type: 'info' } },
          { fen: START_FEN, text: '<p>Tap the white king.</p>', task: { type: 'pick', answer: { squares: ['e1'] }, ok: 'That\'s the king: the tallest piece, with a cross on top.' } },
          { fen: START_FEN, text: '<p>Tap one of Black\'s knights.</p>', task: { type: 'pick', answer: { squares: ['b8', 'g8'] }, ok: 'Right. Knights look like a horse\'s head.' } },
          { fen: START_FEN, text: '<p>Tap one of White\'s bishops.</p>', task: { type: 'pick', answer: { squares: ['c1', 'f1'] }, ok: 'Yes. Bishops have a pointed hat with a notch in it.' } },
          { fen: START_FEN, text: '<p>The goal is <b>checkmate</b>: attack the enemy king so that it has no way to escape. The king is never actually captured; the game simply ends.</p><p>Next, you\'ll learn how each piece moves.</p>', task: { type: 'info' } },
        ]
      },
      {
        id: 'rook', title: 'The rook', steps: [
          { fen: '8/8/8/8/3R4/8/8/8 w - - 0 1', marks: { showMoves: 'd4' }, text: '<p>The rook moves in straight lines: up, down, left or right, as many squares as it likes. It can\'t jump over other pieces.</p>', task: { type: 'info' } },
          { fen: '8/8/8/8/8/8/8/R7 w - - 0 1', text: '<p>Move the rook onto every lantern. Try to use as few moves as you can.</p>', task: { type: 'targets', targets: ['a6', 'f6', 'f2', 'h2'] } },
          { fen: '8/8/1p2p3/8/8/8/4p3/1R6 w - - 0 1', text: '<p>Pieces capture by moving onto an enemy piece\'s square and taking it off the board. Capture all three black pawns.</p>', task: { type: 'targets', targets: ['b6', 'e6', 'e2'] } },
        ]
      },
      {
        id: 'bishop', title: 'The bishop', steps: [
          { fen: '8/8/8/8/3B4/8/8/8 w - - 0 1', marks: { showMoves: 'd4' }, text: '<p>The bishop moves diagonally, as many squares as it likes. Because it only moves on diagonals, a bishop always stays on squares of one color.</p>', task: { type: 'info' } },
          { fen: '8/8/8/8/8/8/8/2B5 w - - 0 1', text: '<p>Light every lantern with the bishop.</p>', task: { type: 'targets', targets: ['e3', 'g5', 'd8', 'a5'] } },
          { fen: '8/8/8/8/8/8/8/2B5 w - - 0 1', marks: { circles: ['e4'] }, text: '', task: { type: 'choice', q: 'Can this bishop on c1 ever reach the circled square, e4?', options: [
            { t: 'Yes, in two moves', why: 'Look at the colors. c1 is a dark square and e4 is a light one.' },
            { t: 'No, never', ok: true, why: 'Right. A bishop never changes color. c1 is dark and e4 is light, so this bishop can never get there. That\'s why each side has one light-square bishop and one dark-square bishop.' },
          ] } },
        ]
      },
      {
        id: 'queen', title: 'The queen', steps: [
          { fen: '8/8/8/8/3Q4/8/8/8 w - - 0 1', marks: { showMoves: 'd4' }, text: '<p>The queen is the most powerful piece. She moves like a rook and a bishop combined: any number of squares in a straight line or along a diagonal.</p>', task: { type: 'info' } },
          { fen: '8/8/8/8/8/8/8/3Q4 w - - 0 1', text: '<p>Light every lantern with the queen.</p>', task: { type: 'targets', targets: ['d5', 'h1', 'a8'] } },
          { fen: '8/1n6/8/5r2/8/8/8/3Q4 w - - 0 1', text: '<p>Capture the black knight and the black rook.</p>', task: { type: 'targets', targets: ['b7', 'f5'] } },
        ]
      },
      {
        id: 'knight', title: 'The knight', steps: [
          { fen: '8/8/8/2PPP3/2PNP3/2PPP3/8/8 w - - 0 1', marks: { showMoves: 'd4' }, text: '<p>The knight moves in an L: two squares in one direction, then one square to the side.</p><p>It\'s the only piece that can jump over others. Even boxed in like this, it can still reach 8 squares.</p>', task: { type: 'info' } },
          { fen: '8/8/8/8/8/8/8/1N6 w - - 0 1', text: '<p>Hop the knight onto every lantern.</p>', task: { type: 'targets', targets: ['c3', 'e4', 'f6', 'h7'] } },
          { fen: '8/8/8/8/8/8/8/N7 w - - 0 1', text: '<p>Corner to corner: take the knight from a1 to h8. It takes at least 6 moves. Can you do it in 6?</p>', task: { type: 'targets', targets: ['h8'] } },
        ]
      },
      {
        id: 'king', title: 'The king', steps: [
          { fen: '8/8/8/8/4K3/8/8/8 w - - 0 1', marks: { showMoves: 'e4' }, text: '<p>The king moves one square in any direction. He\'s slow, but he\'s the piece that matters most.</p>', task: { type: 'info' } },
          { fen: '8/8/8/8/8/8/8/4K3 w - - 0 1', text: '<p>Walk the king to every lantern.</p>', task: { type: 'targets', targets: ['f2', 'f4', 'd5'] } },
          { fen: '8/8/5n2/2b5/8/8/8/4K3 w - - 0 1', marks: { attackedBy: 'b' }, text: '<p>A king may never step onto a square an enemy piece attacks. That would be moving into check.</p><p>The red squares are attacked by Black\'s bishop and knight. Walk your king to h8 without stepping into check.</p>', task: { type: 'targets', targets: ['h8'] } },
        ]
      },
      {
        id: 'pawn', title: 'The pawn', steps: [
          { fen: '8/8/8/8/8/8/4P3/8 w - - 0 1', marks: { showMoves: 'e2' }, text: '<p>Pawns move straight forward, one square at a time. On its very first move, a pawn may move one or two squares. Pawns never move backward.</p>', task: { type: 'info' } },
          { fen: '8/8/8/8/8/8/4P3/8 w - - 0 1', text: '<p>Move the pawn to the lanterns.</p>', task: { type: 'targets', targets: ['e4', 'e6'] } },
          { fen: '8/8/8/2pnp3/3P4/8/8/8 w - - 0 1', marks: { showMoves: 'd4' }, text: '<p>Pawns capture differently than they move: one square diagonally forward. A pawn can\'t capture the piece straight in front of it. That piece just blocks it.</p>', task: { type: 'info' } },
          { fen: '8/8/8/2pp4/3P4/8/8/8 w - - 0 1', text: '<p>Your pawn on d4 is blocked by the pawn in front of it. Use it to capture instead.</p>', task: { type: 'move', rules: ['capture'], ok: 'Right: pawns capture one square diagonally forward.' } },
        ]
      },
      {
        id: 'promotion', title: 'Promotion', steps: [
          { fen: '8/4P3/8/8/8/8/8/8 w - - 0 1', text: '<p>When a pawn reaches the far side of the board, it <b>promotes</b>: you swap it for a queen, rook, bishop or knight. Almost always, you pick a queen.</p><p>Move the pawn to e8.</p>', task: { type: 'move', rules: ['promote'], ok: 'A brand new queen! That\'s why even a pawn is dangerous when nothing can stop it.' } },
          { fen: '3r4/4P3/8/8/8/8/8/8 w - - 0 1', text: '<p>A pawn can also promote by capturing onto the last row. Capture the rook and promote.</p>', task: { type: 'move', rules: ['promote', 'capture'], ok: 'You took a rook and got a queen in one move.' } },
        ]
      },
      {
        id: 'check', title: 'Check', steps: [
          { fen: '4r1k1/8/8/8/8/8/8/4K3 w - - 0 1', marks: { arrows: [['e8', 'e1', 'r']] }, text: '<p>When a piece attacks the king, the king is <b>in check</b>. You must get out of check right away. There are three ways:</p><ol><li>Move the king to a safe square.</li><li>Block the attack with one of your pieces.</li><li>Capture the attacking piece.</li></ol>', task: { type: 'info' } },
          { fen: '4r1k1/8/8/8/8/8/8/4K3 w - - 0 1', text: '<p>Your king is in check from the rook on e8. Move the king out of the line of fire.</p>', task: { type: 'move', rules: ['kingMove'], ok: 'Safe. Notice the king couldn\'t go to e2: the rook still attacks that square.' } },
          { fen: '4r1k1/8/8/8/8/8/3B4/4K3 w - - 0 1', text: '<p>Now block the check: put a piece between the rook and your king.</p>', task: { type: 'move', rules: ['block'], ok: 'Blocked. The bishop shields your king.' } },
          { fen: '6k1/8/8/8/8/2B5/8/4r1K1 w - - 0 1', text: '<p>This time, capture the piece that\'s giving check.</p>', task: { type: 'move', rules: ['captureChecker'], ok: 'The attacker is gone, so the check is over.' } },
        ]
      },
      {
        id: 'mate', title: 'Checkmate', steps: [
          { fen: 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1', marks: { arrows: [['a8', 'g8', 'r']] }, text: '<p><b>Checkmate</b> means the king is in check and there\'s no way out: it can\'t move to a safe square, the check can\'t be blocked, and the attacker can\'t be captured.</p><p>Here Black\'s own pawns trap the king. Checkmate ends the game.</p>', task: { type: 'info' } },
          { fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', text: '<p>Checkmate in one move. Find it!</p>', task: { type: 'move', rules: ['mate'], ok: 'That\'s the back-rank mate, one of the most common checkmates in chess.' } },
          { fen: 'k7/8/1K6/8/8/8/8/7Q w - - 0 1', text: '<p>Your king and queen work as a team here. Checkmate in one.</p>', task: { type: 'move', rules: ['mate'], ok: 'Checkmate. Your king guards the escape squares and the queen does the attacking.' } },
          { fen: '4k3/8/4K3/8/8/8/8/7R w - - 0 1', text: '<p>King and rook this time. Checkmate in one.</p>', task: { type: 'move', rules: ['mate'], ok: 'Checkmate. The rook covers the whole back row and your king blocks the way out.' } },
        ]
      },
      {
        id: 'castling', title: 'Castling', steps: [
          { fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', marks: { arrows: [['e1', 'g1', 'g'], ['h1', 'f1', 'g']] }, text: '<p><b>Castling</b> is a special move that tucks your king into safety and brings a rook into the game. The king moves two squares toward a rook, and that rook hops over to the king\'s other side.</p>', task: { type: 'info' } },
          { fen: '4k3/8/8/8/8/8/PPPPPPPP/RNBQK2R w KQ - 0 1', text: '<p>Castle kingside: move your king two squares to the right, onto g1. The rook comes along by itself.</p>', task: { type: 'move', rules: ['castleK'], ok: 'Castled. Your king is behind a wall of pawns and the rook is ready for action.' } },
          { fen: '4k3/8/8/8/8/8/8/R3K3 w Q - 0 1', text: '<p>Now castle queenside: the king moves two squares to the left, onto c1, and the rook lands on d1.</p>', task: { type: 'move', rules: ['castleQ'], ok: 'That\'s queenside castling, written O-O-O.' } },
          { fen: '4k3/8/8/8/8/8/8/4K2R w K - 0 1', text: '<p>You may castle only when all of these are true:</p><ul><li>Your king and that rook haven\'t moved yet in the game.</li><li>No pieces stand between them.</li><li>Your king is not in check.</li><li>The king doesn\'t pass through or land on a square that\'s attacked.</li></ul>', task: { type: 'info' } },
          { fen: '4k3/8/8/8/2b5/8/8/4K2R w K - 0 1', text: '', task: { type: 'choice', q: 'White wants to castle kingside here, but it isn\'t allowed. Why?', options: [
            { t: 'The king would cross f1, which the bishop on c4 attacks', ok: true, why: 'Right. A king can\'t castle through check. Black\'s bishop covers f1, so castling has to wait.', arrows: [['c4', 'f1', 'r']] },
            { t: 'The rook has already moved', why: 'Nothing shows the rook moving. Look at the squares the king would cross.' },
            { t: 'Black\'s king is too close', why: 'Black\'s king has nothing to do with it. Look at what the bishop on c4 attacks.' },
          ] } },
        ]
      },
      {
        id: 'enpassant', title: 'En passant', steps: [
          { fen: '4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1', marks: { arrows: [['d7', 'd5', 'g']] }, text: '<p><b>En passant</b> (French for "in passing") is a special pawn capture. When an enemy pawn jumps two squares and lands right beside your pawn, you may capture it as if it had moved only one square.</p>', task: { type: 'info' } },
          { fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', marks: { arrows: [['d7', 'd5', 'g']] }, text: '<p>Black\'s pawn just jumped from d7 to d5, landing beside your pawn on e5. Capture it en passant: move your pawn diagonally to d6.</p>', task: { type: 'move', rules: ['ep'], ok: 'The black pawn is gone even though you landed behind it. You may only do this right away, on the very next move.' } },
        ]
      },
      {
        id: 'draws', title: 'Stalemate and draws', steps: [
          { fen: 'k7/2Q5/1K6/8/8/8/8/8 b - - 0 1', marks: { circles: ['a8'] }, text: '<p>If the player to move is <b>not</b> in check but has no legal move, it\'s <b>stalemate</b>, and the game is a draw.</p><p>Here Black\'s king isn\'t attacked, but every square around it is. Black can\'t move, so it\'s a draw, even though White has a queen.</p>', task: { type: 'info' } },
          { fen: '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', text: '<p>You\'re about to win, but one careless queen move gives stalemate. Find the checkmate.</p>', task: { type: 'move', rules: ['mate'], ok: 'Checkmate, not stalemate. Always check that the losing king is actually in check.' } },
          { fen: '8/8/4k3/8/8/3K4/8/8 w - - 0 1', text: '<p>A game is also a draw when:</p><ul><li>Neither side has enough pieces left to checkmate, like king against king.</li><li>The same position happens three times.</li><li>50 moves go by for each player with no capture and no pawn move.</li><li>Both players agree to a draw.</li></ul>', task: { type: 'info' } },
        ]
      },
      {
        id: 'rules-check', title: 'Check: the rules', check: true, steps: [
          { fen: '6k1/5ppp/8/8/8/8/8/R6K w - - 0 1', text: '<p>No hints this time. Checkmate Black in one move.</p>', mustPass: true, task: { type: 'move', rules: ['mate'], ok: 'Checkmate. The rook covers the whole back rank, and Black’s own pawns block every escape.' } },
          { fen: 'rnbqk2r/pppp1ppp/5n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', text: '<p>Castle kingside.</p>', mustPass: true, task: { type: 'move', rules: ['castleK'], ok: 'Castled. The king is tucked away in the corner and the rook comes toward the middle.' } },
          { fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', text: '<p>Black has just pushed a pawn from d7 to d5, straight past your pawn. Take it.</p>', mustPass: true, task: { type: 'move', rules: ['ep'], ok: 'En passant: the one capture where your pawn does not land on the square it captured on. You only get it on the very next move.' } },
          { fen: '7k/4P3/8/8/8/8/8/4K3 w - - 0 1', text: '<p>Turn your pawn into a queen.</p>', mustPass: true, task: { type: 'move', rules: ['promote'], ok: 'A new queen. A pawn that reaches the far end becomes a queen, a rook, a bishop or a knight.' } },
        ]
      },
    ]
  },
  {
    id: 'read', title: 'Reading the board', blurb: 'Square names, what pieces are worth, and what each piece controls.',
    lessons: [
      {
        id: 'coords', title: 'Square names', steps: [
          { fen: EMPTY_FEN, marks: { labels: true }, text: '<p>Every square has a name. Columns are called <b>files</b> and are lettered a to h from White\'s left. Rows are called <b>ranks</b> and are numbered 1 to 8 from White\'s side.</p><p>A square\'s name is its file and then its rank, like e4.</p>', task: { type: 'info' } },
          { fen: EMPTY_FEN, marks: { labels: true }, text: '<p>Tap the square I name. The labels are there to help.</p>', task: { type: 'find', count: 6 } },
          { fen: EMPTY_FEN, text: '<p>Now without labels on the squares. Use the letters and numbers along the edges.</p>', task: { type: 'find', count: 8 } },
          { fen: EMPTY_FEN, orient: 'b', text: '<p>When you play Black, the board is turned around: rank 8 is nearest to you and the a-file is on your right. Find these squares.</p>', task: { type: 'find', count: 6 } },
          { fen: EMPTY_FEN, text: '', task: { type: 'name', count: 6 } },
        ]
      },
      {
        id: 'values', title: 'What pieces are worth', steps: [
          { fen: START_FEN, text: '<p>Pieces have rough point values:</p><table class="values"><tr><td>Pawn</td><td>1</td></tr><tr><td>Knight</td><td>3</td></tr><tr><td>Bishop</td><td>3</td></tr><tr><td>Rook</td><td>5</td></tr><tr><td>Queen</td><td>9</td></tr></table><p>The king has no number: losing it loses the game. Use the numbers to judge trades. They\'re a guide, not a law: a well-placed piece can be worth more.</p>', task: { type: 'info' } },
          { fen: '4k3/8/1p6/2r5/8/4B3/8/4K3 w - - 0 1', marks: { arrows: [['e3', 'c5', 'g'], ['b6', 'c5', 'r']] }, text: '', task: { type: 'choice', q: 'Your bishop can take the rook on c5, and then Black\'s pawn takes your bishop. Good trade for you?', options: [
            { t: 'Yes: you win 5 points and give up 3', ok: true, why: 'Right. You come out 2 points ahead. Trading a bishop for a rook is called "winning the exchange."' },
            { t: 'No: you lose your bishop', why: 'You do lose the bishop (3), but you win the rook (5). That\'s 2 points in your favor.' },
            { t: 'It\'s an even trade', why: 'A rook is worth 5 and a bishop 3, so it isn\'t even.' },
          ] } },
          { fen: '4k3/8/2n5/8/3p4/8/8/3QK3 w - - 0 1', marks: { arrows: [['d1', 'd4', 'g'], ['c6', 'd4', 'r']] }, text: '', task: { type: 'choice', q: 'Your queen can take the pawn on d4, but Black\'s knight protects it. What happens if you take?', options: [
            { t: 'You win a pawn', why: 'Look at the knight on c6. After Qxd4, Nxd4 takes your queen.' },
            { t: 'You lose your queen for a pawn: 8 points down', ok: true, why: 'Right. Never trade your queen (9) for a pawn (1). Always check what protects a piece before you take it.' },
            { t: 'It\'s an even trade', why: 'A queen is worth 9 and a pawn 1. Far from even.' },
          ] } },
          { fen: 'r3k3/ppp2ppp/2n5/8/8/2N2B2/PPP2PPP/4K2R w - - 0 1', text: '', task: { type: 'choice', q: 'Count the points. Who is ahead in material?', options: [
            { t: 'White, by 3 points', ok: true, why: 'White has a knight, bishop, rook and 6 pawns: 17 points. Black has a knight, rook and 6 pawns: 14. During games, the score next to the board counts this for you.' },
            { t: 'Black, by 2 points', why: 'Count again: White has an extra bishop.' },
            { t: 'It\'s even', why: 'Count again: White has a bishop that Black doesn\'t.' },
          ] } },
        ]
      },
      {
        id: 'control', title: 'What a piece attacks', steps: [
          { fen: '8/8/8/8/4N3/8/8/8 w - - 0 1', marks: { showMoves: 'e4' }, text: '<p>A piece <b>attacks</b> every square it could capture on. We also say it <b>controls</b> those squares: an enemy piece can\'t stand there safely.</p>', task: { type: 'info' } },
          { fen: '8/8/8/8/4N3/8/8/8 w - - 0 1', text: '<p>Tap every square the knight on e4 attacks, then press Check.</p>', task: { type: 'squares', answer: { attacks: 'e4' } } },
          { fen: '8/8/1p6/8/3B4/8/5P2/8 w - - 0 1', text: '<p>Tap every square this bishop can move to or capture on, then press Check. Your own pawn on f2 blocks it, and it can capture the black pawn on b6.</p>', task: { type: 'squares', answer: { moves: 'd4' } } },
          { fen: '8/8/8/8/3P4/8/8/8 w - - 0 1', text: '<p>Pawns attack differently than they move. Tap the squares the pawn on d4 attacks.</p>', task: { type: 'squares', answer: { attacks: 'd4' } } },
          { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4', marks: { control: true }, text: '<p>This is a map of who controls what. <span class="key you">Blue</span> squares are attacked only by White, <span class="key them">orange</span> only by Black, and <span class="key both">gray</span> by both.</p><p>You can turn this map on during your games.</p>', task: { type: 'info' } },
        ]
      },
      {
        id: 'defend', title: 'Attacked and protected', steps: [
          { fen: '4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1', marks: { arrows: [['f3', 'e5', 'g'], ['d6', 'e5', 'r']] }, text: '<p>A piece is <b>protected</b> (or defended) when one of its own pieces could capture back if it\'s taken.</p><p>Before you capture, count: how many of your pieces attack that square, and how many of theirs protect it?</p>', task: { type: 'info' } },
          { fen: '4k3/8/8/4p3/8/5N2/8/4K3 w - - 0 1', text: '', task: { type: 'choice', q: 'Can your knight safely take the pawn on e5?', options: [
            { t: 'Yes: nothing protects it', ok: true, why: 'Right. It\'s a free pawn.' },
            { t: 'No: it\'s protected', why: 'Look again: no black piece can capture on e5.' },
          ] } },
          { fen: '4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1', text: '', task: { type: 'choice', q: 'And now? Can your knight safely take e5?', options: [
            { t: 'Yes', why: 'The pawn on d6 protects e5. After Nxe5 dxe5 you\'ve traded a 3-point knight for a 1-point pawn.' },
            { t: 'No: the pawn on d6 would capture my knight', ok: true, why: 'Right. You\'d lose 3 points to win 1.' },
          ] } },
          { fen: '4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1', text: '<p>Say what you think will happen <i>before</i> you look. Then watch the board play it out.</p>', task: { type: 'predict', move: 'Nxe5', reply: 'dxe5', q: 'White plays Nxe5. What happens?', options: [
            { t: 'White wins a free pawn', why: 'Count the defenders first. Which black piece is watching e5?' },
            { t: 'Black plays dxe5, and White has lost a knight for a pawn', ok: true, why: 'Watch it happen. A knight is worth 3 and a pawn is worth 1, so that capture cost White 2 points. Counting the defenders before you capture is the whole trick.' },
            { t: 'Nothing much: the knight comes back next move', why: 'Once the pawn has captured the knight, it is off the board for good. There is no coming back.' },
          ] } },
          { fen: 'r2qk2r/ppp2ppp/2n5/4p3/2B1n3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 1', text: '<p>You can make three different captures here, but only one wins material. Find it.</p>', task: { type: 'move', rules: ['wins'], ok: 'dxe4 wins a whole knight, because nothing protects it. Nxe5 would lose your knight to Nxe5, and Bxf7+ gives up your bishop for a pawn.' } },
        ]
      },
      {
        id: 'notation', title: 'Reading chess moves', steps: [
          { fen: START_FEN, text: '<p>Moves are written short: the piece\'s letter, then the square it moves to.</p><p><b>K</b> king, <b>Q</b> queen, <b>R</b> rook, <b>B</b> bishop, <b>N</b> knight. Pawns get no letter, so <b>e4</b> means a pawn moved to e4.</p><p><b>x</b> means a capture (Bxf7), <b>+</b> means check, <b>#</b> means checkmate, and <b>O-O</b> means castling kingside.</p>', task: { type: 'info' } },
          { fen: START_FEN, text: '<p>Play the move <b>Nf3</b>.</p>', task: { type: 'move', rules: ['san'], params: { san: ['Nf3'] }, ok: 'Knight to f3. That\'s how moves appear in the move list during games.' } },
          { fen: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', text: '<p>Play <b>exd5</b>: the pawn on the e-file captures on d5.</p>', task: { type: 'move', rules: ['san'], params: { san: ['exd5'] }, ok: 'Right. For pawn captures, the letter in front is the file the pawn came from.' } },
          { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', text: '', task: { type: 'choice', q: 'What does Qxf7# mean?', options: [
            { t: 'The queen captures on f7, and it\'s checkmate', ok: true, why: 'Exactly: Q for queen, x for capture, f7 for the square, # for checkmate.' },
            { t: 'The queen moves to f7 and gives check', why: 'Close, but x means it captures something there, and # means checkmate, not just check.' },
            { t: 'Something captures the queen on f7', why: 'The letter in front is the piece that moves. Q means the queen is the one capturing.' },
          ] } },
        ]
      },
      {
        id: 'read-check', title: 'Check: reading the board', check: true, steps: [
          { fen: EMPTY_FEN, text: '<p>Find these squares, with no labels to help this time.</p>', mustPass: true, task: { type: 'find', count: 6 } },
          { fen: EMPTY_FEN, text: '', mustPass: true, task: { type: 'name', count: 5 } },
          { fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/1P2P3/3P1N2/P1P2PPP/RNBQKB1R w KQkq - 0 5', text: '<p>One black piece can be taken for free. Tap it.</p>', mustPass: true, task: { type: 'pick', answer: { hanging: 'b' }, ok: 'That is the one: you attack it, and nothing of Black’s is defending it.', wrong: 'That one is safe. Look for a black piece that one of yours attacks and nothing protects.' } },
          { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', text: '', mustPass: true, task: { type: 'choice', q: 'A bishop is worth 3 points. Which trade would leave you best off?', options: [
            { t: 'Give up the bishop to win a rook', ok: true, why: 'A rook is worth 5 and a bishop 3, so you come out 2 points ahead. Winning a rook for a bishop or a knight even has its own name: the exchange.' },
            { t: 'Give up the bishop to win a knight', why: 'A knight is worth about 3, the same as a bishop, so that trade is roughly even rather than better.' },
            { t: 'Give up the bishop to win two pawns', why: 'Two pawns are worth 2 and a bishop is worth 3, so you would come out a point down.' },
          ] } },
        ]
      },
    ]
  },
  {
    id: 'plan', title: 'Making a plan', blurb: 'Opening goals, a checklist for choosing moves, and simple plans.',
    lessons: [
      {
        id: 'opening', title: 'Three goals for the opening', steps: [
          { fen: START_FEN, marks: { circles: ['d4', 'e4', 'd5', 'e5'] }, text: '<p>In the first moves, aim for three things:</p><ol><li><b>Take the center.</b> Put pawns on, or aim pieces at, e4, d4, e5 and d5.</li><li><b>Develop.</b> Bring knights and bishops off the back row, toward the center.</li><li><b>Castle early</b> to keep your king safe.</li></ol><p>And two don\'ts: don\'t bring your queen out too early, and don\'t move the same piece twice without a good reason.</p>', task: { type: 'info' } },
          { fen: START_FEN, text: '', task: { type: 'choice', q: 'Which first move follows these goals best?', options: [
            { t: 'e4: a pawn takes the center and opens lines for the queen and bishop', ok: true, why: 'Right. One move, and your pawn controls d5 and f5 while your bishop and queen get room.' },
            { t: 'h4: a pawn on the edge moves up', why: 'It doesn\'t help the center or your development.' },
            { t: 'Na3: a knight comes out to the edge', why: 'It develops, but a knight on the edge reaches only 4 squares. "A knight on the rim is dim."' },
          ] } },
          { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', text: '<p>Develop a knight or a bishop toward the center.</p>', task: { type: 'move', rules: ['develop', 'safePiece'], ok: 'Good. That piece now helps fight for the center.' } },
          { fen: 'rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3', text: '<p>Black brought the queen out early. Develop a piece <b>and</b> attack the queen with the same move.</p>', task: { type: 'move', rules: ['develop', 'attacksQueen', 'safePiece'], ok: 'Nc3! The queen has to move again, and you gain time to bring out more pieces. That\'s why an early queen is risky.' } },
          { fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', text: '<p>Your knight and bishop are out. Now get your king to safety.</p>', task: { type: 'move', rules: ['castle'], ok: 'Castled. Your king is tucked away and your rook can join the game.' } },
        ]
      },
      {
        id: 'checklist', title: 'Think before you move', steps: [
          { fen: START_FEN, text: '<p>Strong players ask the same few questions every move:</p><ol><li>What did my opponent\'s last move do? What does it attack?</li><li>What checks, captures and threats do both sides have?</li><li>Is any of my pieces in danger?</li><li>If nothing is urgent, what\'s my plan? Improve my worst piece.</li><li>Blunder check: after my move, can they take something for free or check me?</li></ol><p>Let\'s practice each one.</p>', task: { type: 'info' } },
          { fen: 'rnbqkb1r/pppp1ppp/5n2/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3', marks: { arrows: [['f6', 'e4', 'r']] }, text: '<p><b>Question 1.</b> What did Black\'s last move, Nf6, do? It attacks your pawn on e4, and nothing protects it. Protect the pawn so you don\'t lose it for free.</p>', task: { type: 'move', rules: ['noHanging', 'solid'], ok: 'The pawn is protected. You answered the threat.' } },
          { fen: 'r1bqkbnr/pppp1ppp/8/4n3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4', text: '<p><b>Question 2.</b> Checks, captures and threats. Black\'s last move left a knight unprotected. Find it and win it.</p>', task: { type: 'move', rules: ['wins'], ok: 'A free knight. Always look at captures first.' } },
          { fen: 'r4rk1/ppp2ppp/2n1bn2/4p3/4P3/2N1BN2/PPP2PPP/R4RK1 w - - 0 12', text: '<p><b>Question 4.</b> Nothing is attacked and nothing is hanging, so make a plan. Your rooks have no work to do. Put one on the open d-file, where no pawns block it.</p>', task: { type: 'move', rules: ['rookOpenFile'], ok: 'A rook on an open file can travel deep into the enemy camp.' } },
          { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', text: '<p><b>Question 5.</b> The blunder check. Develop your bishop from f1 to a square where it can\'t be captured for free.</p>', task: { type: 'move', rules: ['pieceFrom', 'safePiece'], params: { from: 'f1' }, ok: 'Safe and active. Checking the square before you move saves a lot of games.' } },
        ]
      },
      {
        id: 'plans', title: 'Simple plans', steps: [
          { fen: '4r1k1/5ppp/8/8/8/8/5PPP/R2R2K1 w - - 0 1', text: '<p>A plan is just a goal for your next few moves. Good beginner plans:</p><ul><li>Improve your worst piece.</li><li>Put rooks on open files.</li><li>Attack something weak, like a piece with no protection.</li><li>When you\'re ahead, trade pieces.</li><li>In the endgame, bring your king forward and push passed pawns.</li></ul>', task: { type: 'info' } },
          { fen: '4r1k1/5ppp/8/8/8/8/5PPP/R2R2K1 w - - 0 1', text: '', task: { type: 'choice', q: 'You\'re a whole rook ahead. What\'s a good plan?', options: [
            { t: 'Trade pieces, so the extra rook matters more', ok: true, why: 'Right. For example, a move like Re1 offers a rook trade. If Black takes, you take back and have the only rook left. With fewer pieces on the board, Black has little to fight back with.' },
            { t: 'Avoid every trade', why: 'When you\'re ahead, trades help you. Each trade makes your extra material count for more.' },
            { t: 'March your king up the board right away', why: 'With rooks still on the board, your king is safer at home. Activate it later, in the endgame.' },
          ] } },
          { fen: '8/5k2/8/1P6/8/8/5K2/8 w - - 0 1', text: '<p>Your pawn on b5 is a <b>passed pawn</b>: no black pawn can block or capture it. Black\'s king is too far away to catch it. Race it to the end and promote. The computer will try to stop you.</p>', task: { type: 'play', goal: 'promote', level: 3, maxMoves: 6, ok: 'Promoted! A passed pawn is a huge weapon in the endgame.' } },
          { fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', text: '<p><b>Challenge:</b> checkmate a lone king with your king and queen.</p><p>Use the queen to push the black king to the edge (keep her a knight\'s move away from it), then bring your own king close to help. Watch out for stalemate! Press Hint if you get stuck.</p>', task: { type: 'play', goal: 'mate', level: 3, maxMoves: 50, ok: 'Checkmate! This is a pattern every player needs to know.' } },
        ]
      },
      {
        id: 'plan-check', title: 'Check: making a plan', check: true, steps: [
          { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', text: '<p>It is move two. Bring a piece out toward the middle, to a square where it cannot simply be taken.</p>', mustPass: true, task: { type: 'move', rules: ['develop', 'safePiece'], ok: 'A piece off the back rank and pointing at the centre. Knights and bishops first, before the queen.' } },
          { fen: 'rnbqk2r/pppp1ppp/5n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1', text: '<p>Both knights and a bishop are already out. What is next on the opening checklist?</p>', mustPass: true, task: { type: 'move', rules: ['castle'], ok: 'Castle. Get the king to safety early, while the board is still crowded.' } },
          { fen: '3r2k1/pp3ppp/8/8/8/8/PP3PPP/3R2K1 w - - 0 1', text: '', mustPass: true, task: { type: 'choice', q: 'Both rooks already sit on the only open file. Whose rook is better placed?', options: [
            { t: 'Neither: they just trade each other off', ok: true, why: 'Right. An open file only helps if your rook gets there first, or stays after the other one goes. Here they simply stare at each other.' },
            { t: 'White, because White moves first', why: 'Moving first does not win the file when the rooks face each other: whoever captures gets captured back.' },
            { t: 'Black, because that rook is nearer the middle', why: 'Count the squares. Both rooks are the same distance away, on the same file.' },
          ] } },
        ]
      },
    ]
  },
  {
    id: 'danger', title: 'Spotting danger', blurb: 'Hanging pieces, safe squares, threats to your king, forks and pins.',
    lessons: [
      {
        id: 'hanging', title: 'Hanging pieces', steps: [
          { fen: 'r1bqkb1r/ppp2ppp/2np1n2/4N3/4P3/3P4/PPP2PPP/RNBQKB1R w KQkq - 0 5', text: '<p>A <b>hanging</b> piece is one that\'s attacked and not protected enough, so it can be taken for free.</p><p>Most beginner games are decided by hanging pieces. Get in the habit of checking both sides\' pieces every move.</p>', task: { type: 'info' } },
          { fen: 'r1bqkb1r/ppp2ppp/2np1n2/4N3/4P3/3P4/PPP2PPP/RNBQKB1R w KQkq - 0 5', text: '<p>One of your pieces is hanging. Tap it.</p>', task: { type: 'pick', answer: { hanging: 'w' }, ok: 'The knight on e5. The pawn on d6 and the knight on c6 both attack it, and nothing protects it.', wrong: 'That piece is safe for now. Look for one that\'s attacked and has no protection.' } },
          { fen: 'r1bqkb1r/ppp2ppp/2np1n2/4N3/4P3/3P4/PPP2PPP/RNBQKB1R w KQkq - 0 5', text: '<p>Suppose White ignores it and pushes a pawn on the far side of the board instead.</p>', task: { type: 'predict', move: 'a3', reply: 'dxe5', q: 'White plays a3 and leaves the knight where it is. What does Black do?', options: [
            { t: 'Black takes the knight and wins a whole piece', ok: true, why: 'Three points gone, for nothing. This is how most beginner games are really decided: not by clever plans, but by pieces left where they can be taken.' },
            { t: 'Black has to deal with the pawn on a3', why: 'A pawn on a3 threatens nothing at all. Black is free to take the knight.' },
            { t: 'Black cannot take it, because the knight is protected', why: 'Look for a white piece that could capture back on e5. There is not one.' },
          ] } },
          { fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/1P2P3/3P1N2/P1P2PPP/RNBQKB1R w KQkq - 0 5', text: '<p>Now check Black\'s pieces. Which one can you win? Tap it.</p>', task: { type: 'pick', answer: { hanging: 'b' }, ok: 'The bishop on c5. Your pawn on b4 attacks it, and nothing protects it.', wrong: 'That one is safe. Look for a black piece one of your pieces attacks.' } },
          { fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/1P2P3/3P1N2/P1P2PPP/RNBQKB1R w KQkq - 0 5', text: '<p>Take it.</p>', task: { type: 'move', rules: ['wins'], ok: 'A free bishop.' } },
          { fen: 'rnbqkbnr/pppp1ppp/8/8/4p3/2N2N2/PPPPPPPP/R1BQKB1R w KQkq - 0 3', marks: { arrows: [['e4', 'f3', 'r']] }, text: '<p>Black\'s pawn just attacked your knight on f3. Save it: move it to a safe square, or find something even better.</p>', task: { type: 'move', rules: ['noHanging'], ok: 'Your knight is safe.' } },
        ]
      },
      {
        id: 'safe', title: 'Is that square safe?', steps: [
          { fen: 'r1bqkbnr/pppp1ppp/2n5/8/3QP3/8/PPP2PPP/RNB1KBNR w KQkq - 1 4', text: '<p>Before you let go of a piece, look at the square it\'s going to. Is it attacked? Is it protected? Did moving it leave something else unprotected?</p><p>In games, the coach can color your move dots: <span class="key bad">red</span> dots are squares where your piece could be lost.</p>', task: { type: 'info' } },
          { fen: 'r1bqkbnr/pppp1ppp/2n5/8/3QP3/8/PPP2PPP/RNB1KBNR w KQkq - 1 4', marks: { arrows: [['c6', 'd4', 'r']], safeDots: 'd4' }, text: '<p>Black\'s knight attacks your queen. Move her to a square where she\'s safe. Tap her: green dots are safe squares, red dots are squares to avoid.</p>', task: { type: 'move', rules: ['pieceFrom', 'safePiece', 'noHanging'], params: { from: 'd4' }, ok: 'Safe. Moving to an attacked square would have cost you the queen.' } },
          { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', text: '<p>Now without the colored dots. Develop your bishop from f1 to a safe square.</p>', task: { type: 'move', rules: ['pieceFrom', 'safePiece'], params: { from: 'f1' }, ok: 'Safe and active.' } },
        ]
      },
      {
        id: 'kingdanger', title: 'Danger to your king', steps: [
          { fen: '4r1k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1', marks: { arrows: [['e8', 'e1', 'r']] }, text: '<p>Every move, ask: can my opponent check me? Could they checkmate me?</p><p>A classic trap is the <b>back-rank mate</b>: a rook or queen lands on your back row, and your own pawns block your king\'s escape.</p>', task: { type: 'info' } },
          { fen: '4r1k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1', text: '<p>Black threatens Re1, checkmate. Stop it. One idea: give your king an escape square by moving a pawn in front of it.</p>', task: { type: 'move', rules: ['stopsMate', 'solid'], ok: 'Your king is safe from the back-rank mate.' } },
          { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', marks: { arrows: [['h5', 'f7', 'g'], ['c4', 'f7', 'g']] }, text: '<p>Now see it from the attacker\'s side. White\'s queen and bishop both aim at f7, which only Black\'s king protects. Find the checkmate.</p>', task: { type: 'move', rules: ['mate'], ok: 'Qxf7#. This is called the Scholar\'s Mate, and it catches a lot of beginners.' } },
          { fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', orient: 'b', marks: { arrows: [['h5', 'f7', 'r'], ['c4', 'f7', 'r']] }, text: '<p>Now you\'re Black, and White is threatening that same checkmate on f7. Stop it without losing anything.</p>', task: { type: 'move', rules: ['stopsMate', 'notKing', 'solid'], ok: 'Defended. When you play Black, keep an eye on f7 early in the game.' } },
        ]
      },
      {
        id: 'forks', title: 'Forks', steps: [
          { fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', text: '<p>A <b>fork</b> is one piece attacking two or more enemy pieces at once. Your opponent can usually save only one.</p><p>Knights are famous for forks, but any piece can fork, even a pawn.</p>', task: { type: 'info' } },
          { fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', text: '<p>Find the knight move that attacks Black\'s king and rook at the same time.</p>', task: { type: 'move', rules: ['fork'], ok: 'Nc7+! Black must save the king, and then you take the rook.' } },
          { fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', text: '<p>Before you play it again, say what the fork actually wins.</p>', task: { type: 'predict', move: 'Nc7+', reply: 'Ke7', q: 'White plays Nc7+, attacking the king and the rook at once. What can Black do?', options: [
            { t: 'Move the king, and leave the rook to be taken', ok: true, why: 'That is what makes a fork so strong. A check has to be answered first, so the other attacked piece gets no help at all, and White takes the rook next move.' },
            { t: 'Move the rook somewhere safe', why: 'Black would love to, but the king is in check, and getting out of check always comes first.' },
            { t: 'Capture the knight on c7', why: 'Look at what can reach c7. Neither the king on e8 nor the rook on a8 can get there.' },
          ] } },
          { fen: '4k3/8/8/2n1n3/8/3P4/8/4K3 w - - 0 1', text: '<p>A pawn can fork too. Attack both knights with one pawn move.</p>', task: { type: 'move', rules: ['fork'], ok: 'd4! Each knight is worth 3 of your pawn, and only one can escape.' } },
          { fen: '1k6/8/8/1b4n1/8/8/8/3QK3 w - - 0 1', text: '<p>Neither black piece is protected. Find a queen move that attacks both of them.</p>', task: { type: 'move', rules: ['fork'], ok: 'A queen fork. Black can save one piece, and you take the other.' } },
        ]
      },
      {
        id: 'pins', title: 'Pins', steps: [
          { fen: 'rnbqk1nr/pppp1ppp/8/4p3/1b2P3/2NP4/PPP2PPP/R1BQKBNR w KQkq - 1 3', marks: { arrows: [['b4', 'e1', 'r']] }, text: '<p>A <b>pin</b> is when a piece can\'t move, or shouldn\'t, because something more valuable stands behind it.</p><p>When the piece behind is the king, the pinned piece isn\'t allowed to move at all.</p>', task: { type: 'info' } },
          { fen: 'rnbqk1nr/pppp1ppp/8/4p3/1b2P3/2NP4/PPP2PPP/R1BQKBNR w KQkq - 1 3', text: '<p>Which of your pieces is pinned? Tap it.</p>', task: { type: 'pick', answer: { pinned: 'w' }, ok: 'The knight on c3. If it moved, the bishop on b4 would attack your king, so the knight is stuck.', wrong: 'That piece can move freely. Look along the bishop\'s diagonal toward your king.' } },
          { fen: 'r1bqkb1r/ppp2ppp/2np1n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 0 5', text: '<p>Now make a pin yourself. Move a bishop so it pins Black\'s knight to the king.</p>', task: { type: 'move', rules: ['pin', 'safePiece'], ok: 'Bb5 pins the knight on c6 to the king. It can\'t move at all while your bishop stays there.' } },
          { fen: 'r1bqkb1r/ppp2ppp/2np1n2/1B2p3/4P3/2N2N2/PPPP1PPP/R1BQK2R b KQkq - 1 5', text: '', task: { type: 'choice', q: 'Black to move. Can the knight on c6 move?', options: [
            { t: 'No: it\'s pinned to the king', ok: true, why: 'Right. Moving it would put Black\'s own king in check, and that\'s never allowed.' },
            { t: 'Yes, anywhere it likes', why: 'Look at your bishop on b5 and Black\'s king on e8. The knight is the only thing between them.' },
            { t: 'Only if it captures something', why: 'Even a capture would expose the king. A piece pinned to its king can\'t move at all.' },
          ] } },
        ]
      },
      {
        id: 'together', title: 'Put it all together', steps: [
          { fen: START_FEN, text: '<p>You know how the pieces move, how to read the board, how to make a plan and how to spot danger.</p><p>Now play a game against the computer with the coach on. It warns you before a mistake and points out dangers and chances as you play.</p>', task: { type: 'info', cta: 'play' } },
        ]
      },
      {
        id: 'danger-check', title: 'Check: spotting danger', check: true, steps: [
          { fen: 'r1bqkb1r/ppp2ppp/2np1n2/4N3/4P3/3P4/PPP2PPP/RNBQKB1R w KQkq - 0 5', text: '<p>One of your own pieces can be taken for free. Tap it.</p>', mustPass: true, task: { type: 'pick', answer: { hanging: 'w' }, ok: 'That is the one. Attacked, and nothing of yours is defending it.', wrong: 'That piece is safe. Look for one of yours that Black attacks and nothing protects.' } },
          { fen: 'r2qk2r/ppp2ppp/2n5/4p3/2B1n3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 1', text: '<p>Three captures are available here. Only one of them actually wins material. Find it.</p>', mustPass: true, task: { type: 'move', rules: ['wins'], ok: 'The only capture that wins anything. The other two hand back more than they take.' } },
          { fen: 'rnbqkbnr/pppp1ppp/8/8/4p3/2N2N2/PPPPPPPP/R1BQKB1R w KQkq - 0 3', text: '<p>Black’s pawn attacks your knight on f3. Deal with it, and do not leave anything else hanging.</p>', mustPass: true, task: { type: 'move', rules: ['noHanging'], ok: 'Nothing of yours is left to be taken. Checking that after every single move is the habit that wins beginner games.' } },
        ]
      },
    ]
  },
];
