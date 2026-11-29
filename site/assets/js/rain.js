/* Hero background: a restrained digital rain. Sparse hex columns fall slowly,
   most of the field stays dark, and glyphs near the pointer brighten. It pauses
   off screen and in background tabs, and is static with reduced motion. */
(() => {
  const canvas = document.querySelector('.hero-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const GLYPHS = '0123456789abcdef'.split('');
  const CELL = 18;
  const FONT = 13;
  let W = 0, H = 0, dpr = 1, cols = [], visible = true, running = false, last = 0;
  const mouse = { x: -9999, y: -9999 };

  const rnd = (a, b) => a + Math.random() * (b - a);
  const glyph = () => GLYPHS[(Math.random() * GLYPHS.length) | 0];

  function column(x, initial) {
    const len = (rnd(6, 22)) | 0;
    return {
      x,
      y: initial ? rnd(-H, H) : rnd(-400, -40),
      speed: rnd(18, 62),
      len,
      chars: Array.from({ length: len }, glyph),
      active: Math.random() < 0.42,
      wait: rnd(0, 6),
    };
  }

  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = `${FONT}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const n = Math.ceil(W / CELL);
    cols = Array.from({ length: n }, (_, i) => column(i * CELL + CELL / 2, true));
    if (reduced) draw(0);
  }

  function draw(dt) {
    ctx.clearRect(0, 0, W, H);
    for (const c of cols) {
      if (!c.active) {
        c.wait -= dt;
        if (c.wait <= 0) Object.assign(c, column(c.x, false), { active: true });
        continue;
      }
      c.y += c.speed * dt;
      if (Math.random() < 0.04) c.chars[(Math.random() * c.len) | 0] = glyph();
      for (let k = 0; k < c.len; k++) {
        const y = c.y - k * CELL;
        if (y < -CELL || y > H) continue;
        const fade = 1 - k / c.len;
        const d = Math.hypot(mouse.x - c.x, mouse.y - y);
        const near = d < 160 ? (1 - d / 160) : 0;
        let a = 0.05 + fade * 0.2 + near * 0.55;
        if (k === 0) {
          a = 0.55 + near * 0.45;
          ctx.fillStyle = `rgba(214, 255, 190, ${a})`;
        } else {
          ctx.fillStyle = `rgba(${120 + near * 80 | 0}, ${235}, ${120 + near * 40 | 0}, ${a * fade})`;
        }
        ctx.fillText(c.chars[k], c.x, y);
      }
      if (c.y - c.len * CELL > H) { c.active = false; c.wait = rnd(0.5, 7); }
    }
  }

  function loop(now) {
    if (!visible || document.hidden) { running = false; return; }
    const dt = Math.min(0.05, (now - last) / 1000);
    if (now - last >= 1000 / 40) { draw(dt); last = now; }
    requestAnimationFrame(loop);
  }
  function start() {
    if (running || reduced) return;
    running = true; last = performance.now();
    requestAnimationFrame(loop);
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; if (visible) start(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) start(); });
  addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
  }, { passive: true });
  resize();
  start();
})();
