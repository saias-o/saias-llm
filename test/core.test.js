'use strict';

// Catalog, resolver, server arguments, reasoning translation and config editing. No model is run.

const test = require('node:test');
const assert = require('node:assert/strict');

const catalogs = require('../src/catalog');
const { resolveProfile, recommended } = require('../src/resolve');
const llama = require('../src/llama');
const { withoutSaiasTables } = require('../src/integrations/codex');

const catalog = catalogs.bundled();
const hw = (extra = {}) => ({ platform: 'win32-x64', ramGB: 16, cpu: 'test', threads: 8, nvidia: [], ...extra });

test('the bundled catalog is valid', () => {
  assert.equal(catalog.schema, 2);
  assert.ok(Object.keys(catalog.profiles).length >= 3);
});

test('catalog validation rejects a runtime that cannot run the model', () => {
  const broken = structuredClone(catalog);
  broken.profiles.smart.variants[0].runtime = 'unsloth-b12631-cuda12-win-x64'; // no ptq1_0 support
  assert.throws(() => catalogs.validate(broken), /lacks "ptq1_0"/);
});

test('every platform has a runtime for Llama Chat, and a fresh Windows install already has one', () => {
  const platforms = new Set(Object.values(catalog.profiles).flatMap(p => p.variants.map(v => catalog.runtimes[v.runtime].platform)));
  for (const platform of platforms) assert.ok(catalogs.chatRuntimes(catalog, platform).length, platform);
  assert.equal(catalogs.chatRuntimes(catalog, 'win32-x64')[0], 'saias-b12631-saias1-vulkan-win-x64');
  // The profiles a fresh install picks bring a runtime that serves the chat: no extra download.
  const device = hw({ ramGB: 48, nvidia: [{ name: 'RTX', vramGB: 12 }] });
  const runtimes = recommended(catalog, device).map(id => resolveProfile(catalog, id, device).variant.runtime);
  assert.ok(runtimes.some(id => catalogs.chatRuntimes(catalog, 'win32-x64').includes(id)));
});

test('variants follow the hardware', () => {
  assert.equal(resolveProfile(catalog, 'smart', hw({ nvidia: [{ name: 'RTX', vramGB: 12 }] })).variant.id, 'smart-cuda');
  assert.equal(resolveProfile(catalog, 'smart', hw()).variant.id, 'smart-vulkan');
  assert.match(resolveProfile(catalog, 'pro', hw()).error, /NVIDIA/);
  assert.deepEqual(recommended(catalog, hw()), ['omni', 'flash', 'smart']); // compatible, even if slow
  // 8 GB of RAM and a small NVIDIA GPU: flash, and smart on the CPU from memory-mapped weights.
  const laptop = hw({ ramGB: 8, nvidia: [{ name: 'MX450', vramGB: 2 }] });
  assert.equal(resolveProfile(catalog, 'smart', laptop).variant.id, 'smart-cpu-lowmem');
  assert.deepEqual(recommended(catalog, laptop), ['omni', 'flash', 'smart']);
  assert.deepEqual(recommended(catalog, hw({ ramGB: 4 })), ['flash']);
  const lowmem = llama.serverArgs({ alias: 'saias-smart', port: 1, variant: resolveProfile(catalog, 'smart', laptop).variant, files: { model: 'm.gguf' } }).join(' ');
  assert.match(lowmem, /--device none/);
  assert.match(lowmem, /--n-gpu-layers 0/);
  assert.deepEqual(recommended(catalog, hw({ ramGB: 48, nvidia: [{ name: 'RTX', vramGB: 12 }] })), ['omni', 'flash', 'smart', 'pro']);
  const omni = resolveProfile(catalog, 'omni', laptop);
  assert.equal(omni.model.vision, true);
  assert.ok(omni.model.files.mmproj);
  assert.equal(resolveProfile(catalog, 'flash', hw({ platform: 'linux-x64' })).variant.id, 'flash-vulkan-linux');
  assert.equal(resolveProfile(catalog, 'smart', hw({ platform: 'darwin-arm64' })).variant.id, 'smart-metal');
  assert.match(resolveProfile(catalog, 'pro', hw({ platform: 'darwin-arm64' })).error, /48 GB RAM/);
  assert.match(resolveProfile(catalog, 'flash', hw({ platform: 'freebsd-x64' })).error, /not available on freebsd-x64/);
});

