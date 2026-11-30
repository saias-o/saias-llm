// SAIAS local tools: an MCP server (stdio, NDJSON JSON-RPC) for sandboxed code execution and time.
//
// Tools (llama-server prefixes them with the server name "local"):
//   code_interpreter  run JavaScript in an isolated Node.js --permission sandbox
//   current_time      get the current date, time and timezone (or convert an ISO time)
//
// Node.js 22+, no dependencies. Started by llama-server through --mcp-servers-json (see src/hub.js).

'use strict';

const os = require('node:os');
const readline = require('node:readline');
const { spawn } = require('node:child_process');

const VERSION = '1.0.0';
const DEFAULT_TIMEOUT_MS = 10000;
const MIN_TIMEOUT_MS = 1000;
const MAX_TIMEOUT_MS = 30000;
const MAX_CAPTURE_CHARS = 64 * 1024;
const MAX_STREAM_CHARS = 256 * 1024;

const [NODE_MAJOR, NODE_MINOR] = process.versions.node.split('.').map(Number);
const PERMISSION_FLAG = NODE_MAJOR > 23 || (NODE_MAJOR === 23 && NODE_MINOR >= 5)
  ? '--permission'
  : '--experimental-permission';

const err = (...a) => process.stderr.write(a.join(' ') + '\n');
const clampInt = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.trunc(Number(v)))) : d);

// ---------------------------------------------------------------- code_interpreter sandbox

// Build the runner prelude executed inside the --permission child process.
// User code is received via an environment-free payload passed over the initial script text
// as a JSON-encoded string, evaluated in vm after locking down network modules and IPC.
function buildSandboxScript(code) {
  return `'use strict';
const vm = require('node:vm');
const util = require('node:util');
const Module = require('node:module');

const send = typeof process.send === 'function' ? process.send.bind(process) : () => {};
const disconnect = typeof process.disconnect === 'function' ? process.disconnect.bind(process) : () => {};
try { delete process.send; } catch {}
try { delete process.disconnect; } catch {}
try { delete globalThis.fetch; } catch {}
try { delete globalThis.WebSocket; } catch {}

const BLOCKED_MODULES = new Set([
  'net', 'node:net',
  'http', 'node:http',
  'http2', 'node:http2',
  'https', 'node:https',
  'tls', 'node:tls',
  'dgram', 'node:dgram',
  'dns', 'node:dns',
  'dns/promises', 'node:dns/promises',
  'inspector', 'node:inspector',
  'inspector/promises', 'node:inspector/promises',
]);

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (BLOCKED_MODULES.has(request)) {
    const e = new Error('Access to module "' + request + '" is disabled in the sandbox.');
    e.code = 'ERR_SANDBOX_DISABLED';
    throw e;
  }
  return origLoad.call(this, request, parent, isMain);
};

function formatValue(v) {
  if (typeof v === 'string') return v;
  return util.inspect(v, { depth: 4, maxArrayLength: 100, maxStringLength: 4000, breakLength: 80 });
}

function formatError(e) {
  if (e && typeof e === 'object') {
    const body = e.stack || (e.name ? e.name + ': ' + e.message : String(e));
    return e.code ? '[' + e.code + '] ' + body : body;
  }
  return String(e);
}

const USER_CODE = ${JSON.stringify(String(code))};

(async () => {
  let value;
  try {
    const script = new vm.Script(USER_CODE, { filename: 'sandbox.js' });
    value = script.runInThisContext();
  } catch (e) {
    if (e instanceof SyntaxError && /\\bawait\\b/.test(e.message)) {
      const asyncSource = '(async () => {\\n' + USER_CODE + '\\n})()';
      const script = new vm.Script(asyncSource, { filename: 'sandbox.js' });
      value = script.runInThisContext();
    } else {
      throw e;
    }
  }
  if (value && typeof value.then === 'function') {
    value = await value;
  }
  if (value !== undefined) {
    send({ ok: true, hasValue: true, value: formatValue(value) });
  } else {
    send({ ok: true, hasValue: false });
  }
  disconnect();
})().catch(e => {
  send({ ok: false, error: formatError(e) });
  disconnect();
  process.exitCode = 1;
});
`;
}

function appendLimited(buf, chunk, state) {
  if (buf.length >= MAX_CAPTURE_CHARS) {
    state.truncated = true;
    return buf;
  }
  const remaining = MAX_CAPTURE_CHARS - buf.length;
  if (chunk.length > remaining) {
    state.truncated = true;
    return buf + chunk.slice(0, remaining);
  }
  return buf + chunk;
}

