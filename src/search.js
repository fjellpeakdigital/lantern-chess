// ---------------------------------------------------------------------------
// Lantern Chess: evaluation and the computer opponent
// ---------------------------------------------------------------------------
'use strict';

// Piece-square tables written from White's side, first row = rank 8.
const PST_RAW = {
  [PAWN]: [
    0, 0, 0, 0, 0, 0, 0, 0,
    60, 60, 60, 60, 60, 60, 60, 60,
    20, 20, 25, 35, 35, 25, 20, 20,
    8, 8, 12, 25, 25, 12, 8, 8,
    2, 4, 8, 20, 20, 6, 4, 2,
    4, 2, 4, 6, 6, 0, 2, 4,
    4, 6, 6, -12, -12, 8, 6, 4,
    0, 0, 0, 0, 0, 0, 0, 0],
  [KNIGHT]: [
    -50, -35, -25, -25, -25, -25, -35, -50,
    -35, -15, 0, 4, 4, 0, -15, -35,
    -25, 4, 12, 16, 16, 12, 4, -25,
    -25, 6, 16, 22, 22, 16, 6, -25,
    -25, 2, 16, 22, 22, 16, 2, -25,
    -25, 4, 12, 14, 14, 12, 4, -25,
    -35, -15, 0, 4, 4, 0, -15, -35,
    -50, -30, -25, -25, -25, -25, -30, -50],
  [BISHOP]: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 6, 10, 10, 6, 0, -10,
    -10, 6, 6, 10, 10, 6, 6, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 6, 0, 0, 0, 0, 6, -10,
    -20, -10, -12, -10, -10, -12, -10, -20],
  [ROOK]: [
    0, 0, 0, 4, 4, 0, 0, 0,
    10, 15, 15, 15, 15, 15, 15, 10,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 2, 8, 8, 4, 0, 0],
  [QUEEN]: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    -5, 0, 5, 5, 5, 5, 0, -5,
    -10, 2, 5, 5, 5, 5, 0, -10,
    -10, 0, 2, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20],
  [KING]: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    15, 15, 0, -10, -10, 0, 15, 15,
    20, 30, 10, 0, 0, 10, 30, 20],
};
const KING_END_RAW = [
  -50, -30, -20, -20, -20, -20, -30, -50,
  -30, -10, 0, 5, 5, 0, -10, -30,
  -20, 5, 20, 30, 30, 20, 5, -20,
  -20, 5, 30, 40, 40, 30, 5, -20,
  -20, 5, 30, 40, 40, 30, 5, -20,
  -20, 5, 20, 30, 30, 20, 5, -20,
  -30, -10, 0, 0, 0, 0, -10, -30,
  -50, -30, -30, -30, -30, -30, -30, -50];

// PST[color>>3][type][sq]
const PST = [[], []];
const KING_END = [[], []];
for (let t = 1; t <= 6; t++) {
  PST[0][t] = []; PST[1][t] = [];
  for (let s = 0; s < 64; s++) {
    const f = s & 7, r = s >> 3;
    PST[0][t][s] = PST_RAW[t][(7 - r) * 8 + f];
    PST[1][t][s] = PST_RAW[t][r * 8 + f];
  }
}
for (let s = 0; s < 64; s++) {
  const f = s & 7, r = s >> 3;
  KING_END[0][s] = KING_END_RAW[(7 - r) * 8 + f];
  KING_END[1][s] = KING_END_RAW[r * 8 + f];
}