test('a stand-in profile is recommended only where its full profile cannot run', () => {
  const { fallbackNotNeeded } = require('../src/resolve');
  const standIns = Object.entries(catalog.profiles).filter(([, p]) => p.fallbackFor);
  assert.ok(standIns.length, 'the catalog has a stand-in profile');
  for (const [id, profile] of standIns) {
    const full = profile.fallbackFor;
    for (const platform of ['win32-x64', 'linux-x64']) {
      // 32 GB of RAM (reported as 31) and a 12 GB NVIDIA GPU: the stand-in, not the full profile.
      const smaller = hw({ platform, ramGB: 31, nvidia: [{ name: 'RTX', vramGB: 12 }] });
      assert.ok(resolveProfile(catalog, full, smaller).error);
      assert.ok(recommended(catalog, smaller).includes(id));
      assert.equal(fallbackNotNeeded(catalog, id, smaller), false);
      // Where the full profile runs, the stand-in stays installable but is not recommended.
      const larger = hw({ platform, ramGB: 64, nvidia: [{ name: 'RTX', vramGB: 12 }] });
      assert.ok(!resolveProfile(catalog, id, larger).error);
      assert.ok(recommended(catalog, larger).includes(full));
      assert.ok(!recommended(catalog, larger).includes(id));
      assert.equal(fallbackNotNeeded(catalog, id, larger), true);
    }
    // The stand-in keeps the full profile's context.
    const variant = resolveProfile(catalog, id, hw({ ramGB: 31, nvidia: [{ name: 'RTX', vramGB: 12 }] })).variant;
    const fullVariant = resolveProfile(catalog, full, hw({ ramGB: 64, nvidia: [{ name: 'RTX', vramGB: 12 }] })).variant;
    assert.equal(variant.server['ctx-size'], fullVariant.server['ctx-size']);
  }
  const broken = JSON.parse(JSON.stringify(catalog));
  broken.profiles[standIns[0][0]].fallbackFor = 'missing';
  assert.throws(() => catalogs.validate(broken), /fallbackFor must name another profile/);
});

test('install --profiles adds to the installed profiles; --only replaces them', () => {
  const { chooseProfiles } = require('../src/install');
  const always = Object.keys(catalog.profiles).filter(id => catalog.profiles[id].always);
  const added = chooseProfiles(['smart'], ['pro-low-ram'], catalog);
  assert.ok(added.includes('pro-low-ram') && added.includes('smart'));
  const only = chooseProfiles(['smart'], ['pro-low-ram'], catalog, true);
  assert.ok(!only.includes('pro-low-ram') && only.includes('smart'));
  for (const id of always) assert.ok(only.includes(id), `${id} is always installed`);
});

test('reasoning levels only send efforts the model template accepts', () => {
  const [id, model] = Object.entries(catalog.models).find(([, m]) => m.reasoningEfforts);
  const broken = JSON.parse(JSON.stringify(catalog));
  const variant = Object.values(broken.profiles).flatMap(p => p.variants).find(v => v.model === id);
  variant.reasoning.levels.high = { reasoning_effort: 'not-an-effort' };
  assert.ok(!model.reasoningEfforts.includes('not-an-effort'));
  assert.throws(() => catalogs.validate(broken), /does not accept/);
});

test('server arguments come from the variant', () => {
  const variant = catalog.profiles.flash.variants[0];
  const args = llama.serverArgs({ alias: 'saias-flash', port: 9000, variant, device: 'none', files: { model: 'm.gguf' }, template: null });
  assert.deepEqual(args.slice(0, 8), ['--model', 'm.gguf', '--alias', 'saias-flash', '--host', '127.0.0.1', '--port', '9000']);
  assert.equal(args[args.indexOf('--device') + 1], 'none');
  assert.equal(args[args.indexOf('--n-gpu-layers') + 1], '0'); // CPU fallback
  assert.ok(args.includes('--jinja') && !args.includes('true'));
  for (const flash of catalog.profiles.flash.variants) {
    const flags = llama.serverArgs({ alias: 'saias-flash', port: 9000, variant: flash, files: { model: 'm.gguf' } });
    assert.equal(flags[flags.indexOf('--reasoning-budget') + 1], '256');
    assert.deepEqual(JSON.parse(flags[flags.indexOf('--chat-template-kwargs') + 1]), { enable_thinking: false });
  }
});

test('Pro passes the GGUF shards from their separate storage directories', () => {
  const device = hw({ ramGB: 48, nvidia: [{ name: 'RTX', vramGB: 12 }] });
  const { model, variant, modelVersion } = resolveProfile(catalog, 'pro', device);
  assert.equal(modelVersion, '2.0');
  assert.equal(variant.server['ctx-size'], 200000);
  const files = Object.fromEntries(Object.entries(model.files).map(([role, spec]) => [role, `/data folder/${spec.sha256}/${spec.name}`]));
  const args = llama.serverArgs({ alias: 'saias-pro', port: 9000, variant, files });
  assert.equal(args[args.indexOf('--model') + 1], files.model);
  assert.equal(args[args.indexOf('--shard') + 1], files.shard);
  assert.equal(args[args.indexOf('--mmproj') + 1], files.mmproj);
});

