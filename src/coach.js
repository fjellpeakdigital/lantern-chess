// ---------------------------------------------------------------------------
// Lantern Chess: the coach. Spots danger, chances and plans, explains moves.
// ---------------------------------------------------------------------------
'use strict';

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const pName = p => PIECE_NAMES[p & 7];
const sameMove = (a, b) => a && b && a.from === b.from && a.to === b.to && (a.promo || 0) === (b.promo || 0);

// "your knight on f3" / "Black's knight on f3"
function descPiece(pos, sq, me) {
  const p = pos.board[sq];
  if (!p) return 'the square ' + sqName(sq);
  const owner = (p & 8) === me ? 'your' : colorName(p & 8) + "'s";
  return `${owner} ${pName(p)} on ${sqName(sq)}`;
}
// "the knight on f3"
function thePiece(pos, sq) { const p = pos.board[sq]; return p ? `the ${pName(p)} on ${sqName(sq)}` : sqName(sq); }

function joinWords(list) {
  if (list.length <= 1) return list.join('');
  return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
}

function lvaSquare(b, sq, side) {
  let best = -1, bv = Infinity;
  for (const s of attackersOn(b, sq, side)) { const v = VALUE[b[s] & 7]; if (v < bv) { bv = v; best = s; } }
  return best;
}

// Static exchange: net gain (centipawns) for `side` capturing on sq first.
function seeSwap(board, sq, side, firstFrom = -1) {
  const b = Int8Array.from(board);
  if (!b[sq]) return 0;
  const from = firstFrom >= 0 ? firstFrom : lvaSquare(b, sq, side);
  if (from < 0) return 0;
  const gain = [VALUE[b[sq] & 7]];
  let attacker = b[from]; b[from] = 0; b[sq] = attacker;
  let cur = side ^ 8, d = 0;
  for (;;) {
    d++;
    gain[d] = VALUE[attacker & 7] - gain[d - 1];
    const nf = lvaSquare(b, sq, cur);
    if (nf < 0) break;
    attacker = b[nf]; b[nf] = 0; b[sq] = attacker; cur ^= 8;
  }
  while (--d) gain[d - 1] = -Math.max(-gain[d - 1], gain[d]);
  return gain[0];
}

// The square a capture empties. Normally where the capturer lands; an en
// passant capture takes a pawn that is standing somewhere else.
function victimSquare(m) {
  if (!(m.flags & FLAG_EP)) return m.to;
  return m.to + ((m.piece & 8) === WHITE ? -8 : 8);
}

// Most material the side to move can win by capturing on `sq`, with best play
// from both sides. Unlike a static exchange this plays the captures out with
// real legal moves, so a pinned defender cannot recapture, a capture that comes
// with check wins the piece outright, and so on.
function exchangeOn(pos, sq, depth = 0) {
  if (depth > 10) return 0;
  let best = 0; // whoever is to move can always stop here
  for (const m of pos.legalMoves(true)) {
    if (m.to !== sq || !m.captured) continue;
    let g = VALUE[m.captured & 7];
    if (m.promo) g += VALUE[m.promo & 7] - VALUE[PAWN];
    pos.make(m);
    const v = g - exchangeOn(pos, sq, depth + 1);
    pos.unmake(m);
    if (v > best) best = v;
  }
  return best;
}

// Best the side to move can get by STARTING an exchange on `sq`, even when it
// only breaks even or costs them a little. exchangeOn() answers "can they win
// material here?", so it stops at zero -- and that hides an even swap, which is
// exactly the thing we want to be able to name. null when nothing attacks `sq`.
function captureOn(pos, sq) {
  let best = null;
  for (const m of pos.legalMoves(true)) {
    if (!m.captured || victimSquare(m) !== sq) continue;
    let g = VALUE[m.captured & 7];
    if (m.promo) g += VALUE[m.promo & 7] - VALUE[PAWN];
    pos.make(m);
    const v = g - exchangeOn(pos, m.to); // en passant lands away from the victim
    pos.unmake(m);
    if (best === null || v > best) best = v;
  }
  return best;
}

// Fallback for the one position we cannot play out: it is our move and we are
// in check, so the opponent cannot be handed the move to see what they'd take.
// Static exchange only -- blind to pins, but the check is the real news anyway.
function staticThreatsTo(pos, color, minGain) {
  const b = pos.board, them = color ^ 8, out = [];
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p || (p & 8) !== color || (p & 7) === KING) continue;
    const atk = attackersOn(b, s, them);
    if (!atk.length) continue;
    const gain = seeSwap(b, s, them);
    if (gain >= minGain) out.push({ sq: s, piece: p, gain, attackers: atk, defenders: attackersOn(b, s, color), by: lvaSquare(b, s, them) });
  }
  out.sort((a, b) => b.gain - a.gain);
  return out;
}