// Static evaluation in centipawns from the side to move's point of view.
function evaluate(pos) {
  const b = pos.board;
  let mg = 0, nonPawn = 0;
  const pawnsByFile = [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]];
  const mat = [0, 0];
  for (let s = 0; s < 64; s++) {
    const p = b[s]; if (!p) continue;
    const c = p >> 3, t = p & 7;
    if (t === PAWN) pawnsByFile[c][s & 7]++;
    else if (t !== KING) nonPawn += VALUE[t];
    if (t !== KING) mat[c] += VALUE[t];
  }
  const phase = Math.min(1, nonPawn / 6200); // 1 = opening, 0 = bare endgame
  let score = 0;
  for (let s = 0; s < 64; s++) {
    const p = b[s]; if (!p) continue;
    const c = p >> 3, t = p & 7, sign = c ? -1 : 1;
    let v = VALUE[t];
    if (t === KING) v = PST[c][KING][s] * phase + KING_END[c][s] * (1 - phase);
    else v += PST[c][t][s];
    if (t === PAWN) {
      const f = s & 7, r = s >> 3;
      const own = pawnsByFile[c], opp = pawnsByFile[c ^ 1];
      if (own[f] > 1) v -= 10;
      if ((f === 0 || !own[f - 1]) && (f === 7 || !own[f + 1])) v -= 10;
      // passed pawn
      let passed = true;
      const dir = c ? -1 : 1;
      for (let rr = r + dir; rr >= 0 && rr < 8 && passed; rr += dir) {
        for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) {
          if (b[rr * 8 + ff] === ((c ? WHITE : BLACK) | PAWN)) { passed = false; break; }
        }
      }
      if (passed) { const adv = c ? 7 - r : r; v += [0, 5, 10, 20, 35, 60, 90, 0][adv] * (1.5 - phase); }
    }
    score += sign * v;
  }
  // Help the stronger side drive a lone king to the edge.
  for (const c of [0, 1]) {
    const loser = c ^ 1;
    if (mat[loser] === 0 && mat[c] >= 500) {
      const lk = pos.kings[loser], wk = pos.kings[c];
      if (lk >= 0 && wk >= 0) {
        const lf = lk & 7, lr = lk >> 3;
        const centerDist = Math.max(3 - lf, lf - 4) + Math.max(3 - lr, lr - 4);
        const kd = Math.max(Math.abs(lf - (wk & 7)), Math.abs(lr - (wk >> 3)));
        score += (c ? -1 : 1) * (centerDist * 20 + (7 - kd) * 8);
      }
    }
  }
  score = Math.round(score);
  return pos.turn === WHITE ? score : -score;
}

const MATE = 100000;

// ---------------------------------------------------------------------------
// Transposition table
//
// The same position is reached by many different move orders, and iterative
// deepening visits most of them again at every depth. Remembering what a
// position was worth, and which move was best there, is the single biggest
// saving available to a search this shape.
//
// One flat set of typed arrays, indexed by the low half of the Zobrist hash.
// Both halves are stored as well, so an entry is only trusted when the whole
// hash matches and we are not reading a different position that happened to
// land on the same slot.
// ---------------------------------------------------------------------------
const TT_BITS = 18, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
const TT_LO = new Int32Array(TT_SIZE), TT_HI = new Int32Array(TT_SIZE);
const TT_SCORE = new Int32Array(TT_SIZE), TT_MOVE = new Int32Array(TT_SIZE);
const TT_DEPTH = new Int8Array(TT_SIZE), TT_FLAG = new Int8Array(TT_SIZE), TT_GEN = new Uint8Array(TT_SIZE);
const TT_EMPTY = 0, TT_EXACT = 1, TT_LOWER = 2, TT_UPPER = 3;
let ttGeneration = 0;
const KILLER_PLIES = 128;
function ttClear() {
  TT_FLAG.fill(0); TT_MOVE.fill(0); TT_DEPTH.fill(0); TT_GEN.fill(0);
  ttGeneration = 0;
}
// Mate scores count from the root, so they have to be shifted by the ply they
// were found at before being stored, and shifted back when read.
const ttToStore = (sc, ply) => (sc > MATE - 1000 ? sc + ply : sc < -MATE + 1000 ? sc - ply : sc);
const ttFromStore = (sc, ply) => (sc > MATE - 1000 ? sc - ply : sc < -MATE + 1000 ? sc + ply : sc);


