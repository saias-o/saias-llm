/* The Omni reactor, redrawn for the web page in 2D canvas: nested triangles,
   orbit rings, a particle shell, and the four styles Omni's ui_reactor tool
   accepts (triangle, ring, sphere, wire). States drive the "voice" amplitude;
   effects mirror ui_effect. window.OmniReactor is the constructor. */
(() => {
  const TAU = Math.PI * 2;
  const PHI = (1 + Math.sqrt(5)) / 2;
  const STYLES = ['triangle', 'ring', 'sphere', 'wire'];

  const hexToRgb = (h) => {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const fib = (n) => {
    const p = [];
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = i * 2.399963229728653;
      p.push([Math.cos(th) * r, y, Math.sin(th) * r, Math.random()]);
    }
    return p;
  };
  const ICO = (() => {
    const v = [];
    for (const a of [-1, 1]) for (const b of [-PHI, PHI]) v.push([0, a, b], [a, b, 0], [b, 0, a]);
    const n = Math.hypot(1, PHI);
    const verts = v.map((p) => p.map((c) => c / n));
    const edges = [];
    for (let i = 0; i < verts.length; i++) for (let j = i + 1; j < verts.length; j++) {
      const d = Math.hypot(verts[i][0] - verts[j][0], verts[i][1] - verts[j][1], verts[i][2] - verts[j][2]);
      if (Math.abs(d - 2 / n) < 1e-3) edges.push([i, j]);
    }
    return { verts, edges };
  })();

  class Reactor {
    constructor(canvas, opts = {}) {
      this.c = canvas;
      this.ctx = canvas.getContext('2d');
      this.rgb = hexToRgb(opts.color || '#58f777');
      this.target = [...this.rgb];
      this.style = opts.style || 'triangle';
      this.mix = Object.fromEntries(STYLES.map((s) => [s, s === this.style ? 1 : 0]));
      this.size = opts.size || 0.3;
      this.amp = 0.1; this.state = 'idle'; this.spin = 1; this.speed = 1;
      this.shell = fib(opts.particles || 260);
      this.dense = fib(620);
      this.effects = [];
      this.t = Math.random() * 10;
      this.mouse = { x: 0, y: 0, tx: 0, ty: 0 };
      this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.visible = true; this.running = false;
      this.resize();
      new ResizeObserver(() => this.resize()).observe(canvas);
      new IntersectionObserver((e) => { this.visible = e[0].isIntersecting; if (this.visible) this.kick(); }, { rootMargin: '120px' }).observe(canvas);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.kick(); });
      addEventListener('pointermove', (e) => {
        const r = this.c.getBoundingClientRect();
        this.mouse.tx = Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width - 0.5));
        this.mouse.ty = Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height - 0.5));
      }, { passive: true });
      this.loop = this.loop.bind(this);
      this.kick();
    }

    resize() {
      this.dpr = Math.min(2, devicePixelRatio || 1);
      this.w = this.c.clientWidth; this.h = this.c.clientHeight;
      this.c.width = Math.max(1, this.w * this.dpr); this.c.height = Math.max(1, this.h * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    kick() {
      if (this.running) return;
      this.running = true; this.last = performance.now();
      requestAnimationFrame(this.loop);
    }
    loop(now) {
      if (!this.visible || document.hidden) { this.running = false; return; }
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt);
      this.draw(now);
      requestAnimationFrame(this.loop);
    }

    /* public API, named after Omni's tools */
    setStyle(s) { if (STYLES.includes(s)) this.style = s; }
    setColor(hex) { this.target = hexToRgb(hex); }
    setState(s) { this.state = s; }
    setSpin(v) { this.spin = v; }
    effect(kind) { this.effects.push({ kind, start: performance.now() }); }

    update(dt) {
      const t = (this.t += dt * this.speed * (this.reduced ? 0.25 : 1));
      let target = 0.08 + 0.04 * Math.sin(t * 1.3);
      let speed = 1;
      if (this.state === 'listening') target = 0.22 + 0.16 * Math.abs(Math.sin(t * 5.3) * Math.sin(t * 1.7));
      if (this.state === 'thinking') { target = 0.16; speed = 2.6; }
      if (this.state === 'speaking') target = 0.3 + 0.55 * Math.abs(Math.sin(t * 6.1) * Math.sin(t * 2.3 + 1)) + Math.random() * 0.05;
      this.amp += (target - this.amp) * Math.min(1, dt * 9);
      this.speed += (speed * this.spin - this.speed) * Math.min(1, dt * 2);
      for (const s of STYLES) this.mix[s] += ((s === this.style ? 1 : 0) - this.mix[s]) * Math.min(1, dt * 4);
      for (let i = 0; i < 3; i++) this.rgb[i] += (this.target[i] - this.rgb[i]) * Math.min(1, dt * 4);
      this.mouse.x += (this.mouse.tx - this.mouse.x) * Math.min(1, dt * 3);
      this.mouse.y += (this.mouse.ty - this.mouse.y) * Math.min(1, dt * 3);
    }

    col(a) { const [r, g, b] = this.rgb; return `rgba(${r | 0},${g | 0},${b | 0},${a})`; }
    light(a) { const [r, g, b] = this.rgb; return `rgba(${(r + (255 - r) * 0.6) | 0},${(g + (255 - g) * 0.6) | 0},${(b + (255 - b) * 0.6) | 0},${a})`; }

    proj(p, rad, yaw, pitch) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const x1 = p[0] * cy + p[2] * sy, z1 = -p[0] * sy + p[2] * cy;
      const y2 = p[1] * cp - z1 * sp, z2 = p[1] * sp + z1 * cp;
      const s = 3.2 / (3.2 + z2);
      return [this.cx + x1 * rad * s, this.cy + y2 * rad * s, z2, s];
    }

    polyline(pts, close) {
      const ctx = this.ctx;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      if (close) ctx.closePath();
    }

    draw(now) {
      const { ctx, w, h } = this;
      const t = this.t, amp = this.amp;
      this.cx = w / 2; this.cy = h / 2;
      const R = Math.min(w, h) * this.size;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, w, h);

      // ambient bloom
      const g = ctx.createRadialGradient(this.cx, this.cy, 0, this.cx, this.cy, R * 2.2);
      g.addColorStop(0, this.col(0.16 + amp * 0.22));
      g.addColorStop(0.45, this.col(0.05 + amp * 0.05));
      g.addColorStop(1, this.col(0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = 'lighter';
      const yaw = t * 0.22 + this.mouse.x * 0.7;
      const pitch = -0.32 + this.mouse.y * 0.45;

      // particle shell, shared by every style
      for (const p of this.shell) {
        const wob = 1 + amp * 0.18 + Math.sin(t * 2 + p[3] * 12) * amp * 0.08;
        const q = this.proj(p, R * 1.55 * wob, yaw * 0.6, pitch);
        const depth = (1 - q[2]) / 2;
        const a = (0.12 + depth * 0.5) * (0.7 + amp);
        const s = 1.4 * q[3];
        ctx.fillStyle = this.col(a);
        ctx.fillRect(q[0] - s / 2, q[1] - s / 2, s, s);
      }

      if (this.mix.triangle > 0.01) this.drawTriangle(R, t, amp, yaw, pitch, this.mix.triangle);
      if (this.mix.ring > 0.01) this.drawRing(R, t, amp, this.mix.ring);
      if (this.mix.sphere > 0.01) this.drawSphere(R, t, amp, yaw, pitch, this.mix.sphere);
      if (this.mix.wire > 0.01) this.drawWire(R, t, amp, yaw, pitch, this.mix.wire);

      this.drawEffects(now, R);
      ctx.shadowBlur = 0;
    }

    drawTriangle(R, t, amp, yaw, pitch, m) {
      const ctx = this.ctx;
      const tri = (k, phase) => [0, 1, 2].map((i) => {
        const a = -Math.PI / 2 + (i * TAU) / 3 + phase;
        return [Math.cos(a) * k, Math.sin(a) * k + k * 0.12, 0];
      });
      const layers = [
        { k: 1.0, lw: 2.6, yaw: Math.sin(t * 0.5) * 0.5 + this.mouse.x * 0.5, a: 0.95 },
        { k: 0.76, lw: 1, yaw: -Math.sin(t * 0.37 + 1) * 0.8, a: 0.6 },
        { k: 0.52, lw: 1.6, yaw: Math.sin(t * 0.62 + 2) * 0.9, a: 0.85 },
      ];
      ctx.lineJoin = 'round';
      ctx.shadowColor = this.col(0.9);
      for (const L of layers) {
        const k = L.k * (1 + amp * 0.12);
        const pts = tri(k, 0).map((p) => this.proj(p, R, L.yaw, pitch * 0.5));
        ctx.shadowBlur = 18 + amp * 30;
        ctx.strokeStyle = this.col(L.a * m);
        ctx.lineWidth = L.lw;
        this.polyline(pts, true);
        ctx.stroke();
      }
      // orbit rings
      for (let i = 0; i < 2; i++) {
        const ry = t * (0.35 + i * 0.15) + i * Math.PI / 2;
        const rp = 1.15 + i * 0.25;
        const pts = [];
        for (let j = 0; j <= 72; j++) {
          const a = (j / 72) * TAU;
          pts.push(this.proj([Math.cos(a) * 1.22, 0, Math.sin(a) * 1.22], R, ry, rp));
        }
        ctx.shadowBlur = 0;
        ctx.strokeStyle = this.col(0.22 * m);
        ctx.lineWidth = 1;
        this.polyline(pts);
        ctx.stroke();
        const da = t * (1.2 + i * 0.4);
        const d = this.proj([Math.cos(da) * 1.22, 0, Math.sin(da) * 1.22], R, ry, rp);
        ctx.shadowBlur = 14; ctx.fillStyle = this.light(0.95 * m);
        ctx.beginPath(); ctx.arc(d[0], d[1], 2.4 * d[3], 0, TAU); ctx.fill();
      }
      // core
      const k = 0.2 * (1 + amp * 0.9);
      const core = tri(k, 0).map((p) => this.proj(p, R, 0, 0));
      ctx.shadowBlur = 30 + amp * 50;
      ctx.shadowColor = this.light(1);
      ctx.fillStyle = this.light(0.95 * m);
      this.polyline(core, true);
      ctx.fill();
    }

    drawRing(R, t, amp, m) {
      const ctx = this.ctx;
      const rings = [1.0, 0.8, 0.6];
      ctx.shadowColor = this.col(0.9);
      rings.forEach((rad, i) => {
        const yaw = t * (0.5 + i * 0.22) * (i % 2 ? -1 : 1) + i;
        const pitch = t * (0.3 + i * 0.1) + i * 0.8;
        const pts = [];
        for (let j = 0; j <= 96; j++) {
          const a = (j / 96) * TAU;
          pts.push(this.proj([Math.cos(a) * rad * (1 + amp * 0.12), Math.sin(a) * rad * (1 + amp * 0.12), 0], R, yaw, pitch));
        }
        ctx.shadowBlur = 16 + amp * 26;
        ctx.strokeStyle = this.col((0.9 - i * 0.15) * m);
        ctx.lineWidth = 2.2 - i * 0.5;
        this.polyline(pts);
        ctx.stroke();
      });
      ctx.shadowBlur = 40 + amp * 50; ctx.shadowColor = this.light(1);
      ctx.fillStyle = this.light(0.9 * m);
      ctx.beginPath(); ctx.arc(this.cx, this.cy, R * 0.12 * (1 + amp), 0, TAU); ctx.fill();
    }

    drawSphere(R, t, amp, yaw, pitch, m) {
      const ctx = this.ctx;
      ctx.shadowBlur = 0;
      for (const p of this.dense) {
        const wob = 0.92 + amp * 0.22 * Math.sin(t * 4 + p[1] * 6 + p[3] * 3);
        const q = this.proj(p, R * wob, yaw * 1.4, pitch);
        const depth = (1 - q[2]) / 2;
        const s = (0.8 + depth * 1.8) * q[3];
        ctx.fillStyle = depth > 0.5 ? this.light((0.25 + depth * 0.6) * m) : this.col((0.1 + depth * 0.5) * m);
        ctx.beginPath(); ctx.arc(q[0], q[1], s, 0, TAU); ctx.fill();
      }
      ctx.shadowBlur = 50; ctx.shadowColor = this.light(1);
      ctx.fillStyle = this.light(0.5 * m);
      ctx.beginPath(); ctx.arc(this.cx, this.cy, R * 0.1 * (1 + amp * 1.4), 0, TAU); ctx.fill();
    }

    drawWire(R, t, amp, yaw, pitch, m) {
      const ctx = this.ctx;
      const draw = (scale, yw, alpha, lw) => {
        const pts = ICO.verts.map((v) => this.proj(v, R * scale * (1 + amp * 0.15), yw, pitch + t * 0.15));
        ctx.lineWidth = lw;
        for (const [a, b] of ICO.edges) {
          const depth = (2 - pts[a][2] - pts[b][2]) / 4;
          ctx.strokeStyle = this.col((0.15 + depth * 0.85) * alpha * m);
          ctx.beginPath(); ctx.moveTo(pts[a][0], pts[a][1]); ctx.lineTo(pts[b][0], pts[b][1]); ctx.stroke();
        }
        ctx.fillStyle = this.light(0.9 * alpha * m);
        for (const p of pts) { ctx.beginPath(); ctx.arc(p[0], p[1], 2 * p[3], 0, TAU); ctx.fill(); }
      };
      ctx.shadowColor = this.col(0.9);
      ctx.shadowBlur = 12 + amp * 20;
      draw(1.05, yaw * 1.5, 1, 1.4);
      ctx.shadowBlur = 6;
      draw(0.5, -yaw * 2.2, 0.7, 1);
    }

    drawEffects(now, R) {
      const ctx = this.ctx;
      this.effects = this.effects.filter((e) => now - e.start < 1400);
      for (const e of this.effects) {
        const p = (now - e.start) / (e.kind === 'scan' ? 1300 : e.kind === 'glitch' ? 450 : 1000);
        if (p >= 1) continue;
        if (e.kind === 'pulse') {
          for (let i = 0; i < 2; i++) {
            const q = Math.max(0, p - i * 0.18);
            ctx.shadowBlur = 20; ctx.shadowColor = this.col(1);
            ctx.strokeStyle = this.col((1 - q) * 0.7);
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(this.cx, this.cy, R * (0.3 + q * 2.4), 0, TAU); ctx.stroke();
          }
        } else if (e.kind === 'flash') {
          ctx.shadowBlur = 0;
          ctx.fillStyle = this.light((1 - p) * 0.32);
          ctx.fillRect(0, 0, this.w, this.h);
        } else if (e.kind === 'scan') {
          const y = p * this.h;
          const g = ctx.createLinearGradient(0, y - 60, 0, y + 4);
          g.addColorStop(0, this.col(0)); g.addColorStop(1, this.col(0.35));
          ctx.shadowBlur = 0;
          ctx.fillStyle = g; ctx.fillRect(0, y - 60, this.w, 64);
          ctx.fillStyle = this.light(0.9); ctx.fillRect(0, y, this.w, 1.5);
        } else if (e.kind === 'glitch') {
          ctx.globalCompositeOperation = 'source-over';
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          const W = this.c.width, H = this.c.height;
          for (let i = 0; i < 7; i++) {
            const sy = Math.random() * H, sh = 4 + Math.random() * 40 * this.dpr;
            const dx = (Math.random() - 0.5) * 60 * this.dpr;
            ctx.drawImage(this.c, 0, sy, W, sh, dx, sy, W, sh);
          }
          ctx.restore();
          ctx.globalCompositeOperation = 'lighter';
        }
      }
    }
  }

  window.OmniReactor = Reactor;
})();
