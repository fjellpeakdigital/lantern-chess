# Lantern Chess

A chess game that teaches a beginner: the rules, reading the board, planning, and spotting danger.
Plain HTML, CSS and JavaScript with no build tools or libraries.

- src/: engine.js (rules), search.js (computer player), coach.js (hints, warnings, explanations),
  lessons.js (4 units, 27 lessons), board.js (board and pieces), play.js (games), ui.js (screens), style.css
- build.js: run `node build.js` to make dist/index.html (one self-contained page) and dist/vercel.json
- test/: `node test/perft.js`, `node test/coach.js`, `node test/lessons.js`, `node test/goals.js`, `node test/smoke.js`
- browser-tests/: Playwright scripts used to click through every screen

Deploy: upload dist/index.html and dist/vercel.json ({"framework": null}) as a static site.
Progress and games are saved in the browser's local storage (keys start with lantern-chess:).
