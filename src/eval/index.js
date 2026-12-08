'use strict';

// saias eval: agent-focused evaluation of a SAIAS profile or any OpenAI-compatible endpoint.
// Suites: tools (tool calling and multi-step use), code (JavaScript with hidden tests),
// context (retrieval in long inputs), instruct (strict formats and system rules).
// Opt-in suites with short but demanding tasks, run with --suite code-hard,science,knowledge or
// --suite all: code-hard (exact arithmetic, cron, scheduling, a regex engine, a bug hunt, sudoku),
// science (multi-step problems) and knowledge (a quiz of specialist facts).
// Reports are saved as JSON so candidate models can be compared before they enter the catalog.

const fs = require('node:fs');
const path = require('node:path');
const paths = require('../paths');
const ui = require('../ui');
const { chat, contentOf } = require('./client');

const MAX_SAVED_ANSWER = 8000;

const SUITES = {
  tools: require('./suites/tools'),
  code: require('./suites/code'),
  context: require('./suites/context'),
  instruct: require('./suites/instruct'),
  'code-hard': require('./suites/code-hard'),
  science: require('./suites/science'),
  knowledge: require('./suites/knowledge'),
};
const DEFAULT_SUITES = ['tools', 'code', 'context', 'instruct'];

function selectTasks(opts) {
  const asked = opts.suite ? String(opts.suite).split(/[,\s]+/).filter(Boolean) : DEFAULT_SUITES;
  const names = asked.includes('all') ? Object.keys(SUITES) : asked;
  for (const n of names) if (!SUITES[n]) throw new Error(`Unknown suite "${n}". Suites: ${Object.keys(SUITES).join(', ')}`);
  const only = opts.task ? String(opts.task).split(',') : null;
  return names.flatMap(n => SUITES[n].map(t => ({ ...t, suite: n }))).filter(t => !only || only.some(o => t.id.includes(o)));
}

// Target: a SAIAS profile through the hub, or --endpoint/--model for a candidate on any server.
async function resolveTarget(opts) {
  if (opts.endpoint) {
    if (!opts.model) throw new Error('--endpoint needs --model');
    return { endpoint: String(opts.endpoint).replace(/\/$/, ''), model: opts.model, contextLength: Number(opts.context) || 32768, label: opts.model };
  }
  const installed = require('../installed');
  const model = installed.pickModel(installed.requireInstalled(), opts.profile);
  await require('../hub-client').ensureRunning();
  const catalog = require('../catalog').installed();
  return {
    endpoint: `${installed.HUB_URL}/v1`, model: model.id, contextLength: Number(opts.context) || model.context,
    label: model.id, modelName: model.name, catalogVersion: catalog?.version,
  };
}

function requestDefaults(opts) {
  const d = {};
  if (opts.reasoning) d.reasoning_effort = opts.reasoning;
  if (opts.temperature !== undefined) d.temperature = Number(opts.temperature);
  if (opts.maxTokens) d.max_tokens = Number(opts.maxTokens);
  return d;
}

// Seconds per request: --timeout, else the task's own limit, else the client default (10 minutes).
function timeoutFor(task, opts = {}) {
  const ms = Number(opts.timeout) > 0 ? Number(opts.timeout) * 1000 : task.timeoutMs;
  return ms ? { timeoutMs: ms } : undefined;
}

async function runTask(task, target, defaults, opts = {}) {
  if (task.tokens && task.tokens > target.contextLength * 0.9) return { skipped: `needs ${task.tokens} tokens of context` };
  let last = null;
  // --max-tokens given on the command line wins over a suite's own cap.
  const forced = opts.maxTokens ? { max_tokens: Number(opts.maxTokens) } : {};
  const ask = async body => (last = await chat(target, { ...defaults, ...body, ...forced }, timeoutFor(task, opts)));
  const started = Date.now();
  // A failed task keeps the model's last answer in the report, so the failure can be checked.
  const answer = () => (last ? contentOf(last.message).slice(0, MAX_SAVED_ANSWER) : undefined);
  try {
    const result = task.run ? await task.run(ask) : await task.score(await ask(task.request()));
    return { ...result, ms: Date.now() - started, ...(result.score < 1 ? { answer: answer() } : {}) };
  } catch (e) {
    return { score: 0, detail: `error: ${e.message}`, ms: Date.now() - started, answer: answer() };
  }
}

