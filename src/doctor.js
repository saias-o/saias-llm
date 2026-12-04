'use strict';

// The SAIAS doctor checks the installation and repairs what it can by itself. It runs each time
// SAIAS starts, before the hub, unless it is turned off ("saias doctor --off" or SAIAS_DOCTOR=0),
// and on demand with "saias doctor". It never loads a model.
//
//   installation      SAIAS is installed and each profile's version is in the catalog
//   runtimes          each llama.cpp build is on disk and starts (--version)      -> downloaded again
//   chat runtime      an installed build can serve Llama Chat                    -> downloaded
//   model files       each model file is on disk with its size (--deep: sha256)  -> downloaded again
//   leftover servers  model servers left running by a SAIAS that stopped        -> stopped
//   hub port          the hub port is free                                       -> advice
//   GPU driver        the NVIDIA driver answers when a profile uses CUDA         -> advice
//   disk space        some room is left on the drive of the SAIAS folder         -> advice
//
// A finding is { id, status: 'ok' | 'warning' | 'problem', text, advice?, repair? }. The last
// report is kept in <SAIAS folder>/doctor.json for "saias status", the hub and the app.

const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { execFile } = require('node:child_process');
const paths = require('./paths');
const catalogs = require('./catalog');
const store = require('./store');
const settings = require('./settings');
const hardware = require('./hardware');
const ui = require('./ui');

const PLATFORM = `${process.platform}-${process.arch}`;
const HUB_PORT = Number(process.env.SAIAS_HUB_PORT || 8090);
const LOW_DISK_BYTES = 2e9;
const reportFile = () => path.join(paths.home, 'doctor.json');

// ---------------------------------------------------------------- settings

function enabled() {
  if (process.env.SAIAS_DOCTOR === '0') return false;
  return settings.load().doctor?.auto !== false;
}

function setEnabled(on) {
  settings.update(s => { s.doctor = { ...(s.doctor || {}), auto: Boolean(on) }; });
}

function lastReport() {
  try { return JSON.parse(fs.readFileSync(reportFile(), 'utf8')); } catch { return null; }
}

// ---------------------------------------------------------------- the system (replaced in tests)

function exec(cmd, args, timeout = 15000) {
  return new Promise(resolve => {
    execFile(cmd, args, { windowsHide: true, timeout, encoding: 'utf8' }, (error, stdout, stderr) => {
      resolve({ error, text: `${stdout || ''}${stderr || ''}` });
    });
  });
}

function sameOrInside(dir, file) {
  if (!dir || !file) return false;
  const rel = path.relative(path.resolve(dir), path.resolve(file));
  return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function isAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 1) return false; // PID 1 adopts the orphans on Linux and macOS
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

