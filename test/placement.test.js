'use strict';

// Placement: device parsing, llama-fit-params output, candidate selection and server arguments.
// No model is run.

const test = require('node:test');
const assert = require('node:assert/strict');

const catalogs = require('../src/catalog');
const llama = require('../src/llama');
const placement = require('../src/placement');
const clients = require('../src/clients');

const catalog = catalogs.bundled();
const omni = catalog.profiles.omni.variants[0];
const flash = catalog.profiles.flash.variants[0];
const files = { model: 'm.gguf', mmproj: 'mm.gguf' };
const value = (args, flag) => args[args.indexOf(flag) + 1];

test('devices are read with their free memory', () => {
  const devices = llama.parseDevices([
    'Available devices:',
    '  Vulkan0: AMD Radeon(TM) Graphics (4037 MiB, 3835 MiB free)',
    '  Vulkan1: NVIDIA GeForce MX450 (2120 MiB, 1834 MiB free)',
  ].join('\n'));
  assert.deepEqual(devices, [
    { id: 'Vulkan0', name: 'AMD Radeon(TM) Graphics', mib: 4037, free: 3835 },
    { id: 'Vulkan1', name: 'NVIDIA GeForce MX450', mib: 2120, free: 1834 },
  ]);
  assert.equal(placement.signature(devices), 'Vulkan0=AMD Radeon(TM) Graphics=4037|Vulkan1=NVIDIA GeForce MX450=2120');
});

test('llama-fit-params output gives the share of layers on the GPUs', () => {
  assert.deepEqual(placement.parseFit('-c 32768 -ngl -1\n'), { all: true, layers: null, total: null, share: 1 });
  const partial = placement.parseFit('-c 32768 -ngl 26\n', 'id=0, n_layer=33, n_part= 0\nid=0, n_layer=26, n_part= 0');
  assert.deepEqual(partial, { all: false, layers: 26, total: 33, share: 26 / 33 });
  assert.equal(placement.parseFit('-c 32768 -ngl 2 -ts 0,2', 'n_layer=33').share, 2 / 33);
  assert.equal(placement.parseFit('error: invalid argument'), null);
});

test('arrangements: each GPU alone, then all together; weak ones are not tried', () => {
  const gpus = [{ id: 'Vulkan1', free: 1834 }, { id: 'Vulkan0', free: 3835 }];
  assert.deepEqual(placement.deviceSets(gpus), [['Vulkan0'], ['Vulkan1'], ['Vulkan0', 'Vulkan1']]);
  assert.deepEqual(placement.deviceSets([{ id: 'CUDA0', free: 8000 }]), [['CUDA0']]);
  const kept = placement.prune([
    { devices: ['Vulkan0'], fit: { share: 1 } },
    { devices: ['Vulkan1'], fit: { share: 2 / 33 } },
    { devices: ['Vulkan0', 'Vulkan1'], fit: { share: 1 } },
    { devices: ['Vulkan2'], fit: { share: null } },
  ]);
  assert.deepEqual(kept.map(c => c.devices.join(',')), ['Vulkan0', 'Vulkan0,Vulkan1', 'Vulkan2']);
});

test('the vision encoder memory is reserved on its GPU', () => {
  const mm = placement.visionMiB(672423616);
  assert.ok(mm > 641 && mm < 1000);
  const margin = placement.MARGIN_MIB;
  assert.deepEqual(placement.fitTarget(['Vulkan0', 'Vulkan1'], 'Vulkan1', mm), [margin, margin + mm]);
  assert.deepEqual(placement.fitTarget(['Vulkan0'], 'none', mm), [margin]);
  // After a crash the text arrangement keeps its larger margin, and the encoder adds to it.
  assert.deepEqual(placement.fitTarget(['Vulkan0', 'Vulkan1'], 'Vulkan0', mm, [1536, 1536]), [1536 + mm, 1536]);
});

test('arrangements are compared on a whole turn', () => {
  const fastPrompt = { promptTps: 137, genTps: 10.4, imageSeconds: 4 };
  const fastAnswer = { promptTps: 92, genTps: 10.7, imageSeconds: 4 };
  assert.ok(placement.score(fastPrompt, false) < placement.score(fastAnswer, false));
  assert.ok(placement.score({ ...fastPrompt, imageSeconds: 60 }, true) > placement.score(fastAnswer, true));
});

