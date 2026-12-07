// ---------------------------------------------------------------------------
// Lantern Chess: practice scenarios
//
// A scenario is a position with a job to do. Two kinds, and the lesson engine
// already runs both: a `move` task is one move to find, graded by the same
// rules the lessons use, so a near miss is told exactly why it misses; a `play`
// task is a position played out against the computer until the goal is met.
//
// The positions are deliberately sparse. A beginner reading a full middlegame
// spends their attention finding the pieces; with four pieces on the board the
// only thing left to think about is the idea being taught.
//
// Every one of these is checked by test/scenarios.js, which replays the whole
// set and asserts that a solution exists, that it is the kind of move the
// wording promises, and that no scenario is already over before it starts.
// ---------------------------------------------------------------------------

const SCENARIO_SETS = [
  {
    id: 'mates',
    title: 'Finish the job',
    blurb: 'A winning position is not a win until the king is mated. These are the finishes every player needs by heart.',
    icon: () => WHITE | QUEEN,
    items: [
      {
        id: 'back-rank',
        title: 'The back rank',
        fen: '6k1/5ppp/8/8/8/8/5PPP/1R4K1 w - - 0 1',
        text: '<p>Black\'s king is shut in by its own pawns. That is the most common checkmate in all of chess, and it is one move away.</p><p><b>Checkmate in one.</b></p>',
        task: { type: 'move', rules: ['mate'], ok: 'The back-rank mate. The pawns that were keeping the king safe are the reason it has nowhere to go.' },
      },
      {
        id: 'smothered',
        title: 'Smothered',
        fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1',
        text: '<p>The black king is boxed in on every side by its own pieces. A knight is the one piece that can reach through a wall like that.</p><p><b>Checkmate in one.</b></p>',
        task: { type: 'move', rules: ['mate'], ok: 'Smothered mate. Nothing can capture the knight and nothing can block a knight\'s check, so the game is over.' },
      },
      {
        id: 'queen-corner',
        title: 'The queen finishes',
        fen: '6k1/8/6K1/8/3Q4/8/8/8 w - - 0 1',
        text: '<p>Your king has already taken away every escape square around the black king. The queen only has to deliver the blow.</p><p><b>Checkmate in one.</b> Careful: a check the king can walk away from is not a checkmate.</p>',
        task: { type: 'move', rules: ['mate'], ok: 'That is the pattern: your king covers the escape squares, your queen gives the check.' },
      },
      {
        id: 'kq-vs-k',
        title: 'King and queen',
        fen: '8/8/8/8/4k3/8/8/3QK3 w - - 0 1',
        text: '<p>Queen against a bare king. Push the king to the edge of the board with the queen, keeping her a knight\'s move away from him so he is never stalemated, then walk your own king up to help.</p><p><b>Checkmate him.</b> Press Hint if you lose the thread.</p>',
        task: { type: 'play', goal: 'mate', level: 2, ok: 'Checkmate with king and queen. Every player has to be able to do this without thinking.' },
      },
      {
        id: 'kr-vs-k',
        title: 'King and rook',
        fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
        text: '<p>Harder than the queen, because a rook cannot cover squares on its own. Use the rook to cut the king off from part of the board, then bring your king up and shrink the box.</p><p><b>Checkmate him.</b> Your two kings will end up facing each other with one square between them.</p>',
        task: { type: 'play', goal: 'mate', level: 2, ok: 'King and rook. The rook makes the wall and your king does the pushing.' },
      },
      {
        id: 'two-rooks',
        title: 'Two rooks',
        fen: '4k3/8/8/8/8/8/8/R6R w - - 0 1',
        text: '<p>Two rooks mate on their own; your king can stay at home. Use one rook to cut the king off along a row, then the other to check him and drive him back a row at a time.</p><p><b>Checkmate him.</b> Watch out when the king comes near a rook.</p>',
        task: { type: 'play', goal: 'mate', level: 2, ok: 'That is the staircase: each rook holds a line while the other drives the king back.' },
      },
    ],
  },
  {
    id: 'win-a-piece',
    title: 'Win a piece',
    blurb: 'One move, and it wins material. These are the shapes that decide most games between beginners.',
    icon: () => BLACK | KNIGHT,
    items: [
      {
        id: 'free-piece',
        title: 'Something is free',
        fen: '4k3/8/8/3b4/2p5/4N3/8/4K3 w - - 0 1',
        text: '<p>Your knight can capture two different black pieces. One of those captures wins a piece. The other one loses one.</p><p><b>Take the right one.</b></p>',
        task: { type: 'move', rules: ['wins'], ok: 'Nothing was defending the bishop. Before any capture, the question is always: what can take back?' },
      },
      {
        id: 'knight-fork',
        title: 'The knight forks',
        fen: 'r3k2r/8/8/3N4/8/8/8/4K3 w - - 0 1',
        text: '<p>A <b>fork</b> attacks two pieces at once. The opponent can only save one of them.</p><p><b>Find the square that attacks the king and a rook at the same time.</b> A check is best of all, because the king has to move first.</p>',
        task: { type: 'move', rules: ['fork'], ok: 'The king must move out of check, and then the rook is yours. Knights fork more often than any other piece.' },
      },
      {
        id: 'pin-it',
        title: 'Pin it down',
        fen: '4k3/8/4n3/8/8/8/8/R5K1 w - - 0 1',
        text: '<p>A <b>pin</b> freezes a piece: it cannot move, because the king is behind it.</p><p><b>Line your rook up with the knight and the king.</b></p>',
        task: { type: 'move', rules: ['pin'], ok: 'The knight is pinned. It cannot move without leaving its own king in check, so you can take your time and attack it again.' },
      },
      {
        id: 'discovered',
        title: 'Two attacks in one move',
        fen: 'q7/3k4/8/8/N7/8/8/R5K1 w - - 0 1',
        text: '<p>Your rook on a1 already points up the a-file at the black queen. Your own knight is the only thing in the way.</p><p><b>Move the knight so that it attacks the king and the queen at the same time.</b> Black must answer the check first, and the queen has nowhere good to go.</p>',
        task: { type: 'move', rules: ['fork'], ok: 'Two attacks from one move: the knight hits the king and the queen, and stepping aside uncovered the rook as well. Black cannot answer all of that.' },
      },
      {
        id: 'pawn-fork',
        title: 'Even a pawn forks',
        fen: '4k3/8/8/2n1n3/8/3P4/8/4K3 w - - 0 1',
        text: '<p>Two black knights are sitting side by side. A pawn attacks two squares diagonally in front of it.</p><p><b>Push the pawn so it attacks both knights.</b></p>',
        task: { type: 'move', rules: ['fork'], ok: 'One pawn, two knights, and only one of them can run. A pawn fork is the cheapest attack in chess.' },
      },
      {
        id: 'which-capture',
        title: 'Which capture?',
        fen: '4k3/8/2p5/3n1b2/8/4N3/8/4K3 w - - 0 1',
        text: '<p>Your knight can take the knight on d5 or the bishop on f5. Look at what is defending each of them before you decide.</p><p><b>Win a piece.</b></p>',
        task: { type: 'move', rules: ['wins'], ok: 'The pawn on c6 was guarding d5, so taking there was just a trade. The bishop had nobody.' },
      },
    ],
  },
  {
    id: 'hold-on',
    title: "Don't lose it",
    blurb: 'Defence, which almost nobody practises. Spotting what the opponent is about to do is worth as much as finding your own threats.',
    icon: () => WHITE | ROOK,
    items: [
      {
        id: 'stop-the-mate',
        title: 'Stop the mate',
        fen: '3r2k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1',
        text: '<p>It is your move, and Black is threatening checkmate on the back row next move.</p><p><b>Find a move that stops it.</b> Giving your own king a square to escape to is the usual answer.</p>',
        task: { type: 'move', rules: ['stopsMate'], ok: 'That little pawn move is called making luft: air for the king. Playing it early saves a lot of lost games.' },
      },
      {
        id: 'save-the-knight',
        title: 'Save the knight',
        fen: '4k3/8/5p2/4N3/8/8/8/4K3 w - - 0 1',
        text: '<p>The pawn on f6 attacks your knight, and nothing is defending it.</p><p><b>Move the knight somewhere it cannot be taken.</b> Watch the black king: he guards squares too.</p>',
        task: { type: 'move', rules: ['pieceFrom', 'safePiece'], params: { from: 'e5' }, ok: 'Safe. When something is attacked, the first question is simply which squares are not covered.' },
      },
      {
        id: 'take-the-checker',
        title: 'Deal with the check',
        fen: '4k3/8/8/b7/8/1N6/8/4K2R w K - 0 1',
        text: '<p>Your king is in check from the bishop. There are three ways out of a check: move the king, block it, or capture the attacker.</p><p><b>Capture the attacker this time.</b></p>',
        task: { type: 'move', rules: ['captureChecker'], ok: 'The best answer to a check is often to take the piece giving it. The check is over and you are a piece up.' },
      },
      {
        id: 'not-stalemate',
        title: 'Do not throw it away',
        fen: '7k/5K2/8/8/8/8/2Q5/8 w - - 0 1',
        text: '<p>You are completely winning. The only way to spoil it now is <b>stalemate</b>: leaving the black king with no legal move while he is not in check. That is a draw.</p><p><b>Checkmate in one.</b> Several queen moves here stalemate instead.</p>',
        task: { type: 'move', rules: ['mate'], ok: 'Checkmate, not stalemate. When the enemy king has almost no squares, check every quiet queen move twice.' },
      },
      {
        id: 'poisoned-pawn',
        title: 'Is it really free?',
        fen: '4k3/8/2p5/3p4/2N5/8/8/4K3 w - - 0 1',
        text: '<p>Black has just pushed a pawn to d5, right in front of your knight. It looks like a free pawn.</p><p><b>Play a move that does not lose material.</b> Look at what is behind that pawn first.</p>',
        task: { type: 'move', rules: ['solid'], ok: 'The pawn on c6 was defending d5, so taking it would have given up a knight for a pawn. A pawn offered for nothing is usually not for nothing.' },
      },
      {
        id: 'nothing-hanging',
        title: 'Leave nothing hanging',
        fen: '4k3/8/8/8/1b6/8/3N4/5K2 w - - 0 1',
        text: '<p>The bishop on b4 attacks your knight on d2. You can move the knight away, or defend it with your king.</p><p><b>Play a move that leaves nothing of yours able to be taken for free.</b></p>',
        task: { type: 'move', rules: ['noHanging'], ok: 'Either answer works: get it out of the way, or make sure something is looking after it.' },
      },
    ],
  },
];

// Flat list, for counting progress and for finding what comes next.
const ALL_SCENARIOS = SCENARIO_SETS.reduce((out, set) => {
  for (const item of set.items) out.push({ set, item });
  return out;
}, []);