const SYSTEM = {
  // 'ok', 'broken' (does not start, or exits with an error) or 'unknown' (too slow to answer).
  async probeRuntime(exe) {
    const { error, text } = await exec(exe, ['--version'], 30000);
    if (/build \d+, commit/.test(text)) return 'ok';
    if (error && (error.killed || error.signal)) return 'unknown';
    return error ? 'broken' : 'unknown';
  },

  async nvidiaGpus() {
    const { error, text } = await exec('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader']);
    return error ? [] : text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  },

  // Running llama-server processes: [{ pid, exe, parentAlive }].
  async listServers() {
    const servers = [];
    if (process.platform === 'win32') {
      const quick = await exec('tasklist', ['/FI', 'IMAGENAME eq llama-server.exe', '/FO', 'CSV', '/NH']);
      if (!/llama-server/i.test(quick.text)) return [];
      const { text } = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        'Get-CimInstance Win32_Process -Filter "Name=\'llama-server.exe\'" | ForEach-Object { "$($_.ProcessId)`t$($_.ParentProcessId)`t$($_.ExecutablePath)" }']);
      for (const line of text.split(/\r?\n/)) {
        const [pid, ppid, exe] = line.split('\t');
        if (Number(pid) && exe) servers.push({ pid: Number(pid), exe: exe.trim(), parentAlive: isAlive(Number(ppid)) });
      }
    } else if (process.platform === 'linux') {
      for (const name of fs.readdirSync('/proc').filter(n => /^\d+$/.test(n))) {
        try {
          const exe = fs.readlinkSync(`/proc/${name}/exe`);
          if (path.basename(exe) !== 'llama-server') continue;
          const ppid = Number(fs.readFileSync(`/proc/${name}/stat`, 'utf8').split(')').pop().trim().split(/\s+/)[1]);
          servers.push({ pid: Number(name), exe, parentAlive: isAlive(ppid) });
        } catch { /* gone, or another user's process */ }
      }
    } else {
      const { text } = await exec('ps', ['-axo', 'pid=,ppid=,comm=']);
      for (const line of text.split(/\r?\n/)) {
        const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
        if (m && path.basename(m[3]) === 'llama-server') servers.push({ pid: Number(m[1]), exe: m[3], parentAlive: isAlive(Number(m[2])) });
      }
    }
    return servers;
  },

  kill(pid) {
    if (process.platform === 'win32') return exec('taskkill', ['/PID', String(pid), '/T', '/F']);
    try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
    return Promise.resolve();
  },

  portFree(port) {
    return new Promise(resolve => {
      const server = net.createServer();
      server.unref();
      server.once('error', e => resolve(e.code !== 'EADDRINUSE' && e.code !== 'EACCES'));
      server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
    });
  },

  // The name of the program listening on a port, or null.
  async portOwner(port) {
    if (process.platform === 'win32') {
      const { text } = await exec('netstat', ['-ano', '-p', 'TCP']);
      const line = text.split(/\r?\n/).find(l => new RegExp(`:${port}\\s.*LISTENING`).test(l));
      const pid = line?.trim().split(/\s+/).pop();
      if (!pid) return null;
      const task = await exec('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH']);
      return task.text.match(/^"([^"]+)"/)?.[1] || null;
    }
    const { text } = await exec('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fc']);
    return text.match(/^c(.+)$/m)?.[1] || null;
  },

  hubRunning: () => require('./installed').hubRunning(),
  freeBytes: dir => hardware.freeBytes(dir),
  hashFile: file => require('./download').hashFile(file),
  ensureRuntime: (...args) => require('./install').ensureRuntime(...args),
  ensureFile: (...args) => require('./install').ensureFile(...args),
  ensureChatRuntime: (...args) => require('./install').ensureChatRuntime(...args),
};

// ---------------------------------------------------------------- repairs

function needSpace(d, bytes) {
  fs.mkdirSync(paths.home, { recursive: true });
  const free = d.freeBytes(paths.home);
  if (free !== null && free < bytes * 1.05 + 5e8) {
    throw new Error(`not enough disk space (${ui.size(free)} free, ${ui.size(bytes)} needed). Free some space on this drive.`);
  }
}

// Forgets a runtime (deleting only SAIAS's own copy) and downloads it again.
async function reinstallRuntime(d, state, catalog, id) {
  const runtime = catalog.runtimes[id];
  const known = state.runtimes[id];
  if (known && !known.adopted && sameOrInside(paths.home, known.dir)) fs.rmSync(known.dir, { recursive: true, force: true });
  fs.rmSync(path.join(paths.runtimes, id), { recursive: true, force: true });
  delete state.runtimes[id];
  store.save(state);
  needSpace(d, runtime.archives.reduce((sum, a) => sum + a.size, 0));
  await d.ensureRuntime(state, id, runtime);
}

// Forgets a model file (deleting only SAIAS's own copy of a damaged one) and downloads it again.
async function reinstallFile(d, state, spec, damaged) {
  const known = state.files[spec.sha256];
  if (damaged && !known?.adopted && sameOrInside(paths.home, damaged)) fs.rmSync(damaged, { force: true });
  delete state.files[spec.sha256];
  store.save(state);
  needSpace(d, spec.size);
  await d.ensureFile(state, spec);
}

// ---------------------------------------------------------------- checks

async function checkRuntime(d, state, catalog, id, users) {
  const runtime = catalog.runtimes[id];
  const who = users.join(', ');
  const base = { id: `runtime:${id}`, repair: s => reinstallRuntime(d, s, catalog, id) };
  const dir = store.runtimeDir(state, id, runtime);
  if (!dir) return { ...base, status: 'problem', text: `${runtime.name} is missing, so ${who} cannot start.` };
  const result = await d.probeRuntime(store.binaryPath(dir, runtime));
  if (result === 'broken') {
    return { ...base, status: 'problem', text: `${runtime.name} no longer starts (used by ${who}). One of its files may have been removed or damaged, for example by an antivirus.` };
  }
  if (result === 'unknown') return { id: base.id, status: 'warning', text: `${runtime.name} did not answer in time; it was left as is.` };
  return { id: base.id, status: 'ok', text: `${runtime.name} starts.` };
}

