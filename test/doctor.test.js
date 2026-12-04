'use strict';

// The health check and its repairs, on a fake installation. Downloads, processes and the GPU are
// replaced: nothing is downloaded and no model is run.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'saias-doctor-'));
process.env.SAIAS_HOME = home;
delete process.env.SAIAS_DOCTOR;
const paths = require('../src/paths');
const catalogs = require('../src/catalog');
const store = require('../src/store');
const ui = require('../src/ui');
const doctor = require('../src/doctor');

const PLATFORM = `${process.platform}-${process.arch}`;
ui.setReporter({ event() {}, progress: () => ({ update() {}, done() {} }) });
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

// The bundled catalog with tiny model files, so the fake installation can hold them.
function testCatalog() {
  const catalog = structuredClone(catalogs.bundled());
  for (const model of Object.values(catalog.models)) for (const f of Object.values(model.files)) f.size = 4;
  return catalog;
}

// The first variant of a profile for this platform, optionally one whose runtime can serve the chat.
function variantFor(catalog, profile, chat) {
  const capable = new Set(catalogs.chatRuntimes(catalog, PLATFORM));
  return catalog.profiles[profile].variants.find(v => catalog.runtimes[v.runtime].platform === PLATFORM
    && (chat === undefined || capable.has(v.runtime) === chat));
}

// Writes an installation of the given profiles with every runtime and file in place.
function install(catalog, variants) {
  fs.rmSync(home, { recursive: true, force: true });
  fs.mkdirSync(home, { recursive: true });
  catalogs.save(catalog);
  const state = store.load();
  for (const [profile, variant] of Object.entries(variants)) {
    const runtime = catalog.runtimes[variant.runtime];
    const dir = path.join(paths.runtimes, variant.runtime);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(store.binaryPath(dir, runtime), 'binary');
    store.recordRuntime(state, variant.runtime, dir);
    for (const spec of Object.values(catalog.models[variant.model].files)) {
      const file = store.downloadPath(spec);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, 'gguf');
      store.recordFile(state, spec, file, { verified: true });
    }
    state.profiles[profile] = { variant: variant.id };
  }
  store.save(state);
  return state;
}

// A fake system: records what the doctor asks for.
function fakeSystem(overrides = {}) {
  const calls = { runtimes: [], files: [], chat: 0, killed: [] };
  const deps = {
    probeRuntime: async () => 'ok',
    nvidiaGpus: async () => ['Test GPU'],
    listServers: async () => [],
    kill: async pid => { calls.killed.push(pid); },
    portFree: async () => true,
    portOwner: async () => null,
    hubRunning: async () => null,
    freeBytes: () => 1e12,
    hashFile: async () => 'mismatch',
    ensureRuntime: async (state, id) => { calls.runtimes.push(id); },
    ensureFile: async (state, spec) => { calls.files.push(spec.name); },
    ensureChatRuntime: async () => { calls.chat++; },
    ...overrides,
  };
  return { deps, calls };
}

const catalog = testCatalog();
const flash = variantFor(catalog, 'flash', true);
const smartWithoutChat = variantFor(catalog, 'smart', false);

test('a complete installation is healthy and nothing is repaired', { skip: !flash }, async () => {
  install(catalog, { flash });
  const { deps, calls } = fakeSystem();
  const report = await doctor.run({ deps });
  assert.equal(report.healthy, true);
  assert.deepEqual(calls, { runtimes: [], files: [], chat: 0, killed: [] });
  assert.ok(report.findings.some(f => f.id === `runtime:${flash.runtime}` && f.status === 'ok'));
  assert.deepEqual(doctor.lastReport().findings, report.findings);
});

test('a missing model file and a broken runtime are downloaded again', { skip: !flash }, async () => {
  const state = install(catalog, { flash });
  const spec = catalog.models[flash.model].files.model;
  fs.rmSync(state.files[spec.sha256].path);
  const runtimeDir = state.runtimes[flash.runtime].dir;
  const { deps, calls } = fakeSystem({ probeRuntime: async () => 'broken' });
  const report = await doctor.run({ deps });
  assert.deepEqual(calls.runtimes, [flash.runtime]);
  assert.deepEqual(calls.files, [spec.name]);
  assert.equal(fs.existsSync(runtimeDir), false, 'the broken copy is deleted');
  assert.equal(store.load().runtimes[flash.runtime], undefined);
  assert.ok(report.findings.filter(f => f.status === 'problem').every(f => f.repaired));
  assert.equal(report.healthy, true);
});

