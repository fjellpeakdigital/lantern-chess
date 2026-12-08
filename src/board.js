// ---------------------------------------------------------------------------
// Lantern Chess: board drawing, pieces and move input
// ---------------------------------------------------------------------------

// Original piece drawings (viewBox 0 0 100 100). `o` = outline shape, `d` = detail line.
const PIECE_PARTS = {
  1: [ // pawn
    ['o', '<rect x="27" y="77" width="46" height="10" rx="4"/>'],
    ['o', '<path d="M35 78 C37 67 42 60 44 52 H56 C58 60 63 67 65 78 Z"/>'],
    ['o', '<rect x="37" y="47" width="26" height="7" rx="3.5"/>'],
    ['o', '<circle cx="50" cy="34" r="13"/>'],
  ],
  2: [ // knight
    ['o', '<rect x="24" y="77" width="52" height="10" rx="4"/>'],
    ['o', '<path d="M31 78 C28 62 31 47 39 35 L41 19 L50 26 C63 24 75 34 80 47 C82 53 78 58 72 56 L61 52 C58 60 62 69 70 78 Z"/>'],
    ['d', '<path d="M45 31 C40 42 38 54 40 66"/>'],
    ['e', '<circle cx="58" cy="36" r="3.4"/>'],
  ],
  3: [ // bishop
    ['o', '<rect x="26" y="77" width="48" height="10" rx="4"/>'],
    ['o', '<path d="M36 78 C38 68 42 62 43 57 H57 C58 62 62 68 64 78 Z"/>'],
    ['o', '<rect x="36" y="51" width="28" height="7" rx="3.5"/>'],
    ['o', '<path d="M50 17 C62 27 66 39 60 52 H40 C34 39 38 27 50 17 Z"/>'],
    ['d', '<path d="M55 28 L47 39"/>'],
    ['o', '<circle cx="50" cy="12" r="4.5"/>'],
  ],
  4: [ // rook
    ['o', '<rect x="24" y="77" width="52" height="10" rx="4"/>'],
    ['o', '<path d="M32 78 L35 45 H65 L68 78 Z"/>'],
    ['o', '<path d="M28 45 V22 H38 V30 H45 V22 H55 V30 H62 V22 H72 V45 Z"/>'],
    ['d', '<path d="M36 62 H64"/>'],
  ],
  5: [ // queen
    ['o', '<rect x="24" y="77" width="52" height="10" rx="4"/>'],
    ['o', '<path d="M32 78 L20 33 L35 52 L37 26 L46 50 L50 22 L54 50 L63 26 L65 52 L80 33 L68 78 Z"/>'],
    ['d', '<path d="M33 66 H67"/>'],
    ['o', '<circle cx="20" cy="30" r="4.5"/>'], ['o', '<circle cx="37" cy="23" r="4.5"/>'], ['o', '<circle cx="50" cy="18" r="4.5"/>'],
    ['o', '<circle cx="63" cy="23" r="4.5"/>'], ['o', '<circle cx="80" cy="30" r="4.5"/>'],
  ],
  6: [ // king
    ['o', '<path d="M46.5 12 H53.5 V20 H60 V27 H53.5 V40 H46.5 V27 H40 V20 H46.5 Z"/>'],
    ['o', '<rect x="24" y="77" width="52" height="10" rx="4"/>'],
    ['o', '<path d="M33 78 C29 65 25 54 27 46 C29 37 40 36 44 42 L50 49 L56 42 C60 36 71 37 73 46 C75 54 71 65 67 78 Z"/>'],
    ['d', '<path d="M34 66 H66"/>'],
  ],
};
const PIECE_COLORS = {
  w: { fill: '#fbf7ec', stroke: '#2a2731', detail: '#2a2731' },
  b: { fill: '#34303c', stroke: '#111015', detail: '#d9d1c1' },
};
const _pieceCache = {};
function pieceSvg(p) {
  if (_pieceCache[p]) return _pieceCache[p];
  const c = PIECE_COLORS[p & 8 ? 'b' : 'w'];
  let s = '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">';
  for (const [k, shape] of PIECE_PARTS[p & 7]) {
    const st = k === 'o' ? `fill="${c.fill}" stroke="${c.stroke}" stroke-width="3.5" stroke-linejoin="round"`
      : k === 'e' ? `fill="${c.detail}"` : `fill="none" stroke="${c.detail}" stroke-width="3" stroke-linecap="round"`;
    s += shape.replace(/^<(\w+)/, `<$1 ${st}`);
  }
  return (_pieceCache[p] = s + '</svg>');
}

