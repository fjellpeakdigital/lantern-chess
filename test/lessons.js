// Checks every lesson step: positions load, move tasks have answers, targets are reachable.
const E = require('./load')(['engine.js','search.js','coach.js','lessons.js']);
let bad = 0;
function fail(where, msg){ console.log('FAIL', where, msg); bad++; }
for (const u of E.UNITS) for (const l of u.lessons) l.steps.forEach((s, i) => {
  const where = `${u.id}/${l.id}#${i+1}`;
  let pos;
  try { pos = new E.Position(s.fen); } catch (e) { return fail(where, 'bad fen ' + e); }
  const t = s.task;
  if (!t) return fail(where, 'no task');
  if (!s.text && !t.q && t.type !== 'name' && t.type !== 'find') fail(where, 'no text');
  if (t.type === 'move') {
    const me = pos.turn;
    const legal = pos.legalMoves();
    const pass = legal.filter(m => !E.gradeMove(pos, m, me, t.rules, t.params || {})).map(m => pos.san(m, legal));
    const failing = legal.filter(m => E.gradeMove(pos, m, me, t.rules, t.params || {})).slice(0, 4).map(m => pos.san(m, legal) + ': ' + E.gradeMove(pos, m, me, t.rules, t.params || {}).msg);
    console.log(where, 'pass:', pass.join(' '));
    if (!pass.length) fail(where, 'no passing move');
    if (pass.length === legal.length && legal.length > 4) fail(where, 'every move passes');
    if (process.env.V) failing.forEach(f => console.log('   x', f));
  } else if (t.type === 'targets') {
    const par = E.targetsPar(s.fen, t.targets);
    console.log(where, 'targets', t.targets.join(','), 'par', par);
    if (par == null) fail(where, 'unreachable');
  } else if (t.type === 'pick' || t.type === 'squares') {
    const a = E.answerSquares(pos, t.answer).map(E.sqName);
    console.log(where, t.type, JSON.stringify(t.answer), '->', a.join(','));
    if (!a.length) fail(where, 'empty answer');
  } else if (t.type === 'choice') {
    if (t.options.filter(o => o.ok).length !== 1) fail(where, 'choice needs exactly one ok');
  } else if (t.type === 'predict') {
    if (t.options.filter(o => o.ok).length !== 1) fail(where, 'predict needs exactly one ok');
    const legal = pos.legalMoves();
    const plain = x => String(x).replace(/[+#]/g, '');
    const mv = legal.find(m => plain(pos.san(m, legal)) === plain(t.move));
    if (!mv) return fail(where, 'predict move not legal: ' + t.move);
    let line = t.move;
    if (t.reply) {
      const a2 = pos.clone(); a2.make(mv);
      const rl = a2.legalMoves();
      if (!rl.find(m => plain(a2.san(m, rl)) === plain(t.reply))) return fail(where, 'predict reply not legal: ' + t.reply);
      line += ' ' + t.reply;
    }
    console.log(where, 'predict', line);
  } else if (t.type === 'play') {
    console.log(where, 'play', t.goal, 'level', t.level, 'max', t.maxMoves);
  } else if (!['info','find','name'].includes(t.type)) fail(where, 'unknown type ' + t.type);
});
console.log(bad ? bad + ' problems' : 'ALL LESSON STEPS OK');
process.exitCode = bad ? 1 : 0;
