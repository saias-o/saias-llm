'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs, parseEnv } = require('node:util');
const { ROOT } = require('../paths');
const { HUB_URL, pickModel, requireInstalled } = require('../installed');
const { ensureRunning } = require('../hub-client');
const { environment } = require('./claude');
const { openBrowser } = require('../browser');
const ui = require('../ui');

// Claude in the cloud, on the user's own Claude Code login, as Omni runs outside SAIAS. Omni lists
// it in Settings next to the SAIAS profiles; OMNI_CLAUDE_MODEL picks another Claude model.
const CLAUDE = { id: process.env.OMNI_CLAUDE_MODEL || 'opus', name: 'Claude', vision: true, cloud: true };

// The Claude Code variables pointed at the hub, with the values they had before (null when unset),
// so that Omni can give them back to a session on the Claude entry.
function replaced(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return Object.fromEntries([...keys]
    .filter(key => /^(ANTHROPIC_|CLAUDE_CODE_|MAX_THINKING_TOKENS$)/.test(key) && before[key] !== after[key])
    .map(key => [key, before[key] ?? null]));
}

// Whether SAIAS runs a model below its full context for Omni, because this PC cannot hold more.
// Omni then sends that model the short form of its interface tools (under 1,000 tokens instead of
// about 2,200), so the first answer does not wait on advice the model has no room for.
function reducedForOmni(model) {
  const context = model?.contexts?.omni;
  return Boolean(context && model.fullContext && context < model.fullContext);
}

async function findOmniUrl(cwd) {
  let configured = process.env.PORT;
  if (configured === undefined) {
    try { configured = parseEnv(fs.readFileSync(path.join(cwd, '.env.local'), 'utf8')).PORT; }
    catch { /* the project can run without a local environment file */ }
  }
  const port = Number(configured);
  const first = Number.isInteger(port) && port > 0 && port <= 65535 ? port : 5173;
  const probe = async candidate => {
    const url = `http://localhost:${candidate}/`;
    try {
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(750) });
      if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
        const html = await response.text();
        if (html.includes('<title>Omni</title>') && html.includes('src="/src/main.tsx"')) return url;
      } else {
        await response.body?.cancel();
      }
    } catch { /* the port can belong to something else or have no listener */ }
    return null;
  };
  const preferred = await probe(first);
  if (preferred) return preferred;
  // Vite moves to the next free port when its preferred one is taken.
  const nearby = Array.from({ length: Math.min(26, 65535 - first) }, (_, index) => first + index + 1);
  const matches = await Promise.all(nearby.map(probe));
  return matches.find(Boolean) || null;
}

async function launch(args) {
  const { values } = parseArgs({
    args,
    options: {
      profile: { type: 'string' },
      open: { type: 'boolean' },
      'reuse-only': { type: 'boolean' },
    },
  });
  const cwd = path.join(ROOT, 'plugins', 'omni');
  if (values['reuse-only'] || (values.open && !values.profile)) {
    const url = await findOmniUrl(cwd);
    if (url) { openBrowser(url); return; }
    if (values['reuse-only']) return;
  }
  const entry = path.join(cwd, 'scripts', 'start.mjs');
  if (!fs.existsSync(entry)) {
    throw new Error('Omni is not initialized. From a SAIAS Git checkout, run "git submodule update --init plugins/omni".');
  }
  if (!fs.existsSync(path.join(cwd, 'node_modules', 'vite', 'bin', 'vite.js'))) {
    throw new Error('Install Omni dependencies first with "npm ci --prefix plugins/omni".');
  }

  const installed = new Map(requireInstalled().map(m => [m.id, m]));
  await ensureRunning();
  const response = await fetch(`${HUB_URL}/v1/models`, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Could not list SAIAS models (HTTP ${response.status}).`);
  const { data } = await response.json();
  const models = data.filter(({ id, saias }) => id.startsWith('saias-') && saias).map(({ id, saias }) => ({
    id, profile: saias.profile, name: saias.model, vision: saias.vision, compact: reducedForOmni(installed.get(id)),
  }));
  const compact = models.filter(m => m.compact).map(m => m.id);
  if (compact.length) ui.info(`Reduced context on this PC: Omni sends ${compact.join(', ')} the short form of its interface tools.`);
  const model = values.profile ? pickModel(models, values.profile) : { id: 'saias-omni' };
  ui.info(`Omni defaults to ${model.id} through ${HUB_URL}`);
  ui.info(`Claude (${CLAUDE.id}, your Claude Code login) stays available in Omni's Settings.`);
  const claudeCode = {
    ...environment(model),
    // The hub runs the model with the placement measured for Omni (at least 20,000 tokens).
    ANTHROPIC_BASE_URL: `${HUB_URL}/client/omni`,
    MAX_THINKING_TOKENS: process.env.MAX_THINKING_TOKENS ?? '0',
  };
  const child = spawn(process.execPath, values.open ? [entry, '--open'] : [entry], {
    cwd,
    env: {
      ...claudeCode,
      OMNI_MODEL: model.id,
      OMNI_SAIAS_MODELS: JSON.stringify([...models, CLAUDE]),
      OMNI_CLAUDE_ENV: JSON.stringify(replaced(process.env, claudeCode)),
      OMNI_BRAIN: 'claude',
      OMNI_EFFORT: process.env.OMNI_EFFORT ?? 'low',
      VITE_BACKEND: 'bridge',
    },
    stdio: 'inherit',
  });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => {
      process.exitCode = code ?? 1;
      resolve();
    });
  });
}

module.exports = { launch, replaced, reducedForOmni, findOmniUrl, CLAUDE };