// Pieces of `color` that the other side can win material from by capturing.
function threatsTo(pos, color, minGain = 1) {
  const b = pos.board, them = color ^ 8;
  let nulled = false;
  if (pos.turn !== them) {
    if (pos.inCheck(pos.turn)) return staticThreatsTo(pos, color, minGain);
    pos.makeNull(); nulled = true;
  }
  // Every capture they have, grouped by the piece of ours it takes, keeping the
  // one that wins most. Playing it out is what makes pins and checks count.
  const found = new Map();
  for (const m of pos.legalMoves(true)) {
    if (!m.captured) continue;
    const sq = victimSquare(m);
    const p = b[sq];
    if (!p || (p & 8) !== color || (p & 7) === KING) continue;
    let g = VALUE[m.captured & 7];
    if (m.promo) g += VALUE[m.promo & 7] - VALUE[PAWN];
    pos.make(m);
    const gain = g - exchangeOn(pos, m.to);
    const defenders = gain >= minGain ? pos.legalMoves(true).filter(x => x.to === m.to && x.captured).map(x => x.from) : null;
    pos.unmake(m);
    const cur = found.get(sq);
    if (!cur) { found.set(sq, { gain, by: m.from, defenders, attackers: [m.from] }); continue; }
    if (!cur.attackers.includes(m.from)) cur.attackers.push(m.from);
    // Best capture wins; on a tie the cheapest attacker is the one they'd use.
    if (gain > cur.gain || (gain === cur.gain && VALUE[m.piece & 7] < VALUE[b[cur.by] & 7]))
      { cur.gain = gain; cur.by = m.from; cur.defenders = defenders; }
  }
  if (nulled) pos.unmakeNull();
  const out = [];
  for (const [sq, r] of found) {
    if (r.gain < minGain) continue;
    out.push({ sq, piece: b[sq], gain: r.gain, attackers: r.attackers, defenders: r.defenders || [], by: r.by });
  }
  out.sort((a, c) => c.gain - a.gain);
  return out;
}

// Danger that is one move away: the fork they are about to set up, the piece
// they are about to line up on. Pieces already in trouble are left out, because
// "Show danger" has those, and a move that simply hangs the piece it moves is
// not a threat -- the answer is to take it.
function comingThreats(pos, color, minGain = 100) {
  const them = color ^ 8;
  if (pos.turn !== color || pos.inCheck(color)) return [];
  const already = new Set(threatsTo(pos, color, minGain).map(t => t.sq));
  const out = [];
  pos.makeNull();
  const theirs = pos.legalMoves();
  for (const m of theirs) {
    // Taking a piece that is already hanging is what "Show danger" is drawing.
    // Warning about it again, on the same line in another colour, only crowds
    // the board: that square is dealt with before any of this matters.
    if (m.captured && already.has(victimSquare(m))) continue;
    pos.make(m);
    const hit = threatsTo(pos, color, minGain).filter(t => !already.has(t.sq));
    let keep = null;
    if (hit.length) {
      // They will not play a move that simply loses material, however much it
      // would threaten, because taking the piece both wins and ends the threat.
      const back = threatsTo(pos, them, 1).find(t => t.sq === m.to);
      if (!back || back.gain <= 0) keep = { squares: hit.map(t => t.sq), gain: hit.reduce((a, t) => Math.max(a, t.gain), 0) };
    }
    pos.unmake(m);
    // san() needs the position the move is played from, so it waits for the unmake
    if (keep) out.push(Object.assign({ move: m, san: pos.san(m, theirs) }, keep));
  }
  pos.unmakeNull();
  // Biggest piece at risk first: a knight about to attack your queen matters
  // more than a move that hits two pawns, even though the second is a fork.
  // Hitting two pieces breaks a tie, and then a check, because a check that
  // also hits something is the same idea shown more clearly.
  const chk = c => c.san.endsWith('+') ? 1 : 0;
  out.sort((a, b) => (b.gain - a.gain) || (b.squares.length - a.squares.length) || (chk(b) - chk(a)));
  const seen = new Set(), keep = [];
  for (const c of out) {
    const k = c.squares.slice().sort((x, y) => x - y).join(',');
    if (seen.has(k)) continue; // several moves often threaten the same thing
    seen.add(k); keep.push(c);
  }
  return keep;
}

// Moves that checkmate right now (for the side to move)
function matesInOne(pos) {
  const out = [];
  const legal = pos.legalMoves();
  for (const m of legal) {
    pos.make(m);
    const mate = pos.inCheck() && pos.legalMoves().length === 0;
    pos.unmake(m);
    if (mate) out.push({ move: m, san: pos.san(m, legal) });
  }
  return out;
}

// Mates the opponent could play if the side to move passed.
function mateThreats(pos) {
  if (pos.inCheck()) return [];
  pos.makeNull();
  const r = matesInOne(pos);
  pos.unmakeNull();
  return r;
}

