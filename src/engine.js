// ---------------------------------------------------------------------------
// Lantern Chess: rules engine (board, legal moves, FEN, SAN, game status)
// Squares are 0..63 with a1 = 0, h1 = 7, a8 = 56, h8 = 63.
// Pieces: color | type, where color is 0 (white) or 8 (black).
// ---------------------------------------------------------------------------
'use strict';

const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
const WHITE = 0, BLACK = 8;
const FLAG_EP = 1, FLAG_CASTLE = 2, FLAG_DOUBLE = 4;
const VALUE = [0, 100, 320, 330, 500, 900, 20000];
const POINTS = [0, 1, 3, 3, 5, 9, 0];
const PIECE_NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const FILES = 'abcdefgh';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const sqName = s => FILES[s & 7] + ((s >> 3) + 1);
const sqFrom = n => (n.charCodeAt(0) - 97) + (n.charCodeAt(1) - 49) * 8;
const colorName = c => (c === WHITE ? 'White' : 'Black');
const isLightSquare = s => (((s & 7) + (s >> 3)) & 1) === 1;

// Precomputed targets
const KNIGHT_T = [], KING_T = [], RAYS = [];
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]; // 0-3 straight, 4-7 diagonal
(function init() {
  const kn = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  for (let s = 0; s < 64; s++) {
    const f = s & 7, r = s >> 3;
    const inb = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8;
    KNIGHT_T[s] = kn.filter(([a, b]) => inb(f + a, r + b)).map(([a, b]) => (r + b) * 8 + f + a);
    KING_T[s] = DIRS.filter(([a, b]) => inb(f + a, r + b)).map(([a, b]) => (r + b) * 8 + f + a);
    RAYS[s] = DIRS.map(([a, b]) => {
      const out = []; let x = f + a, y = r + b;
      while (inb(x, y)) { out.push(y * 8 + x); x += a; y += b; }
      return out;
    });
  }
})();

const CASTLE_MASK = new Array(64).fill(15);
CASTLE_MASK[0] = 15 & ~2; CASTLE_MASK[7] = 15 & ~1; CASTLE_MASK[4] = 15 & ~3;
CASTLE_MASK[56] = 15 & ~8; CASTLE_MASK[63] = 15 & ~4; CASTLE_MASK[60] = 15 & ~12;
// ---------------------------------------------------------------------------
// Zobrist hashing
//
// Every position carries a hash that make() and unmake() keep up to date, so
// the search can look a position up without rebuilding a FEN string for it.
// JavaScript has no 64-bit integer that is fast to XOR, so the hash is two
// 32-bit halves kept side by side.
// ---------------------------------------------------------------------------
const ZP_LO = new Int32Array(16 * 64), ZP_HI = new Int32Array(16 * 64);
const ZC_LO = new Int32Array(16), ZC_HI = new Int32Array(16);
const ZE_LO = new Int32Array(8), ZE_HI = new Int32Array(8);
let ZS_LO = 0, ZS_HI = 0;
(function initZobrist() {
  // A fixed seed, so the same position hashes the same on every machine.
  let x = 0x9e3779b9 | 0;
  const rnd = () => { x ^= x << 13; x |= 0; x ^= x >>> 17; x ^= x << 5; x |= 0; return x; };
  for (let i = 0; i < 16 * 64; i++) { ZP_LO[i] = rnd(); ZP_HI[i] = rnd(); }
  for (let i = 0; i < 16; i++) { ZC_LO[i] = rnd(); ZC_HI[i] = rnd(); }
  for (let i = 0; i < 8; i++) { ZE_LO[i] = rnd(); ZE_HI[i] = rnd(); }
  ZS_LO = rnd(); ZS_HI = rnd();
})();


function mkMove(from, to, piece, captured, promo, flags) {
  return { from, to, piece, captured: captured || 0, promo: promo || 0, flags: flags || 0 };
}

