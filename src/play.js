// ---------------------------------------------------------------------------
// Lantern Chess: a game against the computer, with the coach watching
// ---------------------------------------------------------------------------

// Saved in the browser; falls back to memory where storage is blocked.
//
// Opening the page straight from a USB stick gives it a file:// address, and
// browsers do not agree on whether storage works there: Chrome usually allows
// it, Firefox refuses, and the standard leaves it undefined. So the app probes
// storage once at startup and tells the player when nothing will be kept,
// instead of quietly losing their lessons the next time they open it.
const STORE_PREFIX = 'lantern-chess:';
const STORE_KEYS = ['settings', 'done', 'game', 'game2', 'play-prefs', 'friend-prefs', 'best-squares', 'best-hunt', 'scen-done', 'days'];
const store = {
  mem: {},
  ok: null, // null until probed, then true or false
  // Writes and reads back a throwaway key: the only way to be sure.
  probe() {
    if (this.ok !== null) return this.ok;
    try {
      const t = STORE_PREFIX + 'probe';
      localStorage.setItem(t, 'ok');
      this.ok = localStorage.getItem(t) === 'ok';
      localStorage.removeItem(t);
    } catch (e) { this.ok = false; }
    return this.ok;
  },
  get(k, d) {
    try { const v = localStorage.getItem(STORE_PREFIX + k); if (v != null) return JSON.parse(v); } catch (e) { /* blocked */ }
    return k in this.mem ? JSON.parse(this.mem[k]) : d;
  },
  set(k, v) { this.mem[k] = JSON.stringify(v); try { localStorage.setItem(STORE_PREFIX + k, this.mem[k]); } catch (e) { /* storage full or blocked */ } },
  del(k) { delete this.mem[k]; try { localStorage.removeItem(STORE_PREFIX + k); } catch (e) { /* ignore */ } },
  // Everything worth carrying to another computer, as a plain object.
  exportAll() {
    const out = {};
    for (const k of STORE_KEYS) { const v = this.get(k, undefined); if (v !== undefined) out[k] = v; }
    return out;
  },
  // Returns the number of keys restored, or -1 if the file was not ours.
  importAll(file) {
    if (!file || typeof file !== 'object' || file.app !== 'lantern-chess' || !file.data || typeof file.data !== 'object') return -1;
    let n = 0;
    for (const k of STORE_KEYS) if (Object.prototype.hasOwnProperty.call(file.data, k)) { this.set(k, file.data[k]); n++; }
    return n;
  },
};