async function checkFile(d, state, spec, label, deep) {
  const id = `file:${spec.sha256.slice(0, 12)}`;
  const file = store.filePath(state, spec);
  if (!file) {
    return { id, status: 'problem', text: `${label}: the model file ${spec.name} is missing.`, repair: s => reinstallFile(d, s, spec, null) };
  }
  if (deep) {
    ui.info(`Verifying ${spec.name} (${ui.size(spec.size)})...`);
    if (await d.hashFile(file) !== spec.sha256) {
      return { id, status: 'problem', text: `${label}: the model file ${file} is damaged.`, repair: s => reinstallFile(d, s, spec, file) };
    }
    return { id, status: 'ok', text: `${label}: ${spec.name} is complete and verified.` };
  }
  return { id, status: 'ok', text: `${label}: ${spec.name} is present.` };
}

async function diagnose(d, { deep, hubRunning }) {
  const findings = [];
  const catalog = catalogs.installed();
  const state = store.load();
  const installed = catalog && Object.keys(state.profiles).length;
  if (!installed) {
    if (require('./image').status().ready) findings.push({ id: 'installation', status: 'ok', text: 'Only the image generator is installed.' });
    else findings.push({ id: 'installation', status: 'problem', text: 'SAIAS is not installed.', advice: 'Run the SAIAS installer, or "saias setup".' });
  }

  const runtimes = new Map(); // runtime id -> profile names
  const files = new Map(); // sha256 -> { spec, label }
  const cuda = [];
  for (const [id, entry] of Object.entries(installed ? state.profiles : {})) {
    const variant = catalogs.installedVariant(catalog, id, entry);
    if (!variant) {
      findings.push({ id: `profile:${id}`, status: 'problem', text: `saias-${id}: its version is missing from the installed catalog.`, advice: 'Run "saias update" to reinstall it.' });
      continue;
    }
    if (!runtimes.has(variant.runtime)) runtimes.set(variant.runtime, []);
    runtimes.get(variant.runtime).push(`saias-${id}`);
    if (catalog.runtimes[variant.runtime].backend === 'cuda') cuda.push(`saias-${id}`);
    const model = catalog.models[variant.model];
    for (const [role, spec] of Object.entries(model.files)) {
      if (!files.has(spec.sha256)) files.set(spec.sha256, { spec, label: role === 'model' ? model.name : `${model.name} (${role})` });
    }
  }

  const leftovers = hubRunning ? [] : (await d.listServers()).filter(p => !p.parentAlive && sameOrInside(paths.runtimes, p.exe));
  if (leftovers.length) {
    findings.push({
      id: 'leftover-servers', status: 'problem',
      text: `${leftovers.length} model server${leftovers.length > 1 ? 's' : ''} from an earlier SAIAS session ${leftovers.length > 1 ? 'are' : 'is'} still running and holding memory.`,
      repair: async () => { for (const p of leftovers) await d.kill(p.pid); },
    });
  }

  findings.push(...await Promise.all([...runtimes].map(([id, users]) => checkRuntime(d, state, catalog, id, users))));

  if (installed) {
    const chat = catalogs.chatRuntimes(catalog, PLATFORM);
    // A missing profile runtime that can serve the chat is already downloaded again above.
    if (chat.length && !chat.some(id => runtimes.has(id) || store.runtimeDir(state, id, catalog.runtimes[id]))) {
      const size = catalog.runtimes[chat[0]].archives.reduce((sum, a) => sum + a.size, 0);
      findings.push({
        id: 'chat-runtime', status: 'problem', text: 'Llama Chat cannot start: no installed llama.cpp build has its web interface.',
        repair: async s => { needSpace(d, size); await d.ensureChatRuntime(s, catalog, PLATFORM); },
      });
    }
  }

  for (const { spec, label } of files.values()) findings.push(await checkFile(d, state, spec, label, deep));

  if (cuda.length) {
    const gpus = await d.nvidiaGpus();
    if (gpus.length) findings.push({ id: 'gpu', status: 'ok', text: `The NVIDIA driver answers (${gpus.join(', ')}).` });
    else {
      findings.push({
        id: 'gpu', status: 'problem', text: `The NVIDIA graphics driver does not answer, so ${cuda.join(', ')} cannot use the graphics card.`,
        advice: 'Install the latest NVIDIA driver from https://www.nvidia.com/drivers, then restart the computer.',
      });
    }
  }

  if (!hubRunning && !(await d.portFree(HUB_PORT))) {
    const owner = await d.portOwner(HUB_PORT);
    findings.push({
      id: 'hub-port', status: 'problem', text: `Port ${HUB_PORT} is used by ${owner ? `another program (${owner})` : 'another program'}, so SAIAS cannot open it.`,
      advice: 'Close that program, or set SAIAS_HUB_PORT to another port.',
    });
  }

  const free = d.freeBytes(paths.home);
  if (free !== null && free < LOW_DISK_BYTES) {
    findings.push({ id: 'disk', status: 'warning', text: `Only ${ui.size(free)} is free on the drive of the SAIAS folder (${paths.home}).`, advice: 'Free some space: SAIAS needs room for updates and its logs.' });
  }
  return findings;
}

