'use strict';

// Validates the evaluation suites and the benchmark against a fake server: no model is run.
// Run: node --test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.SAIAS_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'saias-test-'));

const { startMock } = require('./mock-server');
const evaluation = require('../src/eval');
const bench = require('../src/bench');
const { runTests } = require('../src/eval/sandbox');

const quiet = fn => async (...args) => {
  const log = console.log;
  console.log = () => {};
  try { return await fn(...args); } finally { console.log = log; }
};

test('every task scores 100% with its reference answer', async () => {
  const mock = await startMock({ mode: 'reference' });
  try {
    const report = await quiet(evaluation.run)({ endpoint: mock.endpoint, model: 'mock', context: 200000, out: path.join(process.env.SAIAS_HOME, 'ref.json') });
    const failed = report.results.filter(r => !r.skipped && r.score !== 1).map(r => `${r.id}: ${r.detail}`);
    assert.deepEqual(failed, []);
    assert.equal(report.overall, 1);
    assert.equal(report.results.filter(r => r.skipped).length, 0);
  } finally { await mock.close(); }
});

test('wrong answers never score 100%', async () => {
  const mock = await startMock({ mode: 'wrong' });
  try {
    const report = await quiet(evaluation.run)({ endpoint: mock.endpoint, model: 'mock', context: 200000, out: path.join(process.env.SAIAS_HOME, 'wrong.json') });
    const perfect = report.results.filter(r => r.score === 1).map(r => r.id);
    assert.deepEqual(perfect, []);
    assert.ok(report.overall < 0.2, `overall ${report.overall}`);
  } finally { await mock.close(); }
});

test('context tasks larger than the model context are skipped', async () => {
  const mock = await startMock({ mode: 'reference' });
  try {
    const report = await quiet(evaluation.run)({ endpoint: mock.endpoint, model: 'mock', context: 20000, suite: 'context', out: path.join(process.env.SAIAS_HOME, 'ctx.json') });
    const skipped = report.results.filter(r => r.skipped).map(r => r.id);
    assert.deepEqual(skipped, ['context.needle-64k', 'context.combine-64k', 'context.needle-128k', 'context.combine-128k']);
  } finally { await mock.close(); }
});

test('the demanding suites are opt-in and score 100% only with their reference answers', async () => {
  assert.ok(!evaluation.selectTasks({}).some(t => ['code-hard', 'science', 'knowledge'].includes(t.suite)));
  assert.ok(evaluation.selectTasks({ suite: 'all' }).some(t => t.suite === 'science'));
  for (const mode of ['reference', 'wrong']) {
    const mock = await startMock({ mode });
    try {
      const report = await quiet(evaluation.run)({ endpoint: mock.endpoint, model: 'mock', context: 200000, suite: 'code-hard,science,knowledge', out: path.join(process.env.SAIAS_HOME, `hard-${mode}.json`) });
      if (mode === 'reference') assert.deepEqual(report.results.filter(r => r.score !== 1).map(r => `${r.id}: ${r.detail}`), []);
      else assert.deepEqual(report.results.filter(r => r.score > 0).map(r => r.id), []);
      const asked = mock.requests.filter(q => q.url === '/v1/chat/completions');
      assert.ok(asked.filter(q => !/Answer from memory/.test(q.body.messages[0].content)).every(q => q.body.max_tokens === 12000));
      if (mode === 'reference') {
        await quiet(evaluation.run)({ endpoint: mock.endpoint, model: 'mock', context: 200000, suite: 'science', maxTokens: '32768', out: path.join(process.env.SAIAS_HOME, 'cap.json') });
        assert.equal(mock.requests[mock.requests.length - 1].body.max_tokens, 32768);
      }
    } finally { await mock.close(); }
  }
});

test('science and quiz answers are read from the last "Answer:" line', () => {
  const { finalNumber } = require('../src/eval/suites/science');
  assert.equal(finalNumber('v = 3 m/s, so...\nAnswer: 6.57 km'), 6.57);
  assert.equal(finalNumber('**Answer: 36,763**'), 36763);
  assert.equal(finalNumber('Answer: 2.4 x 10^2'), 240);
  assert.equal(finalNumber('Answer: 1.2e-3'), 0.0012);
  assert.equal(finalNumber('first 3 then 8.72'), 8.72);
  assert.equal(finalNumber('no number'), null);
  const { finalAnswer } = require('../src/eval/suites/knowledge');
  assert.equal(finalAnswer('Thinking...\n**Answer: Célestin V**'), 'celestin v');
  assert.equal(finalAnswer('Go-Daigo'), 'go-daigo');
  assert.equal(finalAnswer('Answer: Emperor Go\u2011Daigo'), 'emperor go-daigo');
});

test('request time limits: --timeout, then the task, and long prompts get more time', () => {
  const { timeoutFor, SUITES } = evaluation;
  const longest = SUITES.context.find(t => t.id === 'context.needle-128k');
  assert.ok(timeoutFor(longest).timeoutMs > 40 * 60 * 1000, '128k tokens at 50 tokens/s take 43 minutes to read');
  assert.equal(timeoutFor(SUITES.context.find(t => t.id === 'context.needle-4k')).timeoutMs, 10 * 60 * 1000);
  assert.equal(timeoutFor(longest, { timeout: '90' }).timeoutMs, 90000);
  assert.equal(timeoutFor(SUITES.instruct[0]), undefined);
});

test('a failed task keeps the answer and the real error line', async () => {
  const { errorLine } = require('../src/eval/sandbox');
  assert.equal(errorLine('file:1\n  x()\n  ^\n\nReferenceError: x is not defined\n    at file:1:1\n\nNode.js v26.14.0'), 'ReferenceError: x is not defined');
  assert.match(errorLine(''), /no output/);
  const mock = await startMock({ mode: 'wrong' });
  try {
    const report = await quiet(evaluation.run)({ endpoint: mock.endpoint, model: 'mock', context: 200000, suite: 'code', out: path.join(process.env.SAIAS_HOME, 'answers.json') });
    assert.ok(report.results.every(r => r.answer === 'I do not know.'));
  } finally { await mock.close(); }
});