class Searcher {
  constructor(opts = {}) {
    this.timeLimit = opts.timeLimit || 1000;
    this.useQ = opts.quiescence !== false;
    this.nodes = 0; this.stop = false; this.deadline = 0;
    this.seen = new Set(); this.path = [];
    this.killers = new Int32Array(KILLER_PLIES * 2);
    this.history = new Int32Array(16 * 64);
  }
  // Move order decides how much of the tree alpha-beta can skip. Captures sort
  // themselves by what they win, but quiet moves have no such handle, so two
  // cheap memories stand in: the "killers" are quiet moves that just caused a
  // cutoff at this same ply elsewhere in the tree, and the history table counts
  // which piece-to-square moves have been causing cutoffs anywhere.
  orderMoves(moves, first, ply) {
    const kp = ply === undefined ? -1 : ply * 2;
    const k1 = kp >= 0 ? this.killers[kp] : 0, k2 = kp >= 0 ? this.killers[kp + 1] : 0;
    for (const m of moves) {
      let s = 0;
      if (m.captured) s += 10 * VALUE[m.captured & 7] - VALUE[m.piece & 7] / 10 + 10000;
      if (m.promo) s += VALUE[m.promo] + 9000;
      if (first && m.from === first.from && m.to === first.to && m.promo === first.promo) s += 1e6;
      else if (!m.captured && !m.promo) {
        const packed = m.from | (m.to << 6);
        if (packed === k1) s += 8000;
        else if (packed === k2) s += 7000;
        else { const h = this.history[(m.piece & 15) * 64 + m.to]; s += h > 6000 ? 6000 : h; }
      }
      m._o = s;
    }
    moves.sort((a, b) => b._o - a._o);
    return moves;
  }

  // Called when a quiet move causes a cutoff: both memories learn from it.
  remember(m, depth, ply) {
    if (m.captured || m.promo) return;
    if (ply < KILLER_PLIES) {
      const k = ply * 2, packed = m.from | (m.to << 6);
      if (this.killers[k] !== packed) { this.killers[k + 1] = this.killers[k]; this.killers[k] = packed; }
    }
    const i = (m.piece & 15) * 64 + m.to;
    this.history[i] += depth * depth;
    if (this.history[i] > 1 << 20) for (let j = 0; j < this.history.length; j++) this.history[j] >>= 1;
  }