// Valuable enemy targets attacked by the piece on sq.
function forkTargets(pos, sq) {
  const b = pos.board, p = b[sq];
  if (!p) return [];
  const them = (p & 8) ^ 8;
  const out = [];
  for (const t of attacksFrom(b, sq)) {
    const q = b[t];
    if (!q || (q & 8) !== them) continue;
    const qt = q & 7;
    if (qt === KING || VALUE[qt] > VALUE[p & 7] || attackersOn(b, t, them).length === 0) out.push(t);
  }
  return out;
}
function isFork(pos, sq) {
  const t = forkTargets(pos, sq);
  if (t.length < 2) return false;
  const p = pos.board[sq];
  // the forking piece shouldn't just be lost for free
  return seeSwap(pos.board, sq, (p & 8) ^ 8) <= 0 || t.some(x => (pos.board[x] & 7) === KING && attackersOn(pos.board, sq, (p & 8) ^ 8).length === 0);
}

// Pins against `color`'s pieces.
function pinsAgainst(pos, color) {
  const b = pos.board, them = color ^ 8, out = [];
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p || (p & 8) !== them) continue;
    const t = p & 7;
    if (t !== BISHOP && t !== ROOK && t !== QUEEN) continue;
    const d0 = t === BISHOP ? 4 : 0, d1 = t === ROOK ? 4 : 8;
    for (let d = d0; d < d1; d++) {
      let first = -1;
      for (const x of RAYS[s][d]) {
        const q = b[x];
        if (!q) continue;
        if (first < 0) {
          if ((q & 8) === color && (q & 7) !== KING) { first = x; continue; }
          break;
        }
        if ((q & 8) === color) {
          const qt = q & 7;
          // a pinned piece that can simply take the pinner isn't really stuck
          if (attacksFrom(b, first).includes(s)) break;
          if (qt === KING) out.push({ pinned: first, pinner: s, behind: x, absolute: true });
          else if (VALUE[qt] > VALUE[b[first] & 7] && (VALUE[qt] > VALUE[t] || attackersOn(b, x, color).length === 0))
            out.push({ pinned: first, pinner: s, behind: x, absolute: false });
        }
        break;
      }
    }
  }
  return out;
}

function passedPawns(pos, color) {
  const b = pos.board, out = [], enemyPawn = (color ^ 8) | PAWN, dir = color === WHITE ? 1 : -1;
  for (let s = 0; s < 64; s++) {
    if (b[s] !== (color | PAWN)) continue;
    const f = s & 7, r = s >> 3;
    let passed = true;
    for (let rr = r + dir; rr >= 0 && rr < 8 && passed; rr += dir)
      for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++)
        if (b[rr * 8 + ff] === enemyPawn) { passed = false; break; }
    if (passed) out.push(s);
  }
  return out;
}

function isEndgame(pos) {
  let np = 0, queens = 0;
  for (let s = 0; s < 64; s++) {
    const p = pos.board[s]; if (!p) continue;
    const t = p & 7;
    if (t === QUEEN) queens++;
    if (t !== PAWN && t !== KING) np += VALUE[t];
  }
  return np <= 1700 || (queens === 0 && np <= 2600);
}

function mobility(pos, sq) {
  const b = pos.board, p = b[sq], c = p & 8;
  return attacksFrom(b, sq).filter(t => !b[t] || (b[t] & 8) !== c).length;
}

// A plain-words version of a move: "knight to f3"
function moveWords(pos, m) {
  if (m.flags & FLAG_CASTLE) return m.to > m.from ? 'castled kingside' : 'castled queenside';
  let s = `${pName(m.piece)} to ${sqName(m.to)}`;
  if (m.captured) s = `${pName(m.piece)} takes ${pName(m.captured)} on ${sqName(m.to)}`;
  if (m.promo) s += `, promoting to a ${PIECE_NAMES[m.promo]}`;
  return s;
}