// Scores and times: how long a model takes to answer matters almost as much as whether it is right.
function summarize(results) {
  const scored = results.filter(r => !r.skipped);
  const mean = list => (list.length ? list.reduce((s, r) => s + r.score, 0) / list.length : null);
  const seconds = list => Math.round(list.reduce((s, r) => s + (r.ms || 0), 0) / 100) / 10;
  const suites = {};
  for (const r of scored) (suites[r.suite] ||= []).push(r);
  return {
    overall: mean(scored),
    seconds: seconds(scored),
    suites: Object.fromEntries(Object.entries(suites).map(([n, list]) => [n, { score: mean(list), tasks: list.length, seconds: seconds(list) }])),
  };
}

const pct = v => (v === null || v === undefined ? '  n/a' : `${Math.round(v * 100)}%`.padStart(5));

// Intelligence score, 0-100 = quality x (0.75 + 0.25 x speed).
// Quality: suite scores weighted by how much they tell about a capable model.
// Speed: per suite, the mean time per task against a target time, on a log scale
// (target or faster = 1, 10x slower = 0.5, 100x slower = 0). Multiplying keeps a fast but wrong
// model at 0, while slowness can take at most a quarter of the score: results come first.
const INTELLIGENCE = {
  weights: { 'code-hard': 3, tools: 2, science: 2, knowledge: 2, code: 1, context: 1, instruct: 1 },
  // Near-instant answers that even fast cloud models rarely reach on average, so 100 stays a ceiling
  // and the best models still have room to be told apart.
  targetSeconds: { 'code-hard': 30, tools: 2, science: 15, knowledge: 2, code: 10, context: 15, instruct: 2 },
  speedShare: 0.25,
};

function speedOf(secondsPerTask, target) {
  if (!(secondsPerTask > 0)) return 1;
  return Math.max(0, Math.min(1, 1 - Math.log10(Math.max(1, secondsPerTask / target)) / 2));
}

// suites: { name: { score, tasks, seconds } }; only = the suites to count (the common ones when comparing).
function intelligence(suites, only = Object.keys(suites)) {
  let weight = 0, quality = 0, speed = 0;
  for (const name of only) {
    const s = suites[name];
    if (!s || s.score === null || s.score === undefined || !s.tasks) continue;
    const w = INTELLIGENCE.weights[name] ?? 1;
    weight += w;
    quality += w * s.score;
    speed += w * speedOf(s.seconds / s.tasks, INTELLIGENCE.targetSeconds[name] ?? 30);
  }
  if (!weight) return null;
  quality /= weight; speed /= weight;
  const share = INTELLIGENCE.speedShare;
  return { score: Math.round(1000 * quality * (1 - share + share * speed)) / 10, quality: Math.round(1000 * quality) / 10, speed: Math.round(1000 * speed) / 10 };
}

// 42 s, 12.5 min, 1 h 39 min.
function duration(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return 'n/a';
  if (seconds < 60) return `${Math.round(seconds)} s`;
  if (seconds < 3600) return `${(seconds / 60).toFixed(1)} min`;
  return `${Math.floor(seconds / 3600)} h ${String(Math.round((seconds % 3600) / 60)).padStart(2, '0')} min`;
}

function summaryLine(name, s) {
  const perTask = s.tasks ? `, ${duration(s.seconds / s.tasks)}/task` : '';
  return `${name.padEnd(10)} ${pct(s.score)}  ${String(s.tasks).padStart(3)} tasks  ${duration(s.seconds).padStart(11)}${perTask}`;
}

// Seconds of a suite in an older report, which has per-task times but no per-suite total.
function suiteSeconds(report, suite) {
  const stored = report.suites?.[suite]?.seconds;
  if (stored !== undefined) return stored;
  return Math.round(report.results.filter(r => r.suite === suite && !r.skipped).reduce((s, r) => s + (r.ms || 0), 0) / 100) / 10;
}

