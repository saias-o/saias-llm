/* Omni scenes: the teaser on the home page, the hero conversation on the Omni
   page, and the playground that maps buttons to Omni's real UI tools. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? Math.min(ms, 400) : ms));
  if (!window.OmniReactor) return;

  const STATE_LABEL = { idle: 'Standby', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking' };

  /* ------------------------------------------------- decoding headline */
  const decode = (el) => {
    const final = el.textContent;
    const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789▲△▴';
    let frame = 0;
    const total = 26;
    const tick = () => {
      el.textContent = final.split('').map((ch, i) => {
        if (ch === ' ') return ' ';
        return frame / total > i / final.length + 0.15 ? ch : glyphs[(Math.random() * glyphs.length) | 0];
      }).join('');
      if (++frame <= total * 1.3) setTimeout(tick, 40);
      else el.textContent = final;
    };
    if (!reduced) tick();
  };
  $$('[data-decode]').forEach(decode);

  /* -------------------------------------------------- home teaser */
  const teaser = $('#omni-teaser-canvas');
  if (teaser) {
    const r = new OmniReactor(teaser, { size: 0.24 });
    const label = $('#teaser-state');
    const states = ['idle', 'listening', 'thinking', 'speaking'];
    let i = 0;
    const next = () => {
      const s = states[i++ % states.length];
      r.setState(s);
      if (label) label.textContent = STATE_LABEL[s];
      if (s === 'listening') r.effect('pulse');
    };
    next();
    if (!reduced) setInterval(next, 2600);
  }

  /* ------------------------------------------------- omni hero */
  const heroCanvas = $('#omni-hero-canvas');
  if (heroCanvas) {
    const r = new OmniReactor(heroCanvas, { size: 0.2, particles: 340 });
    const stateEl = $('#hud-state');
    const line = $('#transcript');
    const ampEl = $('#hud-amp');
    const set = (s) => { r.setState(s); if (stateEl) stateEl.textContent = STATE_LABEL[s]; };
    const type = async (who, text, speed = 38) => {
      line.innerHTML = `<span class="who">${who}</span><span class="txt"></span>`;
      const t = $('.txt', line);
      for (let i = 1; i <= text.length; i++) { t.textContent = text.slice(0, i); await wait(speed); }
    };
    const SCRIPT = [
      ['What’s happening in AI this week?', 'web_search', 'On it. I’ve put the stories and their sources on screen.'],
      ['Take a screenshot of my phone.', 'android', 'Done. It’s on the display, next to the reactor.'],
      ['Open my GitHub notifications.', 'chrome_navigate', 'Opened in Chrome. Your notifications are on screen.'],
    ];
    if (ampEl) setInterval(() => { ampEl.textContent = (r.amp * 100).toFixed(0).padStart(2, '0'); }, 120);
    (async () => {
      let k = 0;
      for (;;) {
        const [ask, tool, reply] = SCRIPT[k++ % SCRIPT.length];
        set('idle');
        line.innerHTML = '<span class="who">Omni</span>Say “Hey Omni”';
        await wait(2600);
        r.effect('pulse');
        set('listening');
        await type('You', ask, 42);
        await wait(500);
        set('thinking');
        line.innerHTML = `<span class="who">Tool</span><span style="color:#58f777">${tool}</span> …`;
        await wait(1700);
        r.effect('scan');
        set('speaking');
        await type('Omni', reply, 34);
        await wait(1800);
      }
    })();
  }

  /* ------------------------------------------------ playground */
  const playCanvas = $('#play-canvas');
  if (playCanvas) {
    const r = new OmniReactor(playCanvas, { size: 0.26 });
    const stage = playCanvas.parentElement;
    const log = $('#console');
    const say = (fn, args, ok) => {
      const ln = document.createElement('span');
      ln.className = 'ln';
      ln.innerHTML = `<span class="fn">${fn}</span>(${args}) <span class="ok">→ ${ok}</span>`;
      log.append(ln);
      while (log.children.length > 4) log.firstChild.remove();
    };
    const press = (group, btn) => $$('[aria-pressed]', group).forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));

    $$('#ctl-style .opt').forEach((b) => b.addEventListener('click', () => {
      press(b.parentElement, b);
      r.setStyle(b.dataset.v);
      say('ui_reactor', `{ style: "${b.dataset.v}" }`, 'Reactor updated.');
    }));
    $$('#ctl-color .swatch').forEach((b) => b.addEventListener('click', () => {
      press(b.parentElement, b);
      r.setColor(b.dataset.v);
      playCanvas.closest('.play')?.style.setProperty('--accent', b.dataset.v);
      say('ui_theme', `{ accent: "${b.dataset.v}" }`, 'Interface retinted.');
    }));
    $$('#ctl-effect .opt').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.v === 'shake') {
        stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake');
      } else r.effect(b.dataset.v);
      say('ui_effect', `{ kind: "${b.dataset.v}" }`, 'Played.');
    }));
    $$('#ctl-state .opt').forEach((b) => b.addEventListener('click', () => {
      press(b.parentElement, b);
      r.setState(b.dataset.v);
      const lbl = $('#play-state');
      if (lbl) lbl.textContent = STATE_LABEL[b.dataset.v];
    }));
    const spin = $('#ctl-spin');
    let spinTimer;
    spin?.addEventListener('input', () => {
      const v = Number(spin.value);
      r.setSpin(v);
      clearTimeout(spinTimer);
      spinTimer = setTimeout(() => say('ui_reactor', `{ spin: ${v} }`, 'Reactor updated.'), 250);
    });
    say('ui_reset', '', 'Back to defaults.');
  }
})();
