'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs, parseEnv } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');
const paths = require('../paths');
const { HUB_URL, pickModel, requireInstalled } = require('../installed');
const { ensureRunning } = require('../hub-client');
const { environment } = require('./claude');
const { openBrowser } = require('../browser');
const ui = require('../ui');

// Claude in the cloud, on the user's own Claude Code login, as Omni runs outside SAIAS. Omni lists
// it in Settings next to the SAIAS profiles; OMNI_CLAUDE_MODEL picks another Claude model.
const CLAUDE = { id: process.env.OMNI_CLAUDE_MODEL || 'opus', name: 'Claude', vision: true, cloud: true };
const MIN_FULL_ACCESS_PARAMETERS = 3_900_000_000;

function fullDeviceMode(model) {
  return Number.isSafeInteger(model?.parameters) && model.parameters >= MIN_FULL_ACCESS_PARAMETERS;
}

// The Claude Code variables pointed at the hub, with the values they had before (null when unset),
// so that Omni can give them back to a session on the Claude entry.
function replaced(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return Object.fromEntries([...keys]
    .filter(key => /^(ANTHROPIC_|CLAUDE_CODE_|MAX_THINKING_TOKENS$)/.test(key) && before[key] !== after[key])
    .map(key => [key, before[key] ?? null]));
}

// Whether SAIAS runs a model below its full context for Omni, because this device cannot hold more.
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
        // Vite appends a timestamp query after a hot reload.
        if (html.includes('<title>Omni</title>') && /\bsrc=["']\/src\/main\.tsx(?:\?[^"']*)?["']/.test(html)) return url;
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

function omniEntry(cwd) {
  const entry = path.join(cwd, 'scripts', 'start.mjs');
  if (!fs.existsSync(entry)) {
    throw new Error('Omni is not initialized. From a SAIAS Git checkout, run "git submodule update --init plugins/omni".');
  }
  if (!fs.existsSync(path.join(cwd, 'node_modules', 'vite', 'bin', 'vite.js'))) {
    throw new Error('Install Omni dependencies first with "npm ci --prefix plugins/omni".');
  }
  return entry;
}

async function desktopUrl(cwd) {
  fs.mkdirSync(paths.logs, { recursive: true });
  const logFile = path.join(paths.logs, 'omni-launch.log');
  const log = message => fs.appendFileSync(logFile, `${new Date().toISOString()} ${message}\n`);
  log('Omni requested from SAIAS.exe');
  try {
    const existing = await findOmniUrl(cwd);
    if (existing) {
      log(`Reusing Omni at ${existing}`);
      return { url: existing, logFile };
    }

    omniEntry(cwd);
    const fd = fs.openSync(logFile, 'a');
    let child;
    try {
      child = spawn(process.execPath, [path.join(paths.ROOT, 'src', 'cli.js'), 'omni'], {
        detached: true, windowsHide: true, stdio: ['ignore', fd, fd],
      });
    } finally { fs.closeSync(fd); }
    let spawnError;
    child.once('error', error => { spawnError = error; });
    child.unref();
    log(`Started Omni (PID ${child.pid ?? 'unavailable'})`);
    const deadline = Date.now() + 75_000;
    let ready;
    while (Date.now() < deadline) {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null || child.signalCode) throw new Error('Omni stopped before its page was ready.');
      const url = await findOmniUrl(cwd);
      // The launcher stops Vite if its bridge fails during startup.
      if (url && url === ready && child.exitCode === null && !child.signalCode) {
        log(`Omni ready at ${url}`);
        return { url, logFile };
      }
      ready = url;
      await delay(500);
    }
    throw new Error('Omni did not start within 75 seconds.');
  } catch (error) {
    log(error.message);
    return { error: error.message, logFile };
  }
}

async function launch(args) {
  const { values } = parseArgs({
    args,
    options: {
      profile: { type: 'string' },
      open: { type: 'boolean' },
      'reuse-only': { type: 'boolean' },
      desktop: { type: 'boolean' },
    },
  });
  const cwd = path.join(paths.ROOT, 'plugins', 'omni');
  if (values.desktop) { console.log(JSON.stringify(await desktopUrl(cwd))); return; }
  if (values['reuse-only'] || (values.open && !values.profile)) {
    const url = await findOmniUrl(cwd);
    if (url) { openBrowser(url); return; }
    if (values['reuse-only']) return;
  }
  const entry = omniEntry(cwd);

  const installed = new Map(requireInstalled().map(m => [m.id, m]));
  await ensureRunning();
  const response = await fetch(`${HUB_URL}/v1/models`, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Could not list SAIAS models (HTTP ${response.status}).`);
  const { data } = await response.json();
  const models = data.filter(({ id, saias }) => id.startsWith('saias-') && saias).map(({ id, saias }) => {
    const local = installed.get(id);
    const matches = local?.name === saias.model && local.variant === saias.variant && local.modelVersion === saias.modelVersion;
    return { id, profile: saias.profile, name: saias.model, vision: saias.vision,
      compact: reducedForOmni(local), parameters: matches ? local.parameters : undefined };
  });
  const compact = models.filter(m => m.compact).map(m => m.id);
  if (compact.length) ui.info(`Reduced context on this device: Omni sends ${compact.join(', ')} the short form of its interface tools.`);
  const model = values.profile ? pickModel(models, values.profile) : models.find(m => m.id === 'saias-omni') || pickModel(models);
  if (!model) throw new Error('No installed SAIAS model is available for Omni.');
  const fullAccess = fullDeviceMode(model);
  ui.info(`Omni defaults to ${model.id} through ${HUB_URL}`);
  ui.info(`Omni device mode: ${fullAccess ? 'full access' : 'read-only'} (${model.parameters ?? 'unknown'} parameters).`);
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
      OMNI_SAIAS_CHAT_URL: `${HUB_URL}/client/omni/v1/chat/completions`,
      OMNI_CLAUDE_ENV: JSON.stringify(replaced(process.env, claudeCode)),
      OMNI_BRAIN: 'claude',
      OMNI_ALLOW_WRITES: fullAccess ? '1' : '0',
      OMNI_SHARE_USER_FOLDERS: fullAccess ? '1' : '0',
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

module.exports = { launch, replaced, reducedForOmni, findOmniUrl, fullDeviceMode, CLAUDE };