// ---------------------------------------------------------------------------
// Planning advice when nothing urgent is happening
// ---------------------------------------------------------------------------
function planTip(pos, me) {
  const b = pos.board, opp = me ^ 8, Opp = colorName(opp);
  const homeN = me === WHITE ? [1, 6] : [57, 62], homeB = me === WHITE ? [2, 5] : [58, 61];
  const undeveloped = [...homeN.filter(s => b[s] === (me | KNIGHT)), ...homeB.filter(s => b[s] === (me | BISHOP))];
  const kSq = pos.kings[me >> 3];
  const kingHome = me === WHITE ? 4 : 60;
  const castleBits = me === WHITE ? 3 : 12;
  const endgame = isEndgame(pos);
  const myMoves = pos.fullmove;

  if (!endgame && myMoves <= 14) {
    const center = me === WHITE ? [27, 28] : [35, 36];
    const centerPawn = center.some(s => b[s] === (me | PAWN));
    if (myMoves <= 4 && !centerPawn && pos.turn === me) {
      const pawnTo = pos.legalMoves().filter(m => (m.piece & 7) === PAWN && center.includes(m.to));
      if (pawnTo.length)
        return { kind: 'plan', title: 'Plan: take the center', text: `Nothing is under attack. Put a pawn in the center (${center.map(sqName).join(' or ')}). Center pawns give your pieces room to come out.`, squares: center };
    }
    if (undeveloped.length >= 2) {
      const names = undeveloped.map(s => `${pName(b[s])} on ${sqName(s)}`);
      return { kind: 'plan', title: 'Plan: develop your pieces', text: `Nothing is under attack, so bring out a new piece. Your ${joinWords(names)} haven't moved yet. Aim them at the center.`, squares: undeveloped };
    }
    if (kSq === kingHome && (pos.castling & castleBits)) {
      return { kind: 'plan', title: 'Plan: castle', text: 'Your pieces are getting out. Castle soon: it tucks your king into a corner and brings a rook toward the middle.', squares: [kSq] };
    }
    if (undeveloped.length === 1) {
      const s = undeveloped[0];
      return { kind: 'plan', title: 'Plan: finish developing', text: `Your ${pName(b[s])} on ${sqName(s)} is still at home. Find it a square where it helps.`, squares: [s] };
    }
  }

  const diff = pos.material(me) - pos.material(opp);
  const passed = passedPawns(pos, me);
  if (endgame && passed.length) {
    const most = passed.sort((a, c) => (me === WHITE ? (c >> 3) - (a >> 3) : (a >> 3) - (c >> 3)))[0];
    return { kind: 'plan', title: 'Plan: push your passed pawn', text: `Your pawn on ${sqName(most)} is a passed pawn: no ${Opp} pawn stands in its way. Push it toward promotion, and bring your king or rook to help it.`, squares: [most] };
  }
  if (endgame) {
    const kf = kSq & 7, kr = kSq >> 3;
    const central = kf >= 2 && kf <= 5 && kr >= 2 && kr <= 5;
    if (!central && kSq >= 0)
      return { kind: 'plan', title: 'Plan: use your king', text: 'With fewer pieces left, your king is safe enough to fight. March it toward the center, where it helps both attack and defense.', squares: [kSq] };
  }
  if (diff >= 3)
    return { kind: 'plan', title: 'Plan: trade down', text: `You're ahead by ${diff} point${diff === 1 ? '' : 's'}. Trade pieces when you can: with fewer pieces left, your extra material counts for more.` };
  if (diff <= -3)
    return { kind: 'plan', title: 'Plan: make chances', text: `You're behind by ${-diff} point${diff === -1 ? '' : 's'}. Avoid even trades and look for checks, captures and threats that make trouble.` };

  // rooks to open files
  const pawnsOnFile = f => { for (let r = 0; r < 8; r++) if ((b[r * 8 + f] & 7) === PAWN) return true; return false; };
  const open = [];
  for (let f = 0; f < 8; f++) if (!pawnsOnFile(f)) open.push(f);
  const rooks = []; for (let s = 0; s < 64; s++) if (b[s] === (me | ROOK)) rooks.push(s);
  if (open.length && rooks.length && !rooks.some(s => open.includes(s & 7))) {
    return { kind: 'plan', title: 'Plan: open file for a rook', text: `Rooks love open files. The ${FILES[open[0]]}-file has no pawns on it. Put a rook there to give it room.`, squares: rooks };
  }

  // least active piece
  let worst = -1, wm = 99;
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p || (p & 8) !== me) continue;
    const t = p & 7;
    if (t === PAWN || t === KING) continue;
    const mob = mobility(pos, s);
    if (mob < wm) { wm = mob; worst = s; }
  }
  if (worst >= 0)
    return { kind: 'plan', title: 'Plan: improve a piece', text: `Nothing urgent. Your ${pName(b[worst])} on ${sqName(worst)} only reaches ${wm} square${wm === 1 ? '' : 's'}. Can you give it a better home?`, squares: [worst] };
  return { kind: 'plan', title: 'Plan', text: 'Nothing urgent. Look for a move that makes your position a little better: a safer king, a more active piece or a stronger pawn.' };
}

