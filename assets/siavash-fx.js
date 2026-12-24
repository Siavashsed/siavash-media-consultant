/*
 * siavash-fx.js : effects module for siavash.html
 *
 *
 * Load: <script type="module" src="assets/siavash-fx.js"></script>
 * after <script defer src="assets/vendor/gsap-3.12.5.min.js"></script>.
 * Styles: assets/siavash-fx.css. Every effect is one function below, built
 * into its mount on DOMContentLoaded. Each loops only while on screen,
 * rebuilds on resize, honours prefers-reduced-motion and degrades to its
 * static state when window.gsap is missing.
 */

const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const G = () => (window.gsap && typeof window.gsap.timeline === 'function' ? window.gsap : null);
const NS = 'http://www.w3.org/2000/svg';
let UID = 0;
const uid = (p) => `sfx-${p}-${++UID}`;
const RAMP = [[29, 233, 168], [56, 189, 248], [139, 92, 246]]; // mint, sky, violet
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- shared helpers ---------- */

// Colour along the mint -> sky -> violet ramp, t in [0,1].
function ramp(t) {
  t = clamp(t, 0, 1) * 2;
  const i = Math.min(1, Math.floor(t)), f = t - i, a = RAMP[i], b = RAMP[i + 1];
  return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
}

// Seeded random (mulberry32) so hand-drawn marks are stable per build.
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function svg(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}

function h(tag, cls, parent, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  if (parent) parent.appendChild(n);
  return n;
}

// IntersectionObserver wrapper: calls onIn / onOut as the mount enters or leaves.
function watch(el, onIn, onOut) {
  const io = new IntersectionObserver((es) => {
    for (const e of es) (e.isIntersecting ? onIn : onOut)();
  }, { rootMargin: '60px' });
  io.observe(el);
  return io;
}

// ResizeObserver wrapper: debounced, ignores the initial observation.
function onResize(el, fn) {
  let w = el.clientWidth, hh = el.clientHeight, t = 0;
  const ro = new ResizeObserver(() => {
    const nw = el.clientWidth, nh = el.clientHeight;
    if (nw === w && nh === hh) return;
    w = nw; hh = nh;
    clearTimeout(t); t = setTimeout(fn, 120);
  });
  ro.observe(el);
  return ro;
}

// rAF loop with start / stop, dt clamped so a tab switch does not jump.
function rafLoop(tick) {
  let id = 0, on = false, last = 0;
  const f = (t) => {
    if (!on) return;
    tick(t, Math.min(50, last ? t - last : 16));
    last = t; id = requestAnimationFrame(f);
  };
  return {
    start() { if (on) return; on = true; last = 0; id = requestAnimationFrame(f); },
    stop() { on = false; cancelAnimationFrame(id); },
  };
}

// One Google Fonts link for the extra faces; resolves when the sheet is in.
let fontSheet;
function loadFonts() {
  if (fontSheet) return fontSheet;
  fontSheet = new Promise((res) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@1,600&family=Fraunces:ital,wght@1,600&family=Inter+Tight:wght@700;800;900&family=JetBrains+Mono:wght@400;500&display=swap';
    l.onload = l.onerror = () => res();
    document.head.appendChild(l);
    setTimeout(res, 3000);
  });
  return fontSheet;
}
async function font(spec) {
  await loadFonts();
  try { await Promise.race([document.fonts.load(spec), new Promise((r) => setTimeout(r, 2500))]); } catch (e) { /* static fallback */ }
}