  // The game so far, so the search can see a repetition coming instead of only
  // noticing one at the root. A position reachable twice is treated as a draw:
  // the third occurrence is what the rules require, but a side that can repeat
  // once can almost always repeat again, and assuming so keeps the engine from
  // shuffling when it is winning.
  setHistory(keys) {
    this.seen = new Set(keys || []);
    this.path = [];
  }
  repeats(key) {
    if (this.seen.has(key)) return true;
    for (let i = this.path.length - 1; i >= 0; i--) if (this.path[i] === key) return true;
    return false;
  }
  tick() {
    if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) this.stop = true;
    if (this.stop) throw new Error('timeout');
  }
  qsearch(pos, alpha, beta, ply, qdepth) {
    this.tick();
    const inCheck = pos.inCheck();
    if (inCheck) {
      const ms = pos.legalMoves();
      if (!ms.length) return -MATE + ply;
      if (qdepth > 6) return evaluate(pos);
      this.orderMoves(ms);
      let best = -Infinity;
      for (const m of ms) {
        pos.make(m); const sc = -this.qsearch(pos, -beta, -alpha, ply + 1, qdepth + 1); pos.unmake(m);
        if (sc > best) best = sc;
        if (sc > alpha) alpha = sc;
        if (alpha >= beta) break;
      }
      return best;
    }
    const stand = evaluate(pos);
    if (!this.useQ || qdepth > 8) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const ms = this.orderMoves(pos.legalMoves(true));
    for (const m of ms) {
      if (!m.promo && stand + VALUE[m.captured & 7] + 200 < alpha) continue; // delta pruning
      pos.make(m); const sc = -this.qsearch(pos, -beta, -alpha, ply + 1, qdepth + 1); pos.unmake(m);
      if (sc > alpha) { alpha = sc; if (alpha >= beta) break; }
    }
    return alpha;
  }
  search(pos, depth, alpha, beta, ply) {
    this.tick();
    if (ply > 0 && (pos.halfmove >= 100 || this.repeats(pos.key()))) return 0;

    // What the table already knows about this position.
    const slot = pos.hlo & TT_MASK;
    let ttMove = null;
    if (TT_FLAG[slot] !== TT_EMPTY && TT_LO[slot] === pos.hlo && TT_HI[slot] === pos.hhi) {
      if (TT_DEPTH[slot] >= depth && depth > 0) {
        const sc = ttFromStore(TT_SCORE[slot], ply), f = TT_FLAG[slot];
        if (f === TT_EXACT) return sc;
        if (f === TT_LOWER) { if (sc >= beta) return sc; }
        else if (sc <= alpha) return sc;
      }
      const packed = TT_MOVE[slot];
      if (packed) ttMove = { from: packed & 63, to: (packed >> 6) & 63, promo: (packed >> 12) & 7 };
    }

    if (depth <= 0) return this.qsearch(pos, alpha, beta, ply, 0);
    const ms = pos.legalMoves();
    if (!ms.length) return pos.inCheck() ? -MATE + ply : 0;
    const ext = pos.inCheck() && ply < 8 ? 1 : 0;
    this.orderMoves(ms, ttMove, ply);
    const alphaOrig = alpha;
    let best = -Infinity, bestMove = null, firstMove = true;
    this.path.push(pos.key());
    for (const m of ms) {
      pos.make(m);
      let sc;
      if (firstMove || !Number.isFinite(alpha)) {
        sc = -this.search(pos, depth - 1 + ext, -beta, -alpha, ply + 1);
      } else {
        // Every move after the first is only expected to fail low, so ask the
        // cheap question first: is it better than alpha at all? Only a move
        // that answers yes is worth a full-window search.
        sc = -this.search(pos, depth - 1 + ext, -alpha - 1, -alpha, ply + 1);
        if (sc > alpha && sc < beta) sc = -this.search(pos, depth - 1 + ext, -beta, -alpha, ply + 1);
      }
      pos.unmake(m);
      firstMove = false;
      if (sc > best) { best = sc; bestMove = m; }
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) { this.remember(m, depth, ply); break; }
    }
    this.path.pop();

    // Depth-preferred, but an entry left over from an earlier search always gives way.
    if (TT_FLAG[slot] === TT_EMPTY || TT_GEN[slot] !== ttGeneration || TT_DEPTH[slot] <= depth) {
      TT_LO[slot] = pos.hlo; TT_HI[slot] = pos.hhi;
      TT_SCORE[slot] = ttToStore(best, ply);
      TT_DEPTH[slot] = depth > 127 ? 127 : depth;
      TT_FLAG[slot] = best <= alphaOrig ? TT_UPPER : best >= beta ? TT_LOWER : TT_EXACT;
      TT_GEN[slot] = ttGeneration;
      TT_MOVE[slot] = bestMove ? (bestMove.from | (bestMove.to << 6) | ((bestMove.promo || 0) << 12)) : 0;
    }
    return best;
  }

  // Score every root move. Moves more than `margin` below the best get an upper bound only.
  rootScores(pos, depth, margin = 0, first = null) {
    this.path.length = 0;
    const ms = this.orderMoves(pos.legalMoves(), first);
    const out = [];
    let best = -Infinity;
    for (const m of ms) {
      const alpha = best === -Infinity ? -Infinity : best - margin - 1;
      pos.make(m);
      let sc;
      try { sc = -this.search(pos, depth - 1, -Infinity, -alpha, 1); }
      finally { pos.unmake(m); }
      out.push({ move: m, score: sc });
      if (sc > best) best = sc;
    }
    out.sort((a, b) => b.score - a.score);
    return out;
  }
  // Iterative deepening; returns scored root moves from the deepest finished depth.
  analyze(pos, maxDepth, margin = 0) {
    this.deadline = Date.now() + this.timeLimit; this.stop = false; this.nodes = 0;
    ttGeneration = (ttGeneration + 1) & 255;
    let result = null;
    for (let d = 1; d <= maxDepth; d++) {
      try {
        // search a copy: a timeout can leave the copy half-moved
        result = this.rootScores(pos.clone(), d, margin, result && result[0] ? result[0].move : null);
        result.depth = d;
        // No legal moves at all: the game is over, and there is nothing to
        // deepen. Callers get an empty list rather than a thrown TypeError.
        if (!result.length || Math.abs(result[0].score) > MATE - 100) break;
      } catch (e) {
        if (e.message !== 'timeout') throw e;
        break;
      }
    }
    if (!result) { // emergency: nothing finished
      this.deadline = Infinity; this.stop = false;
      result = this.rootScores(pos.clone(), 1, margin); result.depth = 1;
    }
    return result;
  }
}