// ---------------------------------------------------------------- run

function print(report, { auto, repair }) {
  const shown = auto ? report.findings.filter(f => f.status !== 'ok') : report.findings;
  if (auto && !shown.length) { ui.ok('Health check: everything is in order.'); return; }
  ui.step('Health check');
  for (const f of shown) {
    const advice = f.advice ? ` ${f.advice}` : '';
    if (f.repaired) ui.ok(`Repaired: ${f.text}`);
    else if (f.status === 'ok') ui.ok(f.text);
    else if (f.status === 'warning') ui.todo(f.text + advice);
    else if (f.repairError) ui.bad(`${f.text} Could not repair it: ${f.repairError}${advice}`);
    else if (f.repairable && !repair) ui.bad(`${f.text} Run "saias doctor" to repair it.`);
    else ui.bad(f.text + advice);
  }
  if (!auto) ui.info(report.healthy ? 'Everything is in order.' : 'Some problems remain: see above.');
}

// auto: the check before the hub starts (prints only what is wrong). repair: false only reports.
// deep: also verify each model file's sha256 (slow). deps replaces parts of the system in tests.
async function run({ auto = false, repair = true, deep = false, json = false, deps = {} } = {}) {
  const d = { ...SYSTEM, ...deps };
  const hubRunning = auto ? false : Boolean(await d.hubRunning());
  const started = Date.now();
  const findings = await diagnose(d, { deep, hubRunning });

  const fixable = findings.filter(f => f.repair);
  if (repair && fixable.length) {
    try {
      await store.withLock(async () => {
        const state = store.load();
        for (const f of fixable) {
          try { await f.repair(state); f.repaired = true; } catch (e) { f.repairError = e.message.replace(/\.$/, ''); }
        }
      });
    } catch (e) {
      for (const f of fixable) if (!f.repaired && !f.repairError) f.repairError = e.message.replace(/\.$/, '');
    }
  }

  const report = {
    date: new Date().toISOString(), auto, deep, seconds: Math.round((Date.now() - started) / 100) / 10,
    findings: findings.map(({ repair: fix, ...f }) => ({ ...f, repairable: Boolean(fix) })),
  };
  report.healthy = report.findings.every(f => f.status !== 'problem' || f.repaired);
  try { store.writeJson(reportFile(), report); } catch { /* the folder may be read-only */ }
  if (json) console.log(JSON.stringify(report, null, 2));
  else print(report, { auto, repair });
  return report;
}

// "saias doctor [--check] [--deep] [--json] [--off | --on]"
async function command(opts) {
  if (opts.off || opts.on) {
    setEnabled(Boolean(opts.on));
    ui.ok(opts.on ? 'The health check runs again each time SAIAS starts.' : 'The health check no longer runs when SAIAS starts. Run "saias doctor" to check by hand, or "saias doctor --on" to turn it back on.');
    if (opts.on && process.env.SAIAS_DOCTOR === '0') ui.todo('SAIAS_DOCTOR=0 is set in this environment and still turns it off.');
    return;
  }
  const report = await run({ repair: !opts.check, deep: Boolean(opts.deep), json: Boolean(opts.json) });
  if (!opts.json && !enabled()) ui.info('The automatic check at start is off. "saias doctor --on" turns it back on.');
  if (!report.healthy) process.exitCode = 1;
}

module.exports = { run, command, enabled, setEnabled, lastReport, SYSTEM };
