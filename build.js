// Bundles src/ into dist/index.html (one self-contained page)
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const src = f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const JS_FILES = ['engine.js', 'search.js', 'coach.js', 'think.js', 'lessons.js', 'scenarios.js', 'board.js', 'play.js', 'ui.js'];
// What the Worker needs. It is built from a Blob at runtime, so this travels
// inside the page a second time, as a string. That costs about 60 KB and buys
// a page that does not freeze while the computer thinks -- and it keeps the
// promise that there is only ever one file to copy onto a USB stick.
const WORKER_FILES = ['engine.js', 'search.js', 'coach.js'];
const strip = t => t.replace(/^'use strict';\s*$/m, '');
const css = src('style.css');
// The lantern, drawn once. The page carries it inline as a favicon, and the
// PWA gets the same artwork as files it can cache.
const LANTERN = '<rect x="19" y="11" width="26" height="7" rx="3" fill="#f3c35a"/><rect x="17" y="18" width="30" height="33" rx="7" fill="#ffe3a0" stroke="#f3c35a" stroke-width="3"/><path d="M32 25c5 6 7 9 7 13a7 7 0 0 1-14 0c0-4 2-7 7-13z" fill="#ea7d2c"/><rect x="19" y="51" width="26" height="7" rx="3" fill="#f3c35a"/>';
const svgIcon = inner => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + inner + '</svg>';
// Rounded tile, the way it looks in a browser tab.
const ICON_ANY = svgIcon('<rect width="64" height="64" rx="14" fill="#263045"/>' + LANTERN);
// Maskable: the background bleeds to the edges and the lantern sits inside the
// safe zone, so Android can crop it to a circle, a squircle or anything else
// without cutting the lantern.
const ICON_MASKABLE = svgIcon('<rect width="64" height="64" fill="#263045"/><g transform="translate(32,32) scale(0.62) translate(-32,-32)">' + LANTERN + '</g>');
const icon = "data:image/svg+xml," + encodeURIComponent(ICON_ANY);
// Optional minifying (node build.js --min, needs terser and clean-css installed in MIN_MODULES or node_modules)
const MIN = process.argv.includes('--min');
function minify(js, css) {
  const req = m => {
    try { return require(process.env.MIN_MODULES ? path.join(process.env.MIN_MODULES, m) : m); }
    catch (e) {
      console.error('build --min needs ' + m + ", which isn't installed here.");
      console.error('  npm install --no-save terser clean-css   (or point MIN_MODULES at a folder that has them)');
      console.error('  Plain "node build.js" works without them; it only makes a larger file.');
      process.exit(1);
    }
  };
  const terser = req('terser'), CleanCSS = req('clean-css');
  const out = terser.minify_sync ? terser.minify_sync(js, { compress: { passes: 2 }, mangle: true, format: { comments: false, max_line_len: 160 } }) : null;
  return { js: out.code, css: new CleanCSS({ level: 1, format: { breaks: { afterRuleEnds: true } } }).minify(css).styles };
}
// Build the worker's source, then plant it in think.js. Escaping '<' stops
// the string ever closing the <script> tag it is about to be written into.
let engineSrc = "'use strict';\n" + WORKER_FILES.map(f => strip(src(f))).join('\n');
if (MIN) engineSrc = minify(engineSrc, '').js;
const PLACEHOLDER = "const ENGINE_SRC = '';";
const js = JS_FILES.map(f => {
  let t = strip(src(f));
  if (f === 'think.js') {
    if (!t.includes(PLACEHOLDER)) {
      console.error('build failed: think.js no longer has the line the engine source goes into.');
      console.error('  expected to find: ' + PLACEHOLDER);
      process.exit(1);
    }
    t = t.replace(PLACEHOLDER, 'const ENGINE_SRC = ' + JSON.stringify(engineSrc).replace(/</g, '\\u003c') + ';');
  }
  return `// ---- ${f}\n` + t;
}).join('\n');

let outJs = js, outCss = css;
if (MIN) { const r = minify("'use strict';\n" + js, css); outJs = r.js; outCss = r.css; }

// The exact script text that goes into the page.
const scriptText = MIN ? outJs : "'use strict';\n" + js;

// Parse it before writing anything, so a syntax error can never reach dist/.
try {
  new vm.Script(scriptText, { filename: 'lantern-bundle.js' });
} catch (e) {
  console.error('build failed: the bundled script has a syntax error');
  console.error('  ' + e.message);
  process.exit(1);
}

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Lantern Chess</title>
<meta name="description" content="Learn chess from scratch: lessons on the rules, reading the board, planning and spotting danger, then play the computer with a coach.">
<meta name="theme-color" content="#263045">
<link rel="icon" href="${icon}">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon.svg">
<meta name="apple-mobile-web-app-title" content="Lantern Chess">
<style>
${outCss}
</style>
</head>
<body>
<div id="app"></div>
<noscript><p style="padding:20px">Lantern Chess needs JavaScript to run.</p></noscript>
<script>
${scriptText}
</script>
<script>
// Only on a real site. Opened straight from a file there is nothing to register,
// and the page works offline anyway because everything it needs is already here.
if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
  addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
</script>
</body>
</html>
`;
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
const out = (name, text) => fs.writeFileSync(path.join(__dirname, 'dist', name), text);
out('index.html', html);
out('vercel.json', JSON.stringify({ framework: null }, null, 2) + '\n');

// ---- Installable offline app (PWA) -----------------------------------------
// Four small files beside the page. They are what lets Android offer "Install"
// and keep the app working with no signal. None of them is needed to open
// dist/index.html on its own, which still answers for itself.
out('icon.svg', ICON_ANY + '\n');
out('icon-maskable.svg', ICON_MASKABLE + '\n');

// Relative start_url and scope, so the app works wherever it is served from:
// a project page under /lantern-chess/, a domain root, or a folder on a server.
out('manifest.webmanifest', JSON.stringify({
  name: 'Lantern Chess',
  short_name: 'Lantern',
  description: 'Learn chess from scratch, then play the computer with a coach.',
  start_url: './',
  scope: './',
  display: 'standalone',
  background_color: '#263045',
  theme_color: '#263045',
  icons: [
    { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    { src: 'icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' }
  ]
}, null, 2) + '\n');

// The cache is named after the page's own contents, so a deploy that changes
// nothing reuses the old cache and a deploy that changes anything retires it.
const stamp = crypto.createHash('sha256').update(html).digest('hex').slice(0, 12);
out('sw.js', `// Generated by build.js -- edit that, not this.
const CACHE = 'lantern-${stamp}';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-maskable.svg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

// A new build means a new cache name, so everything older goes.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // The page itself: take the network when there is one, so an update lands on
  // the next visit, and fall back to the copy we kept when there is not.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req)
      .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); return res; })
      .catch(() => caches.match('./index.html').then(r => r || caches.match('./'))));
    return;
  }
  // Everything else is a static file that only changes when the build does.
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});
`);

console.log('built dist/index.html', (html.length / 1024).toFixed(1) + ' KB');
console.log('       + manifest.webmanifest, sw.js (' + stamp + '), icon.svg, icon-maskable.svg');