// Attackers of a square on a raw board array (ignores pins). Returns squares.
function attackersOn(b, sq, by) {
  const out = [];
  const f = sq & 7;
  if (by === WHITE) {
    if (f > 0 && sq - 9 >= 0 && b[sq - 9] === (WHITE | PAWN)) out.push(sq - 9);
    if (f < 7 && sq - 7 >= 0 && b[sq - 7] === (WHITE | PAWN)) out.push(sq - 7);
  } else {
    if (f > 0 && sq + 7 < 64 && b[sq + 7] === (BLACK | PAWN)) out.push(sq + 7);
    if (f < 7 && sq + 9 < 64 && b[sq + 9] === (BLACK | PAWN)) out.push(sq + 9);
  }
  for (const t of KNIGHT_T[sq]) if (b[t] === (by | KNIGHT)) out.push(t);
  for (let d = 0; d < 8; d++) {
    for (const t of RAYS[sq][d]) {
      const p = b[t];
      if (!p) continue;
      if ((p & 8) === by) {
        const ty = p & 7;
        if (ty === QUEEN || (d < 4 ? ty === ROOK : ty === BISHOP)) out.push(t);
      }
      break;
    }
  }
  for (const t of KING_T[sq]) if (b[t] === (by | KING)) out.push(t);
  return out;
}

// Squares a piece on `sq` attacks (controls), on board b.
function attacksFrom(b, sq) {
  const p = b[sq]; if (!p) return [];
  const t = p & 7, c = p & 8, out = [];
  if (t === PAWN) {
    const f = sq & 7, dir = c === WHITE ? 8 : -8;
    const one = sq + dir;
    if (one >= 0 && one < 64) {
      if (f > 0) out.push(one - 1);
      if (f < 7) out.push(one + 1);
    }
  } else if (t === KNIGHT) return KNIGHT_T[sq].slice();
  else if (t === KING) return KING_T[sq].slice();
  else {
    const d0 = t === BISHOP ? 4 : 0, d1 = t === ROOK ? 4 : 8;
    for (let d = d0; d < d1; d++) for (const s of RAYS[sq][d]) { out.push(s); if (b[s]) break; }
  }
  return out;
}

class Position {
  constructor(fen) {
    this.board = new Int8Array(64);
    this.turn = WHITE; this.castling = 0; this.ep = -1; this.halfmove = 0; this.fullmove = 1;
    this.kings = [-1, -1];
    this.hlo = 0; this.hhi = 0;
    this.stack = [];
    if (fen) this.load(fen);
  }

  load(fen) {
    const parts = fen.trim().split(/\s+/);
    const rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error('Bad FEN: ' + fen);
    this.board.fill(0); this.kings = [-1, -1];
    for (let i = 0; i < 8; i++) {
      let f = 0; const r = 7 - i;
      for (const ch of rows[i]) {
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        const t = 'pnbrqk'.indexOf(ch.toLowerCase()) + 1;
        if (!t || f > 7) throw new Error('Bad FEN: ' + fen);
        const c = ch === ch.toLowerCase() ? BLACK : WHITE;
        const s = r * 8 + f;
        this.board[s] = c | t;
        if (t === KING) this.kings[c >> 3] = s;
        f++;
      }
      if (f !== 8) throw new Error('Bad FEN row: ' + fen);
    }
    this.turn = parts[1] === 'b' ? BLACK : WHITE;
    const cs = parts[2] || '-';
    this.castling = (cs.includes('K') ? 1 : 0) | (cs.includes('Q') ? 2 : 0) | (cs.includes('k') ? 4 : 0) | (cs.includes('q') ? 8 : 0);
    this.ep = parts[3] && parts[3] !== '-' ? sqFrom(parts[3]) : -1;
    this.halfmove = +(parts[4] || 0); this.fullmove = +(parts[5] || 1);
    const b = this.board;
    if (b[4] !== (WHITE | KING)) this.castling &= ~3;
    if (b[7] !== (WHITE | ROOK)) this.castling &= ~1;
    if (b[0] !== (WHITE | ROOK)) this.castling &= ~2;
    if (b[60] !== (BLACK | KING)) this.castling &= ~12;
    if (b[63] !== (BLACK | ROOK)) this.castling &= ~4;
    if (b[56] !== (BLACK | ROOK)) this.castling &= ~8;
    this.stack = [];
    this.computeHash();
    return this;
  }

  // Recomputes the hash from scratch. make()/unmake() keep it current after this.
  computeHash() {
    let lo = 0, hi = 0;
    for (let s = 0; s < 64; s++) {
      const p = this.board[s];
      if (p) { const i = p * 64 + s; lo ^= ZP_LO[i]; hi ^= ZP_HI[i]; }
    }
    lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    if (this.turn === BLACK) { lo ^= ZS_LO; hi ^= ZS_HI; }
    this.hlo = lo | 0; this.hhi = hi | 0;
  }