// ---------------------------------------------------------------------------
// What the coach says when it's your turn
// ---------------------------------------------------------------------------
function coachReport(pos, me, last, prevPos, opts = {}) {
  const notes = [];
  const opp = me ^ 8, Opp = colorName(opp);
  const b = pos.board;
  if (last) {
    notes.push({ kind: 'info', text: `${Opp} played ${last.san}: ${moveWords(prevPos || pos, last.move)}.` });
  }
  const kSq = pos.kings[me >> 3];
  let mt = [];
  if (pos.inCheck(me)) {
    const ch = pos.checkers(me);
    notes.push({
      kind: 'danger', title: 'Check!',
      text: `${cap(descPiece(pos, ch[0], me))} is attacking your king. You must get out of check: move the king, block the attack, or capture the attacker.`,
      arrows: ch.map(s => [s, kSq, 'r']), squares: [kSq]
    });
  } else {
    mt = mateThreats(pos);
    if (mt.length) {
      notes.push({
        kind: 'danger', title: 'Checkmate threat',
        text: `${Opp} is threatening checkmate with ${mt[0].san}. Find a move that stops it before anything else.`,
        arrows: [[mt[0].move.from, mt[0].move.to, 'r']]
      });
    }
  }
  const threats = threatsTo(pos, me);
  const before = prevPos ? threatsTo(prevPos, me) : [];
  for (const t of threats.slice(0, 2)) {
    const isNew = !before.some(x => x.sq === t.sq);
    const atk = t.by;
    const atkV = VALUE[b[atk] & 7], myV = VALUE[t.piece & 7];
    let text;
    if (!t.defenders.length) text = `${cap(descPiece(pos, t.sq, me))} is attacked by ${thePiece(pos, atk)} and nothing protects it.`;
    else if (atkV < myV) text = `${cap(descPiece(pos, t.sq, me))} is attacked by ${thePiece(pos, atk)}. That's a cheaper piece, so protecting it isn't enough: move it, or make a bigger threat.`;
    else text = `${cap(descPiece(pos, t.sq, me))} is attacked more times than it's protected.`;
    notes.push({ kind: 'danger', title: isNew ? 'Under attack' : 'Still in danger', text, squares: [t.sq], arrows: [[atk, t.sq, 'r']] });
  }
  if (last && pos.board[last.move.to] && (pos.board[last.move.to] & 8) === opp && isFork(pos, last.move.to)) {
    const tg = forkTargets(pos, last.move.to).filter(s => (b[s] & 8) === me);
    if (tg.length >= 2) {
      notes.push({
        kind: 'danger', title: 'Fork',
        text: `${Opp}'s ${pName(b[last.move.to])} on ${sqName(last.move.to)} attacks ${joinWords(tg.map(s => 'your ' + pName(b[s])))} at once. You may not save everything: save the most valuable piece, or find a counterattack.`,
        arrows: tg.map(s => [last.move.to, s, 'r'])
      });
    }
  }
  const prevPins = prevPos ? pinsAgainst(prevPos, me) : [];
  const pins = pinsAgainst(pos, me).filter(p => !prevPins.some(q => q.pinned === p.pinned && q.pinner === p.pinner));
  for (const p of pins.slice(0, 1)) {
    notes.push({
      kind: 'danger', title: 'Pin',
      text: p.absolute
        ? `Your ${pName(b[p.pinned])} on ${sqName(p.pinned)} is pinned. It can't move, because that would open your king to ${thePiece(pos, p.pinner)}.`
        : `Your ${pName(b[p.pinned])} on ${sqName(p.pinned)} is pinned. If it moves, ${thePiece(pos, p.pinner)} can take your ${pName(b[p.behind])} on ${sqName(p.behind)}.`,
      // Arrow stops at the pinned piece. Drawing it on to what stands behind
      // reads, on the board, as an attack on that piece through the pinned one.
      arrows: [[p.pinner, p.pinned, 'r']], squares: p.absolute ? [p.pinned] : [p.pinned, p.behind]
    });
  }
  // Only when the player asked for it: one move ahead is a lot to hold in your
  // head, and the board has to be showing the same thing or it reads as a riddle.
  if (opts.coming && !mt.length) {
    const soon = comingThreats(pos, me)[0];
    if (soon) {
      const list = joinWords(soon.squares.map(s => `your ${pName(b[s])} on ${sqName(s)}`));
      const check = soon.san.endsWith('+'); // check and a hit at once is a fork too
      let text;
      if (soon.squares.length > 1)
        text = `${Opp} can play ${soon.san}, and that would attack ${list} at the same time. You may not be able to save both. You move first: stop it, or get one of them out of the way.`;
      else if (check)
        text = `${Opp} can play ${soon.san}. That's check and it attacks ${list} at the same time, so you'd have to answer the check first and the ${pName(b[soon.squares[0]])} would fall. Deal with it now.`;
      else
        text = `${Opp} can play ${soon.san}, and then ${list} is in trouble. Nothing is attacking it yet, so you have one move in hand to do something about it.`;
      notes.push({
        kind: 'coming',
        title: soon.squares.length > 1 || check ? 'A fork is coming' : 'Danger next move',
        text,
        squares: soon.squares,
        arrows: [[soon.move.from, soon.move.to, 'y']]
      });
    }
  }
  if (pos.turn === me) {
    const mates = matesInOne(pos);
    if (mates.length) notes.push({ kind: 'chance', title: 'Checkmate is possible', text: 'You can checkmate in one move! Look at every check you can give.' });
    else {
      const loose = threatsTo(pos, opp, 100);
      if (loose.length) {
        const t = loose[0];
        notes.push({
          kind: 'chance', title: 'Chance to win material',
          text: t.defenders.length
            ? `One of ${Opp}'s pieces is attacked by a cheaper piece of yours. Can you spot it?`
            : `One of ${Opp}'s pieces is attacked and not protected. Can you find it?`,
          hidden: [t.sq]
        });
      }
    }
  }
  if (!notes.some(n => n.kind === 'danger' || n.kind === 'chance' || n.kind === 'coming')) notes.push(planTip(pos, me));
  return notes;
}