// Small DOM helper
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(3)) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}

// Who controls each square: 'me', 'opp', 'x' (both) or null
function controlMap(pos, me) {
  const out = new Array(64).fill(null);
  for (let s = 0; s < 64; s++) {
    const a = attackersOn(pos.board, s, me).length, b = attackersOn(pos.board, s, me ^ 8).length;
    out[s] = a && b ? 'x' : a ? 'me' : b ? 'opp' : null;
  }
  return out;
}

const HOW_MOVES = {
  1: 'Pawns move straight forward (two squares on their first move) and capture one square diagonally forward.',
  2: 'Knights move in an L: two squares one way, then one square to the side.',
  3: 'Bishops move diagonally, and they can\'t jump over pieces.',
  4: 'Rooks move in straight lines, and they can\'t jump over pieces.',
  5: 'The queen moves in straight lines or diagonals, and she can\'t jump over pieces.',
  6: 'The king moves one square in any direction.',
};

// Why a move isn't allowed, in plain words (or null)
function explainIllegal(pos, from, to) {
  const b = pos.board, p = b[from];
  if (!p || from === to) return null;
  const me = p & 8, t = p & 7, opp = me ^ 8;
  if (b[to] && (b[to] & 8) === me) return null;
  if (t === KING && (from >> 3) === (to >> 3) && Math.abs(to - from) === 2) {
    if (pos.inCheck(me)) return 'You can\'t castle while your king is in check.';
    const dir = to > from ? 1 : -1, rookSq = dir > 0 ? from + 3 : from - 4;
    const bit = me === WHITE ? (dir > 0 ? 1 : 2) : (dir > 0 ? 4 : 8);
    if (b[rookSq] !== (me | ROOK) || !(pos.castling & bit)) return 'Your king or that rook has already moved, so you can\'t castle that way anymore.';
    for (let s = from + dir; s !== rookSq; s += dir) if (b[s]) return 'You can\'t castle while pieces stand between the king and the rook.';
    for (const s of [from + dir, from + 2 * dir]) {
      const a = attackersOn(b, s, opp);
      if (a.length) return `Your king can't castle through or into check: ${thePiece(pos, a[0])} attacks ${sqName(s)}.`;
    }
  }
  const pseudo = pos.turn === me ? pos.genMoves().filter(m => m.from === from && m.to === to) : [];
  if (pseudo.length) {
    const after = pos.clone(); after.make(pseudo[0]);
    const k = after.kings[me >> 3];
    const att = k >= 0 ? attackersOn(after.board, k, opp) : [];
    if (!att.length) return null;
    if (t === KING) return `Your king can't move to ${sqName(to)}: ${thePiece(after, att[0])} attacks that square.`;
    if (pos.inCheck(me)) {
      const ch = pos.checkers(me);
      return `You're in check from ${thePiece(pos, ch[0])}. Your move has to stop that attack: move the king, block, or capture the attacker.`;
    }
    return `Your ${pName(p)} is pinned: moving it would leave your king open to ${thePiece(after, att[0])}.`;
  }
  if (pos.turn === me && pos.inCheck(me)) {
    const ch = pos.checkers(me);
    return `A ${pName(p)} can't move there. Also, you're in check from ${thePiece(pos, ch[0])}, so your move has to deal with that.`;
  }
  return `A ${pName(p)} can't move there. ${HOW_MOVES[t]}`;
}

const NS = 'http://www.w3.org/2000/svg';
const REDUCED_MOTION = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

