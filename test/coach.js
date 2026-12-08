const E = require('./load')(['engine.js','search.js','coach.js']);
const P = f => new E.Position(f);
function t(name, cond){ console.log(cond?'PASS':'FAIL', name); if(!cond) process.exitCode=1; }
// SEE
let p = P('4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1');
t('SEE knight takes defended pawn loses', E.seeSwap(p.board, E.sqFrom('e5'), E.WHITE) < 0);
p = P('4k3/8/8/4p3/8/5N2/8/4K3 w - - 0 1');
t('SEE free pawn +100', E.seeSwap(p.board, E.sqFrom('e5'), E.WHITE) === 100);
// threats
p = P('r1bqkb1r/ppp2ppp/2np1n2/4N3/4P3/3P4/PPP2PPP/RNBQKB1R w KQkq - 0 5');
console.log(' threats to white:', E.threatsTo(p, E.WHITE).map(x=>E.sqName(x.sq)));
t('hanging Ne5 found', E.threatsTo(p, E.WHITE).map(x=>E.sqName(x.sq)).join()==='e5');
// threats that take a move to set up
p = P('r3k3/8/8/3N4/8/8/8/4K3 b - - 0 1');
let ct = E.comingThreats(p, E.BLACK);
t('Nc7 fork seen a move early', ct.length === 1 && ct[0].san === 'Nc7+' && ct[0].squares.map(E.sqName).join() === 'a8');
// the same jump, but here Qxc7 answers it, so it is not a threat at all
p = P('r1bqkbnr/pppp1ppp/2n5/1N2p3/4P3/8/PPPP1PPP/R1BQKBNR b KQkq - 0 1');
t('a move that loses material is not a threat', !E.comingThreats(p, E.BLACK).some(c => E.sqName(c.move.to) === 'c7'));
// taking something already hanging is Show danger's news, not this
p = P('3qk2r/3b1p2/1p3n2/rP1P1NQp/1R6/4B1P1/P1N1P1BP/R5K1 w - - 0 1');
t('b5 is already in danger, so Bxb5 is not drawn again', !E.comingThreats(p, E.WHITE).some(c => E.sqName(c.move.to) === 'b5'));
t('start position has nothing coming', E.comingThreats(P(E.START_FEN), E.WHITE).length === 0);
// Na5 and Nd4 both attack the loose b3 pawn, but a5 drops the knight to bxa5
p = P('6k1/8/2n5/8/1P6/1P6/8/6K1 w - - 0 1');
ct = E.comingThreats(p, E.WHITE).map(c => E.sqName(c.move.to));
t('Nd4 hits the loose pawn', ct.includes('d4'));
t('Na5 hangs the knight, so it is not a threat', !ct.includes('a5'));
// something already hanging is "Show danger", not "Coming danger"
p = P('r1bqkb1r/ppp2ppp/2np1n2/4N3/4P3/3P4/PPP2PPP/RNBQKB1R w KQkq - 0 5');
t('already-hanging piece is not listed as coming', !E.comingThreats(p, E.WHITE).some(c => c.squares.includes(E.sqFrom('e5'))));
// the coach note for it, which only appears when the player asked for it
p = P('r3k3/8/8/3N4/8/8/8/4K3 b - - 0 1');
t('no coming note unless asked for', !E.coachReport(p, E.BLACK, null, null).some(n => n.kind === 'coming'));
let cn = E.coachReport(p, E.BLACK, null, null, { coming: true }).find(n => n.kind === 'coming');
t('coming note names the move and what it hits', !!cn && cn.text.includes('Nc7+') && cn.text.includes('rook on a8'));
t('coming note points an amber arrow at the move', !!cn && cn.arrows[0][2] === 'y' && E.sqName(cn.arrows[0][1]) === 'c7');
// a checkmate threat outranks it
p = P('4r1k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1');
t('checkmate threat leaves the coming note out', !E.coachReport(p, E.WHITE, null, null, { coming: true }).some(n => n.kind === 'coming'));
// the two kinds of unsafe move are told apart, so the board can colour them
// differently: Qg7 is a perfectly safe square, it just drops the knight on f5
p = P('3qk2r/3b1p2/1p3n2/rP1P1NQp/1R6/4B1P1/P1N1P1BP/R5K1 w - - 0 1');
let cm = E.classifyMoves(p, p.legalMoves().filter(m => m.from === E.sqFrom('g5')), E.WHITE);
const at = n => cm.find(c => E.sqName(c.move.to) === n);
t('Qg7 is flagged as costing a piece elsewhere', at('g7').unsafe && at('g7').cost === true);
t('Qg6 is flagged as the queen being taken there', at('g6').unsafe && !at('g6').cost);
t('Qf4 is safe', !at('f4').unsafe && !at('f4').cost);
// a square where the piece comes off but material stays level is a trade: not a
// loss, and not the quiet safety green promises
// (the Na3 square from a real game -- Bxa3 bxa3 swaps knight for bishop)
p = P('r1bqkbnr/ppp2pp1/2n1p2p/3p4/2N5/2P1P3/PP1P1PPP/R1BQKBNR w KQkq - 0 5');
cm = E.classifyMoves(p, p.legalMoves().filter(m => m.from === E.sqFrom('c4')), E.WHITE);
t('Na3 is a trade, not a safe square', at('a3').trade === true && !at('a3').unsafe);
t('Nd6 is still a plain loss', at('d6').unsafe && !at('d6').trade);
// the same idea the other way round: we capture first, so it is not a loss
p = P('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
cm = E.classifyMoves(p, p.legalMoves().filter(m => m.from === E.sqFrom('e4')), E.WHITE);
t('exd5 is a trade, not a blunder', at('d5').trade === true && !at('d5').unsafe);
// winning material outright stays plain good, even when they recapture
p = P('3qk3/8/8/3R4/8/8/8/4K3 w - - 0 1');
cm = E.classifyMoves(p, p.legalMoves().filter(m => m.from === E.sqFrom('d5')), E.WHITE);
t('Rxd8 wins a queen, so it is not a trade', !at('d8').trade && !at('d8').unsafe);
// a capture they would never make leaves the square safe, not a trade
p = P('4k3/8/8/8/4q3/5P2/8/4K1N1 w - - 0 1');
cm = E.classifyMoves(p, p.legalMoves().filter(m => m.from === E.sqFrom('g1')), E.WHITE);
t('Ne2 is safe: Qxe2 only loses them the queen', !at('e2').trade && !at('e2').unsafe);
// en passant: the pawn that can be taken is not standing on the landing square,
// so looking only at where they land misses it and calls e4 safe
p = P('4k3/8/8/8/5p2/8/3PP3/4K3 w - - 0 1');
cm = E.classifyMoves(p, p.legalMoves().filter(m => m.from === E.sqFrom('e2')), E.WHITE);
t('e4 is a trade: fxe3 takes the pawn en passant', at('e4').trade === true);
// mate threats
p = P('4r1k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1');
t('back rank threat Re1#', E.mateThreats(p).map(x=>x.san).join()==='Re1#');
// mates in one
p = P('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
t('Ra8#', E.matesInOne(p).map(x=>x.san).join()==='Ra8#');
// pins
p = P('rnbqk1nr/pppp1ppp/8/4p3/1b2P3/2NP4/PPP2PPP/R1BQKBNR w KQkq - 1 3');
t('pin on c3', E.pinsAgainst(p, E.WHITE).map(x=>E.sqName(x.pinned)).join()==='c3');
// fork
p = P('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1'); const m = p.moveFromSan('Nc7+'); p.make(m);
t('fork Nc7', E.isFork(p, m.to));
// engine finds mate & wins queen
for (let lv=0; lv<4; lv++){ const q=P('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1'); const mv=E.chooseMove(q, lv); t('level '+lv+' plays mate', q.san(mv)==='Ra8#'); }
p = P('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1');
t('engine takes hanging queen', p.san(E.chooseMove(p, 2))==='Rxd5');
// SAN disambiguation
p = P('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1');
t('Nbd2 / Nfd2', p.legalMoves().filter(m=>E.sqName(m.to)==='d2' && (m.piece&7)===2).map(m=>p.san(m)).sort().join()==='Nbd2,Nfd2');
p = P('4k3/8/8/8/R7/8/8/R3K3 w - - 0 1');
t('R1a2 / R4a2', p.legalMoves().filter(m=>E.sqName(m.to)==='a2').map(m=>p.san(m)).sort().join()==='R1a2,R4a2');
p = P('4k3/8/8/8/8/8/1P6/4K3 w - - 0 1'); 
p = P('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1'); t('promotion SAN', p.legalMoves().map(m=>p.san(m)).includes('b8=Q+'));
// status
t('stalemate', P('k7/2Q5/1K6/8/8/8/8/8 b - - 0 1').status()==='stalemate');
t('checkmate', P('R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1').status()==='checkmate');
t('insufficient KBvK', P('4k3/8/8/8/8/8/8/2B1K3 w - - 0 1').status()==='insufficient');
t('not insufficient KNNvK? (sufficient per rules)', P('4k3/8/8/8/8/8/8/1NN1K3 w - - 0 1').status()===null);
// castling through check refused
p = P('4k3/8/8/8/2b5/8/8/4K2R w K - 0 1');
t('cannot castle through f1', !p.legalMoves().some(m=>m.flags&E.FLAG_CASTLE));
// en passant SAN
p = P('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
t('exd6 ep', p.legalMoves().some(m=>p.san(m)==='exd6'));
// hint & report smoke
p = P('r1bqkbnr/pppp1ppp/8/4n3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4');
let h = E.getHint(p, E.WHITE); console.log(' hint:', h.san, '|', h.nudge, '|', h.text);
t('hint wins knight', h.san==='Nxe5');
p = P(E.START_FEN); h = E.getHint(p, E.WHITE); console.log(' start hint:', h.san, '|', h.text);
// checkMove blunder
p = P('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3');
let w = E.checkMove(p, p.moveFromSan('Ba6'), E.WHITE); console.log(' Ba6 warn:', w && w.text);
t('Ba6 warned', !!w);
w = E.checkMove(p, p.moveFromSan('Bc4'), E.WHITE); t('Bc4 not warned', !w);
let tm=Date.now(); for(let i=0;i<5;i++) E.checkMove(p, p.moveFromSan('d4'), E.WHITE); console.log(' checkMove avg ms', (Date.now()-tm)/5);
// report
p = P('rnbqkb1r/pppp1ppp/5n2/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3');
console.log(E.coachReport(p, E.WHITE, null, null));