test('a placement becomes llama-server arguments that let llama.cpp fit the layers', () => {
  const gpu = llama.serverArgs({ alias: 'saias-omni', port: 1, variant: omni, files,
    placement: { devices: ['Vulkan0', 'Vulkan1'], fitTarget: [512, 1454], vision: 'Vulkan1' } });
  assert.equal(value(gpu, '--device'), 'Vulkan0,Vulkan1');
  assert.equal(value(gpu, '--fit'), 'on');
  assert.equal(value(gpu, '--fit-target'), '512,1454');
  assert.equal(value(gpu, '--fit-ctx'), String(omni.server['ctx-size']));
  assert.equal(value(gpu, '--mmproj-device'), 'Vulkan1');
  assert.ok(!gpu.includes('--n-gpu-layers'));

  const cpuVision = llama.serverArgs({ alias: 'saias-omni', port: 1, variant: omni, files,
    placement: { devices: ['Vulkan0'], fitTarget: [512], vision: 'none' } });
  assert.ok(cpuVision.includes('--no-mmproj-offload'));

  const textOnly = llama.serverArgs({ alias: 'saias-omni', port: 1, variant: omni, files: { model: 'm.gguf' },
    placement: { devices: ['Vulkan0'], fitTarget: [512] } });
  assert.ok(!textOnly.includes('--mmproj') && !textOnly.includes('--mmproj-device') && !textOnly.includes('--no-mmproj-offload'));

  const cpu = llama.serverArgs({ alias: 'saias-flash', port: 1, variant: flash, files: { model: 'm.gguf' },
    placement: { devices: [], fitTarget: [] } });
  assert.equal(value(cpu, '--device'), 'none');
  assert.equal(value(cpu, '--n-gpu-layers'), '0');
});

test('without a placement, llama.cpp uses every GPU and fits on its own', () => {
  for (const profile of Object.values(catalog.profiles)) {
    for (const variant of profile.variants) {
      if (variant.device === 'auto') assert.equal(variant.server['n-gpu-layers'], undefined, `${variant.id} forces its layers`);
    }
  }
  const args = llama.serverArgs({ alias: 'saias-omni', port: 1, variant: omni, files });
  assert.ok(!args.includes('--device') && !args.includes('--n-gpu-layers'));
});

test('a smaller context is chosen only when it is clearly faster', () => {
  assert.deepEqual(placement.smallerContexts(262144, 32768), [131072, 65536, 32768]);
  assert.deepEqual(placement.smallerContexts(32768, 32768), []);
  assert.deepEqual(placement.smallerContexts(32768, undefined), []);
  // Measured on a laptop: Radeon iGPU at 262k against a GeForce MX450 at 32k.
  const radeon = { m: { promptTps: 196, genTps: 26.7 } };
  const mx450 = { ctx: 32768, m: { promptTps: 445, genTps: 50.6 } };
  assert.equal(placement.pick([radeon, mx450], false), 1);
  const slightlyFaster = { ctx: 32768, m: { promptTps: 210, genTps: 28 } };
  assert.equal(placement.pick([radeon, slightlyFaster], false), 0);
  assert.equal(placement.pick([{ ctx: 32768, m: radeon.m }], false), 0);
  assert.equal(placement.pick([], false), -1);
});

test('each client gets its own option, which can be switched and set back to automatic', () => {
  const stored = {
    signature: 's', date: '2026-11-28', floors: clients.floors(), choice: {},
    auto: { default: 0, hermes: 0, omni: 1 },
    options: [
      { devices: ['Vulkan0', 'Vulkan1'], fitTarget: [512, 512], summary: 'Radeon + MX450', layers: 'all', measured: { promptTps: 228, genTps: 29.7 } },
      { devices: ['Vulkan1'], fitTarget: [512], ctx: 32768, summary: 'MX450, 32,768-token context', layers: 'all', measured: { promptTps: 423, genTps: 49.8 } },
    ],
  };
  assert.equal(placement.forClient(stored).option.ctx, undefined);
  assert.equal(placement.forClient(stored, 'hermes').index, 0);
  assert.equal(placement.forClient(stored, 'omni').option.ctx, 32768);
  // A client the model cannot serve, or an unknown one, uses the default option.
  assert.equal(placement.forClient({ ...stored, auto: { default: 0 } }, 'hermes').index, 0);
  assert.equal(placement.forClient(stored, 'someone').index, 0);

  const manual = placement.choose(stored, 'omni', 0);
  assert.equal(placement.forClient(manual, 'omni').index, 0);
  assert.equal(placement.forClient(manual).index, 0);
  assert.deepEqual(stored.choice, {}, 'the stored placement is not changed in place');
  assert.equal(placement.forClient(placement.choose(manual, 'omni', 'auto'), 'omni').index, 1);
  assert.throws(() => placement.choose(stored, 'omni', 5), /No option 5/);

  // Nothing measured keeps Hermes' floor: the model is not offered to Hermes.
  assert.equal(placement.serves(stored, 'hermes'), true);
  assert.equal(placement.serves({ ...stored, auto: { default: 0, omni: 1 } }, 'hermes'), false);
  assert.equal(placement.serves(null, 'hermes'), true);

  // Placements stored before the clients had their own option.
  const old = { devices: ['Vulkan0'], fitTarget: [512], summary: 'Radeon', options: [], auto: 0 };
  assert.equal(placement.forClient(old, 'hermes').option, old);
  assert.deepEqual(placement.forClient(null), { index: null, option: null });
});