// ---------------------------------------------------------------------------
// Explaining a suggested move (used by the Hint button)
// ---------------------------------------------------------------------------
function explainMove(pos, m, me) {
  const opp = me ^ 8, Opp = colorName(opp);
  const legal = pos.legalMoves();
  const san = pos.san(m, legal);
  const after = pos.clone(); after.make(m);
  const b = pos.board;
  const piece = pName(m.piece);
  const res = (kind, nudge, text, focus) => ({ kind, nudge, text, focus: focus || [m.from], san, move: m });

  if (after.inCheck() && after.legalMoves().length === 0)
    return res('mate', 'There is a checkmate in one move. Look at every check you can give.', `${san} is checkmate! The king is attacked and has no way out.`);

  if (pos.inCheck(me)) {
    const ch = pos.checkers(me);
    let how;
    if ((m.piece & 7) === KING) how = `Move your king to ${sqName(m.to)}, where nothing attacks it.`;
    else if (ch.includes(m.to)) how = `Capture the piece giving check: your ${piece} takes it on ${sqName(m.to)}.`;
    else how = `Block the check by putting your ${piece} on ${sqName(m.to)}.`;
    return res('check', 'You are in check. You can move the king, block the attack, or capture the attacker.', `${san}. ${how}`, [pos.kings[me >> 3]]);
  }

  const mtBefore = mateThreats(pos);
  if (mtBefore.length && matesInOne(after).length === 0)
    return res('defend', `Danger: ${Opp} threatens checkmate next move. Find the move that stops it.`, `${san}. ${Opp} was threatening ${mtBefore[0].san}, and this stops it.`, [mtBefore[0].move.from]);

  if (m.captured) {
    const g = seeSwap(b, m.to, me, m.from);
    if (g >= 100) {
      const pts = Math.max(1, Math.round(g / 100));
      const prot = attackersOn(b, m.to, opp).length === 0 ? "it isn't protected" : "it isn't protected well enough";
      return res('win', `Look for an enemy piece you can capture and come out ahead.`, `${san}: take the ${pName(m.captured)} on ${sqName(m.to)}, because ${prot}. You come out about ${pts} point${pts === 1 ? '' : 's'} ahead.`, [m.to]);
    }
  }

  const tBefore = threatsTo(pos, me, 100);
  if (tBefore.length) {
    const t = tBefore[0];
    const tAfter = threatsTo(after, me, 100);
    const stillBad = tAfter.some(x => x.gain >= t.gain - 50);
    if (!stillBad) {
      if (m.from === t.sq)
        return res('save', `One of your pieces is in danger. Which one, and where can it go?`, `${san}. Your ${piece} on ${sqName(m.from)} was in danger. On ${sqName(m.to)} it's safe.`, [t.sq]);
      return res('save', `One of your pieces is in danger. Which one?`, `${san}. Your ${pName(t.piece)} on ${sqName(t.sq)} was in danger, and this move keeps it safe.`, [t.sq]);
    }
  }

  if (isFork(after, m.to)) {
    const tg = forkTargets(after, m.to);
    if (tg.length >= 2)
      return res('fork', 'Can one of your pieces attack two things at once?', `${san} is a fork: your ${piece} attacks ${joinWords(tg.map(s => `the ${pName(after.board[s])}`))} at the same time.`);
  }

  const pinsNew = pinsAgainst(after, opp).filter(p => p.pinner === m.to);
  if (pinsNew.length) {
    const p = pinsNew[0];
    return res('pin', 'Can you pin one of their pieces to something more valuable behind it?', `${san} pins ${Opp}'s ${pName(after.board[p.pinned])} on ${sqName(p.pinned)}. ${p.absolute ? "It can't move without exposing the king." : `If it moves, you can take the ${pName(after.board[p.behind])} behind it.`}`);
  }

  if (m.flags & FLAG_CASTLE)
    return res('castle', 'Is your king safe in the middle? Think about castling.', `${san}: castle. Your king gets tucked away and your rook joins the game.`);

  const backRank = me === WHITE ? 0 : 7;
  const t = m.piece & 7;
  if (pos.fullmove <= 12 && (t === KNIGHT || t === BISHOP) && (m.from >> 3) === backRank)
    return res('develop', 'Which of your pieces haven\'t moved yet?', `${san}: develop your ${piece} toward the center, where it controls more squares.`);
  if (pos.fullmove <= 8 && t === PAWN && [27, 28, 35, 36, 26, 34].includes(m.to))
    return res('center', 'Who controls the center squares d4, e4, d5 and e5?', `${san}: claim the center with a pawn. It gives your pieces room to come out.`);
  if (after.inCheck())
    return res('check', 'Look at your forcing moves: checks first.', `${san} gives check, so ${Opp} has to deal with the king first.`);
  if (t === PAWN && passedPawns(pos, me).includes(m.from))
    return res('passed', 'Do you have a pawn that nothing can stop?', `${san}: push your passed pawn closer to promotion.`);
  if (t === ROOK) {
    const f = m.to & 7;
    let pawns = 0; for (let r = 0; r < 8; r++) if ((after.board[r * 8 + f] & 7) === PAWN) pawns++;
    if (!pawns && (m.from & 7) !== f) return res('rook', 'Where would a rook have the most room?', `${san}: put your rook on the open ${FILES[f]}-file.`);
  }
  if (t !== PAWN && t !== KING) {
    const mb = mobility(pos, m.from), ma = mobility(after, m.to);
    if (ma > mb) return res('improve', 'Which of your pieces is doing the least?', `${san} gives your ${piece} more room: it goes from ${mb} to ${ma} squares it can reach.`);
  }
  return res('quiet', 'Nothing urgent here. Look for a move that makes your position a bit better.', `${san} is a solid move here. It keeps your pieces safe and improves your position a little.`);
}