test('reasoning levels are translated for each API', () => {
  const pro = catalog.profiles.pro.variants[0];
  const flash = catalog.profiles.flash.variants[0];
  const smart = catalog.profiles.smart.variants[0];
  assert.deepEqual(llama.applyReasoning({ reasoning_effort: 'high' }, pro).chat_template_kwargs, { reasoning_effort: 'high' });
  assert.deepEqual(llama.applyReasoning({ reasoning: { effort: 'low' } }, pro).chat_template_kwargs, { reasoning_effort: 'low' });
  assert.deepEqual(llama.applyReasoning({ thinking: { type: 'disabled' } }, flash).chat_template_kwargs, { enable_thinking: false });
  // Nearest SAIAS level ("high"), which sends the strongest effort the Bonsai template accepts.
  assert.deepEqual(llama.applyReasoning({ reasoning_effort: 'xhigh' }, smart).chat_template_kwargs, { reasoning_effort: 'xhigh' });
  assert.deepEqual(llama.applyReasoning({ reasoning_effort: 'none', chat_template_kwargs: { x: 1 } }, pro).chat_template_kwargs,
    { enable_thinking: false, reasoning_effort: 'off', x: 1 });
  assert.equal(llama.applyReasoning({ messages: [] }, pro).chat_template_kwargs, undefined);
  assert.equal('reasoning_effort' in llama.applyReasoning({ reasoning_effort: 'low' }, pro), false);
  const omni = catalog.profiles.omni.variants[0];
  assert.deepEqual(llama.applyReasoning({}, omni, omni.reasoning.default).chat_template_kwargs, { enable_thinking: true });
  assert.deepEqual(llama.applyReasoning({ thinking: { type: 'disabled' } }, omni, omni.reasoning.default).chat_template_kwargs, { enable_thinking: false });
});

test('Flash limits explicit Anthropic budgets while preserving the requested reasoning mode', () => {
  const flash = catalog.profiles.flash.variants[0];
  assert.equal(flash.reasoning.enforceBudget, true);
  const budget = flash.server['reasoning-budget'];
  const high = { thinking: { type: 'enabled', budget_tokens: 16000 } };
  const translated = llama.applyReasoning(high, flash);
  const limited = llama.limitThinkingBudget(translated, budget);
  assert.deepEqual(limited.thinking, { type: 'enabled', budget_tokens: 256 });
  assert.deepEqual(limited.chat_template_kwargs, { enable_thinking: true });
  assert.equal(high.thinking.budget_tokens, 16000);
  const small = { thinking: { type: 'enabled', budget_tokens: 64 } };
  assert.equal(llama.limitThinkingBudget(small, budget), small);
  assert.equal(llama.limitThinkingBudget(high, undefined), high);
});

test('system reminders move ahead of the conversation for Qwen', () => {
  const user = { role: 'user', content: [{ type: 'text', text: 'Describe this.' }, { type: 'image', source: {} }] };
  const assistant = { role: 'assistant', content: 'I can help.' };
  const reminder = { type: 'text', text: 'Keep replies short.' };
  const body = { system: 'You are Omni.', messages: [user, { role: 'system', content: [reminder] }, assistant] };
  assert.deepEqual(llama.mergeSystemMessages(body), {
    system: [{ type: 'text', text: 'You are Omni.' }, reminder],
    messages: [user, assistant],
  });
  assert.equal(body.messages.length, 3);
});
test('codex config: SAIAS tables are replaced, other settings kept', () => {
  const toml = 'model = "x"\n\n[a]\nk = 1\n\n# Added by SAIAS: note\n[model_providers.saias]\nname = "old"\n\n[profiles.saias]\nmodel = "old"\n\n[b]\nk = 2\n';
  const out = withoutSaiasTables(toml);
  assert.ok(!out.includes('saias'));
  assert.ok(out.includes('[a]') && out.includes('[b]') && out.includes('model = "x"'));
});

test('Omni keeps Claude: the launcher records what it pointed at the hub, to give it back', () => {
  const { replaced, CLAUDE } = require('../src/integrations/omni');
  const { environment } = require('../src/integrations/claude');
  assert.equal(CLAUDE.cloud, true);
  assert.ok(!CLAUDE.id.startsWith('saias-'));
  const before = { PATH: '/bin', ANTHROPIC_API_KEY: 'sk-own', ANTHROPIC_BASE_URL: 'https://proxy.example', OTHER: 'x' };
  const saved = process.env;
  process.env = before;
  let after;
  try { after = { ...environment({ id: 'saias-omni' }), ANTHROPIC_BASE_URL: 'http://127.0.0.1:8090/client/omni', MAX_THINKING_TOKENS: '0' }; }
  finally { process.env = saved; }
  const original = replaced(before, after);
  assert.equal(original.ANTHROPIC_API_KEY, 'sk-own');
  assert.equal(original.ANTHROPIC_BASE_URL, 'https://proxy.example');
  assert.equal(original.ANTHROPIC_AUTH_TOKEN, null);
  assert.equal(original.ANTHROPIC_MODEL, null);
  assert.equal(original.CLAUDE_CODE_SUBAGENT_MODEL, null);
  assert.equal(original.MAX_THINKING_TOKENS, null);
  assert.equal('PATH' in original || 'OTHER' in original, false);
});