class Board {
  constructor() {
    this.orient = WHITE;
    this.pos = null;
    this.marks = {};
    this.handlers = {};
    this.el = h('div', { class: 'board' });
    this.sqLayer = h('div', { class: 'squares', role: 'group', 'aria-label': 'Chess board. Use the arrow keys to move between squares.' });
    this.pcLayer = h('div', { class: 'pieces' });
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('viewBox', '0 0 800 800');
    this.svg.setAttribute('class', 'arrows');
    this.svg.setAttribute('aria-hidden', 'true');
    this.overlay = h('div', { class: 'board-overlay' });
    this.el.append(this.sqLayer, this.pcLayer, this.svg, this.overlay);
    this.squares = [];
    for (let i = 0; i < 64; i++) {
      const b = h('button', { class: 'sq', type: 'button', tabindex: '-1' });
      b.dataset.sq = i;
      b.addEventListener('click', e => { if (e.detail === 0 && this.handlers.tap) this.handlers.tap(i); });
      b.addEventListener('keydown', e => this._key(e, i));
      this.squares.push(b);
      this.sqLayer.append(b);
    }
    this.focusSq = 12;
    this.el.addEventListener('pointerdown', e => this._down(e));
    this._mv = e => this._move(e);
    this._up = e => this._release(e);
    this._layout();
  }
  setOrient(o) { this.orient = o; this._layout(); this.render(); }
  _layout() {
    for (let s = 0; s < 64; s++) {
      const [r, c] = this.rc(s);
      this.squares[s].style.gridRow = r + 1;
      this.squares[s].style.gridColumn = c + 1;
    }
    this.squares.forEach((b, s) => b.setAttribute('tabindex', s === this.focusSq ? '0' : '-1'));
  }
  rc(s) { const f = s & 7, r = s >> 3; return this.orient === WHITE ? [7 - r, f] : [r, 7 - f]; }
  sqAt(x, y) {
    const R = this.sqLayer.getBoundingClientRect();
    const c = Math.floor((x - R.left) / R.width * 8), r = Math.floor((y - R.top) / R.height * 8);
    if (c < 0 || c > 7 || r < 0 || r > 7) return -1;
    return this.orient === WHITE ? (7 - r) * 8 + c : r * 8 + (7 - c);
  }
  _key(e, s) {
    const dirs = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const far = (e.key === 'Home') === (this.orient === WHITE) ? 0 : 7;
      this._focus((s >> 3) * 8 + far);
      return;
    }
    const d = dirs[e.key];
    if (!d) return;
    e.preventDefault();
    let dr = d[0], df = d[1];
    if (this.orient === BLACK) { dr = -dr; df = -df; }
    const r = Math.min(7, Math.max(0, (s >> 3) + dr)), f = Math.min(7, Math.max(0, (s & 7) + df));
    this._focus(r * 8 + f);
  }
  _focus(sq) {
    this.focusSq = sq;
    this.squares.forEach((b, i) => b.setAttribute('tabindex', i === sq ? '0' : '-1'));
    this.squares[sq].focus();
  }
  _down(e) {
    if (e.button !== 0 || this.overlay.classList.contains('on')) return;
    const sq = this.sqAt(e.clientX, e.clientY);
    if (sq < 0) return;
    e.preventDefault();
    this.press = { sq, x: e.clientX, y: e.clientY, drag: false, id: e.pointerId };
    window.addEventListener('pointermove', this._mv);
    window.addEventListener('pointerup', this._up);
    window.addEventListener('pointercancel', this._up);
  }
  _move(e) {
    const p = this.press;
    if (!p || e.pointerId !== p.id) return;
    if (!p.drag) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 7) return;
      if (!this.handlers.canDrag || !this.handlers.canDrag(p.sq)) return;
      p.drag = true;
      if (this.handlers.dragStart) this.handlers.dragStart(p.sq);
      this.hidden = p.sq;
      this.render();
      this.ghost = h('div', { class: 'piece ghost', html: pieceSvg(this.pos.board[p.sq]) });
      this.el.append(this.ghost);
    }
    const R = this.el.getBoundingClientRect();
    this.ghost.style.left = (e.clientX - R.left) + 'px';
    this.ghost.style.top = (e.clientY - R.top) + 'px';
    const over = this.sqAt(e.clientX, e.clientY);
    if (over !== this.overSq) { this.overSq = over; this.squares.forEach((b, i) => b.classList.toggle('over', i === over)); }
  }
  _release(e) {
    const p = this.press;
    if (!p || e.pointerId !== p.id) return;
    window.removeEventListener('pointermove', this._mv);
    window.removeEventListener('pointerup', this._up);
    window.removeEventListener('pointercancel', this._up);
    this.press = null;
    if (p.drag) {
      if (this.ghost) this.ghost.remove();
      this.ghost = null; this.hidden = -1; this.overSq = -1;
      this.squares.forEach(b => b.classList.remove('over'));
      const to = e.type === 'pointercancel' ? -1 : this.sqAt(e.clientX, e.clientY);
      this.render();
      if (this.handlers.drop) this.handlers.drop(p.sq, to);
    } else if (e.type !== 'pointercancel' && this.handlers.tap) {
      this.handlers.tap(p.sq);
    }
  }
  // anim: list of [from, to] pairs to slide
  render(anim) {
    const m = this.marks || {}, b = this.pos ? this.pos.board : new Int8Array(64);
    const lanterns = new Map((m.lanterns || []).map(x => [x.sq, x]));
    const dots = new Map((m.dots || []).map(x => [x.sq, x]));
    const rings = {};
    for (const r of m.rings || []) (rings[r.sq] = rings[r.sq] || []).push(r.c || 'a');
    for (let s = 0; s < 64; s++) {
      const el = this.squares[s], [row, col] = this.rc(s);
      let cls = 'sq ' + (isLightSquare(s) ? 'l' : 'd');
      if (m.last && (m.last[0] === s || m.last[1] === s)) cls += ' last';
      if (m.control && m.control[s]) cls += ' ctl-' + m.control[s];
      if (m.atk && m.atk.has(s)) cls += ' atk';
      if (m.tint && m.tint[s]) cls += ' t-' + m.tint[s];
      if (m.check === s) cls += ' check';
      if (m.sel === s) cls += ' sel';
      if (this.overSq === s) cls += ' over';
      el.className = cls;
      let inner = '';
      if (col === 0) inner += `<span class="cr">${(s >> 3) + 1}</span>`;
      if (row === 7) inner += `<span class="cf">${FILES[s & 7]}</span>`;
      if (m.names) inner += `<span class="nm">${sqName(s)}</span>`;
      const ln = lanterns.get(s);
      if (ln) inner += `<span class="lantern${ln.lit ? ' lit' : ''}"></span>`;
      if (rings[s]) for (const c of rings[s]) inner += `<span class="ring ${c}"></span>`;
      const d = dots.get(s);
      if (d) inner += `<span class="dot${d.cap ? ' cap' : ''}${d.bad ? ' bad' : d.cost ? ' cost' : d.trade ? ' trade' : d.good ? ' good' : ''}"></span>`;
      if (m.label && m.label[s]) inner += `<span class="mk">${m.label[s]}</span>`;
      el.innerHTML = inner;
      let label = sqName(s);
      if (b[s]) label += ', ' + colorName(b[s] & 8) + ' ' + pName(b[s]);
      if (d) label += d.cap ? ', can capture' : ', can move here';
      if (ln) label += ln.lit ? ', lantern lit' : ', lantern';
      el.setAttribute('aria-label', label);
    }
    // pieces
    this.pcLayer.textContent = '';
    const els = {};
    for (let s = 0; s < 64; s++) {
      if (!b[s]) continue;
      const [row, col] = this.rc(s);
      const d = document.createElement('div');
      d.className = 'piece' + (s === this.hidden ? ' hide' : '') + (m.fade && m.fade.includes(s) ? ' faded' : '');
      d.style.left = col * 12.5 + '%';
      d.style.top = row * 12.5 + '%';
      d.innerHTML = pieceSvg(b[s]);
      this.pcLayer.append(d);
      els[s] = d;
    }
    if (anim && !REDUCED_MOTION) {
      for (const [f, t] of anim) {
        const d = els[t];
        if (!d || f === t) continue;
        const [r1, c1] = this.rc(f), [r2, c2] = this.rc(t);
        d.style.transform = `translate(${(c1 - c2) * 100}%, ${(r1 - r2) * 100}%)`;
        d.getBoundingClientRect();
        d.classList.add('anim');
        d.style.transform = '';
      }
    }
    // arrows
    let svg = '';
    for (const a of m.arrows || []) {
      const [f, t, c] = a;
      if (f < 0 || t < 0 || f === t || f == null || t == null) continue;
      const [r1, c1] = this.rc(f), [r2, c2] = this.rc(t);
      svg += arrowShape(c1 * 100 + 50, r1 * 100 + 50, c2 * 100 + 50, r2 * 100 + 50, c || 'g');
    }
    this.svg.innerHTML = svg;
  }
  askPromotion(color) {
    return new Promise(res => {
      const close = v => { this.overlay.classList.remove('on'); this.overlay.textContent = ''; res(v); };
      const box = h('div', { class: 'promo', role: 'dialog', 'aria-label': 'Choose a piece' },
        h('p', null, 'Promote your pawn to:'),
        h('div', { class: 'promo-row' }, [QUEEN, ROOK, BISHOP, KNIGHT].map(t =>
          h('button', { type: 'button', class: 'promo-btn', 'aria-label': PIECE_NAMES[t], title: cap(PIECE_NAMES[t]), html: pieceSvg(color | t), onclick: () => close(t) }))),
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => close(0) }, 'Cancel'));
      this.overlay.textContent = '';
      this.overlay.append(box);
      this.overlay.classList.add('on');
      const first = box.querySelector('.promo-btn');
      if (first) first.focus();
    });
  }
}

