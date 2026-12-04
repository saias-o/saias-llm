'use strict';

// User settings kept in <SAIAS folder>/settings.json, for example { "doctor": { "auto": false } }.
// Missing settings use their defaults.

const fs = require('node:fs');
const path = require('node:path');
const paths = require('./paths');
const store = require('./store');

// A getter: the setup can move the data folder after this module is loaded.
const file = () => path.join(paths.home, 'settings.json');

function load() {
  try {
    const value = JSON.parse(fs.readFileSync(file(), 'utf8'));
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

function update(change) {
  const settings = load();
  change(settings);
  store.writeJson(file(), settings);
  return settings;
}

module.exports = { load, update, file };