test('Omni gets the short interface for a model SAIAS runs below its full context', () => {
  const { reducedForOmni } = require('../src/integrations/omni');
  assert.equal(reducedForOmni({ fullContext: 262144, contexts: { omni: 65536 } }), true);
  assert.equal(reducedForOmni({ fullContext: 262144, contexts: { omni: 262144 } }), false);
  assert.equal(reducedForOmni({ fullContext: 32768, contexts: { omni: null } }), false); // not served to Omni
  assert.equal(reducedForOmni(undefined), false);
});

test('Omni uses full device mode only when the launch model meets the parameter threshold', () => {
  const { fullDeviceMode } = require('../src/integrations/omni');
  assert.equal(fullDeviceMode({ parameters: 4_000_000_000 }), true);
  assert.equal(fullDeviceMode({ parameters: 3_900_000_000 }), true);
  assert.equal(fullDeviceMode({ parameters: 3_899_999_999 }), false);
  assert.equal(fullDeviceMode({ parameters: 2_000_000_000 }), false);
  assert.equal(fullDeviceMode({ id: 'saias-omni' }), false);
});

test('the Omni launcher reopens the UI on Vite’s next port without opening another local app', async t => {
  const { findOmniUrl } = require('../src/integrations/omni');
  const previous = process.env.PORT;
  process.env.PORT = '5191';
  t.after(() => { if (previous === undefined) delete process.env.PORT; else process.env.PORT = previous; });
  const html = body => new Response(body, { headers: { 'Content-Type': 'text/html' } });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).hostname, 'localhost');
    assert.equal(options.redirect, 'error');
    if (url === 'http://localhost:5191/') return html('<title>Omni</title>');
    if (url === 'http://localhost:5192/') return html('<title>Omni</title><script src="/src/main.tsx?t=123"></script>');
    throw new Error('No listener');
  });
  assert.equal(await findOmniUrl('unused'), 'http://localhost:5192/');
});

test('an NVIDIA card the driver cannot reach is reported with the fix (Linux)', () => {
  const { nvidiaIssue } = require('../src/hardware');
  const attrs = { '0000:01:00.0': { vendor: '0x10de\n', class: '0x030000\n' }, '0000:00:02.0': { vendor: '0x8086\n', class: '0x030000\n' } };
  const sys = (output, extra = {}) => ({
    platform: 'linux',
    listDevices: () => Object.keys(attrs),
    readAttr: (dev, name) => attrs[dev][name],
    nvidiaSmi: () => ({ output }),
    ...extra,
  });
  const mismatch = nvidiaIssue([], sys('Failed to initialize NVML: Driver/library version mismatch\nNVML library version: 580.159\n'));
  assert.equal(mismatch.reason, 'driver-mismatch');
  assert.match(mismatch.advice, /Restart/);
  assert.equal(nvidiaIssue([], sys('', { nvidiaSmi: () => ({ missing: true, output: '' }) })).reason, 'no-driver');
  assert.equal(nvidiaIssue([], sys('NVIDIA-SMI has failed\n')).reason, 'no-answer');
  // A working card, another OS, or no NVIDIA device: nothing to report.
  assert.equal(nvidiaIssue([{ name: 'RTX', vramGB: 12 }], sys('')), null);
  assert.equal(nvidiaIssue([], sys('', { platform: 'win32' })), null);
  assert.equal(nvidiaIssue([], sys('', { listDevices: () => ['0000:00:02.0'] })), null);
});

test('a recent Hermes is edited through its own runtime, which has hermes_yaml', () => {
  const { parseRuntimeCommand } = require('../src/integrations/hermes');
  const code = "import os, sys, runpy; os.environ.pop('PYTHONHOME', None); sys.path.insert(0, '/home/ana/.hermes/hermes-agent'); "
    + "sys._hermes_pin_default_home = True; import hermes_bootstrap; runpy.run_module('hermes_cli.main', run_name='__main__', alter_sys=True)";
  assert.deepEqual(parseRuntimeCommand(JSON.stringify(['/home/ana/.hermes/tools/python/bin/python3', '-I', '-c', code]) + '\n'),
    { exe: '/home/ana/.hermes/tools/python/bin/python3', root: '/home/ana/.hermes/hermes-agent' });
  assert.equal(parseRuntimeCommand('usage: hermes [-h]'), null);
  assert.equal(parseRuntimeCommand(JSON.stringify(['/usr/bin/python3', '-c', 'print(1)'])), null);
});