test('an adopted runtime outside the SAIAS folder is forgotten, never deleted', { skip: !flash }, async () => {
  const state = install(catalog, { flash });
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'saias-adopted-'));
  try {
    const runtime = catalog.runtimes[flash.runtime];
    fs.writeFileSync(store.binaryPath(outside, runtime), 'binary');
    fs.rmSync(path.join(paths.runtimes, flash.runtime), { recursive: true });
    store.recordRuntime(state, flash.runtime, outside, { adopted: true });
    store.save(state);
    const { deps, calls } = fakeSystem({ probeRuntime: async () => 'broken' });
    await doctor.run({ deps });
    assert.deepEqual(calls.runtimes, [flash.runtime]);
    assert.ok(fs.existsSync(store.binaryPath(outside, runtime)));
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('--check reports without repairing, and --deep finds damaged files', { skip: !flash }, async () => {
  const state = install(catalog, { flash });
  const spec = catalog.models[flash.model].files.model;
  const { deps, calls } = fakeSystem();
  const report = await doctor.run({ repair: false, deep: true, deps });
  assert.equal(report.healthy, false);
  const damaged = report.findings.find(f => f.id === `file:${spec.sha256.slice(0, 12)}`);
  assert.equal(damaged.status, 'problem');
  assert.equal(damaged.repairable, true);
  assert.deepEqual(calls.files, []);
  assert.ok(fs.existsSync(state.files[spec.sha256].path), 'nothing is deleted when only checking');
});

test('Llama Chat gets a runtime when no installed one can serve it', { skip: !smartWithoutChat }, async () => {
  install(catalog, { smart: smartWithoutChat });
  const { deps, calls } = fakeSystem();
  const report = await doctor.run({ deps });
  assert.equal(calls.chat, 1);
  assert.ok(report.findings.find(f => f.id === 'chat-runtime').repaired);
});

test('only orphaned servers from SAIAS runtimes are stopped', { skip: !flash }, async () => {
  install(catalog, { flash });
  const exe = path.join(paths.runtimes, flash.runtime, 'llama-server');
  const { deps, calls } = fakeSystem({
    listServers: async () => [
      { pid: 111, exe, parentAlive: false },
      { pid: 222, exe: path.join(os.tmpdir(), 'other', 'llama-server'), parentAlive: false },
      { pid: 333, exe, parentAlive: true },
    ],
  });
  await doctor.run({ deps });
  assert.deepEqual(calls.killed, [111]);
  // While the hub runs, its servers are left alone.
  const running = fakeSystem({ hubRunning: async () => ({ profiles: [] }), listServers: deps.listServers });
  await doctor.run({ deps: running.deps });
  assert.deepEqual(running.calls.killed, []);
});

test('a busy port and a silent NVIDIA driver come with advice', async () => {
  const pro = variantFor(catalog, 'pro');
  if (!pro || catalog.runtimes[pro.runtime].backend !== 'cuda') return;
  install(catalog, { pro });
  const { deps } = fakeSystem({ portFree: async () => false, portOwner: async () => 'other.exe', nvidiaGpus: async () => [] });
  const report = await doctor.run({ deps });
  assert.match(report.findings.find(f => f.id === 'hub-port').text, /other\.exe/);
  assert.match(report.findings.find(f => f.id === 'gpu').advice, /nvidia\.com/);
  assert.equal(report.healthy, false);
});

test('the automatic check can be turned off and on', () => {
  assert.equal(doctor.enabled(), true);
  doctor.setEnabled(false);
  assert.equal(doctor.enabled(), false);
  doctor.setEnabled(true);
  assert.equal(doctor.enabled(), true);
  process.env.SAIAS_DOCTOR = '0';
  try { assert.equal(doctor.enabled(), false); } finally { delete process.env.SAIAS_DOCTOR; }
});