// Opponent levels shown in the game.
//
// A weak opponent should not be a weak search. A shallow search plays strange
// moves -- it shuffles a rook in the corner, walks its king out for no reason --
// and a child learns nothing from punishing nonsense. These levels all search
// properly, then deliberately choose a worse move some of the time, by a
// bounded amount. That produces the mistakes a beginner can actually learn to
// take advantage of: a piece left where it can be captured, a capture missed,
// a threat ignored. `slip` is how often that happens, `slipMax` is the most it
// will throw away (in hundredths of a pawn), and `vary` keeps the opening from
// being the same game every time.
//
// Worth knowing before tuning these: a lower rung gets easier mostly by missing
// what you leave hanging, not by hanging more itself. Taking Beginner from .55
// to .7 dropped the share of free material it punishes from about half to about
// a third, while the share of its own moves leaving a piece loose hardly moved,
// because in any given position there are far more slightly-worse moves than
// piece-dropping ones. Beginner's slipMax of 700 lets a rook go but never a
// queen, which is the line between a game a child can win and one they are
// handed.
//
// The other thing to know is that slip compounds, hard. Two levels identical
// but for slip .55 against slip .7 is not a close match, it is 0 wins in 24.
// So neighbouring rungs have to sit close together or the lower one cannot
// win a game: .65 against .7 is about 80%, .60 against .7 is already 100%.
// That is why Casual is only .05 below Beginner despite also having an extra
// ply of search. Measure a rung against its neighbour after changing either,
// because the useful range is much narrower than it looks.
const LEVELS = [
  { name: 'Beginner', blurb: 'Lets a lot go by, and often leaves something you can take. Great for your first games.', depth: 2, q: true, time: 300, slip: 0.7, slipMax: 700, vary: 30 },
  { name: 'Casual', blurb: 'Takes the big things you leave, but still lets plenty go.', depth: 3, q: true, time: 500, slip: 0.65, slipMax: 650, vary: 25 },
  { name: 'Steady', blurb: 'Sees more and takes more, but still gives you chances.', depth: 4, q: true, time: 800, slip: 0.56, slipMax: 560, vary: 20 },
  { name: 'Sharp', blurb: 'Looks several moves ahead, and gives away much less.', depth: 6, q: true, time: 1200, slip: 0.5, slipMax: 500, vary: 15 },
  { name: 'Toughest', blurb: 'Plays the best move it can find, every time.', depth: 64, q: true, time: 1800, slip: 0, slipMax: 0, vary: 8 },
];

function chooseMove(pos, levelIndex, rng = Math.random, keys = null) {
  const L = LEVELS[levelIndex] || LEVELS[1];
  const s = new Searcher({ timeLimit: L.time, quiescence: L.q });
  s.setHistory(keys);
  // Exact scores are needed a little past the worst slip we might take, or the
  // pool of "worse but not senseless" moves would be a pile of upper bounds.
  const margin = Math.max(L.vary || 0, L.slip ? L.slipMax + 100 : 0);
  let scored = s.analyze(pos, L.depth, margin);
  if (!scored.length) return null;
  if (scored[0].score > MATE - 100) return scored[0].move; // a mate is always taken

  // When clearly ahead, don't wander into a repetition draw.
  if (keys && keys.length && scored[0].score > 100) {
    const seen = new Set(keys);
    const fresh = scored.filter(r => { const a = pos.clone(); a.make(r.move); return !seen.has(a.key()); });
    if (fresh.length && fresh[0].score > scored[0].score - 60) scored = fresh;
  }

  const best = scored[0].score;
  if (L.slip && rng() < L.slip) {
    // Worse on purpose, but never so bad it hands over the game, and never
    // into being mated: that ends the lesson instead of teaching it.
    const pool = scored.filter(r => {
      const loss = best - r.score;
      return loss > 30 && loss <= L.slipMax && r.score > -MATE + 1000;
    });
    if (pool.length) return pool[Math.floor(rng() * pool.length)].move;
  }
  // Otherwise the best move, picking freely among ones that are just as good
  // so the same opening doesn't come up every single game.
  const top = scored.filter(r => best - r.score <= (L.vary || 0));
  return top[Math.floor(rng() * top.length)].move;
}

// Engine helpers used by the coach (fixed depth, no randomness)
function analyzeMoves(pos, depth = 2, timeLimit = 1500) {
  const s = new Searcher({ timeLimit, quiescence: true });
  return s.analyze(pos, depth, 100000); // exact score for every move
}
function bestMoveFor(pos, depth = 2, timeLimit = 1200) {
  const s = new Searcher({ timeLimit, quiescence: true });
  const r = s.analyze(pos, depth, 0);
  return r.length ? r[0] : null;
}