test('reports carry times per suite, and --compare shows scores with times', async () => {
  const mock = await startMock({ mode: 'reference' });
  try {
    const a = path.join(process.env.SAIAS_HOME, 'cmp-a.json');
    const report = await quiet(evaluation.run)({ endpoint: mock.endpoint, model: 'mock-a', context: 200000, suite: 'instruct,science', out: a });
    assert.ok(report.seconds >= 0 && report.suites.science.seconds >= 0);
    // An older report without per-suite seconds is still compared from its task times.
    const old = JSON.parse(fs.readFileSync(a, 'utf8'));
    delete old.seconds; delete old.suites.science.seconds;
    old.results = old.results.map(r => ({ ...r, ms: 90000 }));
    const b = path.join(process.env.SAIAS_HOME, 'cmp-b.json');
    fs.writeFileSync(b, JSON.stringify(old));
    const lines = [];
    const log = console.log;
    console.log = line => lines.push(String(line));
    try { evaluation.run({ compare: true, _: [a, b] }); } finally { console.log = log; }
    assert.ok(lines.some(l => /science/.test(l) && /100% in 7\.5 min/.test(l)), lines.join('\n'));
    assert.equal(evaluation.duration(42), '42 s');
    assert.equal(evaluation.duration(5940), '1 h 39 min');
  } finally { await mock.close(); }
});

test('quiz answers must name the right person, not just a namesake', () => {
  const task = id => evaluation.SUITES.knowledge.find(t => t.id === `knowledge.${id}`);
  const ok = (id, text) => task(id).score({ message: { role: 'assistant', content: `Answer: ${text}` } }).score;
  assert.equal(ok('legnica', 'Henry II the Pious'), 1);
  assert.equal(ok('legnica', 'Henryk II Pobożny'), 1);
  assert.equal(ok('legnica', 'Henryk IV Probus'), 0);
  assert.equal(ok('legnica', 'Henry III the White'), 0);
  assert.equal(ok('sicilian-vespers', 'Charles I of Anjou'), 1);
  assert.equal(ok('sicilian-vespers', 'Charles II of Naples'), 0);
});

test('the intelligence score weighs results first, then speed', () => {
  const { intelligence } = evaluation;
  const fast = { score: 1, tasks: 10, seconds: 20 };           // 2 s per task: at the knowledge target
  assert.equal(intelligence({ knowledge: fast }).score, 100);
  // 10x slower than the target: speed 0.5, so the score loses an eighth.
  assert.equal(intelligence({ knowledge: { ...fast, seconds: 200 } }).score, 87.5);
  // 100x slower: speed 0, the score loses a quarter but never more.
  assert.equal(intelligence({ knowledge: { ...fast, seconds: 2000 } }).score, 75);
  assert.equal(intelligence({ knowledge: { ...fast, seconds: 1e7 } }).score, 75);
  // Fast but always wrong scores 0.
  assert.equal(intelligence({ knowledge: { ...fast, score: 0 } }).score, 0);
  // code-hard weighs 3 and knowledge 2: quality (3 x 1 + 2 x 0) / 5.
  assert.equal(intelligence({ 'code-hard': { score: 1, tasks: 1, seconds: 20 }, knowledge: { score: 0, tasks: 1, seconds: 1 } }).quality, 60);
  // Only the suites asked for count, as when comparing reports with different suites.
  assert.equal(intelligence({ knowledge: fast, science: { score: 0, tasks: 1, seconds: 1 } }, ['knowledge']).score, 100);
  assert.equal(intelligence({}), null);
});

test('the code sandbox blocks file writes and stops endless loops', async () => {
  const write = await runTests(`function f() { require('fs').writeFileSync('saias-sandbox-test.txt', 'x'); return 1; }`, { entry: 'f', tests: [{ args: [], expected: 1 }] });
  assert.equal(write.passed, 0);
  assert.equal(fs.existsSync('saias-sandbox-test.txt'), false);
  const loop = await runTests('function g() { for (;;) {} }', { entry: 'g', tests: [{ args: [], expected: 1 }] }, 2000);
  assert.equal(loop.passed, 0);
});

test('the benchmark reads llama-server timings', async () => {
  const mock = await startMock({ promptTps: 812.5, genTps: 6.2 });
  try {
    const [r] = await quiet(bench.run)({ endpoint: mock.endpoint, model: 'mock', context: 32768 });
    assert.equal(r.genTps, 6.2);
    assert.deepEqual(r.promptTps, { 512: 812.5, 4096: 812.5, 16384: 812.5 });
    assert.equal(r.rating, 'slow');
    const gen = mock.requests.find(q => q.body.ignore_eos);
    assert.equal(gen.body.max_tokens, 256);
    assert.equal(gen.body.cache_prompt, false);
  } finally { await mock.close(); }
});

test('ratings and advice', () => {
  assert.equal(bench.rate(25), 'fast');
  assert.equal(bench.rate(10), 'usable');
  assert.equal(bench.rate(3), 'slow');
  const lines = bench.advice([
    { model: 'saias-pro', rating: 'slow', genTps: 4, promptTps: { 4096: 150 } },
    { model: 'saias-smart', rating: 'fast', genTps: 30, promptTps: { 4096: 900 } },
  ]);
  assert.ok(lines.some(l => l.includes('Best interactive choice on this device: saias-smart')));
  assert.ok(lines.some(l => l.includes('reads prompts at 150')));
});
