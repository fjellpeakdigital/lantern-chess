'use strict';
// ---------------------------------------------------------------------------
// Thinking somewhere else
//
// The search blocks whoever runs it. On the page's own thread that means up to
// 1.8 seconds per move where nothing animates, scrolling is dead and taps do
// nothing -- which a child reads as a crash rather than as thinking. Measured
// on a fast Windows desktop, so it is not a slow-Chromebook problem: each
// level caps its own thinking time, so a slow machine does not freeze for
// longer, it just does not see as far in the time it has.
//
// Setting up a Danger hunt position is far worse: it plays out a whole game
// between two weak levels and can take fifteen seconds.
//
// So the slow jobs run in Workers, built from a Blob with the engine's source
// carried along as a string. A worker loaded from a second file would not
// survive being copied onto a USB stick, and one file is the whole point.
//
// Two lanes, because a worker takes one message at a time. The Danger hunt's
// fifteen-second job would otherwise sit in front of the move the player is
// waiting for, and the fix for a frozen screen would have made a worse one.
//
// Only moves cross between threads, as four characters of UCI. Nothing
// re-creates a Position from a structured clone, so there is no shape to keep
// in step on either side.
//
// Everything here falls back to running on the page's own thread. Workers can
// be refused, and a frozen app is still better than no app.
// ---------------------------------------------------------------------------

// build.js replaces this with the engine, search and coach sources.
const ENGINE_SRC = '';

const WORKER_TAIL = `
self.onmessage = function (e) {
  var d = e.data, out = null, err = null;
  try {
    if (d.job === 'move') {
      var m = chooseMove(new Position(d.fen), d.level, Math.random, d.keys || null);
      out = m ? uci(m) : null;
    } else if (d.job === 'hint') {
      var hm = hintMove(new Position(d.fen), d.me, d.keys || null);
      out = hm ? uci(hm) : null;
    } else if (d.job === 'hunt') {
      out = huntFen(d.kind, Math.random);
    }
  } catch (ex) { err = String((ex && ex.message) || ex); }
  self.postMessage({ id: d.id, out: out, err: err });
};
`;

// A job that has not answered in this long is not going to. Generous, because
// a hunt position legitimately takes many seconds on a slow machine; the point
// is only that a wedged worker can never hang the app for good.
const THINK_TIMEOUT = 90000;

// Moves and hints go in 'main'; the long Danger hunt job goes in 'bg'.
const laneFor = job => (job === 'hunt' ? 'bg' : 'main');

const Think = {
  lanes: new Map(),
  waiting: new Map(),
  nextId: 1,

  lane(name) {
    let L = this.lanes.get(name);
    if (!L) { L = { worker: null, url: null, broken: false }; this.lanes.set(name, L); }
    if (L.worker || L.broken || !ENGINE_SRC) return L;
    try {
      if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) throw new Error('no worker');
      const blob = new Blob([ENGINE_SRC, WORKER_TAIL], { type: 'text/javascript' });
      L.url = URL.createObjectURL(blob);
      const w = new Worker(L.url);
      w.onmessage = e => {
        const d = e.data || {};
        const job = this.waiting.get(d.id);
        if (!job) return;
        this.waiting.delete(d.id);
        clearTimeout(job.timer);
        if (d.err) job.reject(new Error(d.err)); else job.resolve(d.out);
      };
      // Either it never really started, or it has just died.
      w.onerror = () => this.drop(name, true);
      L.worker = w;
    } catch (e) {
      L.broken = true;
      L.worker = null;
    }
    return L;
  },

  // Let go of a lane. Everyone waiting on it is rejected rather than left
  // hanging, so they fall back to the page's own thread.
  drop(name, broken) {
    const L = this.lanes.get(name);
    if (!L) return;
    if (broken) L.broken = true;
    try { if (L.worker) L.worker.terminate(); } catch (e) {}
    L.worker = null;
    if (L.url) { try { URL.revokeObjectURL(L.url); } catch (e) {} L.url = null; }
    for (const [id, job] of [...this.waiting]) {
      if (job.lane !== name) continue;
      this.waiting.delete(id);
      clearTimeout(job.timer);
      job.reject(new Error('worker stopped'));
    }
  },

  // Warm the move lane up, so the first move of a game does not also pay for
  // parsing the engine a second time.
  start() { this.lane('main'); },

  ask(msg) {
    return new Promise((resolve, reject) => {
      const name = laneFor(msg.job);
      const L = this.lane(name);
      if (!L.worker) return reject(new Error('no worker'));
      const id = this.nextId++;
      const timer = setTimeout(() => {
        if (!this.waiting.has(id)) return;
        this.waiting.delete(id);
        reject(new Error('timed out'));
      }, THINK_TIMEOUT);
      this.waiting.set(id, { resolve, reject, timer, lane: name });
      try {
        L.worker.postMessage(Object.assign({ id }, msg));
      } catch (e) {
        this.waiting.delete(id);
        clearTimeout(timer);
        reject(e);
      }
    });
  },
};

// The computer's move: a move belonging to the position passed in, or null
// when there is nothing to play.
async function thinkMove(pos, level, keys) {
  try {
    const u = await Think.ask({ job: 'move', fen: pos.fen(), level, keys: keys || null });
    if (u === null) return null;
    const m = pos.moveFromUci(u);
    if (m) return m;
  } catch (e) { /* no worker, or it died: think here instead */ }
  return chooseMove(pos.clone(), level, Math.random, keys);
}

// A hint. The search happens in the worker; the wording is put together here,
// where it costs nothing.
async function thinkHint(pos, me, keys) {
  try {
    const u = await Think.ask({ job: 'hint', fen: pos.fen(), me, keys: keys || null });
    if (u === null) return null;
    const m = pos.moveFromUci(u);
    if (m) return explainMove(pos, m, me);
  } catch (e) { /* fall through */ }
  return getHint(pos, me, keys);
}

// A position for the Danger hunt, as a FEN.
async function thinkHunt(kind) {
  try {
    return await Think.ask({ job: 'hunt', kind });
  } catch (e) { /* fall through */ }
  return huntFen(kind, Math.random);
}
