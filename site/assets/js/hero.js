/* Home hero: SAIAS reads this device in the browser (nothing is sent), says
   what it would install here, and a silicon die powers up in 3D with the
   SAIAS mark raised on it. The die reacts to the pointer, clicks and keys. */
(window.SAIAS_I18N ? window.SAIAS_I18N.ready : Promise.resolve()).then(() => {
  const hero = document.querySelector('.hero2');
  if (!hero) return;
  const $ = (s, r = document) => r.querySelector(s);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));
  const T = (k, en, v) => (window.SAIAS_I18N ? window.SAIAS_I18N.t(k, en, v) : en);

  /* =================================================================== scan */
  const ua = navigator.userAgent;
  const phone = /Android|iPhone|iPad|iPod/.test(ua);
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS'
    : /Mac OS X/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';

  const readGpu = () => {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return '';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const raw = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return raw;
    } catch { return ''; }
  };
  const cleanGpu = (raw) => {
    let s = raw;
    const angle = s.match(/^ANGLE \((.*)\)$/);
    if (angle) { const parts = angle[1].split(', '); s = parts[1] || parts[0]; }
    s = s.replace(/ANGLE Metal Renderer:\s*/i, '')
      .replace(/\s*\(0x[0-9a-f]+\)/gi, '')
      .replace(/\s*(Direct3D|vs_\d|OpenGL|\/PCIe|,? ?Unspecified Version).*$/i, '')
      .replace(/\((R|TM)\)|®|™/g, '')
      .replace(/\s+/g, ' ').trim();
    if (/^(WebKit WebGL|Mozilla|Generic Renderer|SwiftShader|llvmpipe)/i.test(s)) return '';
    return s;
  };

  const gpu = cleanGpu(readGpu());
  const threads = navigator.hardwareConcurrency || 0;
  const mem = navigator.deviceMemory;
  const kind = phone ? 'phone'
    : /nvidia|geforce|rtx|gtx|quadro/i.test(gpu) ? 'nvidia'
    : /^apple/i.test(gpu) || (os === 'macOS' && !gpu) ? 'apple'
    : /radeon (rx|pro)|\brx ?\d{3,4}/i.test(gpu) ? 'radeon'
    : gpu ? 'integrated' : 'unknown';

  let name = gpu.replace(/^NVIDIA\s+/i, '').replace(/^AMD\s+/i, '');
  if (kind === 'apple' && !/^apple m/i.test(gpu)) name = 'Mac';
  if (name.length > 34 || !name) name = kind === 'apple' ? 'Mac' : T('h.computer', 'computer');
  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const hw = `<span class="hw">${esc(name)}</span>`;

  const ready = T('h.ready', 'Your {hw} is ready for <span class="grad">its own AI.</span>', { hw });
  const TITLE = {
    nvidia: ready,
    apple: ready,
    radeon: ready,
    integrated: T('h.even', 'Even your {hw} can run <span class="grad">its own AI.</span>', { hw }),
    unknown: T('h.ready', 'Your {hw} is ready for <span class="grad">its own AI.</span>', { hw: `<span class="hw">${T('h.computer', 'computer')}</span>` }),
    phone: T('h.phone', 'Your AI lives on <span class="hw">your device.</span> <span class="grad">And in your pocket.</span>'),
  };
  const lowMem = mem && mem < 8;
  const VERDICT = {
    nvidia: [['Flash', 'ok'], ['Omni', lowMem ? 'maybe' : 'ok', lowMem ? T('v.needs8', 'needs 8 GB') : ''], ['Smart', 'ok'], ['Pro', 'maybe', T('v.with32', 'with 32 GB RAM')]],
    apple: [['Flash', 'ok'], ['Omni', 'ok'], ['Smart', 'ok', '16 GB+'], ['Pro', 'maybe', T('v.with48', 'with 48 GB')]],
    radeon: [['Flash', 'ok'], ['Omni', 'ok'], ['Smart', 'maybe', T('v.slower', 'slower')], ['Pro', 'no', T('v.needsnv', 'needs NVIDIA')]],
    integrated: [['Flash', 'ok'], ['Omni', lowMem ? 'maybe' : 'ok', lowMem ? T('v.needs8', 'needs 8 GB') : ''], ['Smart', 'maybe', T('v.slowhere', 'slow here')], ['Pro', 'no', T('v.heavy', 'too heavy')]],
    unknown: [['Flash', 'ok'], ['Omni', 'maybe', T('v.ram8', '8 GB RAM')], ['Smart', 'maybe'], ['Pro', 'maybe']],
    phone: [['SAIAS', 'ok', T('v.ondevice', 'on your device')], ['Omni', 'ok', T('v.onphone', 'on this phone')]],
  };
  const READ = {
    cpu: threads ? T('r.threads', '{n} threads', { n: threads }) : T('r.notshared', 'not shared by this browser'),
    gpu: gpu || T('r.notshared', 'not shared by this browser'),
    mem: mem ? (mem >= 8 ? T('r.8plus', '8 GB or more') : `${mem} GB`) : T('r.notshared', 'not shared by this browser'),
    os: os || T('r.unknown', 'unknown'),
  };

  const GLYPHS = '0123456789abcdef#%&@$';
  const decodeInto = async (el, text) => {
    if (reduced) { el.textContent = text; return; }
    const frames = 14;
    for (let f = 0; f <= frames; f++) {
      el.textContent = text.split('').map((ch, i) => (ch === ' ' || f / frames > i / text.length) ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0]).join('');
      await wait(28);
    }
    el.textContent = text;
  };

  async function scan() {
    await wait(500);
    const keys = ['cpu', 'gpu', 'mem', 'os'];
    for (let i = 0; i < keys.length; i++) {
      const dd = hero.querySelector(`[data-k="${keys[i]}"]`);
      dd.classList.add('reading');
      await decodeInto(dd, READ[keys[i]]);
      dd.classList.remove('reading');
      dd.classList.toggle('hit', !(keys[i] === 'gpu' ? !gpu : keys[i] === 'mem' ? !mem : keys[i] === 'cpu' ? !threads : !os));
      die.power = (i + 1) / keys.length;
      die.wave(7.5, 7.5, 0.6 + i * 0.1);
      await wait(260);
    }
    $('#scan-title').textContent = T('s.done', 'Read on this device · nothing sent');
    hero.querySelector('.scan').classList.add('done');
    $('#hero-title').innerHTML = TITLE[kind];
    if (kind === 'phone') $('#hero-lead').textContent = T('h.phonelead', 'Install SAIAS on your computer, then talk to it from this phone with Omni. Your data stays on your own devices.');
    $('#verdict-label').textContent = kind === 'phone' ? T('v.howlabel', 'How it works for you') : T('v.label', 'What SAIAS would install here');
    const box = $('#verdict');
    box.innerHTML = '';
    VERDICT[kind].forEach(([n, s, note]) => {
      const p = document.createElement('span');
      p.className = 'vpill';
      p.dataset.s = s;
      p.innerHTML = `${n}${note ? ` <small>${note}</small>` : ''}`;
      box.append(p);
    });
    hero.classList.add('scanned');
    die.logo = true;
    const pills = [...box.children];
    for (let i = 0; i < pills.length; i++) {
      await wait(i ? 160 : 700);
      pills[i].classList.add('on');
      if (pills[i].dataset.s === 'ok') die.wave(Math.random() * 15, Math.random() * 15, 0.7);
    }
  }

  /* ==================================================================== die */
  const canvas = $('#die', hero);
  const ctx = canvas.getContext('2d');
  const N = 16, GAP = 0.22, PITCH = 1 + GAP, HALF = (N * PITCH - GAP) / 2, P = HALF + 3.4;
  const cells = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    cells.push({ i, j, x: -HALF + i * PITCH, z: -HALF + j * PITCH, a: 0, h: 0.1, logo: false, sx: -1e4, sy: -1e4, depth: 0 });
  }
  // The SAIAS stairs, raised in cells (svg-like coords, y down).
  const STROKES = [
    [[4, 11], [4, 8], [6, 8], [6, 6], [8, 6], [8, 4], [10, 4], [10, 2], [12, 2]],
    [[6, 13], [9, 13], [9, 10], [12, 10]],
  ];
  for (const stroke of STROKES) for (let k = 1; k < stroke.length; k++) {
    const [x0, y0] = stroke[k - 1], [x1, y1] = stroke[k];
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(x0 + ((x1 - x0) * s) / steps), y = Math.round(y0 + ((y1 - y0) * s) / steps);
      const c = cells[(N - 1 - y) * N + x];
      if (c) c.logo = true;
    }
  }
  // Traces from the die to the package edge, each carrying a pulse.
  const traces = [];
  for (let side = 0; side < 4; side++) for (let k = 0; k < 7; k++) {
    const u = -HALF + 1.2 + k * ((2 * HALF - 2.4) / 6);
    traces.push({ side, u, p: Math.random(), v: 0.18 + Math.random() * 0.35 });
  }

  const die = {
    power: 0, logo: false, waves: [], last: 0,
    wave(i, j, amp = 1) { this.waves.push({ i, j, t: performance.now() / 1000, amp }); },
  };

  // pre-rendered glow sprite
  const glow = document.createElement('canvas');
  glow.width = glow.height = 64;
  {
    const g = glow.getContext('2d');
    const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(214,255,160,0.9)');
    rg.addColorStop(0.35, 'rgba(160,245,110,0.35)');
    rg.addColorStop(1, 'rgba(120,240,110,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  }

  let W = 0, H = 0, dpr = 1, cx = 0, cy = 0, K = 1;
  const pointer = { x: -1e4, y: -1e4, tx: 0, ty: 0, mx: 0, my: 0, active: false, lastMove: 0 };
  const resize = () => {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rtl = document.documentElement.dir === 'rtl';
    if (W >= 960) { cx = W * (rtl ? 0.28 : 0.72); cy = H * 0.52; K = Math.min(W * 0.44, H * 0.9) / (2 * P); }
    else { cx = W / 2; cy = Math.min(H * 0.25, innerHeight * 0.3); K = Math.min(W * 0.84, innerHeight * 0.5) / (2 * P); }
  };

  let yaw = 0.7, pitch = 0.95;
  const F = P * 3.2;
  let cA = 1, sA = 0, cB = 1, sB = 0;
  const proj = (x, y, z) => {
    const x1 = x * cA - z * sA, z1 = x * sA + z * cA;
    const y2 = y * cB + z1 * sB, z2 = -y * sB + z1 * cB;
    const s = F / (F + z2);
    return [cx + x1 * s * K, cy - y2 * s * K, z2];
  };

  const lerp = (a, b, t) => a + (b - a) * t;
  const colour = (a, shade) => {
    const base = [13, 28, 20], lit = [193, 243, 107], hot = [236, 255, 214];
    let r, g, b;
    if (a < 0.7) { const t = a / 0.7; r = lerp(base[0], lit[0], t); g = lerp(base[1], lit[1], t); b = lerp(base[2], lit[2], t); }
    else { const t = (a - 0.7) / 0.3; r = lerp(lit[0], hot[0], t); g = lerp(lit[1], hot[1], t); b = lerp(lit[2], hot[2], t); }
    return `rgb(${(r * shade) | 0},${(g * shade) | 0},${(b * shade) | 0})`;
  };
  const quad = (pts) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
    ctx.closePath();
  };

  let scrollP = 0;
  addEventListener('scroll', () => { scrollP = Math.min(1, scrollY / Math.max(1, innerHeight)); }, { passive: true });

  function step(now) {
    const t = now / 1000;
    const dt = Math.min(0.05, t - (die.last || t));
    die.last = t;

    pointer.mx += (pointer.tx - pointer.mx) * Math.min(1, dt * 3);
    pointer.my += (pointer.ty - pointer.my) * Math.min(1, dt * 3);
    yaw = 0.3 + pointer.mx * 0.32 + Math.sin(t * 0.15) * 0.05;
    pitch = 0.98 + pointer.my * 0.12 - scrollP * 0.25;
    cA = Math.cos(yaw); sA = Math.sin(yaw); cB = Math.cos(pitch); sB = Math.sin(pitch);

    // idle life
    if (die.power > 0.99 && t - pointer.lastMove > 2.5 && Math.random() < dt * 0.4) die.wave(Math.random() * 15, Math.random() * 15, 0.55);
    die.waves = die.waves.filter((w) => t - w.t < 4);

    let sum = 0;
    for (const c of cells) {
      for (const w of die.waves) {
        const r = (t - w.t) * 7;
        const d = Math.hypot(c.i - w.i, c.j - w.j);
        const k = 1 - Math.abs(d - r) / 1.3;
        if (k > 0) c.a = Math.max(c.a, k * w.amp * Math.max(0, 1 - r / 26));
      }
      if (pointer.active) {
        const d = Math.hypot(c.sx - pointer.x, c.sy - pointer.y);
        const R = 26 + K * 2.2;
        if (d < R) c.a = Math.max(c.a, (1 - d / R) * 0.95);
      }
      if (die.power > 0.5 && Math.random() < dt * 0.05) c.a = Math.max(c.a, 0.35 + Math.random() * 0.4);
      c.a *= Math.exp(-dt * 2.1);
      const target = 0.1 + c.a * 2.6 * die.power + (c.logo && die.logo ? 0.55 : 0);
      c.h += (target - c.h) * Math.min(1, dt * 9);
      sum += c.a;
    }
    const avg = sum / cells.length;

    ctx.clearRect(0, 0, W, H);

    // bloom under the die
    const [gx, gy] = proj(0, 0, 0);
    const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, K * P * 1.25);
    rg.addColorStop(0, `rgba(150,240,100,${0.08 + die.power * 0.1 + avg * 0.5})`);
    rg.addColorStop(1, 'rgba(150,240,100,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);

    // package: sides then top
    const corners = [[-P, -P], [P, -P], [P, P], [-P, P]];
    const top = corners.map(([x, z]) => proj(x, 0, z));
    const bot = corners.map(([x, z]) => proj(x, -0.9, z));
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      const mx = (corners[k][0] + corners[n][0]) / 2, mz = (corners[k][1] + corners[n][1]) / 2;
      const nz = (mx * sA + mz * cA) * cB; // facing test: side normal towards viewer
      if (nz >= 0) continue;
      quad([top[k], top[n], bot[n], bot[k]]);
      ctx.fillStyle = 'rgb(7,15,10)'; ctx.fill();
      ctx.strokeStyle = 'rgba(193,243,107,0.12)'; ctx.lineWidth = 1; ctx.stroke();
    }
    quad(top);
    const pg = ctx.createLinearGradient(top[0][0], top[0][1], top[2][0], top[2][1]);
    pg.addColorStop(0, 'rgb(10,22,15)'); pg.addColorStop(1, 'rgb(5,12,8)');
    ctx.fillStyle = pg; ctx.fill();
    ctx.strokeStyle = `rgba(193,243,107,${0.14 + die.power * 0.14})`; ctx.lineWidth = 1; ctx.stroke();

    // traces and pulses
    ctx.lineWidth = 1;
    for (const tr of traces) {
      tr.p += tr.v * dt * (0.3 + die.power);
      if (tr.p > 1) tr.p -= 1;
      const along = (d) => {
        const s = d;
        if (tr.side === 0) return [tr.u, -s];
        if (tr.side === 1) return [s, tr.u];
        if (tr.side === 2) return [-tr.u, s];
        return [-s, -tr.u];
      };
      const [ax, az] = along(HALF + 0.4), [bx, bz] = along(P - 0.5);
      const A = proj(ax, 0.01, az), B = proj(bx, 0.01, bz);
      ctx.strokeStyle = `rgba(193,243,107,${0.07 + die.power * 0.1})`;
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      const [px, pz] = along(P - 0.35);
      const pad = proj(px, 0.01, pz);
      ctx.fillStyle = `rgba(193,243,107,${0.2 + die.power * 0.3})`;
      ctx.fillRect(pad[0] - 1.5, pad[1] - 1.5, 3, 3);
      if (die.power > 0.1) {
        const d = HALF + 0.4 + (P - 0.9 - HALF) * tr.p;
        const [qx, qz] = along(d);
        const q = proj(qx, 0.02, qz);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(glow, q[0] - 7, q[1] - 7, 14, 14);
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    // die substrate
    const dTop = [[-HALF - 0.35, -HALF - 0.35], [HALF + 0.35, -HALF - 0.35], [HALF + 0.35, HALF + 0.35], [-HALF - 0.35, HALF + 0.35]].map(([x, z]) => proj(x, 0.02, z));
    quad(dTop);
    ctx.fillStyle = 'rgb(4,9,6)'; ctx.fill();
    ctx.strokeStyle = `rgba(193,243,107,${0.1 + die.power * 0.25})`; ctx.stroke();

    // cells, far to near
    for (const c of cells) {
      const [sx, sy, depth] = proj(c.x + 0.5, 0, c.z + 0.5);
      c.sx = sx; c.sy = sy; c.depth = depth;
    }
    const order = cells.slice().sort((p, q) => q.depth - p.depth);
    // A side face is drawn when its normal points towards the viewer.
    const nx = sA * cB, nzv = cA * cB;
    const showXp = nx < 0, showXm = -nx < 0, showZp = nzv < 0, showZm = -nzv < 0;

    const hot = [];
    for (const c of order) {
      const x0 = c.x, x1 = c.x + 1, z0 = c.z, z1 = c.z + 1, h = c.h;
      const T = [proj(x0, h, z0), proj(x1, h, z0), proj(x1, h, z1), proj(x0, h, z1)];
      const B = [proj(x0, 0.02, z0), proj(x1, 0.02, z0), proj(x1, 0.02, z1), proj(x0, 0.02, z1)];
      const a = Math.min(1, c.a * die.power + (c.logo && die.logo ? 0.62 : 0) + die.power * 0.04);
      if (showXp) { quad([T[1], T[2], B[2], B[1]]); ctx.fillStyle = colour(a, 0.5); ctx.fill(); }
      if (showXm) { quad([T[0], T[3], B[3], B[0]]); ctx.fillStyle = colour(a, 0.5); ctx.fill(); }
      if (showZp) { quad([T[3], T[2], B[2], B[3]]); ctx.fillStyle = colour(a, 0.36); ctx.fill(); }
      if (showZm) { quad([T[0], T[1], B[1], B[0]]); ctx.fillStyle = colour(a, 0.36); ctx.fill(); }
      quad(T);
      ctx.fillStyle = colour(a, 1); ctx.fill();
      ctx.strokeStyle = `rgba(193,243,107,${0.08 + a * 0.35})`; ctx.lineWidth = 0.75; ctx.stroke();
      if (a > 0.45) hot.push([(T[0][0] + T[2][0]) / 2, (T[0][1] + T[2][1]) / 2, a]);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const [x, y, a] of hot) {
      const s = K * (1.6 + a * 2.2);
      ctx.globalAlpha = Math.min(1, (a - 0.4) * 1.4);
      ctx.drawImage(glow, x - s / 2, y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  let visible = true, running = false;
  const loop = (now) => {
    if (!visible || document.hidden) { running = false; return; }
    step(now);
    requestAnimationFrame(loop);
  };
  const start = () => { if (running) return; running = true; die.last = 0; requestAnimationFrame(loop); };

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; if (visible) start(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) start(); });

  hero.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top;
    pointer.tx = Math.max(-1, Math.min(1, (pointer.x - cx) / (W / 2)));
    pointer.ty = Math.max(-1, Math.min(1, (pointer.y - cy) / (H / 2)));
    pointer.active = true; pointer.lastMove = performance.now() / 1000;
  }, { passive: true });
  hero.addEventListener('pointerleave', () => { pointer.active = false; });
  const nearest = (x, y) => {
    let best = cells[0], bd = Infinity;
    for (const c of cells) { const d = Math.hypot(c.sx - x, c.sy - y); if (d < bd) { bd = d; best = c; } }
    return bd < K * 6 ? best : null;
  };
  hero.addEventListener('pointerdown', (e) => {
    if (e.target.closest('a, button')) return;
    const r = canvas.getBoundingClientRect();
    const c = nearest(e.clientX - r.left, e.clientY - r.top);
    if (c) die.wave(c.i, c.j, 1);
  });
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea/i.test(e.target.tagName)) return;
    if (hero.getBoundingClientRect().bottom < 0) return;
    die.wave(Math.random() * 15, Math.random() * 15, 0.9);
  });

  resize();
  if (reduced) {
    die.power = 1; die.logo = true;
    for (const c of cells) c.h = 0.1 + (c.logo ? 0.55 : 0);
    step(performance.now());
  } else start();
  scan();
});
