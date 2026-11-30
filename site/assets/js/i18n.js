/* Translation without buttons. The language comes from the browser (see the
   inline script in each page's head); English is the default and needs no
   file. Every block of text on the page is keyed by a hash of its English
   markup, so the HTML stays plain English and a translation file is a flat
   map: hash → translated markup. Text written by the scripts is keyed by
   name through SAIAS_I18N.t(). The other scripts wait for `ready`. */
(() => {
  const root = document.documentElement;
  const lang = root.dataset.lang || 'en';
  const RTL = ['ar', 'ur'];

  const INLINE = new Set(['SPAN', 'B', 'STRONG', 'EM', 'I', 'SMALL', 'CODE', 'KBD', 'SUP', 'SUB', 'BR', 'A', 'ABBR', 'U']);
  const SKIP = 'script, style, svg, pre, code, canvas, .codebox, .snippet, .marquee, .term-body, [translate="no"]';
  const LETTER = /\p{L}/u;
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  // FNV-1a, 32 bits, as 8 hex digits: stable across pages and browsers.
  const hash = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  };
  const leafish = (el) => {
    for (const n of el.childNodes) {
      if (n.nodeType === 1) { if (!INLINE.has(n.tagName) || n.querySelector('svg') || !leafish(n)) return false; }
    }
    return true;
  };

  // Every translatable unit: [kind, node, english]
  const units = () => {
    const out = [];
    const walk = (el) => {
      if (el.matches(SKIP)) return;
      if (LETTER.test(el.textContent) && leafish(el)) { out.push(['html', el, norm(el.innerHTML)]); return; }
      for (const n of el.childNodes) {
        if (n.nodeType === 1) walk(n);
        else if (n.nodeType === 3 && LETTER.test(n.nodeValue)) out.push(['text', n, norm(n.nodeValue)]);
      }
    };
    walk(document.body);
    return out;
  };

  const api = {
    lang,
    dict: {},
    t(key, en, vars) {
      let s = (api.dict[key] ?? en);
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v);
      return s;
    },
    // For translators: every English string on this page, keyed.
    collect() {
      const map = {};
      for (const [, , en] of units()) map[hash(en)] = en;
      const t = norm(document.title); map[hash(t)] = t;
      for (const sel of ['meta[name="description"]', 'meta[property="og:description"]']) {
        const d = document.querySelector(sel)?.content;
        if (d) map[hash(norm(d))] = norm(d);
      }
      return map;
    },
  };
  window.SAIAS_I18N = api;

  api.ready = (async () => {
    if (lang === 'en') return;
    try {
      const res = await fetch(`assets/i18n/${lang}.json`);
      if (!res.ok) return;
      api.dict = await res.json();
      root.lang = lang === 'zh' ? 'zh-Hans' : lang;
      if (RTL.includes(lang)) root.dir = 'rtl';
      for (const [kind, node, en] of units()) {
        const tr = api.dict[hash(en)];
        if (!tr) continue;
        if (kind === 'html') node.innerHTML = tr;
        else node.nodeValue = node.nodeValue.replace(/\S[\s\S]*\S|\S/, tr);
      }
      const title = api.dict[hash(norm(document.title))];
      if (title) document.title = title;
      for (const sel of ['meta[name="description"]', 'meta[property="og:description"]']) {
        const m = document.querySelector(sel);
        const tr = m && api.dict[hash(norm(m.content))];
        if (tr) m.content = tr;
      }
    } catch { /* stay in English */ } finally {
      root.classList.remove('i18n-wait');
    }
  })();
  if (lang === 'en') root.classList.remove('i18n-wait');
})();
