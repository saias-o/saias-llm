#!/usr/bin/env node
'use strict';

// saias: install, update and run the SAIAS local models. Node.js 22+, no dependencies.

const ui = require('./ui');

const HELP = `SAIAS - Self-updating Artificial Intelligence Agent System

Usage: saias <command> [options]

Setup
  setup              Graphical installer: the advisor preselects the profiles this device can run
                     (--console runs "install" in the terminal instead; same options)
  install            Detect the hardware, install the recommended profiles, connect your tools
                     --profiles flash,smart,pro   add these profiles to the installed ones
                     --only                       with --profiles: install exactly these, remove the others
                     --yes                        accept the defaults and licenses
                     --check                      report only, change nothing
                     --no-tools --no-path --no-shortcut --no-bench   skip those steps
  connect [tool...]  Point tools at SAIAS: hermes, opencode, codex, claude (default: detected ones)
  update             Install newer models from the latest catalog (--check, --yes)
  rollback           Return to the models installed before the last update
  versions [profile] List available model versions and the active version (--json)
  use <profile> <version|latest>
                     Pin one profile to a version such as 1.0 or follow updates (--check, --yes)
  adopt <folder>     Reuse runtimes and model files already on disk (--move, --verify)
  install-image [dir] Install the local SAIAS Chat image generator (Windows x64, --yes)
  move <folder>      Move the models and the rest of the data folder, for example to another drive
  app                Download or update the native SAIAS app for Windows (--open starts it)
  clean              Delete files no profile uses any more (--yes)
  doctor             Check the installation and repair what SAIAS can by itself. It also runs
                     automatically each time SAIAS starts.
                     --check   report only     --deep   also verify each model file (slow)
                     --off     stop the automatic check at start     --on   turn it back on
  uninstall          Remove SAIAS from this device in a window: models, data, shortcuts, tool settings
                     (--console in the terminal, with --check --yes --keep-conversations)

Run
  start              Start the hub: Llama Chat and the local API on port 8090 (--open)
  stop               Stop the hub and its model servers
  restart            Stop the hub, then start it in the background (after install, update or use)
  status             Show the installation and the hub state (--json)
  recommend          Show which profile suits this device best (--json)
  claude [options]   Run Claude Code on a SAIAS model (--profile smart|pro|flash)
  omni                Run the Omni voice client (defaults to saias-omni; --profile NAME, --open)

Measure
  bench              Measure load time, prompt and generation speed of each profile
                     --profile pro   one profile only     --cold   reload loaded models
  tune [profile]     Find where each profile runs fastest on this device's GPUs (measures each arrangement)
  placement [profile] [number|auto]
                     List the measured options (GPUs, context, speed), or switch a profile to one
  eval               Agent evaluation: tool calling, coding, long context, instructions
                     --profile pro   --suite tools,code   --task needle   --repeat 3
                     --reasoning medium   --list   --out report.json   --timeout 1800 (s/request)   --max-tokens 32768
                     --suite code-hard,science,knowledge   demanding tasks, not run by default (--suite all)
                     --endpoint URL --model NAME [--context N]   evaluate any OpenAI-compatible server
                     --compare a.json b.json   compare saved reports: score and time per suite

Development
  test               Run the repository tests with the Node.js 22+ that SAIAS uses (no model is loaded)

Environment
  SAIAS_HOME         data folder (default: %LOCALAPPDATA%\\SAIAS on Windows)
  SAIAS_HUB_PORT     hub port (default: 8090)
  SAIAS_CATALOG_URL  catalog used by "saias update"
  SAIAS_DOCTOR       0 turns off the automatic health check at start`;

// Accepts --flag, --key value, --key=value and PowerShell-style -Key value.
// Options that take a value, so that "--profile pro" works like "--profile=pro" (see the help).
const VALUE_OPTIONS = new Set(['profiles', 'for', 'profile', 'suite', 'task', 'repeat', 'endpoint', 'model', 'context',
  'reasoning', 'out', 'temperature', 'maxTokens', 'timeout']);

function parse(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const m = argv[i].match(/^--?([A-Za-z][\w-]*)(?:=(.*))?$/);
    if (!m) { opts._.push(argv[i]); continue; }
    const key = m[1].toLowerCase().replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (m[2] !== undefined) opts[key] = m[2];
    else if (VALUE_OPTIONS.has(key) && argv[i + 1] !== undefined && !argv[i + 1].startsWith('-')) opts[key] = argv[++i];
    else opts[key] = true;
  }
  return opts;
}

async function stop() {
  const { HUB_URL, hubRunning } = require('./installed');
  if (!(await hubRunning())) { ui.info('SAIAS is not running.'); return; }
  await fetch(`${HUB_URL}/saias/stop`, { method: 'POST', headers: { 'X-SAIAS': '1' } });
  // Wait until the port is free, so that a start right after this one does not find the old hub.
  for (let i = 0; i < 60 && (await hubRunning()); i++) await new Promise(r => setTimeout(r, 500));
  ui.ok('SAIAS stopped.');
}

// Stop, then start in the background: picks up new models, settings and catalog changes.
async function restart() {
  await stop();
  await require('./hub-client').ensureRunning();
  ui.ok(`SAIAS restarted: ${require('./installed').HUB_URL}/`);
}

// Runs the repository tests with this Node.js, which SAIAS keeps at 22 or later.
function runTests() {
  const path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const r = spawnSync(process.execPath, ['--test', 'test/**/*.test.js'], { cwd: path.join(__dirname, '..'), stdio: 'inherit' });
  process.exitCode = r.status ?? 1;
}

async function main() {
  const [command = 'help', ...rest] = process.argv.slice(2);
  const opts = parse(rest);
  const manage = require('./install');
  switch (command.toLowerCase()) {
    case 'install': {
      await manage.install(opts);
      if (opts.check) return;
      await manage.finish(opts);
      return;
    }
    case 'setup': return require('./setup').run(opts);
    case 'uninstall': return require('./setup').run({ ...opts, uninstall: true });
    case 'connect': return require('./integrations').connect(opts._, { yes: opts.yes });
    case 'claude': return require('./integrations/claude').launch(rest);
    case 'omni': return require('./integrations/omni').launch(rest);
    case 'start': return require('./hub').start({ open: Boolean(opts.open) });
    case 'stop': return stop();
    case 'restart': return restart();
    case 'test': return runTests();
    case 'bench': return require('./bench').run(opts);
    case 'tune': return manage.tune(opts._[0]);
    case 'placement': return manage.placement(opts._[0], opts.auto ? 'auto' : opts._[1], typeof opts.for === 'string' ? opts.for : undefined);
    case 'eval': return require('./eval').run(opts);
    case 'update': return manage.update(opts);
    case 'rollback': return manage.rollback();
    case 'versions': return manage.versions(opts._[0], opts);
    case 'use': return manage.use(opts._[0], opts._[1], opts);
    case 'adopt': return manage.adopt(opts._[0], opts);
    case 'install-image': return require('./image').install(opts._[0], opts);
    case 'move': return manage.move(opts._[0]);
    case 'app': {
      const exe = await require('./app').ensure();
      if (exe && opts.open) require('node:child_process').spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
      return;
    }
    case 'status': return manage.status(opts);
    case 'recommend': return require('./recommend').run(opts);
    case 'clean': return manage.clean(opts);
    case 'doctor': return require('./doctor').command(opts);
    case 'help': case '--help': case '-h': console.log(HELP); return;
    default: throw new Error(`Unknown command "${command}". Run "saias help".`);
  }
}

main().catch(e => {
  ui.bad(e.message);
  process.exitCode = 1;
});