function arrowShape(x1, y1, x2, y2, c) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len, px = -uy, py = ux;
  const s0 = 16, end = len - 6, head = 34, w = 8, hw = 22;
  const P = (d, o) => `${(x1 + ux * d + px * o).toFixed(1)},${(y1 + uy * d + py * o).toFixed(1)}`;
  const pts = [P(s0, w), P(end - head, w), P(end - head, hw), P(end, 0), P(end - head, -hw), P(end - head, -w), P(s0, -w)];
  return `<polygon class="arr arr-${c}" points="${pts.join(' ')}"/>`;
}

// Tap-to-move and drag-to-move for one side
class MoveInput {
  constructor(board, o) {
    this.board = board; this.o = o; this.sel = -1; this.dots = [];
    board.handlers = {
      tap: sq => this.tap(sq),
      drop: (f, t) => this.drop(f, t),
      canDrag: sq => this.canDrag(sq),
      dragStart: sq => this.select(sq),
    };
  }
  pos() { return this.o.getPos(); }
  legal() { return this.o.legal ? this.o.legal() : this.pos().legalMoves(); }
  side() { return this.o.side(); }
  canDrag(sq) { const p = this.pos().board[sq]; return this.o.canMove() && !!p && (p & 8) === this.side(); }
  select(sq) {
    this.sel = sq;
    const uniq = new Map();
    for (const m of this.legal()) if (m.from === sq && !uniq.has(m.to)) uniq.set(m.to, m);
    const ms = [...uniq.values()];
    const pos = this.pos();
    this.dots = ms.map(m => ({ sq: m.to, cap: !!m.captured, bad: false }));
    if (this.o.safeDots && this.o.safeDots() && ms.length) {
      const cl = classifyMoves(pos, ms, this.side());
      cl.forEach((c, i) => {
        this.dots[i].bad = c.unsafe && !c.cost;
        this.dots[i].cost = !!c.cost;
        this.dots[i].trade = !!c.trade;
        this.dots[i].good = !c.unsafe && !c.trade;
        this.dots[i].why = c.why;
      });
    }
    this.o.onChange();
  }
  clear() { this.sel = -1; this.dots = []; this.o.onChange(); }
  marks(m) { if (this.sel >= 0) { m.sel = this.sel; m.dots = this.dots; } return m; }
  tap(sq) {
    if (this.o.onTapFirst && this.o.onTapFirst(sq)) return;
    if (!this.o.canMove()) { if (this.o.onBlocked) this.o.onBlocked(sq); return; }
    const pos = this.pos(), p = pos.board[sq], me = this.side();
    if (this.sel >= 0) {
      if (sq === this.sel) return this.clear();
      const ms = this.legal().filter(m => m.from === this.sel && m.to === sq);
      if (ms.length) return this.finish(ms, true);
      if (p && (p & 8) === me) return this.select(sq);
      const why = explainIllegal(pos, this.sel, sq);
      this.clear();
      if (why && this.o.onIllegal) this.o.onIllegal(why);
      return;
    }
    if (p && (p & 8) === me) this.select(sq);
    else if (this.o.onOther) this.o.onOther(sq);
  }
  drop(from, to) {
    if (!this.o.canMove()) return;
    if (to < 0 || to === from) { if (this.sel !== from) this.select(from); return; }
    const ms = this.legal().filter(m => m.from === from && m.to === to);
    if (ms.length) return this.finish(ms, false);
    const why = explainIllegal(this.pos(), from, to);
    this.clear();
    if (why && this.o.onIllegal) this.o.onIllegal(why);
  }
  async finish(ms, animate) {
    let m = ms[0];
    if (ms.length > 1 || m.promo) {
      const t = await this.board.askPromotion(m.piece & 8);
      if (!t) { this.clear(); return; }
      m = ms.find(x => x.promo === t) || ms[0];
    }
    this.sel = -1; this.dots = [];
    this.o.onMove(m, animate);
  }
}

function moveAnim(m) {
  const a = [[m.from, m.to]];
  if (m.flags & FLAG_CASTLE) {
    const k = m.to > m.from;
    a.push(k ? [m.from + 3, m.from + 1] : [m.from - 4, m.from - 1]);
  }
  return a;
}
