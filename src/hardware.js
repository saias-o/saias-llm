'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function run(cmd, args) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 });
  } catch {
    return '';
  }
}

function nvidiaGpus() {
  const out = run('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits']);
  return out.split(/\r?\n/).filter(Boolean).map(line => {
    const [name, mib] = line.split(/,\s*/);
    return { name: name.trim(), vramGB: Math.round(Number(mib) / 1024) };
  }).filter(g => g.vramGB > 0);
}

// An NVIDIA graphics card that nvidia-smi cannot reach (Linux). SAIAS then picks Vulkan or CPU
// variants, so the user is told why and how to get the card back. The usual cause on Linux is a
// driver updated by the package manager without a restart: the kernel module still loaded is the
// old one and NVML stops with "Driver/library version mismatch". Returns null when nothing is wrong.
function nvidiaIssue(gpus, sys = {}) {
  const platform = sys.platform || process.platform;
  if (gpus.length || platform !== 'linux') return null;
  const listDevices = sys.listDevices || (() => fs.readdirSync('/sys/bus/pci/devices'));
  const readAttr = sys.readAttr || ((dev, name) => fs.readFileSync(`/sys/bus/pci/devices/${dev}/${name}`, 'utf8'));
  let present = false;
  try {
    // PCI vendor 0x10de is NVIDIA; class 0x03xxxx is a display controller.
    present = listDevices().some(dev => {
      try { return readAttr(dev, 'vendor').trim() === '0x10de' && readAttr(dev, 'class').trim().startsWith('0x03'); }
      catch { return false; }
    });
  } catch { return null; }
  if (!present) return null;
  const smi = (sys.nvidiaSmi || nvidiaSmiOutput)();
  if (smi.missing) {
    return { reason: 'no-driver', text: 'An NVIDIA graphics card is present, but its driver is not installed (nvidia-smi not found).',
      advice: 'Install the NVIDIA driver (on Ubuntu: sudo ubuntu-drivers install), restart, then run "saias install" again.' };
  }
  if (/version mismatch/i.test(smi.output)) {
    return { reason: 'driver-mismatch', text: 'An NVIDIA graphics card is present, but its driver was updated without a restart (Driver/library version mismatch).',
      advice: 'Restart the computer, then run "saias install" again to use the graphics card (CUDA).' };
  }
  const detail = smi.output.trim().split(/\r?\n/)[0];
  return { reason: 'no-answer', text: `An NVIDIA graphics card is present, but its driver does not answer${detail ? ` (${detail})` : ''}.`,
    advice: 'Check the NVIDIA driver, restart the computer, then run "saias install" again.' };
}

function nvidiaSmiOutput() {
  try {
    return { output: execFileSync('nvidia-smi', [], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000 }) };
  } catch (e) {
    if (e.code === 'ENOENT') return { missing: true, output: '' };
    return { output: `${e.stdout || ''}${e.stderr || ''}` };
  }
}

// Installed RAM in GB. The OS reports a little less than what is installed (firmware and
// integrated graphics reserve some), so an "8 GB" laptop shows 7.4 GB: read the memory modules
// on Windows, and round up elsewhere.
function installedRamGB() {
  const visible = os.totalmem() / 1024 ** 3;
  if (process.platform === 'win32') {
    const out = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '(Get-CimInstance Win32_PhysicalMemory | Measure-Object -Property Capacity -Sum).Sum']);
    const bytes = Number(out.trim());
    if (bytes > 0) return Math.round(bytes / 1024 ** 3);
  }
  return Math.ceil(visible - 0.25);
}

// Free bytes on the drive that holds dir (or its nearest existing parent).
function freeBytes(dir) {
  while (dir && !fs.existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  try {
    const s = fs.statfsSync(dir);
    return s.bavail * s.bsize;
  } catch {
    return null;
  }
}

function detect() {
  const nvidia = nvidiaGpus();
  const hw = {
    platform: `${process.platform}-${process.arch}`,
    ramGB: installedRamGB(),
    cpu: os.cpus()[0]?.model?.trim() || 'unknown CPU',
    threads: os.availableParallelism(),
    nvidia,
  };
  const issue = nvidiaIssue(nvidia);
  if (issue) hw.nvidiaIssue = issue;
  return hw;
}

function maxNvidiaVram(hw) {
  return Math.max(0, ...hw.nvidia.map(g => g.vramGB));
}

module.exports = { detect, maxNvidiaVram, freeBytes, nvidiaIssue };