// The shape written to a progress file. `version` lets a later release migrate.
const SAVE_VERSION = 1;
function progressFile() {
  return { app: 'lantern-chess', version: SAVE_VERSION, saved: new Date().toISOString(), data: store.exportAll() };
}
function progressFileName() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `lantern-chess-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}
const settings = Object.assign({ sound: true, theme: 'auto', names: false, danger: true, coming: false, safeDots: false, control: false }, store.get('settings', {}));
function saveSettings() { store.set('settings', settings); applyTheme(); }
function applyTheme() { document.documentElement.dataset.theme = settings.theme; }

const Sound = {
  ctx: null,
  play(kind) {
    if (!settings.sound) return;
    try {
      if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; this.ctx = new AC(); }
      const c = this.ctx;
      if (c.state === 'suspended') c.resume();
      const seq = {
        move: [[520, 0, 0.06, 'triangle', 0.10]],
        capture: [[330, 0, 0.09, 'triangle', 0.14], [220, 0.03, 0.08, 'sine', 0.10]],
        check: [[660, 0, 0.08, 'triangle', 0.10], [880, 0.09, 0.12, 'triangle', 0.10]],
        good: [[523, 0, 0.1, 'sine', 0.12], [659, 0.1, 0.1, 'sine', 0.12], [784, 0.2, 0.2, 'sine', 0.12]],
        bad: [[200, 0, 0.16, 'triangle', 0.12]],
        end: [[392, 0, 0.18, 'sine', 0.12], [523, 0.18, 0.3, 'sine', 0.12]],
      }[kind] || [];
      for (const [f, t, d, type, vol] of seq) {
        const o = c.createOscillator(), g = c.createGain();
        o.type = type; o.frequency.value = f;
        const t0 = c.currentTime + t;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        o.connect(g); g.connect(c.destination);
        o.start(t0); o.stop(t0 + d + 0.03);
      }
    } catch (e) { /* audio not available */ }
  },
};

function soundFor(m, after) {
  if (after.inCheck()) Sound.play('check');
  else if (m.captured) Sound.play('capture');
  else Sound.play('move');
}

const RESULT_TEXT = {
  stalemate: 'Stalemate: the side to move has no legal move and isn\'t in check. It\'s a draw.',
  insufficient: 'Draw: neither side has enough pieces left to checkmate.',
  fifty: 'Draw by the 50-move rule: 50 moves each with no capture and no pawn move.',
  repetition: 'Draw: the same position came up three times.',
};

// What a side could still checkmate with. A 'mate' challenge is lost the
// moment the piece that made it possible is captured, and saying which piece
// went is a different and more useful message than 'the game ended'.
function mateForce(pos, me) {
  let q = 0, r = 0, b = 0, n = 0, p = 0;
  for (let s = 0; s < 64; s++) {
    const x = pos.board[s];
    if (!x || (x & 8) !== me) continue;
    const t = x & 7;
    if (t === QUEEN) q++; else if (t === ROOK) r++; else if (t === BISHOP) b++;
    else if (t === KNIGHT) n++; else if (t === PAWN) p++;
  }
  if (q) return 'queen';
  if (r > 1) return 'rooks';
  if (r) return 'rook';
  if (p) return 'pawn';
  if (b > 1 || (b && n)) return 'pieces';
  return null;
}

// One game (or a lesson's mini game) against the computer
class PlaySession {
  constructor(o) {
    Object.assign(this, { level: 1, coach: 'guide', goal: null, maxMoves: 0, two: false, names: null, onChange() {}, onEnd() {}, onSave: null }, o);
    this.pos = new Position(o.fen || START_FEN);
    // Two players sharing one screen: whoever is to move is 'me'. Every rule
    // written for the single human side -- who may touch a piece, who gets
    // the hint, whose dangers the coach points out, what Take back undoes --
    // then follows the turn instead of one fixed colour, and the computer is
    // never asked for a move because its turn never arrives.
    if (this.two) Object.defineProperty(this, 'me', { get: () => this.pos.turn, configurable: true });
    this.startFen = this.pos.fen();
    this.force = mateForce(this.pos, this.me);
    this.history = [];
    this.keys = [this.pos.key()];
    this.thinking = false; this.warn = null; this.hint = null; this.notes = []; this.over = null;
    this.timers = []; this.dead = false; this.viewing = null; this.flash = null;
    this.input = new MoveInput(this.board, {
      getPos: () => this.pos,
      side: () => this.me,
      canMove: () => !this.over && !this.thinking && !this.warn && this.pos.turn === this.me && this.viewing == null,
      safeDots: () => settings.safeDots,
      onMove: (m, animate) => this.userMove(m, animate),
      onChange: () => this.changed(),
      onIllegal: why => { this.flash = { text: why, kind: 'bad' }; Sound.play('bad'); this.changed(); },
      onBlocked: () => { if (this.thinking) { this.flash = { text: 'The computer is thinking. Your turn is next.', kind: 'info' }; this.changed(); } },
      onTapFirst: () => { if (this.viewing != null) { this.viewing = null; this.changed(); return true; } return false; },
    });
  }
  replay(ucis) {
    for (const u of ucis) {
      const m = this.pos.moveFromUci(u);
      if (!m) break;
      const san = this.pos.san(m);
      this.pos.make(m);
      this.history.push({ move: m, san });
      this.keys.push(this.pos.key());
    }
    const st = this.pos.status(this.keys);
    if (st) this.setOver(st, this.history.length ? this.history[this.history.length - 1].move : null);
  }
  start() {
    if (this.over) { this.changed(); return; }
    if (this.pos.turn !== this.me) this.computerTurn();
    else { this.refreshNotes(); this.changed(); }
  }
  destroy() { this.dead = true; this.timers.forEach(clearTimeout); }
  changed() { if (!this.dead) this.onChange(this); }
  myMoveCount() { return this.history.filter((h, i) => this.moverOf(i) === this.me).length; }
  moverOf(i) { const first = this.startFen.split(' ')[1] === 'w' ? WHITE : BLACK; return i % 2 === 0 ? first : first ^ 8; }
  refreshNotes() {
    if (this.coach === 'off' || this.over || this.pos.turn !== this.me) { this.notes = []; return; }
    let last = null, prev = null;
    const n = this.history.length;
    if (n && this.moverOf(n - 1) !== this.me) {
      const hh = this.history[n - 1];
      prev = this.viewPosition(n - 2);
      last = { san: hh.san, move: hh.move };
    }
    try { this.notes = coachReport(this.pos, this.me, last, prev, { coming: settings.coming }); } catch (e) { this.notes = []; }
  }
  userMove(m, animate) {
    this.flash = null;
    if (this.coach === 'guide') {
      let w = null;
      try { w = checkMove(this.pos, m, this.me); } catch (e) { w = null; }
      if (w) { this.warn = { move: m, w }; Sound.play('bad'); this.changed(); return; }
    }
    this.play(m, animate);
  }
  acceptWarn() { const w = this.warn; if (!w) return; this.warn = null; this.play(w.move, true); }
  rejectWarn() { this.warn = null; this.changed(); }
  play(m, animate) {
    const legal = this.pos.legalMoves();
    const san = this.pos.san(m, legal);
    const mover = this.pos.turn;
    this.pos.make(m);
    this.history.push({ move: m, san });
    this.keys.push(this.pos.key());
    this.anim = animate ? moveAnim(m) : null;
    this.hint = null; this.input.sel = -1; this.input.dots = []; this.viewing = null;
    soundFor(m, this.pos);
    const st = this.pos.status(this.keys);
    this.checkGoal(m, mover, st);
    if (!this.over && st) this.setOver(st, m);
    if (this.over) { this.notes = []; Sound.play(this.over.win ? 'good' : 'end'); }
    else if (this.pos.turn !== this.me) this.computerTurn();
    else this.refreshNotes();
    if (this.onSave) this.onSave(this);
    this.changed();
    this.anim = null;
    if (this.over) this.onEnd(this);
  }
  nameOf(color) { return (this.names && this.names[color >> 3]) || colorName(color); }
  setOver(st, lastMove) {
    if (st === 'checkmate') {
      if (this.two) {
        // Somebody always wins a game between two people, so checkmate is
        // good news whichever way it falls: the fanfare plays either way and
        // the winner is named.
        const winner = this.pos.turn ^ 8;
        this.over = { st, win: true, winner, text: 'Checkmate! ' + this.nameOf(winner) + ' wins.' };
      } else {
        const iWon = this.pos.turn !== this.me;
        this.over = { st, win: iWon, text: iWon ? 'Checkmate! You win.' : 'Checkmate. The computer wins this one.' };
      }
    } else this.over = { st, win: false, draw: true, text: RESULT_TEXT[st] || 'The game is over.' };
  }
  checkGoal(m, mover, st) {
    if (!this.goal) return;
    const mine = mover === this.me;
    if (this.goal === 'promote') {
      if (mine && m.promo) { this.over = { st: 'goal', win: true, text: 'Your pawn made it!' }; return; }
      let pawns = 0; for (let s = 0; s < 64; s++) if (this.pos.board[s] === (this.me | PAWN)) pawns++;
      if (!pawns) { this.over = { st: 'goal', win: false, text: 'Your pawn was captured. Press Try again and race it straight up the board.' }; return; }
    }
    if (this.goal === 'mate') {
      if (st === 'checkmate' && mine) { this.over = { st: 'goal', win: true, text: 'Checkmate!' }; return; }
      if (st === 'stalemate') { this.over = { st: 'goal', win: false, text: 'Stalemate! Black\'s king isn\'t in check but has no legal move, so it\'s a draw. Before each move, make sure the king will still have a square to go to. Try again.' }; return; }
      if (!mateForce(this.pos, this.me)) {
        const lost = this.force || 'piece';
        this.over = { st: 'goal', win: false, text: lost === 'queen'
          ? 'Your queen was captured, so checkmate is impossible now. Keep her away from the enemy king unless your own king protects her. Try again.'
          : `Your ${lost} ${lost === 'rooks' || lost === 'pieces' ? 'are' : 'is'} gone, so checkmate is impossible now. Keep what you are mating with defended, or out of the enemy king's reach. Try again.` };
        return;
      }
      if (st) { this.over = { st: 'goal', win: false, text: (RESULT_TEXT[st] || 'The game ended.') + ' Try again.' }; return; }
    }
    if (this.maxMoves && mine && this.myMoveCount() >= this.maxMoves && !(this.goal === 'mate' && st === 'checkmate')) {
      this.over = { st: 'goal', win: false, text: `That's ${this.maxMoves} moves without reaching the goal. Try again. Press Hint whenever you're not sure.` };
    }
  }
  computerTurn() {
    this.thinking = true; this.notes = []; this.changed();
    const t0 = performance.now();
    const go = async () => {
      if (this.dead) return;
      let mv = null;
      // Off on another thread, so the board stays alive while it thinks.
      try { mv = await thinkMove(this.pos, this.level, this.keys); } catch (e) { mv = null; }
      // The player can leave or take back between asking and answering.
      if (this.dead) return;
      if (!mv) mv = this.pos.legalMoves()[0] || null;
      const wait = Math.max(0, 420 - (performance.now() - t0));
      this.timers.push(setTimeout(() => {
        if (this.dead) return;
        this.thinking = false;
        if (mv) this.play(mv, true); else this.changed();
      }, wait));
    };
    // The frame is only a chance to let "the computer is thinking" paint before
    // the search starts. It is not a promise: an occluded window, or a machine
    // that never composites, fires no frame at all -- and reports itself
    // visible while doing it, so there is nothing to listen for. Waiting only on
    // a frame leaves the computer thinking for ever and the game dead. Race it
    // against a timer, which always arrives.
    let started = false;
    const begin = () => { if (started) return; started = true; this.timers.push(setTimeout(go, 20)); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(begin);
    this.timers.push(setTimeout(begin, 120));
  }
  canTakeBack() { return !this.thinking && (this.two ? this.history.length > 0 : this.history.some((h, i) => this.moverOf(i) === this.me)); }
  takeBack() {
    if (!this.canTakeBack()) return;
    this.warn = null; this.over = null; this.hint = null; this.flash = null; this.viewing = null;
    this.input.sel = -1; this.input.dots = [];
    do {
      const hh = this.history.pop();
      this.pos.unmake(hh.move);
      this.keys.pop();
    } while (this.history.length && this.pos.turn !== this.me);
    this.refreshNotes();
    if (this.onSave) this.onSave(this);
    this.changed();
  }
  requestHint() {
    if (this.over || this.thinking || this.pos.turn !== this.me || this.viewing != null) return;
    if (this.hint && this.hint.stage === 1) { this.hint.stage = 2; this.changed(); return; }
    if (this.hint) return;
    this.hint = { stage: 0 };
    this.changed();
    this.timers.push(setTimeout(async () => {
      if (this.dead || !this.hint) return;
      let d = null;
      try { d = await thinkHint(this.pos, this.me, this.keys); } catch (e) { d = null; }
      // The hint may have been dismissed, or the screen left, while we waited.
      if (this.dead || !this.hint) return;
      this.hint = d ? { stage: 1, data: d } : null;
      this.changed();
    }, 40));
  }
  viewPosition(i) {
    // position after history[i] (i = -1: start)
    const p = new Position(this.startFen);
    for (let k = 0; k <= i; k++) p.make(this.history[k].move);
    return p;
  }
  boardMarks() {
    const m = { arrows: [], rings: [] };
    let pos = this.pos;
    if (this.viewing != null) {
      pos = this.viewPosition(this.viewing);
      const hh = this.history[this.viewing];
      if (hh) m.last = [hh.move.from, hh.move.to];
      if (pos.inCheck()) m.check = pos.kings[pos.turn >> 3];
      return { pos, m };
    }
    const n = this.history.length;
    if (this.warn) {
      pos = this.pos.clone(); pos.make(this.warn.move);
      m.last = [this.warn.move.from, this.warn.move.to];
      m.arrows.push(...(this.warn.w.arrows || []));
      if (pos.inCheck()) m.check = pos.kings[pos.turn >> 3];
      return { pos, m };
    }
    if (n) m.last = [this.history[n - 1].move.from, this.history[n - 1].move.to];
    if (pos.inCheck()) m.check = pos.kings[pos.turn >> 3];
    const myTurn = !this.over && pos.turn === this.me && !this.thinking;
    if (settings.control) m.control = controlMap(pos, this.me);
    if (myTurn && settings.danger) {
      for (const t of threatsTo(pos, this.me, 100)) { m.rings.push({ sq: t.sq, c: 'r' }); m.arrows.push([t.by, t.sq, 'r']); }
      for (const n2 of this.notes) if (n2.kind === 'danger' && n2.arrows) for (const a of n2.arrows) if (!m.arrows.some(x => x[0] === a[0] && x[1] === a[1])) m.arrows.push(a);
    }
    // Amber: not a loss yet, but one move away. Two at most -- the board has to
    // stay readable, and the rest are usually the same idea again.
    if (myTurn && settings.coming) {
      for (const c of comingThreats(pos, this.me).slice(0, 2)) {
        m.arrows.push([c.move.from, c.move.to, 'y']);
        for (const s of c.squares) if (!m.rings.some(r => r.sq === s && r.c === 'r')) m.rings.push({ sq: s, c: 'y' });
      }
    }
    if (this.focusNote) {
      const fnote = this.focusNote;
      const c = fnote.kind === 'danger' ? 'r' : fnote.kind === 'chance' ? 'g' : fnote.kind === 'coming' ? 'y' : 'b';
      const ring = (sq, col) => { if (!m.rings.some(r => r.sq === sq && r.c === col)) m.rings.push({ sq, c: col }); };
      for (const s of fnote.squares || []) ring(s, c);
      for (const s of fnote.shown || []) ring(s, 'g');
      for (const a of fnote.arrows || []) if (!m.arrows.some(x => x[0] === a[0] && x[1] === a[1])) m.arrows.push(a);
    }
    if (this.hint && this.hint.data) {
      const d = this.hint.data;
      if (this.hint.stage === 1) for (const s of d.focus || []) m.rings.push({ sq: s, c: 'b' });
      if (this.hint.stage === 2) m.arrows.push([d.move.from, d.move.to, 'b']);
    }
    if (settings.names) m.names = true;
    this.input.marks(m);
    return { pos, m };
  }
}

function capturedLists(pos, startFen) {
  const start = new Position(startFen);
  const count = b => { const c = new Array(16).fill(0); for (let s = 0; s < 64; s++) if (b[s]) c[b[s]]++; return c; };
  const a = count(start.board), z = count(pos.board);
  const out = { [WHITE]: [], [BLACK]: [] }; // pieces of that color that were captured
  for (const col of [WHITE, BLACK]) for (const t of [QUEEN, ROOK, BISHOP, KNIGHT, PAWN]) {
    let lost = a[col | t] - z[col | t];
    if (t !== PAWN && lost < 0) lost = 0; // promotions
    for (let i = 0; i < lost; i++) out[col].push(col | t);
  }
  return out;
}
