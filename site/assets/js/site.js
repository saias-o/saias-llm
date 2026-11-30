/* Shared behaviour for every page: nav, reveals, copy buttons, spotlight
   cards, OS detection, segmented controls. Page-specific scenes live in their
   own sections below and only run when their markup is present. */
(window.SAIAS_I18N ? window.SAIAS_I18N.ready : Promise.resolve()).then(() => {
  const doc = document.documentElement;
  doc.classList.remove('no-js');
  doc.classList.add('js');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const T = (k, en, v) => (window.SAIAS_I18N ? window.SAIAS_I18N.t(k, en, v) : en);

  requestAnimationFrame(() => requestAnimationFrame(() => doc.classList.add('ready')));
  setTimeout(() => doc.classList.add('ready'), 300);

  /* ---------------------------------------------------------------- nav */
  const nav = $('.nav');
  if (nav) {
    const onScroll = () => nav.classList.toggle('scrolled', scrollY > 12);
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    const toggle = $('.nav-toggle', nav);
    toggle?.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
    });
    $$('.nav-sheet a', nav).forEach((a) => a.addEventListener('click', () => nav.classList.remove('open')));
  }

  /* ------------------------------------------------------------- reveals */
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  $$('[data-reveal], [data-in]').forEach((el) => io.observe(el));

  /* ------------------------------------------------------------- OS */
  const ua = navigator.userAgent;
  const plat = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();
  const os = /win/.test(plat) || /Windows/.test(ua) ? 'windows'
    : /mac|iphone|ipad/.test(plat) || /Mac OS X/.test(ua) ? 'macos'
    : /linux|android|x11/.test(plat) || /Linux/.test(ua) ? 'linux' : 'windows';
  // On a phone, SAIAS is for "your device", not for the phone's own OS.
  const mobile = /Android|iPhone|iPad|iPod/.test(ua);
  const osName = mobile ? T('os.yourdevice', 'your device') : { windows: 'Windows', macos: 'macOS', linux: 'Linux' }[os];
  $$('[data-os-label]').forEach((el) => { el.textContent = osName; });
  if (!mobile) $$('[data-os-link]').forEach((el) => { el.href = el.getAttribute('href').split('#')[0] + '#' + os; });

  /* --------------------------------------------------------- copy buttons */
  const ICON_OK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  $$('.copy-btn').forEach((btn) => {
    const original = btn.innerHTML;
    btn.addEventListener('click', async () => {
      const src = btn.dataset.copy ?? btn.closest('.codebox')?.querySelector('code')?.innerText ?? '';
      const text = src.split('\n').map((l) => l.replace(/^\$ /, '')).filter((l) => !l.startsWith('#')).join('\n').trim();
      try { await navigator.clipboard.writeText(text); } catch { /* clipboard blocked: nothing to do */ }
      btn.classList.add('done'); btn.innerHTML = ICON_OK; btn.setAttribute('aria-label', 'Copied');
      setTimeout(() => { btn.classList.remove('done'); btn.innerHTML = original; btn.setAttribute('aria-label', 'Copy'); }, 1600);
    });
  });

  /* ------------------------------------------------------- spotlight cards */
  addEventListener('pointermove', (e) => {
    const card = e.target.closest?.('.card');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });

  /* ---------------------------------------------------- segmented controls */
  const segments = new Map();
  $$('.segmented').forEach((seg) => {
    const thumb = document.createElement('span');
    thumb.className = 'thumb';
    seg.prepend(thumb);
    const buttons = $$('button', seg);
    const place = (btn) => {
      thumb.style.width = `${btn.offsetWidth}px`;
      thumb.style.transform = `translateX(${btn.offsetLeft}px)`;
    };
    const select = (btn, silent) => {
      buttons.forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      place(btn);
      if (!silent) seg.dispatchEvent(new CustomEvent('change', { detail: btn.dataset.value }));
    };
    buttons.forEach((b) => b.addEventListener('click', () => select(b)));
    requestAnimationFrame(() => select(buttons.find((b) => b.getAttribute('aria-selected') === 'true') || buttons[0], true));
    new ResizeObserver(() => place(buttons.find((b) => b.getAttribute('aria-selected') === 'true') || buttons[0])).observe(seg);
    segments.set(seg, (value) => { const b = buttons.find((x) => x.dataset.value === value); if (b) select(b); });
  });

  /* --------------------------------------------------- scroll-linked bits */
  const scrollers = [];
  const onFrame = () => { for (const fn of scrollers) fn(); };
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; onFrame(); });
  }, { passive: true });
  addEventListener('resize', onFrame);

  // Hero app window: tilted back, flattens as you scroll toward it.
  const mock = $('.mock');
  if (mock && !reduced) {
    scrollers.push(() => {
      const r = mock.getBoundingClientRect();
      const p = clamp(1 - (r.top - innerHeight * 0.18) / (innerHeight * 0.55));
      mock.style.setProperty('--p', p.toFixed(4));
    });
  } else if (mock) mock.style.setProperty('--p', '1');

  // Statement: words light up one by one as the section is scrolled through.
  const statement = $('.statement');
  if (statement) {
    const p = $('p', statement);
    const html = p.innerHTML.trim();
    p.innerHTML = '';
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const words = [];
    tpl.content.childNodes.forEach((node) => {
      const hl = node.nodeType === 1;
      node.textContent.split(/(\s+)/).flatMap((part) => (/\s/.test(part) || part.length < 6 || !/[\u3000-\u9fff]/.test(part) ? [part] : part.match(/[^，。、；：！？]+[，。、；：！？]?/g) || [part])).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) { p.append(part); return; }
        const s = document.createElement('span');
        s.className = 'w' + (hl ? ' hl' : '');
        s.textContent = part;
        p.append(s);
        words.push(s);
      });
    });
    if (reduced) words.forEach((w) => w.classList.add('on'));
    else scrollers.push(() => {
      const r = statement.getBoundingClientRect();
      const prog = clamp(-r.top / (r.height - innerHeight));
      const lit = Math.round(prog * 1.15 * words.length);
      words.forEach((w, i) => w.classList.toggle('on', i < lit));
    });
  }
  onFrame();

  /* ---------------------------------------------------------- count up */
  const counters = $$('[data-count]');
  const cio = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      cio.unobserve(e.target);
      const el = e.target;
      const end = Number(el.dataset.count);
      const fmt = (v) => (el.dataset.k ? `${Math.round(v)}k` : String(Math.round(v)));
      if (reduced) { el.firstChild.textContent = fmt(end); continue; }
      const t0 = performance.now();
      const dur = 1600;
      const step = (now) => {
        const t = clamp((now - t0) / dur);
        const eased = 1 - Math.pow(1 - t, 4);
        el.firstChild.textContent = fmt(end * eased);
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }, { threshold: 0.5 });
  counters.forEach((c) => { c.firstChild.textContent = c.dataset.k ? '0k' : '0'; cio.observe(c); });

  /* ------------------------------------------------- hero chat streaming */
  const pre = $('#stream');
  if (pre) {
    const PIECES = [
      ['tk-k', 'def '], ['tk-f', 'dedupe'], ['', '(items):\n'],
      ['tk-c', '    # Keep the first occurrence of each item, in order.\n'],
      ['', '    seen = '], ['tk-f', 'set'], ['', '()\n'],
      ['', '    out = []\n'],
      ['tk-k', '    for '], ['', 'item '], ['tk-k', 'in '], ['', 'items:\n'],
      ['tk-k', '        if '], ['', 'item '], ['tk-k', 'not in '], ['', 'seen:\n'],
      ['', '            seen.'], ['tk-f', 'add'], ['', '(item)\n'],
      ['', '            out.'], ['tk-f', 'append'], ['', '(item)\n'],
      ['tk-k', '    return '], ['', 'out\n\n'],
      ['tk-f', 'dedupe'], ['', '(['], ['tk-n', '3'], ['', ', '], ['tk-n', '1'], ['', ', '], ['tk-n', '3'], ['', ', '], ['tk-n', '2'], ['', ', '], ['tk-n', '1'], ['', '])  '], ['tk-c', '# [3, 1, 2]'],
    ];
    const caret = document.createElement('span');
    caret.className = 'caret';
    const gauge = $('.gauge-bar i');
    const tokens = $('#tok');
    let running = false;
    let visible = false;
    new IntersectionObserver((e) => { visible = e[0].isIntersecting; if (visible && !running) play(); }).observe(pre);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    async function play() {
      running = true;
      while (visible) {
        pre.textContent = '';
        pre.append(caret);
        if (gauge) gauge.style.width = '6%';
        let count = 0;
        await wait(700);
        for (const [cls, text] of PIECES) {
          const span = document.createElement('span');
          if (cls) span.className = cls;
          pre.insertBefore(span, caret);
          for (let i = 0; i < text.length; i += 2) {
            span.textContent = text.slice(0, i + 2);
            count++;
            if (tokens && count % 3 === 0) tokens.textContent = String(1180 + count * 3);
            await wait(reduced ? 0 : 16 + Math.random() * 22);
          }
        }
        if (gauge) gauge.style.width = '14%';
        await wait(4200);
      }
      running = false;
    }
  }

  /* -------------------------------------------------------- terminal */
  const term = $('#term');
  if (term) {
    const SCRIPT = [
      ['out', `<span class="t-d">◇</span> <span class="t-c lbl">${T('term.device', 'Your device')}</span> ${T('term.deviceval', 'NVIDIA graphics · 8 GB · 32 GB memory')}`, 600],
      ['out', `<span class="t-d">◇</span> <span class="t-c lbl">${T('term.picked', 'Picked')}</span> <span class="t-m">Pro</span> · <span class="t-m">Smart</span> · <span class="t-m">Flash</span> · <span class="t-m">Omni</span>`, 800],
      ['out', `<span class="t-p">↓</span> <span class="lbl">Pro</span><span class="bar"><i></i></span><span class="t-g">${T('term.checked', 'checked ✓')}</span>`, 1200],
      ['out', `<span class="t-p">↓</span> <span class="lbl">Smart</span><span class="bar"><i></i></span><span class="t-g">${T('term.checked', 'checked ✓')}</span>`, 1200],
      ['out', `<span class="t-p">↓</span> <span class="lbl">${T('term.web', 'Web search')}</span><span class="bar"><i></i></span><span class="t-g">${T('term.ready', 'ready ✓')}</span>`, 1200],
      ['out', `<span class="t-d">◇</span> <span class="t-c lbl">${T('term.tuning', 'Tuning')}</span> ${T('term.tuningval', 'finding the fastest setup…')} <span class="t-m">${T('term.done', 'done')}</span>`, 1000],
      ['out', `<span class="t-d">◇</span> <span class="t-c lbl">${T('term.tools', 'Your tools')}</span> ${T('term.toolsval', 'connected for you')}`, 600],
      ['out', '', 200],
      ['out', `<span class="t-g">${T('term.allset', '✓ All set.')}</span> <span class="t-c">${T('term.hello', 'Say hello.')}</span>`, 300],
    ];
    let running = false;
    let visible = false;
    new IntersectionObserver((e) => { visible = e[0].isIntersecting; if (visible && !running) play(); }, { threshold: 0.3 }).observe(term);
    const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));
    async function play() {
      running = true;
      while (visible) {
        term.innerHTML = '';
        for (const [kind, text, delay] of SCRIPT) {
          const ln = document.createElement('span');
          ln.className = 'ln';
          term.append(ln);
          if (kind === 'cmd') {
            ln.innerHTML = '<span class="t-p">❯ </span><span class="t-c"></span><span class="caret"></span>';
            const c = ln.querySelector('.t-c');
            await wait(500);
            for (let i = 1; i <= text.length; i++) { c.textContent = text.slice(0, i); await wait(55 + Math.random() * 60); }
            await wait(350);
            ln.querySelector('.caret').remove();
          } else {
            await wait(delay);
            ln.innerHTML = text || ' ';
          }
        }
        const end = document.createElement('span');
        end.className = 'ln';
        end.innerHTML = '<span class="caret"></span>';
        term.append(end);
        await wait(6000);
      }
      running = false;
    }
  }

  /* ----------------------------------------------------- profile matrix */
  const machineSeg = $('#machines');
  if (machineSeg) {
    const MACHINES = {
      // Pages are context at roughly 500 tokens a page.
      laptop: {
        spec: T('m.laptop', 'A laptop with <b>8 GB</b> of memory and no gaming graphics card'),
        omni: ['ok', '500'],
        flash: ['ok', '500'],
        smart: ['slow', '30'],
        pro: ['no', '—'],
      },
      nvidia: {
        spec: T('m.nvidia', 'A device with an <b>NVIDIA</b> card (8 GB) and <b>32 GB</b> of memory'),
        omni: ['ok', '500'],
        flash: ['ok', '500'],
        smart: ['ok', '400'],
        pro: ['ok', '1,000'],
      },
      mac16: {
        spec: T('m.mac16', 'A Mac with <b>Apple Silicon</b> and <b>16 GB</b> of memory'),
        omni: ['ok', '500'],
        flash: ['ok', '500'],
        smart: ['ok', '400'],
        pro: ['no', '—'],
      },
      mac48: {
        spec: T('m.mac48', 'A Mac with <b>Apple Silicon</b> and <b>48 GB</b> of memory or more'),
        omni: ['ok', '500'],
        flash: ['ok', '500'],
        smart: ['ok', '400'],
        pro: ['ok', '400'],
      },
    };
    const LABEL = { ok: T('p.ok', 'Runs here'), slow: T('p.slow', 'Runs, slowly'), no: T('p.no', 'Too much for this device') };
    const pages = (n) => (n === '—' ? n : T('p.pages', '~{n} pages', { n }));
    const spec = $('#machine-spec');
    const apply = (id, first) => {
      const m = MACHINES[id];
      spec.innerHTML = m.spec;
      $$('.profile').forEach((card, i) => {
        const [s, ctx] = m[card.dataset.profile];
        const run = () => {
          card.dataset.s = s;
          $('.status', card).textContent = LABEL[s];
          $('[data-ctx]', card).textContent = pages(ctx);
          card.classList.remove('swap');
        };
        if (first) { run(); return; }
        setTimeout(() => { card.classList.add('swap'); setTimeout(run, 220); }, i * 70);
      });
    };
    apply('nvidia', true);
    machineSeg.addEventListener('change', (e) => apply(e.detail));
  }

  /* ---------------------------------------------------- bento animations */
  const pix = $('.pix');
  if (pix) {
    const N = 16 * 7;
    for (let i = 0; i < N; i++) pix.append(document.createElement('i'));
    const cells = $$('i', pix);
    // A tiny procedural "render": a dusk gradient with a sun and hills,
    // resolved from noise cell by cell, the way a diffusion preview sharpens.
    const colour = (i) => {
      const x = i % 16, y = Math.floor(i / 16);
      const sun = Math.hypot(x - 10.5, (y - 3) * 1.4) < 2.4;
      const hill = y > 4.2 + Math.sin(x * 0.55) * 0.9;
      if (sun) return `hsl(${70 + y * 4} 90% ${70 - y * 3}%)`;
      if (hill) return `hsl(${150 + x} 45% ${10 + (6 - y) * 2}%)`;
      return `hsl(${160 - y * 8} ${40 + y * 6}% ${14 + y * 5}%)`;
    };
    const noise = () => `hsl(${120 + Math.random() * 60} 30% ${6 + Math.random() * 14}%)`;
    let step = 0;
    const tick = () => {
      if (step > 22) { step = 0; setTimeout(tick, 2600); return; }
      cells.forEach((c, i) => { c.style.background = Math.random() < step / 22 ? colour(i) : noise(); });
      step++;
      setTimeout(tick, step === 1 ? 600 : 140);
    };
    new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); tick(); } }).observe(pix);
  }

  /* ------------------------------------------------------ download tabs */
  const osSeg = $('#os-tabs');
  if (osSeg) {
    const show = (id) => {
      $$('.os-panel').forEach((p) => p.classList.toggle('on', p.id === `panel-${id}`));
      history.replaceState(null, '', `#${id}`);
    };
    osSeg.addEventListener('change', (e) => show(e.detail));
    const fromHash = location.hash.slice(1);
    const initial = ['windows', 'macos', 'linux'].includes(fromHash) ? fromHash : mobile ? 'windows' : os;
    segments.get(osSeg)?.(initial);
    show(initial);
  }
});
