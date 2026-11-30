/* Omni scenes: the teaser on the home page, the hero conversation on the Omni
   page, and the playground that maps buttons to Omni's real UI tools. */
(window.SAIAS_I18N ? window.SAIAS_I18N.ready : Promise.resolve()).then(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const T = (k, en, v) => (window.SAIAS_I18N ? window.SAIAS_I18N.t(k, en, v) : en);
  const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? Math.min(ms, 400) : ms));
  if (!window.OmniReactor) return;

  const STATE_LABEL = { idle: T('st.idle', 'Standby'), listening: T('st.listening', 'Listening'), thinking: T('st.thinking', 'Thinking'), speaking: T('st.speaking', 'Speaking') };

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
      [T('o.q1', 'Send the photo I just took to my device.'), T('o.s1', 'Sending to your device'), T('o.a1', 'Done. It’s in your Pictures folder.')],
      [T('o.q2', 'Turn off the living room lights.'), T('o.s2', 'Talking to your home'), T('o.a2', 'Lights off. Anything else?')],
      [T('o.q3', 'Remember that I’m allergic to peanuts.'), T('o.s3', 'Saving to memory'), T('o.a3', 'Noted. I’ll keep it in mind for recipes and restaurants.')],
      [T('o.q4', 'What’s happening in AI this week?'), T('o.s4', 'Searching the web'), T('o.a4', 'Three stories stand out. The sources are on screen.')],
    ];
    if (ampEl) setInterval(() => { ampEl.textContent = (r.amp * 100).toFixed(0).padStart(2, '0'); }, 120);
    (async () => {
      let k = 0;
      for (;;) {
        const [ask, tool, reply] = SCRIPT[k++ % SCRIPT.length];
        set('idle');
        line.innerHTML = `<span class="who">Omni</span>${T('o.say', 'Say “Hey Omni”')}`;
        await wait(2600);
        r.effect('pulse');
        set('listening');
        await type(T('o.you', 'You'), ask, 42);
        await wait(500);
        set('thinking');
        line.innerHTML = `<span class="who">Omni</span><span style="color:#58f777">${tool}</span> …`;
        await wait(1700);
        r.effect('scan');
        set('speaking');
        await type('Omni', reply, 34);
        await wait(1800);
      }
    })();
  }

});
