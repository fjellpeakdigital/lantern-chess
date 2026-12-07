# Lantern Chess

A chess game that teaches a beginner: the rules, reading the board, planning, and spotting danger.
Plain HTML, CSS and JavaScript with no build tools or libraries.

- src/: engine.js (rules), search.js (computer player), coach.js (hints, warnings, explanations),
  lessons.js (4 units, 27 lessons), board.js (board and pieces), play.js (games), ui.js (screens), style.css
- build.js: run `node build.js` to make dist/index.html (one self-contained page) and dist/vercel.json
- test/: `node test/perft.js` (move generation), `node test/hash.js` (Zobrist hashing),
  `node test/coach.js`, `node test/lessons.js`, `node test/goals.js`, `node test/levels.js`
  (the opponent levels are in the right order), `node test/think.js` (the app still works
  where Web Workers are refused), `node test/two-player.js` (two people on one device),
  `node test/scenarios.js` (every practice scenario is solvable and says the truth), `node test/hunt-time.js` (how long a Danger hunt position
  takes to set up), `node test/smoke.js`
- test/bench.js: `nodes` for search efficiency, `match` and `timed` to play the working
  tree against a past commit. Both play each opening twice with the engines swapped and
  all randomness off, so colour cancels and identical engines score exactly 50%.
- browser-tests/: Playwright scripts used to click through every screen

## Building

`node build.js` parses the bundled script before writing, and fails without touching dist/ if it
has a syntax error.

`node build.js --min` additionally minifies, which needs `terser` and `clean-css` resolvable from
this folder or from the path in `MIN_MODULES`. Without them the command fails. The two builds
differ in size only (roughly 150 KB minified against 200 KB plain); both are a single file that
needs nothing else.

## Lessons

4 units, 31 lessons. Each unit ends in a check whose steps cannot be skipped: they offer
"Show me" instead, so a child is never stuck but cannot walk past a skill. Some steps ask
the learner to predict what a move will do before the board plays it out.

When a game ends, "Look back at this game" runs every move the player made back through the
same coach that would have warned them live, and lists the moments where something was given
away or a chance was missed.

## The computer opponent

Five levels. They all search properly; the weaker ones then choose a worse move some
of the time, by a bounded amount, so they make the kind of mistake a beginner can learn
to punish rather than playing nonsense. A level never slips past a mate it can see, and
never slips into being mated.

## Practice scenarios

A scenario is a position with a job to do: 18 of them, in three sets -- finishing a
checkmate, winning a piece, and holding on to what you have. Defence is the one most
beginners never practise, which is why it gets a set of its own.