function runCodeSandbox({ code, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const source = typeof code === 'string' ? code : '';
  if (!source.trim()) throw new Error('code is required');
  const limitMs = clampInt(timeoutMs, MIN_TIMEOUT_MS, MAX_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);
  const started = Date.now();

  return new Promise(resolve => {
    const child = spawn(
      process.execPath,
      [PERMISSION_FLAG, '--max-old-space-size=256', '--input-type=commonjs', '-'],
      {
        cwd: os.tmpdir(),
        env: { NODE_NO_WARNINGS: '1' },
        stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
        windowsHide: true,
      },
    );

    let stdout = '';
    let stderr = '';
    let totalStreamed = 0;
    const stdoutState = { truncated: false };
    const stderrState = { truncated: false };
    let ipcResult = null;
    let timedOut = false;
    let outputFlood = false;
    let settled = false;

    const killChild = () => {
      try { child.kill('SIGKILL'); } catch { /* already gone */ }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killChild();
    }, limitMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    child.stdout.on('data', chunk => {
      totalStreamed += chunk.length;
      stdout = appendLimited(stdout, chunk, stdoutState);
      if (totalStreamed > MAX_STREAM_CHARS) {
        outputFlood = true;
        killChild();
      }
    });

    child.stderr.on('data', chunk => {
      totalStreamed += chunk.length;
      stderr = appendLimited(stderr, chunk, stderrState);
      if (totalStreamed > MAX_STREAM_CHARS) {
        outputFlood = true;
        killChild();
      }
    });

    child.on('message', msg => {
      if (msg && typeof msg === 'object') ipcResult = msg;
    });

    const finish = (exitCode, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const elapsedMs = Date.now() - started;

      const out = stdout.trimEnd();
      const errOut = stderr.trimEnd();

      let status = 'ok';
      if (timedOut) status = `timed out after ${limitMs} ms`;
      else if (outputFlood) status = `stopped (output exceeded ${MAX_STREAM_CHARS} chars)`;
      else if (ipcResult && !ipcResult.ok) status = 'error';
      else if (exitCode && exitCode !== 0) status = `error (exit code ${exitCode})`;
      else if (signal) status = `stopped (${signal})`;

      const lines = [`Status: ${status} (${elapsedMs} ms)`];
      if (out) lines.push('', 'Stdout:', out + (stdoutState.truncated ? '\n[Truncated]' : ''));
      if (errOut) lines.push('', 'Stderr:', errOut + (stderrState.truncated ? '\n[Truncated]' : ''));
      if (ipcResult?.hasValue) lines.push('', 'Return value:', ipcResult.value);
      if (ipcResult && !ipcResult.ok && ipcResult.error) lines.push('', 'Error:', ipcResult.error);
      if (!out && !errOut && !ipcResult?.hasValue && !ipcResult?.error && status === 'ok') {
        lines.push('', '(no output; return value is undefined)');
      }

      resolve({
        ok: status === 'ok',
        status,
        elapsedMs,
        stdout: out,
        stderr: errOut,
        hasValue: Boolean(ipcResult?.hasValue),
        value: ipcResult?.value,
        error: ipcResult?.error || null,
        text: lines.join('\n'),
      });
    };

    child.on('error', e => {
      ipcResult = { ok: false, error: e.message };
      finish(1, null);
    });
    child.on('close', (code, signal) => finish(code, signal));
    child.stdin.end(buildSandboxScript(source));
  });
}

// ---------------------------------------------------------------- current_time

function formatOffset(offsetLabel) {
  if (!offsetLabel || offsetLabel === 'GMT' || offsetLabel === 'UTC') return '+00:00';
  const m = /^(?:GMT|UTC)([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(offsetLabel);
  if (!m) return offsetLabel;
  const hh = m[2].padStart(2, '0');
  const mm = (m[3] || '00').padStart(2, '0');
  return `${m[1]}${hh}:${mm}`;
}

function getCurrentTime({ timezone, time } = {}) {
  const systemTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const tz = typeof timezone === 'string' && timezone.trim() ? timezone.trim() : systemTimezone;

  let date;
  if (typeof time === 'string' && time.trim()) {
    date = new Date(time.trim());
    if (Number.isNaN(date.getTime())) {
      throw new Error(`Invalid time "${time}". Provide an ISO 8601 date/time string.`);
    }
  } else {
    date = new Date();
  }

  let partsFmt;
  try {
    partsFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'shortOffset',
    });
  } catch {
    throw new Error(`Unknown timezone "${tz}". Use an IANA timezone name such as "Europe/Paris", "America/New_York", or "UTC".`);
  }

  const parts = Object.fromEntries(partsFmt.formatToParts(date).map(p => [p.type, p.value]));
  const offset = formatOffset(parts.timeZoneName);
  const isoLocal = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`;

  const readable = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date);

  const longTzName = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    timeZoneName: 'long',
  }).formatToParts(date).find(p => p.type === 'timeZoneName')?.value || tz;

  const lines = [
    `Timezone: ${tz} (${longTzName}, ${parts.timeZoneName || 'UTC'})`,
    `System timezone: ${systemTimezone}`,
    `Local ISO: ${isoLocal}`,
    `Date & time: ${readable}`,
    `UTC: ${date.toISOString()}`,
    `Unix timestamp: ${Math.floor(date.getTime() / 1000)}`,
  ];

  return {
    timezone: tz,
    systemTimezone,
    isoLocal,
    utc: date.toISOString(),
    unixSeconds: Math.floor(date.getTime() / 1000),
    text: lines.join('\n'),
  };
}

// ---------------------------------------------------------------- tools

const TOOLS = [
  {
    name: 'code_interpreter',
    description: 'Execute JavaScript in an isolated local Node.js sandbox (no filesystem, network, environment variables, or child process access; 10s default timeout). Use it for exact math, data processing, date calculations, algorithms, JSON parsing, or verifying logic. Print with console.log() or end with an expression to inspect its return value.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'JavaScript (CommonJS) code to execute in the sandbox.' },
        timeout_ms: { type: 'integer', description: 'Execution timeout in milliseconds, 1000-30000. Default 10000.' },
      },
      required: ['code'],
    },
    async run(a) {
      const res = await runCodeSandbox({ code: a.code, timeoutMs: a.timeout_ms });
      return res.text;
    },
  },
  {
    name: 'current_time',
    description: 'Get the current date, time, UTC offset and IANA timezone from this device, or convert an ISO 8601 timestamp to another timezone. Always call this before answering questions about today\'s date, the current time, or timezone conversions.',
    inputSchema: {
      type: 'object',
      properties: {
        timezone: { type: 'string', description: 'Optional IANA timezone name (e.g. "Europe/Paris", "America/New_York", "Asia/Tokyo", "UTC"). Defaults to the device\'s local timezone.' },
        time: { type: 'string', description: 'Optional ISO 8601 date/time string to convert into the target timezone (e.g. "2026-11-26T14:00:00Z"). Defaults to now.' },
      },
    },
    async run(a) {
      return getCurrentTime({ timezone: a.timezone, time: a.time }).text;
    },
  },
];

// ---------------------------------------------------------------- MCP stdio server

function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }
function reply(id, result) { send({ jsonrpc: '2.0', id, result }); }
function fail(id, code, message) { send({ jsonrpc: '2.0', id, error: { code, message } }); }

async function onMessage(msg) {
  const { id, method, params = {} } = msg;
  if (id === undefined || id === null) return;
  switch (method) {
    case 'initialize':
      return reply(id, {
        protocolVersion: params.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'saias-tools', version: VERSION },
      });
    case 'ping':
      return reply(id, {});
    case 'tools/list':
      return reply(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case 'tools/call': {
      const tool = TOOLS.find(t => t.name === params.name);
      if (!tool) return fail(id, -32602, `Unknown tool: ${params.name}`);
      try {
        const text = await tool.run(params.arguments || {});
        return reply(id, { content: [{ type: 'text', text }] });
      } catch (e) {
        return reply(id, { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
      }
    }
    default:
      return fail(id, -32601, `Method not found: ${method}`);
  }
}

module.exports = { runCodeSandbox, getCurrentTime, TOOLS };

if (require.main !== module) {
  // Loaded as a module: no MCP server.
} else if (process.argv[2] && TOOLS.some(t => t.name === process.argv[2])) {
  const tool = TOOLS.find(t => t.name === process.argv[2]);
  const arg = process.argv.slice(3).join(' ');
  const args = tool.name === 'code_interpreter' ? { code: arg } : { timezone: arg || undefined };
  tool.run(args).then(t => process.stdout.write(t + '\n'), e => { err('Error:', e.message); process.exitCode = 1; });
} else {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', line => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return fail(null, -32700, 'Parse error'); }
    onMessage(msg).catch(e => msg.id != null && fail(msg.id, -32603, e.message));
  });
  rl.on('close', () => process.exit(0));
  err(`saias-tools ${VERSION} ready`);
}