// saias eval --compare a.json b.json ...: one row per suite, score and time for each report.
function compare(files) {
  if (files.length < 2) throw new Error('--compare needs at least two report files');
  const reports = files.map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
  const names = reports.map((r, i) => `${r.target?.model || path.basename(files[i])}${r.settings?.reasoning_effort ? ` (${r.settings.reasoning_effort})` : ''}`);
  const suites = [...new Set(reports.flatMap(r => Object.keys(r.suites || {})))];
  // The intelligence score only counts the suites every report has, so that it compares like with like.
  const common = suites.filter(n => reports.every(r => r.suites?.[n]));
  const timed = r => Object.fromEntries(Object.entries(r.suites || {}).map(([n, s]) => [n, { ...s, seconds: suiteSeconds(r, n) }]));
  const width = Math.max(24, ...names.map(n => n.length + 2));
  const cell = (r, suite) => {
    const s = r.suites?.[suite];
    return s ? `${pct(s.score).trim()} in ${duration(suiteSeconds(r, suite))}` : '-';
  };
  ui.step('Comparison (score, then time)');
  ui.info(`${'suite'.padEnd(14)}${names.map(n => n.padEnd(width)).join('')}`);
  for (const suite of suites) ui.info(`${suite.padEnd(14)}${reports.map(r => cell(r, suite).padEnd(width)).join('')}`);
  const total = r => `${pct(r.overall).trim()} in ${duration(r.seconds ?? r.results.reduce((s, x) => s + (x.ms || 0), 0) / 1000)}`;
  ui.info(`${'overall'.padEnd(14)}${reports.map(r => total(r).padEnd(width)).join('')}`);
  const scores = reports.map(r => intelligence(timed(r), common));
  const show = x => (x ? `${x.score} (Q ${x.quality}, S ${x.speed})` : 'n/a');
  ui.info(`${'intelligence'.padEnd(14)}${scores.map(x => show(x).padEnd(width)).join('')}`);
  ui.info(`Intelligence score on ${common.join(', ') || 'no common suite'}: quality x (0.75 + 0.25 x speed), 0-100.`);
  return { names, suites, common, scores };
}

async function run(opts) {
  if (opts.compare) return compare(opts._);
  const tasks = selectTasks(opts);
  if (opts.list) { for (const t of tasks) ui.info(`${t.id.padEnd(28)} ${t.title}`); return null; }
  const target = await resolveTarget(opts);
  const defaults = requestDefaults(opts);
  const repeat = Math.max(1, Number(opts.repeat) || 1);
  ui.step(`Evaluating ${target.label}${target.modelName ? ` (${target.modelName})` : ''}: ${tasks.length} tasks${repeat > 1 ? ` x ${repeat}` : ''}`);
  const started = Date.now();
  const results = [];
  for (const task of tasks) {
    const runs = [];
    for (let i = 0; i < repeat; i++) runs.push(await runTask(task, target, defaults, opts));
    const done = runs.filter(r => !r.skipped);
    const result = done.length
      ? { id: task.id, suite: task.suite, title: task.title, score: done.reduce((s, r) => s + r.score, 0) / done.length, detail: done[done.length - 1].detail, ms: Math.round(done.reduce((s, r) => s + r.ms, 0) / done.length), answer: done.findLast(r => r.answer !== undefined)?.answer }
      : { id: task.id, suite: task.suite, title: task.title, skipped: runs[0].skipped };
    results.push(result);
    if (result.skipped) ui.info(`skip  ${task.id.padEnd(28)} ${result.skipped}`);
    else ui.info(`${pct(result.score)} ${task.id.padEnd(28)} ${(result.ms / 1000).toFixed(1).padStart(6)} s  ${String(result.detail || '').replace(/\s+/g, ' ').slice(0, 70)}`);
  }
  const summary = summarize(results);
  const report = {
    schema: 1, kind: 'saias-eval', date: new Date().toISOString(),
    target: { model: target.model, modelName: target.modelName, endpoint: target.endpoint, contextLength: target.contextLength, catalogVersion: target.catalogVersion },
    settings: { ...defaults, repeat },
    durationMs: Date.now() - started,
    ...summary,
    intelligence: intelligence(summary.suites),
    results,
  };
  ui.step('Summary (score, tasks, time)');
  for (const [n, s] of Object.entries(summary.suites)) ui.info(summaryLine(n, s));
  ui.info(summaryLine('overall', { score: summary.overall, tasks: results.filter(r => !r.skipped).length, seconds: summary.seconds }));
  ui.info(`Wall time with model loading: ${duration(report.durationMs / 1000)}`);
  if (report.intelligence) ui.info(`Intelligence score: ${report.intelligence.score}/100 (quality ${report.intelligence.quality}, speed ${report.intelligence.speed})`);
  const out = opts.out ? path.resolve(opts.out) : path.join(paths.home, 'evals', `${report.date.replace(/[:.]/g, '-')}-${target.label.replace(/[^\w.-]+/g, '_')}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
  ui.ok(`Report: ${out}`);
  return report;
}

module.exports = { run, SUITES, DEFAULT_SUITES, selectTasks, runTask, summarize, timeoutFor, compare, duration, intelligence, INTELLIGENCE };