Nothing here is new engine work. A scenario is exactly the shape of a lesson step, and
the lesson engine runs both kinds already: a `move` task is graded by `MOVE_RULES` in
lessons.js, so a near miss is told what it missed ("Nxc4 loses material: the bishop on
d5 can capture back") rather than just being wrong; a `play` task hands the position to
a PlaySession with a goal and plays it out against the computer. The screen is a list
and a ten-line context object. The chess is all borrowed.

The positions are deliberately sparse, usually four or five pieces. A beginner reading a
full middlegame spends their attention finding the pieces; with the board nearly empty
the only thing left to think about is the idea being taught.

`test/scenarios.js` replays every one of them and refuses to let a bad position ship: the
FEN has to parse and round-trip, the game must not already be over, at least one legal
move must satisfy the rules, not every legal move may satisfy them, anything claiming to
be checkmate has to actually be checkmate, and a played-out mate needs both a bare
defending king and something to mate with. It has already caught two of mine -- a knight
move that was not a knight move, and a brief that told the reader to move a pinned piece.

## Two players, one screen

Play a friend puts two people on the same device. Chess hides nothing, so there is no
need for a 'pass the device' screen between turns; the only question a shared screen
really raises is which way up the board should be, and the answer depends on where the
two of them are sitting. Facing each other across a tablet, the board turns round after
each move so the player to move never reads it upside down. Side by side, White stays at
the bottom. Either can be changed mid-game from the toggles under the board.

The turn happens a fifth of a second after the move lands, once the piece has finished
sliding, so each player watches their own move arrive the right way up before the board
hands over.

In the code this is one idea: with `two: true`, a PlaySession's `me` becomes a getter
returning `pos.turn`. Everything written for the single human side -- who may pick up a
piece, who gets the hint, whose pieces the danger rings are drawn on, what Take back
undoes -- then follows the turn instead of a fixed colour, and the computer is never asked
for a move because its turn never arrives. `test/two-player.js` pins that down, including
that the game against the computer still behaves as it did.

The two games are saved separately (`game` and `game2`), so a game against the computer
and a game against a friend can both be half-finished at once.

## Running it

Deploy: upload dist/index.html and dist/vercel.json ({"framework": null}) as a static site.

From a USB stick or a local folder: open dist/index.html directly. The page loads no scripts,
styles or images of its own, so it works with no network and no server.

## Where the thinking happens

The search blocks whoever runs it. On the page's own thread that is up to 1.8 seconds a move at
the hardest level, and up to fifteen seconds to set up a Danger hunt position -- time in which
nothing animates, scrolling is dead and taps do nothing. A child reads that as a crash.

So `src/think.js` runs the three slow jobs (the computer's move, a hint, and a hunt position) in
Web Workers. The worker is built from a Blob with the engine, search and coach sources carried
along inside the page as a string, because a worker loaded from a second file would not survive
being copied onto a USB stick, and one file is the whole point. That duplication is what takes
the bundle from about 240 KB to about 310 KB.

There are two lanes. A worker handles one message at a time, and the hunt's long job would
otherwise sit in front of the move a player is waiting for.

Only moves cross between threads, as four characters of UCI; nothing rebuilds a `Position` from a
structured clone. If workers are refused -- an old browser, a strict policy -- every call falls
back to running on the page's own thread, because a frozen app is still better than no app.
`test/think.js` covers that path, since Node has no `Worker` and so always takes it.

The Danger hunt starts setting up the next position as soon as the current one appears, so only
the first round of ten waits for it.

## Checking a machine before you trust it

`node tools/build-check.js` builds `dist/check.html`, a single self-contained page that answers
"will this actually work here?" on a machine you cannot test from a desk. Copy it onto the USB
stick next to `index.html`, open it on the target device, and leave it for half a minute. It
reports whether the page opened from `file://` at all, whether the browser allows saving, whether
background workers are available, what the device is, and -- by running the real engine -- how
fast it thinks and how long the computer takes to decide at each level. Where workers are refused,
that decision time is frozen screen, and the page says so. It makes no network requests; the
Copy button is the only way anything leaves the machine.

The times it reports are capped by each level's own time limit, so a slow machine does not take
longer than a fast one. What a slow machine loses is depth, not responsiveness.

## Where progress is kept

Progress and games are saved in the browser's local storage (keys start with `lantern-chess:`):
which lessons are done, the game in progress, drill best scores, and the dates something was done.

Browsers do not agree on whether that storage works for a page opened straight from a file:
Chrome usually allows it, Firefox refuses, and the standard leaves it undefined. Some managed
school Chromebooks block local files entirely. So the app probes storage once at startup; when it
cannot save, it says so on the home screen instead of quietly losing the player's lessons.

## What the player sees of their progress

The home screen shows a bar for lessons done and a strip of the last seven days, each day marked
if anything was done on it. The strip is deliberately not a streak: a streak turns the day you
miss into a failure, which is the opposite of what the research on children and practice
suggests. Days with nothing on them pass without comment, and the strip is hidden entirely until
there is something in it. The lesson list shows a bar per unit, and the drills keep your own best
score only -- there is nothing anywhere that compares one child with another.

Settings has **Save to a file** and **Load from a file** for carrying progress between computers,
and as a way to keep it at all where storage is blocked. The file is JSON tagged
`{"app": "lantern-chess", "version": 1}`; anything else is refused on load.