// keys: positions seen so far in the game, so the hint doesn't walk into a repetition draw
// The thinking behind a hint, separated from its wording. Only the thinking is
// slow enough to be worth moving to another thread, and a move crosses between
// threads as four characters of text where an explanation would have to have
// its whole shape carried across intact.
function hintMove(pos, me, keys) {
  const mates = matesInOne(pos);
  if (mates.length) return mates[0].move;
  const s = new Searcher({ timeLimit: 1200, quiescence: true });
  // Give the search the game so far, so it scores a line that repeats as the
  // draw it is instead of us having to filter one out afterwards.
  s.setHistory(keys);
  const scored = s.analyze(pos, 3, 150);
  if (!scored.length) return null;
  let pick = scored[0];
  if (keys && keys.length) {
    const seen = new Set(keys);
    const fresh = scored.filter(r => { const a = pos.clone(); a.make(r.move); return !seen.has(a.key()); });
    if (fresh.length && fresh[0].move !== pick.move && fresh[0].score >= pick.score - 150) pick = fresh[0];
  }
  return pick.move;
}
function getHint(pos, me, keys) {
  const m = hintMove(pos, me, keys);
  return m ? explainMove(pos, m, me) : null;
}

// ---------------------------------------------------------------------------
// Positions for the Danger hunt
//
// Played out by the two weakest levels, because a position where somebody has
// just left a piece hanging is exactly what we want and exactly what a strong
// engine never produces. Lives here rather than in the screen that uses it so
// that the worker can run it: thirty-odd searches in a row is the longest the
// app ever blocks for.
// ---------------------------------------------------------------------------
function huntFen(kind, rng = Math.random) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const pos = new Position(START_FEN);
    const plies = 8 + Math.floor(rng() * 22);
    for (let i = 0; i < plies; i++) {
      const m = chooseMove(pos.clone(), rng() < 0.5 ? 0 : 1, rng);
      if (!m) break;
      pos.make(m);
      if (pos.status()) break;
      if (i >= 7 && pos.turn === WHITE && !pos.inCheck()) {
        const mine = threatsTo(pos, WHITE, 200), theirs = threatsTo(pos, BLACK, 200);
        if (kind === 'win' && theirs.length && !mine.length && !matesInOne(pos).length) return pos.fen();
        if (kind === 'save' && mine.length && !theirs.length && !matesInOne(pos).length) return pos.fen();
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Checking a move before it's played (the "Guide me" safety net)
// ---------------------------------------------------------------------------
function describeReply(after, r, me) {
  const opp = me ^ 8, Opp = colorName(opp);
  const legal = after.legalMoves();
  const san = after.san(r, legal);
  const after2 = after.clone(); after2.make(r);
  if (after2.inCheck() && after2.legalMoves().length === 0)
    return { text: `${Opp} could checkmate you with ${san}.`, arrow: [r.from, r.to] };
  if (r.captured) {
    const g = VALUE[r.captured & 7] - exchangeOn(after2, r.to);
    if (g > 0)
      return { text: `${Opp} could take ${descPiece(after, r.to, me)} with the ${pName(r.piece)} (${san}), and you can't win enough back.`, arrow: [r.from, r.to] };
  }
  if (isFork(after2, r.to)) {
    const tg = forkTargets(after2, r.to).filter(s => (after2.board[s] & 8) === me);
    if (tg.length >= 2)
      return { text: `${Opp} could play ${san}, attacking your ${joinWords(tg.map(s => pName(after2.board[s])))} at the same time.`, arrow: [r.from, r.to] };
  }
  if (after2.inCheck())
    return { text: `${Opp} could answer with ${san}, a check that wins material.`, arrow: [r.from, r.to] };
  const tr = threatsTo(after2, me, 200);
  if (tr.length)
    return { text: `${Opp} could answer with ${san}, and then your ${pName(tr[0].piece)} on ${sqName(tr[0].sq)} is in trouble.`, arrow: [r.from, r.to] };
  return { text: `${Opp} has a strong answer: ${san}.`, arrow: [r.from, r.to] };
}

// Returns null when the move is fine, or a warning object.
function checkMove(pos, m, me) {
  const legal = pos.legalMoves();
  const san = pos.san(m, legal);
  const after = pos.clone(); after.make(m);
  if (after.legalMoves().length === 0) {
    if (after.inCheck()) return null; // checkmate!
    // stalemate while winning?
    const diff = pos.material(me) - pos.material(me ^ 8);
    if (diff > 0) return { kind: 'stalemate', title: 'That would be stalemate', text: `After ${san}, ${colorName(me ^ 8)} has no legal move but isn't in check. That's stalemate, and the game would be a draw even though you're ahead.`, arrows: [] };
    return null;
  }
  const mates = matesInOne(pos);
  if (mates.length && !mates.some(x => sameMove(x.move, m)))
    return { kind: 'missed-mate', title: 'Wait, you have checkmate!', text: `There's a checkmate in one move here. Want to take ${san} back and look for it?`, arrows: [] };

  const s = new Searcher({ timeLimit: 1500, quiescence: true });
  s.deadline = Date.now() + 1500;
  let bestScore, played;
  try {
    const best = s.analyze(pos, 2, 0)[0];
    bestScore = best.score;
    s.deadline = Date.now() + 1500; s.stop = false;
    played = -s.search(after.clone(), 1, -Infinity, Infinity, 1);
  } catch (e) { return null; }
  const drop = bestScore - played;
  if (drop < 180 || played >= 600) return null;
  const reply = bestMoveFor(after, 2, 1000);
  if (!reply) return null;
  const d = describeReply(after, reply.move, me);
  let lead = `If you play ${san}: `;
  if (after.board[m.to] && exchangeOn(after, m.to) > 0 && !(reply.move.to === m.to && reply.move.captured)) {
    lead = `After ${san}, your ${pName(m.promo ? (me | m.promo) : m.piece)} on ${sqName(m.to)} can be captured. Also: `;
  }
  return { kind: 'blunder', title: 'Hold on!', text: lead + d.text, arrows: [[d.arrow[0], d.arrow[1], 'r']], drop, reply: reply.move };
}

// Tags each move of the selected piece as safe or not (for colored move dots).
function classifyMoves(pos, moves, me) {
  const before = new Set(threatsTo(pos, me, 200).map(t => t.sq));
  return moves.map(m => {
    const after = pos.clone(); after.make(m);
    if (after.legalMoves().length === 0) return { move: m, unsafe: false };
    if (matesInOne(after).length) return { move: m, unsafe: true, why: 'allows checkmate' };
    // Both halves of the exchange count: what the move wins on the way in, and
    // what they win back on the same square. Taking a pawn and losing a pawn is
    // a trade, not a loss, and the dot has to say so.
    let won = m.captured ? VALUE[m.captured & 7] : 0;
    if (m.promo) won += VALUE[m.promo & 7] - VALUE[PAWN];
    const back = captureOn(after, m.to);
    const net = back === null ? won : won - back;
    if (net <= -100) return { move: m, unsafe: true, why: 'can be captured there' };
    // `cost` marks the other kind of unsafe: the square itself is fine, it is
    // something you leave behind that falls. Louder than an even swap, so it
    // goes first. The board colours the two apart.
    const left = threatsTo(after, me, 100).filter(t => t.sq !== m.to && t.gain >= 200 && !before.has(t.sq));
    if (left.length) return { move: m, unsafe: true, cost: true, why: `leaves your ${pName(left[0].piece)} on ${sqName(left[0].sq)} in danger` };
    // Material stays level but the piece really does come off: a trade, which is
    // neither a loss nor the quiet safety green promises. `back > -100` drops the
    // captures they would never make, where taking costs them a piece.
    if (back !== null && back > -100 && net < 100) return { move: m, unsafe: false, trade: true, why: 'an even trade' };
    return { move: m, unsafe: false };
  });
}