  fen() {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[r * 8 + f];
        if (!p) { empty++; continue; }
        if (empty) { s += empty; empty = 0; }
        const ch = 'pnbrqk'[(p & 7) - 1];
        s += (p & 8) ? ch : ch.toUpperCase();
      }
      if (empty) s += empty;
      if (r) s += '/';
    }
    let cs = (this.castling & 1 ? 'K' : '') + (this.castling & 2 ? 'Q' : '') + (this.castling & 4 ? 'k' : '') + (this.castling & 8 ? 'q' : '');
    return `${s} ${this.turn === WHITE ? 'w' : 'b'} ${cs || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.halfmove} ${this.fullmove}`;
  }

  // Key for repetition: placement + side + castling + en passant, as one
  // safe integer built from 53 bits of the Zobrist hash.
  key() { return (this.hhi & 0x1FFFFF) * 4294967296 + (this.hlo >>> 0); }

  clone() {
    const p = new Position();
    p.board.set(this.board); p.turn = this.turn; p.castling = this.castling; p.ep = this.ep;
    p.halfmove = this.halfmove; p.fullmove = this.fullmove; p.kings = this.kings.slice();
    p.hlo = this.hlo; p.hhi = this.hhi;
    return p;
  }

  attacked(sq, by) {
    const b = this.board, f = sq & 7;
    if (by === WHITE) {
      if (f > 0 && sq >= 9 && b[sq - 9] === (WHITE | PAWN)) return true;
      if (f < 7 && sq >= 7 && b[sq - 7] === (WHITE | PAWN)) return true;
    } else {
      if (f > 0 && sq + 7 < 64 && b[sq + 7] === (BLACK | PAWN)) return true;
      if (f < 7 && sq + 9 < 64 && b[sq + 9] === (BLACK | PAWN)) return true;
    }
    for (const t of KNIGHT_T[sq]) if (b[t] === (by | KNIGHT)) return true;
    for (const t of KING_T[sq]) if (b[t] === (by | KING)) return true;
    for (let d = 0; d < 8; d++) {
      const ray = RAYS[sq][d];
      for (let i = 0; i < ray.length; i++) {
        const p = b[ray[i]];
        if (!p) continue;
        if ((p & 8) === by) {
          const ty = p & 7;
          if (ty === QUEEN || (d < 4 ? ty === ROOK : ty === BISHOP)) return true;
        }
        break;
      }
    }
    return false;
  }

  inCheck(color = this.turn) {
    const k = this.kings[color >> 3];
    return k >= 0 && this.attacked(k, color ^ 8);
  }

  checkers(color = this.turn) {
    const k = this.kings[color >> 3];
    return k >= 0 ? attackersOn(this.board, k, color ^ 8) : [];
  }

  genMoves(capturesOnly = false) {
    const moves = [], b = this.board, us = this.turn, them = us ^ 8;
    for (let s = 0; s < 64; s++) {
      const p = b[s];
      if (!p || (p & 8) !== us) continue;
      const t = p & 7;
      if (t === PAWN) {
        const dir = us === WHITE ? 8 : -8, startR = us === WHITE ? 1 : 6, lastR = us === WHITE ? 7 : 0;
        const one = s + dir, f = s & 7;
        if (one < 0 || one > 63) continue;
        const promoting = (one >> 3) === lastR;
        if (!b[one] && (!capturesOnly || promoting)) {
          if (promoting) for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT]) moves.push(mkMove(s, one, p, 0, pr, 0));
          else {
            moves.push(mkMove(s, one, p));
            if ((s >> 3) === startR && !b[one + dir]) moves.push(mkMove(s, one + dir, p, 0, 0, FLAG_DOUBLE));
          }
        }
        for (const df of [-1, 1]) {
          if (f + df < 0 || f + df > 7) continue;
          const to = one + df, q = b[to];
          if (q && (q & 8) === them) {
            if (promoting) for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT]) moves.push(mkMove(s, to, p, q, pr, 0));
            else moves.push(mkMove(s, to, p, q));
          } else if (to === this.ep && !q) moves.push(mkMove(s, to, p, them | PAWN, 0, FLAG_EP));
        }
      } else if (t === KNIGHT || t === KING) {
        const targets = t === KNIGHT ? KNIGHT_T[s] : KING_T[s];
        for (const to of targets) {
          const q = b[to];
          if (!q) { if (!capturesOnly) moves.push(mkMove(s, to, p)); }
          else if ((q & 8) === them) moves.push(mkMove(s, to, p, q));
        }
        if (t === KING && !capturesOnly) this._castles(s, p, moves);
      } else {
        const d0 = t === BISHOP ? 4 : 0, d1 = t === ROOK ? 4 : 8;
        for (let d = d0; d < d1; d++) {
          for (const to of RAYS[s][d]) {
            const q = b[to];
            if (!q) { if (!capturesOnly) moves.push(mkMove(s, to, p)); continue; }
            if ((q & 8) === them) moves.push(mkMove(s, to, p, q));
            break;
          }
        }
      }
    }
    return moves;
  }

  _castles(s, p, moves) {
    const b = this.board, us = this.turn, them = us ^ 8;
    const home = us === WHITE ? 4 : 60;
    if (s !== home) return;
    const kBit = us === WHITE ? 1 : 4, qBit = us === WHITE ? 2 : 8;
    if ((this.castling & kBit) && !b[home + 1] && !b[home + 2] && b[home + 3] === (us | ROOK) &&
        !this.attacked(home, them) && !this.attacked(home + 1, them) && !this.attacked(home + 2, them))
      moves.push(mkMove(home, home + 2, p, 0, 0, FLAG_CASTLE));
    if ((this.castling & qBit) && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === (us | ROOK) &&
        !this.attacked(home, them) && !this.attacked(home - 1, them) && !this.attacked(home - 2, them))
      moves.push(mkMove(home, home - 2, p, 0, 0, FLAG_CASTLE));
  }

  make(m) {
    const b = this.board, us = this.turn, them = us ^ 8;
    this.stack.push([this.castling, this.ep, this.halfmove, this.fullmove, this.hlo, this.hhi]);
    let lo = this.hlo, hi = this.hhi;
    const xp = (piece, sq) => { const i = piece * 64 + sq; lo ^= ZP_LO[i]; hi ^= ZP_HI[i]; };
    xp(m.piece, m.from);
    b[m.from] = 0;
    if (m.flags & FLAG_EP) {
      const cap = m.to + (us === WHITE ? -8 : 8);
      xp(m.captured || (them | PAWN), cap);
      b[cap] = 0;
    } else if (m.captured) xp(m.captured, m.to);
    const landed = m.promo ? (us | m.promo) : m.piece;
    xp(landed, m.to);
    b[m.to] = landed;
    if (m.flags & FLAG_CASTLE) {
      const rook = us | ROOK;
      if (m.to > m.from) { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = 0; xp(rook, m.from + 3); xp(rook, m.from + 1); }
      else { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = 0; xp(rook, m.from - 4); xp(rook, m.from - 1); }
    }
    if ((m.piece & 7) === KING) this.kings[us >> 3] = m.to;
    lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
    this.castling &= CASTLE_MASK[m.from] & CASTLE_MASK[m.to];
    lo ^= ZC_LO[this.castling]; hi ^= ZC_HI[this.castling];
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    this.ep = -1;
    if (m.flags & FLAG_DOUBLE) {
      const f = m.to & 7, ep = them | PAWN;
      if ((f > 0 && b[m.to - 1] === ep) || (f < 7 && b[m.to + 1] === ep)) this.ep = (m.from + m.to) >> 1;
    }
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    lo ^= ZS_LO; hi ^= ZS_HI;
    this.hlo = lo | 0; this.hhi = hi | 0;
    this.halfmove = ((m.piece & 7) === PAWN || m.captured) ? 0 : this.halfmove + 1;
    if (us === BLACK) this.fullmove++;
    this.turn = them;
  }

  unmake(m) {
    const b = this.board;
    this.turn ^= 8;
    const us = this.turn;
    const st = this.stack.pop();
    this.castling = st[0]; this.ep = st[1]; this.halfmove = st[2]; this.fullmove = st[3];
    this.hlo = st[4]; this.hhi = st[5];
    b[m.from] = m.piece;
    if (m.flags & FLAG_EP) { b[m.to] = 0; b[m.to + (us === WHITE ? -8 : 8)] = m.captured; }
    else b[m.to] = m.captured;
    if (m.flags & FLAG_CASTLE) {
      if (m.to > m.from) { b[m.from + 3] = b[m.from + 1]; b[m.from + 1] = 0; }
      else { b[m.from - 4] = b[m.from - 1]; b[m.from - 1] = 0; }
    }
    if ((m.piece & 7) === KING) this.kings[us >> 3] = m.from;
  }

  makeNull() {
    this.stack.push([this.castling, this.ep, this.halfmove, this.fullmove, this.hlo, this.hhi]);
    let lo = this.hlo, hi = this.hhi;
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    lo ^= ZS_LO; hi ^= ZS_HI;
    this.hlo = lo | 0; this.hhi = hi | 0;
    this.ep = -1;
    this.turn ^= 8;
  }

  unmakeNull() {
    const st = this.stack.pop();
    this.castling = st[0]; this.ep = st[1]; this.halfmove = st[2]; this.fullmove = st[3];
    this.hlo = st[4]; this.hhi = st[5];
    this.turn ^= 8;
  }


  legalMoves(capturesOnly = false) {
    const out = [], us = this.turn;
    for (const m of this.genMoves(capturesOnly)) {
      this.make(m);
      const k = this.kings[us >> 3];
      if (k < 0 || !this.attacked(k, this.turn)) out.push(m);
      this.unmake(m);
    }
    return out;
  }

  // Moves from one square for a given color, regardless of whose turn it is.
  movesFrom(sq) {
    const p = this.board[sq]; if (!p) return [];
    const c = p & 8;
    if (c === this.turn) return this.legalMoves().filter(m => m.from === sq);
    this.makeNull();
    const ms = this.legalMoves().filter(m => m.from === sq);
    this.unmakeNull();
    return ms;
  }

  perft(depth) {
    if (depth === 0) return 1;
    const ms = this.legalMoves();
    if (depth === 1) return ms.length;
    let n = 0;
    for (const m of ms) { this.make(m); n += this.perft(depth - 1); this.unmake(m); }
    return n;
  }

  san(m, legal) {
    legal = legal || this.legalMoves();
    let s;
    const t = m.piece & 7;
    if (m.flags & FLAG_CASTLE) s = m.to > m.from ? 'O-O' : 'O-O-O';
    else if (t === PAWN) {
      s = m.captured ? FILES[m.from & 7] + 'x' + sqName(m.to) : sqName(m.to);
      if (m.promo) s += '=' + 'PNBRQK'[m.promo - 1];
    } else {
      s = 'PNBRQK'[t - 1];
      const others = legal.filter(o => o.piece === m.piece && o.to === m.to && o.from !== m.from);
      if (others.length) {
        const sameFile = others.some(o => (o.from & 7) === (m.from & 7));
        const sameRank = others.some(o => (o.from >> 3) === (m.from >> 3));
        if (!sameFile) s += FILES[m.from & 7];
        else if (!sameRank) s += (m.from >> 3) + 1;
        else s += sqName(m.from);
      }
      if (m.captured) s += 'x';
      s += sqName(m.to);
    }
    this.make(m);
    if (this.inCheck()) s += this.legalMoves().length ? '+' : '#';
    this.unmake(m);
    return s;
  }

  moveFromSan(san) {
    const clean = x => x.replace(/[+#!?]/g, '').replace(/0/g, 'O');
    const legal = this.legalMoves();
    return legal.find(m => clean(this.san(m, legal)) === clean(san)) || null;
  }

  moveFromUci(u) {
    const from = sqFrom(u.slice(0, 2)), to = sqFrom(u.slice(2, 4));
    const pr = u[4] ? 'pnbrqk'.indexOf(u[4]) + 1 : 0;
    return this.legalMoves().find(m => m.from === from && m.to === to && (m.promo || 0) === pr) || null;
  }

  insufficient() {
    const minors = [];
    for (let s = 0; s < 64; s++) {
      const p = this.board[s]; if (!p) continue;
      const t = p & 7;
      if (t === PAWN || t === ROOK || t === QUEEN) return false;
      if (t === KNIGHT || t === BISHOP) minors.push([t, isLightSquare(s)]);
    }
    if (minors.length <= 1) return true;
    return minors.every(m => m[0] === BISHOP && m[1] === minors[0][1]);
  }

  // keys: array of position keys seen so far in the game (including current)
  status(keys) {
    const legal = this.legalMoves();
    if (!legal.length) return this.inCheck() ? 'checkmate' : 'stalemate';
    if (this.insufficient()) return 'insufficient';
    if (this.halfmove >= 100) return 'fifty';
    if (keys) {
      const k = this.key();
      if (keys.filter(x => x === k).length >= 3) return 'repetition';
    }
    return null;
  }

  material(color) {
    let n = 0;
    for (let s = 0; s < 64; s++) { const p = this.board[s]; if (p && (p & 8) === color) n += POINTS[p & 7]; }
    return n;
  }
}

function uci(m) { return sqName(m.from) + sqName(m.to) + (m.promo ? 'pnbrqk'[m.promo - 1] : ''); }
