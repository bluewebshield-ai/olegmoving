/* =========================================================
   Scroll-scrubbed video (Apple-style image sequence)
   Frames live in frames/f0000.webp … and frames/manifest.json
   (made by video-gen/generate.py pack). Each clip is tied to
   a range of the scroll timeline `t`:
     load   t 0 → 2   (hero + packing)
     drive  t 2 → 3
     arrive t 3 → 4   (services, then form)
   If no frames exist yet, the 3D scene (main.js) is used instead.
   ========================================================= */

const canvas = document.getElementById('scene');
const loaderEl = document.getElementById('loader');
const root = document.documentElement;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const x = clamp((v - a) / (b - a)); return x * x * (3 - 2 * x); };

const CLIP_RANGES = { load: [0, 2], drive: [2, 3], arrive: [3, 4] };
const FADE = 0.12; // crossfade half-width (in t units) between clips
const BG = '#eef0fb';                 // page background (MEGA card theme)
const BG_CLEAR = 'rgba(238, 240, 251, 0)';

start().catch((err) => {
  console.warn('Scroll video unavailable, using 3D scene instead:', err.message);
  import('./main.js');
});

async function start() {
  const res = await fetch('frames/manifest.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('no frames/manifest.json');
  const manifest = await res.json();
  if (!manifest.total) throw new Error('empty manifest');

  root.classList.add('video-mode');
  const ctx = canvas.getContext('2d', { alpha: false });
  const total = manifest.total;
  const frames = new Array(total);
  const loaded = new Uint8Array(total);

  const clips = manifest.clips
    .filter((c) => CLIP_RANGES[c.name])
    .map((c) => ({ ...c, t0: CLIP_RANGES[c.name][0], t1: CLIP_RANGES[c.name][1] }));

  // ---------- which frame set: sharp 2x (frames/hd/) or light 832px (frames/) ----------
  // The video is drawn about as wide as the screen (1.75x the width on portrait phones).
  // Use the sharp set when that is clearly wider than 832 device pixels and the
  // connection is not flagged as slow / data-saving.
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const drawnWidth = window.innerWidth * dpr * (window.innerWidth / window.innerHeight < 0.8 ? 1.75 : 1);
  const conn = navigator.connection || {};
  const slow = conn.saveData || /(^|-)(2g|3g)$/.test(conn.effectiveType || '');
  const frameDir = manifest.hd && drawnWidth > 1000 && !slow ? `frames/${manifest.hd.dir}/` : 'frames/';

  // ---------- preload: coarse pass first (every 8th frame), then the rest ----------
  const order = [];
  for (let step of [8, 4, 2, 1]) {
    for (let i = 0; i < total; i += step) if (!order.includes(i)) order.push(i);
  }
  let firstDrawn = false;
  const loadFrame = (i) => new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { frames[i] = img; loaded[i] = 1; needsDraw = true; resolve(); };
    img.onerror = () => resolve();
    img.src = `${frameDir}f${String(i).padStart(4, '0')}.webp${manifest.version ? '?v=' + manifest.version : ''}`;
  });
  (async () => {
    const PARALLEL = 6;
    let next = 0;
    const worker = async () => { while (next < order.length) await loadFrame(order[next++]); };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
  })();

  const nearestLoaded = (i) => {
    i = Math.round(clamp(i, 0, total - 1));
    for (let d = 0; d < total; d++) {
      if (loaded[i - d]) return frames[i - d];
      if (loaded[i + d]) return frames[i + d];
    }
    return null;
  };

  // ---------- scroll → timeline ----------
  const steps = [...document.querySelectorAll('[data-step]')];
  let tops = [];
  let maxScroll = 1;
  function measure() {
    tops = steps.map((el) => el.getBoundingClientRect().top + window.scrollY);
    maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  }
  function scrollT() {
    const y = window.scrollY;
    for (let i = 0; i < steps.length - 1; i++) {
      if (y < tops[i + 1]) return i + clamp((y - tops[i]) / (tops[i + 1] - tops[i]));
    }
    const last = tops[steps.length - 1];
    return steps.length - 1 + clamp((y - last) / Math.max(1, maxScroll - last)) * 0.6;
  }

  // frame (float) for clip c at timeline t
  const clipFrame = (c, t) => c.start + clamp((t - c.t0) / (c.t1 - c.t0)) * (c.count - 1);

  // ---------- canvas sizing ----------
  let W = 1, H = 1;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.round(canvas.clientWidth * dpr);
    H = Math.round(canvas.clientHeight * dpr);
    canvas.width = W;
    canvas.height = H;
    measure();
    needsDraw = true;
  }

  function drawCover(img, alpha) {
    if (!img) return;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    ctx.globalAlpha = alpha;

    if (W / H >= 0.8) {
      const s = Math.max(W / iw, H / ih);
      const dw = iw * s;
      const dh = ih * s;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.globalAlpha = 1;
      return;
    }

    // Portrait phones: a full "cover" crop of wide footage shows only a sliver of the truck,
    // so draw ONE band of the video (wide enough to show most of the shot) and fade it into
    // the page background above and below. Nothing else is drawn behind it.
    const fw = W * 1.75;
    const fh = (ih * fw) / iw;
    const fy = H * 0.09;
    if (alpha >= 1) {
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.drawImage(img, (W - fw) / 2, fy, fw, fh);
    ctx.globalAlpha = 1;
    const top = ctx.createLinearGradient(0, fy, 0, fy + fh * 0.18);
    top.addColorStop(0, BG);
    top.addColorStop(1, BG_CLEAR);
    ctx.fillStyle = top;
    ctx.fillRect(0, fy - 1, W, fh * 0.18 + 1);
    const bot = ctx.createLinearGradient(0, fy + fh * 0.7, 0, fy + fh);
    bot.addColorStop(0, BG_CLEAR);
    bot.addColorStop(1, BG);
    ctx.fillStyle = bot;
    ctx.fillRect(0, fy + fh * 0.7, W, fh * 0.3 + 1);
    ctx.fillStyle = BG;
    ctx.fillRect(0, fy + fh, W, H - fy - fh + 1);
    ctx.fillRect(0, 0, W, fy);
  }

  // ---------- loop ----------
  let needsDraw = true;
  let tCur = 0;
  let lastKey = '';
  let last = performance.now();
  let shadeShown = -1;

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const target = scrollT();
    tCur = reduceMotion ? target : tCur + (target - tCur) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - tCur) < 0.0005) tCur = target;
    const t = tCur;

    // which clip(s) to show
    let a = clips.find((c) => t < c.t1) || clips[clips.length - 1];
    let b = null;
    let mix = 0;
    // crossfade window straddles each boundary
    for (let i = 0; i < clips.length - 1; i++) {
      const edge = clips[i].t1;
      if (t > edge - FADE && t < edge + FADE) {
        a = clips[i];
        b = clips[i + 1];
        mix = smooth(edge - FADE, edge + FADE, t);
      }
    }

    const fa = clipFrame(a, t);
    const fb = b ? clipFrame(b, t) : 0;
    const key = `${Math.round(fa)}|${b ? Math.round(fb) : -1}|${mix.toFixed(2)}|${W}x${H}`;
    if (needsDraw || key !== lastKey) {
      const imgA = nearestLoaded(fa);
      if (imgA) {
        drawCover(imgA, 1);
        if (b && mix > 0) drawCover(nearestLoaded(fb), mix);
        lastKey = key;
        needsDraw = false;
        if (!firstDrawn) { firstDrawn = true; loaderEl.classList.add('done'); }
      }
    }

    const shade = Math.round(smooth(3.85, 4.3, t) * 75) / 100;
    if (shade !== shadeShown) { root.style.setProperty('--shade', shade); shadeShown = shade; }

    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('load', measure);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  resize();
  tCur = scrollT();
  requestAnimationFrame(frame);
}
