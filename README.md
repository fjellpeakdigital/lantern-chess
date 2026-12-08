# Lantern Chess

**A chess game that teaches a beginner: the rules, reading the board, planning, and
spotting danger. Then it plays them a game and explains what went wrong.**

[**Play it in your browser**](https://fjellpeakdigital.github.io/lantern-chess/).
No account, and nothing is collected.

Built for children learning chess from nothing, and for the adults teaching them. It is
one HTML file. It needs no network and no server, so it runs from a USB stick, a shared
drive, or a locked-down school Chromebook.

![The Lantern Chess home screen, headed "Learn chess with a coach at your side", with cards for Lessons, Play the computer, Play a friend and Practice](docs/home.jpg)

## What's in it

- **31 lessons across 4 units.** How each piece moves, check and checkmate, castling and
  en passant, square names, what pieces are worth, what a piece attacks, opening goals,
  a checklist for choosing a move, hanging pieces, forks and pins.
- **A check at the end of each unit**, whose steps cannot be skipped. They offer "Show
  me" instead, so a child is never stuck but never walks past a skill either.
- **Play the computer, with a coach watching.** Five levels, a warning before you hang a
  piece, and a hint when you want one.
- **"Look back at this game".** When a game ends, every move you made is run back through
  the same coach, listing the moments something was given away or a chance was missed.
- **18 practice scenarios** in three sets: finishing a checkmate, winning a piece, and
  holding on to what you have. Defence is the one most beginners never practise, which is
  why it gets a set of its own.
- **Play a friend** on the same tablet, with the board turning round between moves if you
  are sitting opposite each other.

![A lesson on the knight: a white knight on d4 walled in on every side by its own pawns, with dots marking the eight squares it can still jump to](docs/lesson.jpg)

*The lesson on the knight. Walled in on all four sides by its own pawns, it can still
reach all eight dots. That is the whole point of the piece, and much easier to see than
to be told.*

## Why it is one file

A single self-contained page loads no scripts, styles or images of its own, so it runs
from `file://`: copied onto a USB stick, dropped on a school network share, or opened
straight off a laptop with the wifi off.

In a school that is often the difference between using something and not. A cloud-based
chess tutor needs accounts, a working network and a privacy review before a single child
logs in. This needs somebody to open a file.

It also means no accounts and no data collection. Progress lives in the browser's local
storage on the child's own device and is never sent anywhere. There is nothing to sign up
for and nothing to leak.

## For teachers and parents

- **Download [`dist/index.html`](dist/index.html)** and put it wherever you like: a USB
  stick, a shared drive, a classroom laptop. It is the whole program.
- **Install it on a phone or tablet.** Open
  <https://fjellpeakdigital.github.io/lantern-chess/> in Chrome on Android and pick
  **Install app** from the browser menu. It lands on the home screen with its own icon,
  opens without browser chrome around it, and works with no signal afterwards, because the
  whole page is kept on the device. Progress saves normally too, which it cannot do when
  the file is opened straight off a USB stick. There is no app store in the way and
  nothing for anyone to approve: it installs from the page itself. On an iPad the same
  thing is **Share -> Add to Home Screen**.
- **Check a machine before you trust it.** [`dist/check.html`](dist/check.html) is a
  second self-contained page that answers "will this actually work here?" on a device you
  cannot test from your desk. Open it on the target machine and leave it for half a
  minute. It reports whether the page opened from `file://` at all, whether the browser
  allows saving, whether background workers are available, and how fast the engine
  thinks. It makes no network requests. The times it reports are capped by each level's
  own time limit, so a slow machine does not take longer than a fast one. What a slow
  machine loses is depth, not responsiveness.
- **There is no competition in it.** The home screen shows a bar for lessons done and a
  strip of the last seven days. The strip is deliberately not a streak: a streak turns the
  day you miss into a failure, which is the opposite of what the research on children and
  practice suggests. Days with nothing on them pass without comment. The drills keep your
  own best score only -- there is nothing anywhere that compares one child with another.
- **Carrying progress between computers:** Settings has **Save to a file** and **Load from
  a file**. That is also how you keep progress at all on a machine whose browser blocks
  local storage.

---

# Development

Plain HTML, CSS and JavaScript with no build tools or libraries.

## Layout

- src/: engine.js (rules), search.js (computer player), coach.js (hints, warnings,
  explanations), think.js (Web Workers), lessons.js (4 units, 31 lessons), scenarios.js
  (18 practice positions), board.js (board and pieces), play.js (games), ui.js (screens),
  style.css
- build.js: run `node build.js` to make dist/index.html (one self-contained page)
- tools/build-check.js: makes dist/check.html, the device check page
- test/: the test suite, plain Node, no runner
- browser-tests/: Playwright scripts used to click through every screen

## Building

`node build.js` parses the bundled script before writing, and fails without touching
dist/ if it has a syntax error.

`node build.js --min` additionally minifies, which needs `terser` and `clean-css`
resolvable from this folder or from the path in `MIN_MODULES`. Without them the command
fails. The two builds differ in size only (roughly 150 KB minified against 350 KB plain);
both are a single file that needs nothing else.

`node build.js` also writes the handful of files that let a phone or tablet install it:
`manifest.webmanifest` (the name, colours and icons), `sw.js` (a service worker that keeps
the page on the device, named after a hash of the page so a new build retires the old
copy), and the icons. The icons are drawn from the same shapes as the favicon -- two SVGs
for anything that can scale a vector, and four PNGs, because iOS ignores SVG icons and
some Android launchers would rather have pixels. The PNGs are rasterised by build.js
itself, so the lantern is still described in exactly one place and there is no binary
file in the repository waiting to drift out of step with it. The
page links them but never depends on them -- opened from a file it registers nothing, and
`dist/index.html` on its own is still the whole program.

## Testing

```
node test/perft.js        # move generation
node test/hash.js         # Zobrist hashing
node test/coach.js
node test/lessons.js
node test/goals.js
node test/levels.js       # the opponent levels are in the right order
node test/think.js        # the app still works where Web Workers are refused
node test/two-player.js   # two people on one device
node test/scenarios.js    # every practice scenario is solvable and says the truth
node test/hunt-time.js    # how long a Danger hunt position takes to set up
node test/smoke.js
```

test/bench.js has `nodes` for search efficiency, and `match` and `timed` to play the
working tree against a past commit. Both play each opening twice with the engines swapped
and all randomness off, so colour cancels and identical engines score exactly 50%.

CI runs the suite on every push and publishes dist/ to GitHub Pages, so the live page is
always built from current src/. test/levels.js runs in a job of its own: four games a rung
is a small sample and the top levels are bounded by thinking time, so a slow runner can
fail it on a good commit. It still reports, it just does not stop a page from publishing.

## The computer opponent

Five levels. They all search properly; the weaker ones then choose a worse move some of
the time, by a bounded amount, so they make the kind of mistake a beginner can learn to
punish rather than playing nonsense. A level never slips past a mate it can see, and never
slips into being mated.

## Practice scenarios

A scenario is a position with a job to do: 18 of them, in three sets -- finishing a
checkmate, winning a piece, and holding on to what you have.

Nothing here is new engine work. A scenario is exactly the shape of a lesson step, and the
lesson engine runs both kinds already: a `move` task is graded by `MOVE_RULES` in
lessons.js, so a near miss is told what it missed ("Nxc4 loses material: the bishop on d5
can capture back") rather than just being wrong; a `play` task hands the position to a
PlaySession with a goal and plays it out against the computer. The screen is a list and a
ten-line context object. The chess is all borrowed.

The positions are deliberately sparse, usually four or five pieces. A beginner reading a
full middlegame spends their attention finding the pieces; with the board nearly empty the
only thing left to think about is the idea being taught.

`test/scenarios.js` replays every one of them and refuses to let a bad position ship: the
FEN has to parse and round-trip, the game must not already be over, at least one legal
move must satisfy the rules, not every legal move may satisfy them, anything claiming to
be checkmate has to actually be checkmate, and a played-out mate needs both a bare
defending king and something to mate with. It has already caught two of mine -- a knight
move that was not a knight move, and a brief that told the reader to move a pinned piece.

## Two players, one screen

Play a friend puts two people on the same device. Chess hides nothing, so there is no need
for a 'pass the device' screen between turns; the only question a shared screen really
raises is which way up the board should be, and the answer depends on where the two of
them are sitting. Facing each other across a tablet, the board turns round after each move
so the player to move never reads it upside down. Side by side, White stays at the bottom.
Either can be changed mid-game from the toggles under the board.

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

## Where the thinking happens

The search blocks whoever runs it. On the page's own thread that is up to 1.8 seconds a
move at the hardest level, and up to fifteen seconds to set up a Danger hunt position --
time in which nothing animates, scrolling is dead and taps do nothing. A child reads that
as a crash.

So `src/think.js` runs the three slow jobs (the computer's move, a hint, and a hunt
position) in Web Workers. The worker is built from a Blob with the engine, search and
coach sources carried along inside the page as a string, because a worker loaded from a
second file would not survive being copied onto a USB stick, and one file is the whole
point. That duplication is what takes the bundle from about 240 KB to about 350 KB.

There are two lanes. A worker handles one message at a time, and the hunt's long job would
otherwise sit in front of the move a player is waiting for.

Only moves cross between threads, as four characters of UCI; nothing rebuilds a `Position`
from a structured clone. If workers are refused -- an old browser, a strict policy -- every
call falls back to running on the page's own thread, because a frozen app is still better
than no app. `test/think.js` covers that path, since Node has no `Worker` and so always
takes it.

The Danger hunt starts setting up the next position as soon as the current one appears, so
only the first round of ten waits for it.

## Where progress is kept

Progress and games are saved in the browser's local storage (keys start with
`lantern-chess:`): which lessons are done, the game in progress, drill best scores, and the
dates something was done.

Browsers do not agree on whether that storage works for a page opened straight from a file:
Chrome usually allows it, Firefox refuses, and the standard leaves it undefined. Some
managed school Chromebooks block local files entirely. So the app probes storage once at
startup; when it cannot save, it says so on the home screen instead of quietly losing the
player's lessons.

The progress file written by **Save to a file** is JSON tagged
`{"app": "lantern-chess", "version": 1}`; anything else is refused on load.

## Contributing

Issues and pull requests are welcome, particularly new lesson content, translations, and
reports from devices I cannot test on: old tablets, managed Chromebooks, anything that
blocks storage or Web Workers. dist/check.html was written for exactly that, and its Copy
button produces something you can paste straight into an issue.

## Licence

[MIT](LICENSE). Use it, change it, translate it, put it on your school's network.
