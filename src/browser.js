'use strict';

const { spawn } = require('node:child_process');

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd.exe', ['/d', '/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
}

module.exports = { openBrowser };