test('the clients have context floors; the others keep the full context', () => {
  assert.equal(clients.floorFor('hermes', 262144), 200000);
  assert.equal(clients.floorFor('omni', 32768), 20000);
  assert.equal(clients.floorFor('hermes', 32768), null, 'a 32k model cannot serve Hermes');
  assert.equal(clients.floorFor('default', 262144), 262144);
  assert.deepEqual(clients.fromPath('/client/hermes/v1/chat/completions'), { client: 'hermes', path: '/v1/chat/completions' });
  assert.deepEqual(clients.fromPath('/client/omni'), { client: 'omni', path: '/' });
  assert.deepEqual(clients.fromPath('/v1/models'), { client: 'default', path: '/v1/models' });
});

test('each floor tries the largest smaller context that fits more layers', () => {
  // An MX450-like GPU: every layer fits from 32,768 tokens down, 26 of 33 at 200,000.
  const fitAt = ctx => (ctx <= 32768 ? { all: true, share: 1 } : { all: false, share: ctx <= 131072 ? 30 / 33 : 26 / 33 });
  const found = placement.reducedContexts(fitAt, 262144, [200000, 20000]);
  assert.deepEqual(found.map(f => f.ctx), [200000, 32768]);
});

test('a client never gets an option below its floor', () => {
  const options = [
    { m: { promptTps: 228, genTps: 29.7 } },
    { ctx: 200000, m: { promptTps: 212, genTps: 31.4 } },
    { ctx: 32768, m: { promptTps: 423, genTps: 49.8 } },
  ];
  assert.equal(placement.pick(options, false, 262144), 0, 'others: full context');
  assert.equal(placement.pick(options, false, 200000), 0, 'Hermes: 200k is not clearly faster');
  assert.equal(placement.pick(options, false, 20000), 2, 'Omni: 32k is much faster');
});

test('a placement with a smaller context passes it to llama-server', () => {
  const args = llama.serverArgs({ alias: 'saias-flash', port: 1, variant: flash, files: { model: 'm.gguf' },
    placement: { devices: ['Vulkan1'], fitTarget: [512], ctx: 32768 } });
  assert.equal(value(args, '--ctx-size'), '32768');
  assert.equal(value(args, '--fit-ctx'), '32768');
  assert.equal(args.filter(a => a === '--ctx-size').length, 1);
});

test('context floors belong to the clients, not to the catalog', () => {
  for (const profile of Object.values(catalog.profiles)) {
    for (const variant of profile.variants) assert.equal(variant.contextFloor, undefined, variant.id);
  }
  assert.deepEqual(placement.smallerContexts(262144, 200000), [200000]);
  assert.deepEqual(placement.smallerContexts(32768, 20000), [20000]);
});

test('Hermes gets the models that can keep 200,000 tokens, with the context measured for it', () => {
  const hermes = require('../src/integrations/hermes');
  const models = [
    { id: 'saias-flash', context: 262144, contexts: { hermes: 262144, omni: 32768 } },
    { id: 'saias-omni', context: 32768, contexts: { hermes: null, omni: 32768 } },
    { id: 'saias-smart', context: 200000, contexts: { hermes: 200000, omni: 200000 } },
  ];
  assert.equal(hermes.MIN_CONTEXT, 200000);
  assert.deepEqual(hermes.agentModels(models).map(m => [m.id, m.context]), [['saias-flash', 262144], ['saias-smart', 200000]]);
});

test('a placement is measured again when the context or the cache settings change', () => {
  const wider = structuredClone(omni);
  wider.server['ctx-size'] = omni.server['ctx-size'] * 2;
  assert.notEqual(placement.settings(wider), placement.settings(omni));
  const sameMemory = structuredClone(omni);
  sameMemory.server.temp = 0.1;
  assert.equal(placement.settings(sameMemory), placement.settings(omni));
});

test('when nothing with the full context runs, the other clients get the largest one that does', () => {
  const ran = [{ ctx: 20000, m: {} }, { ctx: 65536, m: {} }, { m: null }];
  assert.equal(placement.reachable(ran, 262144, 262144), 65536);
  assert.equal(placement.reachable(ran, 200000, 262144), 200000, 'a client floor is never lowered');
  assert.equal(placement.reachable([...ran, { m: {} }], 262144, 262144), 262144);
});

test('the test image is a valid PNG', () => {
  const png = placement.testImage(16);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 16);
  assert.equal(png.subarray(-8, -4).toString('ascii'), 'IEND');
});