/* ---------- 1. particles: word as ~3000 spring particles on canvas ---------- */
async function fxParticles(el) {
  el.classList.add('sfx', 'sfx-particles');
  const word = el.dataset.word || 'Ship';
  await font('800 100px "Inter Tight"');
  const cv = h('canvas', 'sfx-fill', el);
  const ctx = cv.getContext('2d');
  const BANDS = 12;
  let W = 0, H = 0, N = 0, R = 60, size = 1.6, X, Y, VX, VY, HX, HY, bands = [], styles = [];
  let flown = false, visible = false;
  const ptr = { x: -1e4, y: -1e4, t: -1e9 };

  function build() {
    W = el.clientWidth; H = el.clientHeight;
    if (!W || !H) return false;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Draw the word offscreen at 80% width / 42% height.
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const o = off.getContext('2d', { willReadFrequently: true });
    let fs = H * (+el.dataset.hf || 0.42);
    o.font = `800 ${fs}px "Inter Tight", sans-serif`;
    fs = Math.min(fs, (fs * W * (+el.dataset.fit || 0.8)) / Math.max(1, o.measureText(word).width));
    o.font = `800 ${fs}px "Inter Tight", sans-serif`;
    o.textAlign = 'center'; o.textBaseline = 'middle';
    o.fillText(word, W / 2, H / 2);
    const data = o.getImageData(0, 0, W, H).data;
    // Area estimate at 2px, then the finest step from 2px that keeps ~3000.
    let c2 = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (data[(y * W + x) * 4 + 3] > 128) c2++;
    const step = Math.max(2, Math.round(Math.sqrt((c2 * 4) / (+el.dataset.n || 3000))));
    const hx = [], hy = [];
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) if (data[(y * W + x) * 4 + 3] > 128) { hx.push(x); hy.push(y); }
    N = hx.length;
    HX = Float32Array.from(hx); HY = Float32Array.from(hy);
    X = Float32Array.from(hx); Y = Float32Array.from(hy);
    VX = new Float32Array(N); VY = new Float32Array(N);
    size = Math.max(1.2, step * 0.62);
    R = clamp(W * 0.16, 48, 90);
    // Colour bands across x so a frame is twelve fillStyle changes.
    // Ramp runs across the word's own x extent, not the stage.
    let x0 = W, x1 = 0; for (let i = 0; i < N; i++) { x0 = Math.min(x0, HX[i]); x1 = Math.max(x1, HX[i]); }
    const span = Math.max(1, x1 - x0);
    bands = Array.from({ length: BANDS }, () => []);
    for (let i = 0; i < N; i++) bands[clamp(Math.floor(((HX[i] - x0) / span) * BANDS), 0, BANDS - 1)].push(i);
    bands = bands.map((b) => Uint32Array.from(b));
    styles = bands.map((_, b) => { const c = ramp((b + 0.5) / BANDS); return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`; });
    if (flown || RM) return true;
    return true;
  }

  function scatter() {
    for (let i = 0; i < N; i++) { X[i] = Math.random() * W; Y[i] = Math.random() * H; VX[i] = VY[i] = 0; }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (let b = 0; b < bands.length; b++) {
      ctx.fillStyle = styles[b];
      const idx = bands[b];
      for (let k = 0; k < idx.length; k++) { const i = idx[k]; ctx.fillRect(X[i], Y[i], size, size); }
    }
  }

  function step(t) {
    let px = ptr.x, py = ptr.y;
    if (t - ptr.t > 1800) { // idle: a virtual pointer sweeps through the word
      px = W * (0.5 + 0.42 * Math.sin(t * 0.00055));
      py = H * (0.5 + 0.16 * Math.sin(t * 0.0013));
    }
    const R2 = R * R;
    for (let i = 0; i < N; i++) {
      const dx = X[i] - px, dy = Y[i] - py, d2 = dx * dx + dy * dy;
      if (d2 < R2 && d2 > 0.01) { const d = Math.sqrt(d2), f = (1 - d / R) * 3.2; VX[i] += (dx / d) * f; VY[i] += (dy / d) * f; }
      VX[i] = (VX[i] + (HX[i] - X[i]) * 0.05) * 0.86;
      VY[i] = (VY[i] + (HY[i] - Y[i]) * 0.05) * 0.86;
      X[i] += VX[i]; Y[i] += VY[i];
    }
    draw();
  }

  const loop = rafLoop(step);
  if (!build()) return;
  if (RM) { draw(); onResize(el, () => build() && draw()); return; }

  const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  el.addEventListener('pointermove', (e) => { [ptr.x, ptr.y] = pos(e); ptr.t = performance.now(); });
  el.addEventListener('pointerleave', () => { ptr.x = ptr.y = -1e4; });
  el.addEventListener('pointerdown', (e) => { // tap explodes the word
    const [x, y] = pos(e);
    for (let i = 0; i < N; i++) {
      const dx = X[i] - x, dy = Y[i] - y, d = Math.hypot(dx, dy) || 1, f = 18 + Math.random() * 26;
      VX[i] += (dx / d) * f; VY[i] += (dy / d) * f;
    }
    ptr.t = performance.now();
  });
  watch(el, () => { visible = true; if (!flown) { flown = true; scatter(); } loop.start(); }, () => { visible = false; loop.stop(); });
  onResize(el, () => { build(); if (!visible) draw(); });
}

/* ---------- 2. glass: frosted letters over drifting gradient shapes ---------- */
async function fxGlass(el) {
  el.classList.add('sfx', 'sfx-glass');
  const word = el.dataset.word || 'Glass';
  await font('900 100px "Inter Tight"');
  const id = uid('glass');
  const PAIRS = [['#1de9a8', '#38bdf8'], ['#8b5cf6', '#ff6b6b'], ['#f5b544', '#ff6b6b'], ['#38bdf8', '#8b5cf6'], ['#ff6b6b', '#f5b544']];
  // kind, base x/y (fraction), size (fraction of min side), drift speed, spin speed
  const SPEC = [['c', 0.22, 0.5, 0.36, 0.42, 0], ['s', 0.42, 0.34, 0.5, 0.31, 0.012], ['c', 0.66, 0.62, 0.3, 0.37, 0], ['s', 0.84, 0.4, 0.44, 0.27, -0.009], ['c', 0.54, 0.78, 0.26, 0.47, 0]];
  const root = svg('svg', { class: 'sfx-fill', 'aria-hidden': 'true' });
  el.setAttribute('role', 'img'); el.setAttribute('aria-label', word);
  el.appendChild(root);
  const defs = svg('defs', {}, root);
  PAIRS.forEach((p, i) => {
    const g = svg('linearGradient', { id: `${id}-g${i}`, x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
    svg('stop', { offset: 0, 'stop-color': p[0] }, g); svg('stop', { offset: 1, 'stop-color': p[1] }, g);
  });
  const fb = svg('filter', { id: `${id}-blur`, x: '-20%', y: '-20%', width: '140%', height: '140%' }, defs);
  svg('feGaussianBlur', { stdDeviation: 14 }, fb);
  const fs = svg('filter', { id: `${id}-sh`, x: '-10%', y: '-30%', width: '120%', height: '160%' }, defs);
  svg('feGaussianBlur', { stdDeviation: 7 }, fs);
  const edge = svg('linearGradient', { id: `${id}-edge`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  [[0, 0.9], [0.5, 0.08], [1, 0.4]].forEach(([o, a]) => svg('stop', { offset: o, 'stop-color': '#f7f8f6', 'stop-opacity': a }, edge));
  const sheen = svg('linearGradient', { id: `${id}-sheen`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  svg('stop', { offset: 0, 'stop-color': '#f7f8f6', 'stop-opacity': 0.55 }, sheen);
  svg('stop', { offset: 0.45, 'stop-color': '#f7f8f6', 'stop-opacity': 0 }, sheen);
  const clip = svg('clipPath', { id: `${id}-clip` }, defs);
  const shapes = svg('g', { id: `${id}-shapes` }, defs);
  const nodes = SPEC.map((s, i) => s[0] === 'c'
    ? svg('circle', { r: 1, fill: `url(#${id}-g${i})` }, shapes)
    : svg('rect', { fill: `url(#${id}-g${i})` }, shapes));
  const base = svg('rect', { x: 0, y: 0, fill: 'none' }, root);
  svg('use', { href: `#${id}-shapes` }, root);
  const texts = [];
  const mkText = (parent, attrs) => { const t = svg('text', { 'text-anchor': 'middle', 'font-family': '"Inter Tight", sans-serif', 'font-weight': 900, ...attrs }, parent); t.textContent = word; texts.push(t); return t; };
  mkText(root, { fill: '#000000', opacity: 0.6, filter: `url(#${id}-sh)`, class: 'sfx-glass-shadow' });
  mkText(clip, {});
  const glass = svg('g', { 'clip-path': `url(#${id}-clip)` }, root);
  const gBase = svg('rect', { x: 0, y: 0, fill: '#111413' }, glass);
  svg('use', { href: `#${id}-shapes`, filter: `url(#${id}-blur)` }, glass);
  const tint = svg('rect', { x: 0, y: 0, fill: '#ffffff', 'fill-opacity': 0.05 }, glass);
  const lit = svg('rect', { x: 0, fill: `url(#${id}-sheen)` }, glass);
  // Rim from the merged silhouette (erode + out), so overlapping glyph contours (the R) draw no inner lines.
  const fr = svg('filter', { id: `${id}-rim`, x: '-5%', y: '-5%', width: '110%', height: '110%' }, defs);
  svg('feMorphology', { in: 'SourceAlpha', operator: 'erode', radius: 1.2, result: 'e' }, fr);
  svg('feComposite', { in: 'SourceGraphic', in2: 'e', operator: 'out' }, fr);
  mkText(root, { fill: `url(#${id}-edge)`, filter: `url(#${id}-rim)` });

  let W = 0, H = 0, M = 0, mint = { x: 0, y: 0 }, ptr = null;
  function build() {
    W = el.clientWidth; H = el.clientHeight; if (!W || !H) return;
    M = Math.min(W, H);
    root.setAttribute('viewBox', `0 0 ${W} ${H}`);
    [base, gBase, tint].forEach((r) => { r.setAttribute('width', W); r.setAttribute('height', H); });
    const t0 = texts[0]; t0.setAttribute('font-size', 100);
    const len = t0.getComputedTextLength() || word.length * 60;
    const size = Math.min((100 * W * 0.86) / len, H * 0.82);
    const y = H / 2 + size * 0.35;
    texts.forEach((t, i) => { t.setAttribute('font-size', size); t.setAttribute('x', W / 2); t.setAttribute('y', i === 0 ? y + size * 0.06 : y); });
    lit.setAttribute('y', y - size * 0.72); lit.setAttribute('width', W); lit.setAttribute('height', size * 0.8);
    mint = { x: SPEC[0][1] * W, y: SPEC[0][2] * H };
    frame(0);
  }
  function frame(t) {
    const s = t * 0.001;
    SPEC.forEach((sp, i) => {
      let x = sp[1] * W + Math.sin(s * sp[4] + i * 1.7) * W * 0.07;
      let y = sp[2] * H + Math.cos(s * sp[4] * 1.3 + i) * H * 0.1;
      if (i === 0) { // mint eases toward the pointer
        const tx = ptr ? ptr.x : x, ty = ptr ? ptr.y : y;
        mint.x = lerp(mint.x, tx, 0.06); mint.y = lerp(mint.y, ty, 0.06); x = mint.x; y = mint.y;
      }
      const z = sp[3] * M, n = nodes[i];
      if (sp[0] === 'c') { n.setAttribute('cx', x); n.setAttribute('cy', y); n.setAttribute('r', z / 2); }
      else {
        n.setAttribute('x', x - z / 2); n.setAttribute('y', y - z / 2); n.setAttribute('width', z); n.setAttribute('height', z);
        n.setAttribute('rx', z * 0.22); n.setAttribute('transform', `rotate(${(t * sp[5] * 0.06) % 360} ${x} ${y})`);
      }
    });
  }
  build();
  onResize(el, build);
  if (RM) return;
  el.addEventListener('pointermove', (e) => { const r = el.getBoundingClientRect(); ptr = { x: e.clientX - r.left, y: e.clientY - r.top }; });
  el.addEventListener('pointerleave', () => { ptr = null; });
  const loop = rafLoop((t) => frame(t));
  watch(el, loop.start, loop.stop);
}

/* ---------- 3. drawon: Fraunces word stroked on, then filled ---------- */
async function fxDrawon(el) {
  el.classList.add('sfx', 'sfx-drawon');
  const word = el.dataset.word || 'Draw';
  await font('italic 600 100px "Fraunces"');
  const id = uid('draw');
  const root = svg('svg', { viewBox: '0 0 600 250', class: 'sfx-drawon-svg', role: 'img', 'aria-label': word });
  el.appendChild(root);
  const label = h('div', 'sfx-step', el, '01 stroke');
  const defs = svg('defs', {}, root);
  const grad = svg('linearGradient', { id: `${id}-g`, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 600, y2: 0 }, defs);
  [['0', '#1de9a8'], ['0.5', '#38bdf8'], ['1', '#8b5cf6']].forEach(([o, c]) => svg('stop', { offset: o, 'stop-color': c }, grad));
  const text = svg('text', { x: 300, y: 180, 'text-anchor': 'middle', 'font-family': '"Fraunces", serif', 'font-style': 'italic', 'font-weight': 600, 'font-size': 190 }, root);
  const spans = [...word].map((ch) => {
    const s = svg('tspan', { fill: `url(#${id}-g)`, 'fill-opacity': 0, stroke: '#1de9a8', 'stroke-width': 1.6, 'stroke-dasharray': 2400, 'stroke-dashoffset': 2400 }, text);
    s.textContent = ch; return s;
  });
  // Widen the viewBox when the word is wider than 560 units.
  const len = text.getComputedTextLength();
  const vw = Math.max(600, Math.ceil(len + 60));
  root.setAttribute('viewBox', `0 0 ${vw} 250`); text.setAttribute('x', vw / 2);
  grad.setAttribute('x1', (vw - len) / 2); grad.setAttribute('x2', (vw + len) / 2);

  const gsap = G();
  const finished = () => { spans.forEach((s) => { s.style.strokeDashoffset = 0; s.style.fillOpacity = 1; s.style.strokeOpacity = 0.3; }); label.textContent = '02 fill'; };
  if (RM || !gsap) { finished(); return; }
  const tl = gsap.timeline({ repeat: -1, paused: true });
  tl.set(spans, { strokeDashoffset: 2400, fillOpacity: 0, strokeOpacity: 1 })
    .set(text, { opacity: 1 })
    .call(() => { label.textContent = '01 stroke'; })
    .to(spans, { strokeDashoffset: 0, duration: 1.8, ease: 'power2.inOut', stagger: 0.14 })
    .call(() => { label.textContent = '02 fill'; })
    .to(spans, { fillOpacity: 1, strokeOpacity: 0.3, duration: 0.8, stagger: 0.06, ease: 'power1.out' })
    .to({}, { duration: 1.6 })
    .to(text, { opacity: 0, duration: 0.5, ease: 'power1.in' });
  watch(el, () => tl.play(), () => tl.pause());
}

/* ---------- 4. annotate: hand-drawn loop, arrow and note on a heading ---------- */
async function fxAnnotate(el) {
  const mark = el.querySelector('[data-mark]');
  if (!mark) return;
  el.classList.add('sfx-annotate');
  mark.classList.add('sfx-mark');
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  await font('italic 600 40px "Cormorant Garamond"');
  // Decoration layer is aria-hidden and absolutely placed: the heading text and height do not change.
  const layer = h('span', 'sfx-annot-layer', el); layer.setAttribute('aria-hidden', 'true');
  const note = h('span', 'sfx-note', layer); note.textContent = el.dataset.note || 'this one';
  const root = svg('svg', { class: 'sfx-annot-svg' }, layer);
  const P = (cls, w, o) => svg('path', { class: cls, fill: 'none', stroke: '#ff6b6b', 'stroke-width': w, 'stroke-opacity': o, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 }, root);
  const loopA = P('a', 2.4, 0.95), loopB = P('b', 1.3, 0.5), arrow = P('c', 1.8, 0.9), head = P('d', 1.8, 0.9);
  const spow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

  // Rough loop: 28 jittered points over 1.12 turns on a squared ellipse, quadratic-midpoint smoothed.
  function loopPath(cx, cy, a, b, seed, dx = 0, dy = 0) {
    const r = rng(seed), pts = [], n = 28, t0 = -Math.PI * 0.82;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), t = t0 + k * Math.PI * 2 * 1.12;
      const w = 1 + (r() - 0.5) * 0.14, s = 1 + 0.05 * k;
      pts.push([cx + dx + spow(Math.cos(t), 0.55) * a * w * s, cy + dy + spow(Math.sin(t), 0.7) * b * w * s]);
    }
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < n - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += ` Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const l = pts[n - 1]; return d + ` L${l[0].toFixed(1)} ${l[1].toFixed(1)}`;
  }

  function build() {
    const hr = el.getBoundingClientRect(), mr = mark.getBoundingClientRect();
    if (!hr.width) return;
    root.setAttribute('width', hr.width); root.setAttribute('height', hr.height);
    root.setAttribute('viewBox', `0 0 ${hr.width} ${hr.height}`);
    const cx = mr.left - hr.left + mr.width / 2, cy = mr.top - hr.top + mr.height / 2;
    const a = mr.width / 2 + 6, b = mr.height / 2 + 3;
    loopA.setAttribute('d', loopPath(cx, cy, a, b, 11));
    loopB.setAttribute('d', loopPath(cx, cy, a * 1.02, b * 1.04, 29, 1.5, -1.2));
    // Note above the heading, to the right of the mark, clamped inside the heading width.
    const nw = note.offsetWidth, nh = note.offsetHeight;
    const nl = clamp(mr.right - hr.left + 8, 0, Math.max(0, document.documentElement.clientWidth - hr.left - nw - 12)); // stays inside the viewport
    const nt = Math.min(-nh - 14, mr.top - hr.top - nh - 30);
    note.style.left = nl + 'px'; note.style.top = nt + 'px';
    // Arrow from the note down onto the loop's upper right shoulder.
    const ex = cx + spow(Math.cos(-Math.PI / 4), 0.55) * a + 3, ey = cy + spow(Math.sin(-Math.PI / 4), 0.7) * b - 3;
    const sx = nl + Math.min(18, nw * 0.2), sy = nt + nh + 2;
    const qx = (sx + ex) / 2 + (ey - sy) * 0.35 + 10, qy = (sy + ey) / 2 - (ex - sx) * 0.2;
    arrow.setAttribute('d', `M${sx} ${sy} Q${qx} ${qy} ${ex} ${ey}`);
    const th = Math.atan2(ey - qy, ex - qx), L = 10, sp = (28 * Math.PI) / 180;
    const p1 = [ex - L * Math.cos(th - sp), ey - L * Math.sin(th - sp)], p2 = [ex - L * Math.cos(th + sp), ey - L * Math.sin(th + sp)];
    head.setAttribute('d', `M${p1[0]} ${p1[1]} L${ex} ${ey} L${p2[0]} ${p2[1]}`);
  }
  build();
  onResize(el, build);
  addEventListener('resize', () => requestAnimationFrame(build));

  const gsap = G(), paths = [loopA, loopB, arrow, head];
  if (RM || !gsap) { paths.forEach((p) => (p.style.strokeDashoffset = 0)); note.style.clipPath = 'none'; return; }
  const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.3, paused: true });
  tl.set(paths, { strokeDashoffset: 1 }).set(note, { clipPath: 'inset(-20% 100% -20% 0%)' }).set(layer, { opacity: 1 })
    .to(note, { clipPath: 'inset(-20% 0% -20% 0%)', duration: 0.7, ease: 'power1.inOut' }, 0)
    .to(loopA, { strokeDashoffset: 0, duration: 0.75, ease: 'power2.inOut' }, 0.15)
    .to(loopB, { strokeDashoffset: 0, duration: 0.45, ease: 'power2.out' }, '>-0.1')
    .to(arrow, { strokeDashoffset: 0, duration: 0.5, ease: 'power2.inOut' }, '>')
    .to(head, { strokeDashoffset: 0, duration: 0.18, ease: 'power1.out' }, '>')
    .to({}, { duration: 3.2 })
    .to(layer, { opacity: 0, duration: 0.4 });
  watch(el, () => tl.play(), () => tl.pause());
}

/* ---------- 5. terminal: CRT log that types, streams and replays ---------- */
function fxTerminal(el) {
  el.classList.add('sfx', 'sfx-term');
  const cmd = el.dataset.cmd || 'npm run ship';
  let lines = [
    { t: 'lint    eslint . --max-warnings 0', c: 'steel' },
    { t: 'lint    0 problems', c: 'mint' },
    { t: 'test    vitest run', c: 'steel' },
    { t: 'test    48 passed, 0 failed (2.1s)', c: 'mint' },
    { t: '[[bar]]build', c: 'amber' },
    { t: 'deploy  edge: 14 regions live', c: 'mint' },
    { t: 'done in 6.4s', c: 'steel' },
  ];
  // data-lines: JSON array of strings or {t, c} (c: steel | amber | mint). "[[bar]]label" = progress bar.
  if (el.dataset.lines) {
    try {
      const arr = JSON.parse(el.dataset.lines);
      if (Array.isArray(arr) && arr.length) lines = arr.map((x, i) => typeof x === 'string'
        ? { t: x, c: i === arr.length - 1 ? 'mint' : /\d+%|warn/i.test(x) ? 'amber' : 'steel' } : { t: String(x.t || ''), c: x.c || 'steel' });
    } catch (e) { /* keep defaults */ }
  }
  el.innerHTML = '';
  const bar = h('div', 'sfx-term-bar', el, '<i></i><i></i><i></i><span>~/ship</span>');
  bar.setAttribute('aria-hidden', 'true');
  const body = h('div', 'sfx-term-body', el);
  body.setAttribute('role', 'log');
  const cursor = h('span', 'sfx-cursor'); cursor.setAttribute('aria-hidden', 'true');
  const barText = (k, label) => `${(label || 'build').padEnd(8)}[${'#'.repeat(k)}${'.'.repeat(10 - k)}] ${k * 10}%`;
  const maxLines = () => { const cs = getComputedStyle(body); return Math.max(3, Math.floor((body.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / (parseFloat(cs.lineHeight) || 20))); };
  function add(text, c) {
    const d = h('div', `sfx-l sfx-${c}`, body); d.textContent = text;
    while (body.children.length > maxLines()) body.removeChild(body.firstChild);
    d.appendChild(cursor); return d;
  }
  const prompt = () => { const d = add('', 'mint'); d.innerHTML = '<span class="sfx-steel">$ </span><span class="sfx-cmd"></span>'; d.appendChild(cursor); return d.querySelector('.sfx-cmd'); };

  if (RM) { // finished log, no flicker
    prompt().textContent = cmd;
    lines.forEach((l) => add(l.t.startsWith('[[bar]]') ? barText(10, l.t.slice(7)) : l.t, l.c));
    return;
  }
  let gen = 0;
  const wait = (ms, g) => new Promise((r) => setTimeout(() => r(g === gen), ms));
  // Pre-fill with the last finished run so the window never opens on empty black;
  // each new run appends below it and maxLines() scrolls the oldest lines off.
  let filled = false;
  async function run(g) {
    if (!filled) {
      filled = true; body.innerHTML = '';
      prompt().textContent = cmd;
      lines.forEach((l) => add(l.t.startsWith('[[bar]]') ? barText(10, l.t.slice(7)) : l.t, l.c));
    }
    while (g === gen) {
      const c = prompt();
      for (const ch of cmd) { c.textContent += ch; if (!(await wait(45 + Math.random() * 40, g))) return; }
      if (!(await wait(260, g))) return;
      for (const l of lines) {
        if (l.t.startsWith('[[bar]]')) {
          const label = l.t.slice(7), d = add(barText(0, label), l.c);
          for (let k = 1; k <= 10; k++) { if (!(await wait(110, g))) return; d.firstChild.textContent = barText(k, label); }
        } else add(l.t, l.c);
        if (!(await wait(260, g))) return;
      }
      if (!(await wait(2800, g))) return;
    }
  }
  watch(el, () => { gen++; run(gen); }, () => { gen++; });
}

/* ---------- 6. pearl button: wrap markup, optional star glyph ---------- */
function fxPearl(btn) {
  if (!btn.querySelector(':scope > .sfx-pearl-wrap')) {
    const wrap = h('span', 'sfx-pearl-wrap'), label = h('span', 'sfx-pearl-label', wrap);
    while (btn.firstChild) label.appendChild(btn.firstChild);
    btn.appendChild(wrap);
  }
  if (btn.hasAttribute('data-pearl-star') && !btn.querySelector('.sfx-pearl-star')) {
    const label = btn.querySelector('.sfx-pearl-label');
    const d = 'M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z';
    const s = h('span', 'sfx-pearl-star', null, `<svg viewBox="0 0 24 24" class="o"><path d="${d}"/></svg><svg viewBox="0 0 24 24" class="f"><path d="${d}"/></svg>`);
    s.setAttribute('aria-hidden', 'true');
    label.insertBefore(s, label.firstChild);
  }
}

/* ---------- 7. bento: six dark tiles, hero tile is a live mountain range ---------- */
function fxBento(el) {
  el.classList.add('sfx', 'sfx-bento');
  let tiles = [...el.querySelectorAll(':scope > [data-tile]')];
  if (!tiles.length) {
    const ph = [['hero', '<span class="sfx-k">Live terrain</span><b>Ranges, generated</b><p>Ridged noise, three layers, drawn every frame.</p>'],
      ['', '<span class="sfx-k"><span class="sfx-pulse"></span>Match rate</span><b>98%</b><p>CAPI events matched</p>'],
      ['', '<span class="sfx-k">Return</span><b>3.4x</b><p>Blended ROAS</p>'],
      ['', '<span class="sfx-k">Launches</span><b>12</b><p>Shipped this year</p>'],
      ['', '<span class="sfx-k">Latency</span><b>41ms</b><p>Edge p95</p>'],
      ['', '<span class="sfx-k">Uptime</span><b>99.98%</b><p>Rolling 90 days</p>']];
    tiles = ph.map(([k, html]) => { const t = h('div', '', el, html); t.dataset.tile = k; return t; });
  }
  tiles = tiles.slice(0, 6);
  const hero = tiles.find((t) => t.dataset.tile === 'hero') || tiles[0];
  el.prepend(hero);
  tiles.forEach((t, i) => {
    t.classList.add('sfx-tile', i % 2 ? 'sfx-tile-b' : 'sfx-tile-a');
    if (!t.querySelector('.sfx-arrow')) h('span', 'sfx-arrow', t, '<svg viewBox="0 0 16 16"><path d="M5 11L11 5M6 5h5v5"/></svg>').setAttribute('aria-hidden', 'true');
  });
  hero.classList.add('sfx-tile-hero');
  if (!hero.querySelector('.sfx-ping')) h('span', 'sfx-ping', hero).setAttribute('aria-hidden', 'true');
  const inner = h('div', 'sfx-tile-inner');
  [...hero.childNodes].forEach((n) => { if (!(n.classList && (n.classList.contains('sfx-arrow') || n.classList.contains('sfx-ping')))) inner.appendChild(n); });
  hero.appendChild(inner);
  const cv = h('canvas', 'sfx-fill sfx-terrain'); hero.prepend(cv);
  const ctx = cv.getContext('2d');

  // Value noise: hash sin*43758.5453, smoothstep interpolation, 5-octave fbm, x2.03 per octave.
  const hash = (n) => { const s = Math.sin(n) * 43758.5453; return s - Math.floor(s); };
  const vnoise = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u); };
  const fbm = (x) => { let v = 0, a = 0.5; for (let o = 0; o < 5; o++) { v += a * (1 - Math.abs(2 * vnoise(x) - 1)); x *= 2.03; a *= 0.5; } return v; };
  const LAYERS = [{ c: '#39423e', base: 0.74, amp: 0.3, f: 2.2, seed: 3.1 }, { c: '#202725', base: 0.86, amp: 0.4, f: 1.5, seed: 17.7 }, { c: '#0a0d0c', base: 1.02, amp: 0.52, f: 1.0, seed: 41.3 }];
  let W = 0, H = 0, lean = 0, leanT = 0;
  function size() {
    W = hero.clientWidth; H = hero.clientHeight; if (!W || !H) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function draw(t) {
    if (!W) return;
    lean = lerp(lean, leanT, 0.08);
    const s = t * 0.001;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0b0f0e'); sky.addColorStop(1, '#141a17');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.5, H * 0.92, 0, W * 0.5, H * 0.92, Math.max(W, H) * 0.6);
    glow.addColorStop(0, 'rgba(29,233,168,0.30)'); glow.addColorStop(1, 'rgba(29,233,168,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    const stepX = Math.max(2, W / 260);
    LAYERS.forEach((L, li) => {
      const shift = lean * (li + 1) * 10 + s * 0.6 * (li + 1);
      let top = H;
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W + stepX; x += stepX) {
        const y = H * (L.base - L.amp * fbm(((x + shift) / W) * L.f + L.seed));
        top = Math.min(top, y); ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H); ctx.closePath();
      if (li === 0) { // snow on the far range
        const g = ctx.createLinearGradient(0, top, 0, top + H * 0.16);
        g.addColorStop(0, '#dfe8e4'); g.addColorStop(0.55, '#7b8782'); g.addColorStop(1, L.c);
        ctx.fillStyle = g;
      } else ctx.fillStyle = L.c;
      ctx.fill();
      if (li < 2) { // mist bands drifting between ranges
        const my = H * (0.7 + li * 0.12), mx = Math.sin(s * 0.25 + li * 2) * W * 0.15;
        const m = ctx.createLinearGradient(0, my - H * 0.06, 0, my + H * 0.06);
        m.addColorStop(0, 'rgba(200,220,212,0)'); m.addColorStop(0.5, `rgba(200,220,212,${0.12 - li * 0.03})`); m.addColorStop(1, 'rgba(200,220,212,0)');
        ctx.fillStyle = m; ctx.fillRect(mx - W * 0.2, my - H * 0.06, W * 1.4, H * 0.12);
      }
    });
  }
  size(); draw(0);
  onResize(hero, () => { size(); draw(performance.now()); });
  if (RM) return;
  hero.addEventListener('pointermove', (e) => { const r = hero.getBoundingClientRect(); leanT = ((e.clientX - r.left) / r.width - 0.5) * 2; });
  hero.addEventListener('pointerleave', () => { leanT = 0; });
  const loop = rafLoop(draw);
  watch(hero, loop.start, loop.stop);
}

/* ---------- 8. launch: hero card with a draggable frame and burger nav ---------- */
function fxLaunch(el) {
  el.classList.add('sfx', 'sfx-launch');
  const title = el.dataset.title || 'Give the idea the surface it deserves';
  const sub = el.dataset.sub || 'Launch pages, funnels and tracking that ship in a week, not a quarter.';
  el.innerHTML = '';
  const frame = h('div', 'sfx-lf', el);
  frame.innerHTML = `
    <div class="sfx-lf-top"><span class="sfx-lf-logo"><i></i>Lumen</span>
      <nav class="sfx-lf-nav"><a>Product</a><a>Pricing</a><a>Docs</a></nav>
      <span class="sfx-lf-auth"><a>Sign in</a><a class="up">Sign up</a></span>
      <button class="sfx-lf-burger" type="button" aria-label="Menu" aria-expanded="false"><i></i><i></i></button></div>
    <div class="sfx-lf-menu"><a>Product</a><a>Pricing</a><a>Docs</a><a>Sign in</a></div>
    <div class="sfx-lf-hero"><span class="sfx-lf-pill"><b>New</b>Launch week 03</span>
      <h3 class="sfx-lf-h"></h3><p class="sfx-lf-sub"></p><a class="sfx-lf-cta">Start building</a></div>
    <div class="sfx-lf-shot"><canvas></canvas></div>
    <span class="sfx-lf-grip" aria-hidden="true"></span>`;
  frame.querySelector('.sfx-lf-h').textContent = title;
  frame.querySelector('.sfx-lf-sub').textContent = sub;
  const cv = frame.querySelector('canvas'), ctx = cv.getContext('2d');
  const burger = frame.querySelector('.sfx-lf-burger');
  burger.addEventListener('click', () => { const o = frame.classList.toggle('menu-open'); burger.setAttribute('aria-expanded', o); });

  function dash() { // dashboard image: sidebar, three stat tiles, mint area chart
    const w = cv.clientWidth, hh = cv.clientHeight; if (!w || !hh) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rr = (x, y, ww, hh2, r, f) => { ctx.beginPath(); ctx.roundRect(x, y, ww, hh2, r); ctx.fillStyle = f; ctx.fill(); };
    rr(0, 0, w, hh, 8, '#0d1013');
    const sb = w * 0.2; rr(0, 0, sb, hh, 8, '#111519');
    for (let i = 0; i < 5; i++) rr(sb * 0.15, hh * 0.1 + i * hh * 0.11, sb * (i ? 0.6 : 0.7), Math.max(3, hh * 0.035), 3, i === 1 ? 'rgba(29,233,168,.7)' : 'rgba(255,255,255,.12)');
    const px = sb + w * 0.04, cw = w - px - w * 0.04, tw = (cw - w * 0.04) / 3;
    const vals = ['98%', '3.4x', '41ms'], cols = ['#1de9a8', '#38bdf8', '#8b5cf6'];
    for (let i = 0; i < 3; i++) {
      const x = px + i * (tw + w * 0.02); rr(x, hh * 0.08, tw, hh * 0.24, 6, '#151a1e');
      ctx.fillStyle = 'rgba(255,255,255,.35)'; rr(x + tw * 0.1, hh * 0.13, tw * 0.4, Math.max(2, hh * 0.025), 2, 'rgba(255,255,255,.18)');
      ctx.fillStyle = cols[i]; ctx.font = `700 ${Math.max(8, hh * 0.085)}px "Inter Tight", sans-serif`; ctx.fillText(vals[i], x + tw * 0.1, hh * 0.27);
    }
    const cy = hh * 0.4, ch = hh * 0.52; rr(px, cy, cw, ch, 6, '#151a1e');
    const pts = [0.62, 0.55, 0.6, 0.42, 0.48, 0.3, 0.36, 0.22, 0.28, 0.12];
    const g = ctx.createLinearGradient(0, cy, 0, cy + ch); g.addColorStop(0, 'rgba(29,233,168,.45)'); g.addColorStop(1, 'rgba(29,233,168,0)');
    ctx.beginPath(); ctx.moveTo(px, cy + ch);
    pts.forEach((p, i) => ctx.lineTo(px + (cw * i) / (pts.length - 1), cy + ch * (0.15 + p * 0.8)));
    ctx.lineTo(px + cw, cy + ch); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath(); pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](px + (cw * i) / (pts.length - 1), cy + ch * (0.15 + p * 0.8)));
    ctx.strokeStyle = '#1de9a8'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  function fit() {
    const w = frame.clientWidth;
    frame.style.setProperty('--u', (w / 100).toFixed(2) + 'px');
    frame.classList.toggle('is-narrow', w < 236);
    if (w >= 236) frame.classList.remove('menu-open');
    dash();
  }
  new ResizeObserver(() => requestAnimationFrame(fit)).observe(frame);
  fit();
  if (RM) { el.classList.add('sfx-nodrag'); return; }
  // Drag grip: pulling left shrinks the frame (min 180px, max the card).
  const grip = frame.querySelector('.sfx-lf-grip');
  let sx = 0, sw = 0;
  const move = (e) => { frame.style.width = clamp(sw + (e.clientX - sx), 180, el.clientWidth - 2) + 'px'; };
  grip.addEventListener('pointerdown', (e) => { sx = e.clientX; sw = frame.offsetWidth; grip.setPointerCapture(e.pointerId); grip.addEventListener('pointermove', move); e.preventDefault(); });
  grip.addEventListener('pointerup', () => grip.removeEventListener('pointermove', move));
  grip.addEventListener('dblclick', () => { frame.style.width = ''; });
}

/* ---------- 9. hero3d: three.js point field on a torus knot shell ---------- */
async function fxHero3d(el) {
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return; // page keeps its SVG rings
  let THREE;
  try { THREE = await import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js'); } catch (e) { return; }
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'low-power' }); } catch (e) { return; }
  el.classList.add('sfx-hero3d');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr); renderer.setClearColor(0x000000, 0);
  renderer.domElement.className = 'sfx-fill sfx-hero3d-canvas';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 50);
  camera.position.set(0, 0, 5.2);

  const N = 6000, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), P = 2, Q = 3;
  for (let i = 0; i < N; i++) {
    const k = Math.random(), u = k * Math.PI * 2 * P, qu = (Q / P) * u, cs = Math.cos(qu);
    const cx = (2 + cs) * 0.5 * Math.cos(u), cy = (2 + cs) * 0.5 * Math.sin(u), cz = Math.sin(qu) * 0.5;
    let rx = Math.random() * 2 - 1, ry = Math.random() * 2 - 1, rz = Math.random() * 2 - 1;
    const rl = Math.hypot(rx, ry, rz) || 1, tube = 0.3 * (0.85 + Math.random() * 0.15);
    pos[i * 3] = (cx + (rx / rl) * tube) * 1.25; pos[i * 3 + 1] = (cy + (ry / rl) * tube) * 1.25; pos[i * 3 + 2] = (cz + (rz / rl) * tube) * 1.25;
    const c = ramp((Math.sin(k * Math.PI * 2) + 1) / 2);
    col[i * 3] = c[0] / 255; col[i * 3 + 1] = c[1] / 255; col[i * 3 + 2] = c[2] / 255;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    // Additive between points, premultiplied over the page so the field reads on light paper.
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, premultipliedAlpha: true,
    uniforms: { uSize: { value: 15 * dpr }, uAspect: { value: 1 }, uOpacity: { value: 0.55 } },
    vertexShader: `attribute vec3 aColor; uniform float uSize; uniform float uAspect; varying vec3 vC; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
        vec2 n = gl_Position.xy / gl_Position.w; n.x *= uAspect;
        vA = smoothstep(0.32, 0.85, length(n)); vC = aColor; gl_PointSize = uSize / -mv.z; }`,
    fragmentShader: `uniform float uOpacity; varying vec3 vC; varying float vA;
      void main(){ float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard;
        float a = (1.0 - r * 2.0) * vA * uOpacity; gl_FragColor = vec4(vC * a, a); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.rotation.x = 0.5;
  scene.add(pts);

  let tx = 0, ty = 0, on = false, visible = false, id = 0, last = 0;
  function size() {
    const w = el.clientWidth || 1, hh = el.clientHeight || 1;
    renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix();
    mat.uniforms.uAspect.value = w / hh;
    camera.position.z = w / hh < 1 ? 7.5 : 5.2; // keep the knot around the edges on narrow screens
  }
  const render = () => renderer.render(scene, camera);
  function tick(t) {
    if (!on) return;
    const dt = Math.min(50, last ? t - last : 16); last = t;
    pts.rotation.y += dt * 0.00012; pts.rotation.z += dt * 0.00005;
    camera.position.x = lerp(camera.position.x, tx * 0.35, 0.04);
    camera.position.y = lerp(camera.position.y, -ty * 0.25, 0.04);
    camera.lookAt(0, 0, 0); render(); id = requestAnimationFrame(tick);
  }
  const start = () => { if (on || RM || document.hidden || !visible) return; on = true; last = 0; id = requestAnimationFrame(tick); };
  const stop = () => { on = false; cancelAnimationFrame(id); };
  size(); render();
  onResize(el, () => { size(); render(); });
  if (RM) return;
  addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; }, { passive: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  watch(el, () => { visible = true; start(); }, () => { visible = false; stop(); });
  addEventListener('pagehide', () => { stop(); geo.dispose(); mat.dispose(); renderer.dispose(); renderer.forceContextLoss(); }, { once: true });
}

/* ---------- boot ---------- */
const FX = { particles: fxParticles, glass: fxGlass, drawon: fxDrawon, annotate: fxAnnotate, terminal: fxTerminal, bento: fxBento, launch: fxLaunch, hero3d: fxHero3d };
function boot() {
  loadFonts();
  document.querySelectorAll('.sfx-pearl').forEach(fxPearl);
  document.querySelectorAll('[data-fx]').forEach((el) => {
    const fn = FX[el.dataset.fx];
    if (!fn || el.dataset.fxReady) return;
    el.dataset.fxReady = '1';
    Promise.resolve().then(() => fn(el)).catch(() => { /* an effect failing must not break the page */ });
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
