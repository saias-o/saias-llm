'use strict';

// Demanding coding: short prompts, but each task needs careful reasoning about precedence,
// edge cases, simultaneous events or exponential blow-ups. The answer runs against hidden tests.

const { contentOf } = require('../client');
const { extractCode, runTests } = require('../sandbox');

const ask = (task) => `Write JavaScript code that defines \`${task.entry}\`. ${task.spec}
Reply with the complete code in one \`\`\`javascript code block, with no example usage.`;

// A model thinks for a long time on these tasks before it answers.
const TIMEOUT_MS = 30 * 60 * 1000;
const MAX_TOKENS = 12000;

const TASKS = [
  {
    id: 'code-hard.exact-calc',
    entry: 'evaluate',
    spec: `evaluate(expr) computes an arithmetic expression exactly, with rational numbers (use BigInt: results can exceed 2^53).
- Numbers are non-negative integers or decimals such as "0.25". Spaces may appear between tokens.
- Operators: + - * / ^ and parentheses, plus unary minus, which may repeat ("--3" is 3).
- ^ is right-associative and binds tighter than unary minus on its left: "-2^2" is -4 and "2^3^2" is 512. Its right operand may start with unary minus: "2^-2" is 1/4.
- * and / bind tighter than + and -, and associate to the left. A unary minus may follow * or /: "10/4*-2" is -5.
- The exponent must evaluate to an integer.
It returns the result as a string: "n" for an integer or "p/q" in lowest terms (q > 1, sign on p), for example "-5" or "3/10".
It returns null for division by zero (including 0 raised to a negative power), a non-integer exponent, or invalid syntax (unbalanced parentheses, a missing operand, two numbers in a row).`,
    tests: [
      ['1/3+1/6', '1/2'], ['-2^2', '-4'], ['2^3^2', '512'], ['2^-2', '1/4'], ['(1/2)^-3', '8'], ['0.1+0.2', '3/10'],
      ['1/(2-2)', null], ['2^(1/2)', null], ['3*(4', null], ['10/4*-2', '-5'], ['2*-3^2', '-18'],
      ['123456789123456789*987654321987654321', '121932631356500531347203169112635269'],
      ['((7))-(-(7))', '14'], ['1.5^3-27/8', '0'], ['0^-1', null], ['4 5', null],
    ].map(([e, r]) => ({ args: [e], expected: r })),
    solution: `function evaluate(expr) {
  const toks = String(expr).match(/\\d+(?:\\.\\d+)?|[-+*/^()]|\\S/g) || [];
  let i = 0;
  const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
  const mk = (n, d) => { if (d === 0n) throw 0; if (d < 0n) { n = -n; d = -d; } const g = gcd(n, d) || 1n; return [n / g, d / g]; };
  const peek = () => toks[i];
  const expression = () => { let v = term(); while (peek() === '+' || peek() === '-') { const op = toks[i++]; const w = term(); v = mk(op === '+' ? v[0] * w[1] + w[0] * v[1] : v[0] * w[1] - w[0] * v[1], v[1] * w[1]); } return v; };
  const term = () => { let v = unary(); while (peek() === '*' || peek() === '/') { const op = toks[i++]; const w = unary(); v = op === '*' ? mk(v[0] * w[0], v[1] * w[1]) : mk(v[0] * w[1], v[1] * w[0]); } return v; };
  const unary = () => { if (peek() === '-') { i++; const v = unary(); return [-v[0], v[1]]; } return power(); };
  const power = () => {
    const b = atom();
    if (peek() !== '^') return b;
    i++;
    const e = unary();
    if (e[1] !== 1n) throw 0;
    const k = e[0] < 0n ? -e[0] : e[0];
    let r = mk(b[0] ** k, b[1] ** k);
    if (e[0] < 0n) r = mk(r[1], r[0]);
    return r;
  };
  const atom = () => {
    const t = toks[i++];
    if (t === '(') { const v = expression(); if (toks[i++] !== ')') throw 0; return v; }
    if (t && /^\\d/.test(t)) { const [a, f = ''] = t.split('.'); return mk(BigInt(a + f), 10n ** BigInt(f.length)); }
    throw 0;
  };
  try {
    const v = expression();
    if (i !== toks.length) return null;
    return v[1] === 1n ? String(v[0]) : v[0] + '/' + v[1];
  } catch { return null; }
}`,
  },
  {
    id: 'code-hard.next-cron',
    entry: 'nextCron',
    spec: `nextCron(expr, iso) returns the first time strictly after the instant iso (an ISO 8601 UTC string) that matches the 5-field cron expression expr ("minute hour day-of-month month day-of-week"), as Date.prototype.toISOString() output with zero seconds, or null if nothing matches within 5 years.
- Fields accept *, numbers, ranges a-b, lists separated by commas, and steps: "*/n", "a-b/n", and "a/n" (from a to the field maximum every n).
- Ranges: minute 0-59, hour 0-23, day-of-month 1-31, month 1-12, day-of-week 0-7 where 0 and 7 are both Sunday.
- When both day-of-month and day-of-week are restricted (neither is "*"), a day matches if EITHER matches. Otherwise both must match.
- All computations are in UTC.`,
    tests: [
      ['*/15 * * * *', '2026-12-08T10:07:30.000Z', '2026-12-08T10:15:00.000Z'],
      ['0 9 * * 1-5', '2026-12-11T09:00:00.000Z', '2026-12-14T09:00:00.000Z'],
      ['30 2 29 2 *', '2026-03-01T00:00:00.000Z', '2028-02-29T02:30:00.000Z'],
      ['0 0 13 * 5', '2026-12-08T12:00:00.000Z', '2026-12-11T00:00:00.000Z'],
      ['5-20/5 */6 * * 7', '2026-12-08T19:00:00.000Z', '2026-12-13T00:05:00.000Z'],
      ['0 0 31 4 *', '2026-01-01T00:00:00.000Z', null],
      ['59 23 31 12 *', '2026-12-31T23:59:00.000Z', '2027-12-31T23:59:00.000Z'],
      ['0 12 1 1,7 0', '2027-01-02T00:00:00.000Z', '2027-01-03T12:00:00.000Z'],
      ['10/20 3 * * *', '2026-12-08T03:45:00.000Z', '2026-12-08T03:50:00.000Z'],
    ].map(([e, d, r]) => ({ args: [e, d], expected: r })),
    solution: `function nextCron(expr, iso) {
  const [mi, ho, dom, mo, dow] = expr.trim().split(/\\s+/);
  const field = (spec, lo, hi) => {
    const s = new Set();
    for (let part of spec.split(',')) {
      let step = 1;
      if (part.includes('/')) { const [p, st] = part.split('/'); part = p; step = Number(st); }
      let a, b;
      if (part === '*') { a = lo; b = hi; }
      else if (part.includes('-')) [a, b] = part.split('-').map(Number);
      else { a = Number(part); b = step !== 1 ? hi : a; }
      for (let v = a; v <= b; v += step) s.add(v);
    }
    return s;
  };
  const M = field(mi, 0, 59), H = field(ho, 0, 23), D = field(dom, 1, 31), MO = field(mo, 1, 12);
  const W = new Set([...field(dow, 0, 7)].map(v => v % 7));
  const t = new Date(iso);
  t.setUTCSeconds(0, 0);
  t.setUTCMinutes(t.getUTCMinutes() + 1);
  const end = t.getTime() + 5 * 366 * 86400000;
  while (t.getTime() < end) {
    if (!MO.has(t.getUTCMonth() + 1)) { t.setUTCMonth(t.getUTCMonth() + 1, 1); t.setUTCHours(0, 0, 0, 0); continue; }
    const dm = D.has(t.getUTCDate()), dw = W.has(t.getUTCDay());
    const dayOk = dom !== '*' && dow !== '*' ? dm || dw : dm && dw;
    if (!dayOk) { t.setUTCDate(t.getUTCDate() + 1); t.setUTCHours(0, 0, 0, 0); continue; }
    if (!H.has(t.getUTCHours())) { t.setUTCHours(t.getUTCHours() + 1, 0, 0, 0); continue; }
    if (!M.has(t.getUTCMinutes())) { t.setUTCMinutes(t.getUTCMinutes() + 1); continue; }
    return t.toISOString();
  }
  return null;
}`,
  },
  {
    id: 'code-hard.list-schedule',
    entry: 'makespan',
    spec: `makespan(durations, deps, workers) simulates list scheduling and returns the time when the last task finishes.
- Tasks are numbered 0..n-1; durations[i] is a non-negative integer. deps is a list of [a, b] pairs: task b cannot start before task a has finished.
- Time starts at 0. Whenever workers are idle, each one takes the ready task with the smallest number, one task per worker; a ready task has all its predecessors finished and has not started.
- Tasks that finish at time t free their worker and release their successors at t, before tasks are assigned at t. A task of duration 0 finishes at the moment it starts, and its successors become ready at that same moment.
- It returns null if some tasks can never run (a dependency cycle). With no tasks it returns 0.`,
    tests: [
      [[3, 2, 4, 1], [[0, 3], [1, 3]], 2, 6], [[5, 1, 1, 1, 1, 1], [], 2, 5], [[2, 2, 2], [[0, 1], [1, 2], [2, 0]], 3, null],
      [[1, 8, 1, 1, 1, 1], [[0, 2], [2, 3], [3, 4], [4, 5]], 2, 8],
      [[4, 3, 2, 6, 1, 5, 2], [[0, 2], [1, 2], [2, 4], [3, 5], [4, 6], [5, 6]], 2, 16],
      [[0, 3, 0], [[0, 1], [1, 2]], 1, 3], [[7], [], 5, 7],
      [[2, 3, 1, 4, 2, 2, 1, 3], [[0, 4], [1, 4], [2, 5], [4, 6], [5, 6], [3, 7]], 3, 8],
    ].map(([d, deps, k, r]) => ({ args: [d, deps, k], expected: r })),
    solution: `function makespan(durations, deps, workers) {
  const n = durations.length, pre = new Array(n).fill(0), succ = durations.map(() => []);
  for (const [a, b] of deps) { pre[b]++; succ[a].push(b); }
  let ready = [...Array(n).keys()].filter(i => pre[i] === 0), running = [], t = 0, done = 0;
  for (;;) {
    ready.sort((a, b) => a - b);
    while (ready.length && running.length < workers) { const i = ready.shift(); running.push([t + durations[i], i]); }
    if (!running.length) break;
    t = Math.min(...running.map(r => r[0]));
    const fin = running.filter(r => r[0] === t);
    running = running.filter(r => r[0] !== t);
    for (const [, i] of fin) { done++; for (const s of succ[i]) if (--pre[s] === 0) ready.push(s); }
  }
  return done === n ? t : null;
}`,
  },
  {
    id: 'code-hard.regex-engine',
    entry: 'fullMatch',
    spec: `fullMatch(pattern, text) returns true when the whole text matches the pattern, without using JavaScript regular expressions (RegExp and regex literals are disabled during the tests).
The pattern syntax: literal characters; "." for any character; classes "[abc]", "[a-z0-9]" and negated "[^...]"; "\\\\" escapes the next character (so "\\\\." is a literal dot); groups "( )" with alternation "|" inside or outside groups; postfix quantifiers *, + and ? on a character, class, "." or group.
It must stay fast on patterns such as "(a|aa)*b" or "(a*)*c" against 40 characters "a": each test has a 10-second limit in total.`,
    script: (() => {
      const cases = [
        ['a.c', 'abc', true], ['a.c', 'ac', false], ['[a-c]+x?', 'abcabc', true], ['[^0-9]*', 'abc!', true], ['[^0-9]*', 'ab3', false],
        ['(ab|c)*d', 'ababcd', true], ['(ab|c)*d', 'abad', false], ['colou?r', 'color', true], ['a\\.b', 'a.b', true], ['a\\.b', 'axb', false],
        ['(a|aa)*b', 'a'.repeat(40), false], ['(a*)*c', 'a'.repeat(40) + 'b', false], ['x(y(z|w)+)?', 'xyzwz', true], ['', '', true], ['a+', '', false],
        ['cat|dog', 'dog', true], ['(a|b)*abb', 'babaabb', true],
      ];
      return `
const __cases = ${JSON.stringify(cases)};
RegExp.prototype.exec = () => { throw new Error('RegExp is disabled'); };
const __r = [];
for (const [p, t, want] of __cases) { try { __r.push(fullMatch(p, t) === want); } catch { __r.push(false); } }
console.log(JSON.stringify(__r));`;
    })(),
    solution: `function fullMatch(pattern, text) {
  // Tokenize (escapes become literals), parse to an AST, build a Thompson NFA, simulate it.
  const toks = [];
  for (let k = 0; k < pattern.length; k++) toks.push(pattern[k] === '\\\\' ? { lit: pattern[++k] } : pattern[k]);
  let i = 0;
  const isOp = (t, c) => typeof t === 'string' && t === c;
  const alt = () => { const branches = [seq()]; while (isOp(toks[i], '|')) { i++; branches.push(seq()); } return { type: 'alt', branches }; };
  const seq = () => { const items = []; while (i < toks.length && !isOp(toks[i], '|') && !isOp(toks[i], ')')) items.push(quant()); return { type: 'seq', items }; };
  const quant = () => { let a = atom(); while (i < toks.length && typeof toks[i] === 'string' && '*+?'.includes(toks[i])) a = { type: toks[i++], a }; return a; };
  const atom = () => {
    const t = toks[i++];
    if (typeof t === 'object') return { type: 'test', test: ch => ch === t.lit };
    if (t === '(') { const a = alt(); i++; return a; }
    if (t === '.') return { type: 'test', test: () => true };
    if (t === '[') {
      let neg = false;
      if (toks[i] === '^') { neg = true; i++; }
      const ranges = [];
      while (toks[i] !== ']') {
        const a = typeof toks[i] === 'object' ? toks[i].lit : toks[i]; i++;
        if (toks[i] === '-' && toks[i + 1] !== ']') { const b = typeof toks[i + 1] === 'object' ? toks[i + 1].lit : toks[i + 1]; ranges.push([a, b]); i += 2; }
        else ranges.push([a, a]);
      }
      i++;
      return { type: 'test', test: ch => ranges.some(([a, b]) => ch >= a && ch <= b) !== neg };
    }
    return { type: 'test', test: ch => ch === t };
  };
  const states = [];
  const node = (test = null) => { states.push({ test, out: [] }); return states.length - 1; };
  const link = (ends, to) => { for (const e of ends) states[e].out.push(to); };
  const build = (ast) => {
    switch (ast.type) {
      case 'test': { const s = node(ast.test); return { start: s, ends: [s] }; }
      case 'seq': {
        const s = node(); let ends = [s];
        for (const it of ast.items) { const f = build(it); link(ends, f.start); ends = f.ends; }
        return { start: s, ends };
      }
      case 'alt': { const s = node(); const ends = []; for (const b of ast.branches) { const f = build(b); states[s].out.push(f.start); ends.push(...f.ends); } return { start: s, ends }; }
      case '*': { const s = node(); const f = build(ast.a); states[s].out.push(f.start); link(f.ends, s); return { start: s, ends: [s] }; }
      case '+': { const f = build(ast.a); const s = node(); link(f.ends, s); states[s].out.push(f.start); return { start: f.start, ends: [s] }; }
      case '?': { const s = node(); const f = build(ast.a); states[s].out.push(f.start); return { start: s, ends: [s, ...f.ends] }; }
    }
  };
  const frag = build(alt());
  const accept = node();
  link(frag.ends, accept);
  // Epsilon closure: states without a test are passed through.
  const closure = (list) => {
    const seen = new Set(list), stack = [...list];
    while (stack.length) { const s = stack.pop(); if (!states[s].test) for (const o of states[s].out) if (!seen.has(o)) { seen.add(o); stack.push(o); } }
    return seen;
  };
  let cur = closure([frag.start]);
  for (const ch of text) {
    const next = [];
    for (const s of cur) if (states[s].test && states[s].test(ch)) next.push(...states[s].out);
    cur = closure(next);
  }
  return cur.has(accept);
}`,
  },
  {
    id: 'code-hard.fix-merge',
    entry: 'mergeSorted',
    spec: `mergeSorted(lists) merges k arrays of numbers, each sorted in ascending order, into one ascending array (stable: on equal values, the element from the list with the smaller index comes first). It must not modify its input. This version has several bugs; fix them while keeping the heap approach:
\`\`\`javascript
function mergeSorted(lists) {
  const heap = [];
  const less = (a, b) => a.value < b.value || (a.value === b.value && a.list < b.list);
  const push = (item) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (less(heap[p], heap[i])) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    heap[0] = heap.pop();
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < heap.length && less(heap[l], heap[m])) m = l;
      if (r < heap.length && less(heap[r], heap[l])) m = r;
      if (m === i) break;
      [heap[m], heap[i]] = [heap[i], heap[m]];
      i = m;
    }
    return top;
  };
  lists.forEach((list, k) => { if (list.length) push({ value: list.shift(), list: k, index: 0 }); });
  const out = [];
  while (heap.length) {
    const { value, list, index } = pop();
    out.push(value);
    if (index < lists[list].length) push({ value: lists[list][index + 1], list, index: index + 1 });
  }
  return out;
}
\`\`\``,
    script: `
const __r = [];
const __cases = [
  [[[1, 4, 7], [2, 5, 8], [3, 6, 9]], [1, 2, 3, 4, 5, 6, 7, 8, 9]],
  [[[], [1], []], [1]],
  [[[5, 5, 5], [5, 5]], [5, 5, 5, 5, 5]],
  [[[1, 3], [2], [0, 10, 11, 12], [4, 4, 9]], [0, 1, 2, 3, 4, 4, 9, 10, 11, 12]],
  [[[-3, -1, 2], [-2, -2, 7], [-5]], [-5, -3, -2, -2, -1, 2, 7]],
  [[], []],
];
for (const [input, want] of __cases) {
  try {
    const copy = JSON.stringify(input);
    __r.push(JSON.stringify(mergeSorted(input)) === JSON.stringify(want) && JSON.stringify(input) === copy);
  } catch { __r.push(false); }
}
const __big = Array.from({ length: 50 }, (_, k) => Array.from({ length: 200 }, (_, j) => (j * 37 + k * 11) % 1000).sort((a, b) => a - b));
try { __r.push(JSON.stringify(mergeSorted(__big)) === JSON.stringify(__big.flat().sort((a, b) => a - b))); } catch { __r.push(false); }
console.log(JSON.stringify(__r));`,
    solution: `function mergeSorted(lists) {
  const heap = [];
  const less = (a, b) => a.value < b.value || (a.value === b.value && a.list < b.list);
  const push = (item) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (less(heap[p], heap[i])) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  lists.forEach((list, k) => { if (list.length) push({ value: list[0], list: k, index: 0 }); });
  const out = [];
  while (heap.length) {
    const { value, list, index } = pop();
    out.push(value);
    if (index + 1 < lists[list].length) push({ value: lists[list][index + 1], list, index: index + 1 });
  }
  return out;
}`,
  },
  {
    id: 'code-hard.sudoku',
    entry: 'solveSudoku',
    spec: 'solveSudoku(grid) takes a 9x9 sudoku as an 81-character string read row by row, with "0" for empty cells, and returns the solved grid in the same format, or null if the puzzle has no solution (including a grid whose givens already conflict). It must solve the hardest known puzzles in a few seconds.',
    tests: [
      ['800000000003600000070090200050007000000045700000100030001000068008500010090000400', '812753649943682175675491283154237896369845721287169534521974368438526917796318452'],
      ['530070000600195000098000060800060003400803001700020006060000280000419005000080079', '534678912672195348198342567859761423426853791713924856961537284287419635345286179'],
      ['550070000600195000098000060800060003400803001700020006060000280000419005000080079', null],
      ['000000000000003085001020000000507000004000100090000000500000073002010000000040009', '987654321246173985351928746128537694634892157795461832519286473472319568863745219'],
    ].map(([g, r]) => ({ args: [g], expected: r })),
    solution: `function solveSudoku(grid) {
  const g = [...grid].map(Number);
  const rows = new Array(9).fill(0), cols = new Array(9).fill(0), boxes = new Array(9).fill(0);
  const box = (r, c) => ((r / 3) | 0) * 3 + ((c / 3) | 0);
  for (let k = 0; k < 81; k++) {
    const v = g[k]; if (!v) continue;
    const r = (k / 9) | 0, c = k % 9, b = box(r, c), bit = 1 << v;
    if ((rows[r] | cols[c] | boxes[b]) & bit) return null;
    rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
  }
  const solve = () => {
    let best = -1, bestMask = 0, bestCount = 10;
    for (let k = 0; k < 81; k++) {
      if (g[k]) continue;
      const r = (k / 9) | 0, c = k % 9;
      const mask = ~(rows[r] | cols[c] | boxes[box(r, c)]) & 0x3fe;
      let n = 0; for (let m = mask; m; m &= m - 1) n++;
      if (n < bestCount) { best = k; bestMask = mask; bestCount = n; if (n <= 1) break; }
    }
    if (best < 0) return true;
    const r = (best / 9) | 0, c = best % 9, b = box(r, c);
    for (let v = 1; v <= 9; v++) {
      const bit = 1 << v; if (!(bestMask & bit)) continue;
      g[best] = v; rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
      if (solve()) return true;
      g[best] = 0; rows[r] &= ~bit; cols[c] &= ~bit; boxes[b] &= ~bit;
    }
    return false;
  };
  return solve() ? g.join('') : null;
}`,
  },
];

module.exports = TASKS.map(task => ({
  id: task.id,
  title: `Writes ${task.entry} (demanding)`,
  timeoutMs: TIMEOUT_MS,
  request: () => ({ messages: [{ role: 'user', content: ask(task) }], max_tokens: MAX_TOKENS }),
  async score(res) {
    const code = extractCode(contentOf(res.message));
    const r = await runTests(code, task);
    return { score: r.total ? r.passed / r.total : 0, detail: r.error ? `error: ${r.error}` : `${r.passed}/${r.total} tests` };
  },
  reference: () => ({ role: 'assistant', content: '```javascript\n' + task.solution + '\n```' }),
}));
