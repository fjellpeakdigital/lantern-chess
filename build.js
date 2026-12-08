// Bundles src/ into dist/index.html (one self-contained page)
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), zlib = require('zlib');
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

// ---- The same lantern, in pixels -------------------------------------------
// iOS ignores SVG icons altogether and older Android launchers prefer PNG, so
// the artwork above is drawn a second time into real pixels. Doing it here,
// from the same shapes, means there is still one source of truth for the
// lantern and no binary file in the repository for anyone to regenerate.
const COL = { bg: [38, 48, 69], brass: [243, 195, 90], glass: [255, 227, 160], flame: [234, 125, 44] };

// Is the point inside this rounded rectangle? Clamp it to the inner rectangle
// the corner circles sweep around, and ask how far it had to move.
function inRound(x, y, rx, ry, w, h, r) {
  if (x < rx || y < ry || x > rx + w || y > ry + h) return false;
  const dx = x - Math.min(Math.max(x, rx + r), rx + w - r);
  const dy = y - Math.min(Math.max(y, ry + r), ry + h - r);
  return dx * dx + dy * dy <= r * r;
}

function inPoly(x, y, pts) {
  // Nearly every sample is nowhere near the flame, and walking 80-odd vertices
  // to find that out is what the whole render would otherwise be spent on.
  const bb = pts.box;
  if (x < bb[0] || x > bb[2] || y < bb[1] || y > bb[3]) return false;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// The flame: a cubic up the right, a half circle under the bottom, a cubic back
// up the left. Flattened into a polygon, which is all a fill needs.
const FLAME = (() => {
  const pts = [[32, 25]];
  const cubic = (p0, p1, p2, p3, n) => {
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      pts.push([u*u*u*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t*t*t*p3[0],
                u*u*u*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t*t*t*p3[1]]);
    }
  };
  cubic([32, 25], [37, 31], [39, 34], [39, 38], 24);
  for (let i = 1; i <= 36; i++) { const a = Math.PI * i / 36; pts.push([32 + 7 * Math.cos(a), 38 + 7 * Math.sin(a)]); }
  cubic([25, 38], [25, 34], [27, 31], [32, 25], 24);
  pts.box = pts.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])],
                       [Infinity, Infinity, -Infinity, -Infinity]);
  return pts;
})();

// Painted back to front, the same order the SVG draws them in. The body's
// 3-wide stroke is just the brass shape underneath the glass one, inset.
function lanternLayers(kind) {
  const scale = kind === 'maskable' ? 0.62 : kind === 'apple' ? 0.8 : 1;
  const back = kind === 'tile'
    ? { c: COL.bg, hit: (x, y) => inRound(x, y, 0, 0, 64, 64, 14) }
    : { c: COL.bg, hit: () => true };
  const art = [
    { c: COL.brass, hit: (x, y) => inRound(x, y, 19, 11, 26, 7, 3) },
    { c: COL.brass, hit: (x, y) => inRound(x, y, 15.5, 16.5, 33, 36, 8.5) },
    { c: COL.glass, hit: (x, y) => inRound(x, y, 18.5, 19.5, 27, 30, 5.5) },
    { c: COL.flame, hit: (x, y) => inPoly(x, y, FLAME) },
    { c: COL.brass, hit: (x, y) => inRound(x, y, 19, 51, 26, 7, 3) }
  ];
  // Scaling about the middle: push the sample back out to the lantern's space.
  const put = (x, y) => [(x - 32) / scale + 32, (y - 32) / scale + 32];
  return [back].concat(art.map(a => ({ c: a.c, hit: (x, y) => { const q = put(x, y); return a.hit(q[0], q[1]); } })));
}

// 3x3 samples a pixel, which is enough to keep the curves smooth at these
// sizes. Colour is averaged over the samples that landed on something, so the
// rounded corners fade out instead of fraying.
function drawIcon(size, kind) {
  const layers = lanternLayers(kind), S = 3, n = S * S, buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, hits = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const x = (px + (sx + 0.5) / S) * 64 / size, y = (py + (sy + 0.5) / S) * 64 / size;
        let c = null;
        for (const l of layers) if (l.hit(x, y)) c = l.c;
        if (c) { r += c[0]; g += c[1]; b += c[2]; hits++; }
      }
      const i = (py * size + px) * 4;
      buf[i] = hits ? Math.round(r / hits) : 0;
      buf[i + 1] = hits ? Math.round(g / hits) : 0;
      buf[i + 2] = hits ? Math.round(b / hits) : 0;
      buf[i + 3] = Math.round(255 * hits / n);
    }
  }
  return buf;
}

// ---- A very small PNG writer ------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c; }
  return t;
})();
const crc32 = buf => { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function toPng(size, rgba) {
  // One filter byte (0, "none") in front of each row, then deflate the lot.
  const stride = size * 4, raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (stride + 1)] = 0; rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits per channel, RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}
const pngIcon = (size, kind) => toPng(size, drawIcon(size, kind));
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
<link rel="apple-touch-icon" href="apple-touch-icon.png">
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
// A manifest, a service worker and the icons, beside the page. They are what
// lets Android offer "Install" and keep the app working with no signal. None of
// them is needed to open dist/index.html on its own, which still answers for
// itself.
out('icon.svg', ICON_ANY + '\n');
out('icon-192.png', pngIcon(192, 'tile'));
out('icon-512.png', pngIcon(512, 'tile'));
out('icon-maskable-512.png', pngIcon(512, 'maskable'));
// iOS rounds this itself, so it wants a full square with room at the edges.
out('apple-touch-icon.png', pngIcon(180, 'apple'));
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
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: 'icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' }
  ]
}, null, 2) + '\n');

// The cache is named after the page's own contents, so a deploy that changes
// nothing reuses the old cache and a deploy that changes anything retires it.
const stamp = crypto.createHash('sha256').update(html).digest('hex').slice(0, 12);
out('sw.js', `// Generated by build.js -- edit that, not this.
const CACHE = 'lantern-${stamp}';
const ASSETS = ['./', './index.html', './manifest.webmanifest',
  './icon.svg', './icon-maskable.svg',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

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
console.log('       + manifest.webmanifest, sw.js (' + stamp + '), 2 svg + 4 png icons');
