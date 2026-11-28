'use strict';

// Tests for mcp/saias-tools.js: sandboxed code interpreter, current_time, and MCP JSON-RPC stdio.
// Run: node --test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { spawn } = require('node:child_process');

const paths = require('../src/paths');
const { runCodeSandbox, getCurrentTime } = require('../mcp/saias-tools');

test('code_interpreter runs expressions, stdout, and top-level await', async () => {
  const expr = await runCodeSandbox({ code: 'const a = 6; a * 7' });
  assert.equal(expr.ok, true);
  assert.equal(expr.hasValue, true);
  assert.equal(expr.value, '42');
  assert.match(expr.text, /Return value:\s*42/);

  const logged = await runCodeSandbox({ code: 'console.log("hello", 1 + 2);' });
  assert.equal(logged.ok, true);
  assert.equal(logged.stdout, 'hello 3');
  assert.equal(logged.hasValue, false);

  const awaited = await runCodeSandbox({ code: 'const v = await Promise.resolve(99); console.log(v);' });
  assert.equal(awaited.ok, true);
  assert.equal(awaited.stdout, '99');
});

test('code_interpreter sandbox blocks fs, child_process, network, env, and infinite loops', async () => {
  const fsWrite = await runCodeSandbox({
    code: `require('fs').writeFileSync('saias-mcp-sandbox-leak.txt', 'x')`,
  });
  assert.equal(fsWrite.ok, false);
  assert.equal(fs.existsSync('saias-mcp-sandbox-leak.txt'), false);
  assert.match(fsWrite.text, /ERR_ACCESS_DENIED|AccessDenied/i);

  const fsRead = await runCodeSandbox({
    code: `require('fs').readFileSync(${JSON.stringify(__filename)}, 'utf8')`,
  });
  assert.equal(fsRead.ok, false);
  assert.match(fsRead.text, /ERR_ACCESS_DENIED|AccessDenied/i);

  const childProc = await runCodeSandbox({
    code: `require('child_process').execSync('echo hi')`,
  });
  assert.equal(childProc.ok, false);
  assert.match(childProc.text, /ERR_ACCESS_DENIED|AccessDenied/i);

  const netMod = await runCodeSandbox({
    code: `require('node:http')`,
  });
  assert.equal(netMod.ok, false);
  assert.match(netMod.text, /ERR_SANDBOX_DISABLED|disabled in the sandbox/i);

  const fetchCheck = await runCodeSandbox({ code: 'typeof fetch' });
  assert.equal(fetchCheck.ok, true);
  assert.equal(fetchCheck.value, 'undefined');

  process.env.SAIAS_SANDBOX_SECRET_TEST = 'should-not-leak';
  try {
    const envKeys = await runCodeSandbox({
      code: 'Object.keys(process.env)',
    });
    assert.equal(envKeys.ok, true);
    assert.equal(envKeys.text.includes('should-not-leak'), false);
    assert.equal(envKeys.text.includes('SAIAS_SANDBOX_SECRET_TEST'), false);
  } finally {
    delete process.env.SAIAS_SANDBOX_SECRET_TEST;
  }

  const loop = await runCodeSandbox({ code: 'for (;;) {}', timeoutMs: 1200 });
  assert.equal(loop.ok, false);
  assert.match(loop.status, /timed out/i);
});

test('current_time returns system time, IANA timezones, conversions, and rejects invalid inputs', () => {
  const local = getCurrentTime();
  assert.ok(local.timezone);
  assert.match(local.isoLocal, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  assert.match(local.text, /Timezone:/);
  assert.match(local.text, /UTC:/);

  const parisSummer = getCurrentTime({ timezone: 'Europe/Paris', time: '2026-07-15T12:00:00Z' });
  assert.equal(parisSummer.timezone, 'Europe/Paris');
  assert.equal(parisSummer.isoLocal, '2026-07-15T14:00:00+02:00');

  const utc = getCurrentTime({ timezone: 'UTC', time: '2026-11-26T00:05:00Z' });
  assert.equal(utc.isoLocal, '2026-11-26T00:05:00+00:00');

  assert.throws(() => getCurrentTime({ timezone: 'Mars/Olympus_Mons' }), /Unknown timezone/);
  assert.throws(() => getCurrentTime({ time: 'not-a-date' }), /Invalid time/);
});

test('saias-tools MCP stdio server lists and executes both tools', async () => {
  const proc = spawn(process.execPath, [paths.toolsMcp], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const rl = readline.createInterface({ input: proc.stdout });
  const pending = new Map();
  rl.on('line', line => {
    const msg = JSON.parse(line);
    const resolve = pending.get(msg.id);
    if (resolve) { pending.delete(msg.id); resolve(msg); }
  });
  const rpc = (id, method, params = {}) => new Promise(resolve => {
    pending.set(id, resolve);
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });

  try {
    const init = await rpc(1, 'initialize', { protocolVersion: '2024-11-05' });
    assert.equal(init.result.serverInfo.name, 'saias-tools');

    const listed = await rpc(2, 'tools/list');
    assert.deepEqual(listed.result.tools.map(t => t.name), ['code_interpreter', 'current_time']);

    const timeRes = await rpc(3, 'tools/call', {
      name: 'current_time',
      arguments: { timezone: 'Asia/Tokyo', time: '2026-01-01T00:00:00Z' },
    });
    assert.equal(timeRes.result.isError, undefined);
    assert.match(timeRes.result.content[0].text, /2026-01-01T09:00:00\+09:00/);

    const codeRes = await rpc(4, 'tools/call', {
      name: 'code_interpreter',
      arguments: { code: '[1, 2, 3, 4].reduce((a, b) => a + b, 0)' },
    });
    assert.equal(codeRes.result.isError, undefined);
    assert.match(codeRes.result.content[0].text, /Return value:\s*10/);
  } finally {
    rl.close();
    proc.stdin.end();
    await new Promise(resolve => proc.once('close', resolve));
  }
});
