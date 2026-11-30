'use strict';

// The installed profiles as clients see them, and helpers shared by the client integrations.

const catalogs = require('./catalog');
const store = require('./store');
const clients = require('./clients');
const { forClient, serves } = require('./placement');

const HUB_PORT = Number(process.env.SAIAS_HUB_PORT || 8090);
const HUB_URL = `http://127.0.0.1:${HUB_PORT}`;

// [{ id: "saias-pro", profile: "pro", name, context, contexts, vision, reasoning }], most capable
// first. context: the context of SAIAS Chat and the other tools; contexts: { hermes, omni }, the
// context each client with a floor gets, or null when the model is too small for that client.
function installedModels() {
  const catalog = catalogs.installed();
  const state = store.load();
  if (!catalog) return [];
  const bundled = catalogs.bundled();
  const models = [];
  for (const [id, entry] of Object.entries(state.profiles)) {
    const variant = catalogs.installedVariant(catalog, id, entry);
    if (!variant) continue;
    const model = catalog.models[variant.model];
    const bundledModel = bundled.models[variant.model];
    // Older installed catalogs have no parameter count. Reuse it only for the same checkpoint.
    const checksum = model.files?.model?.sha256;
    const parameters = model.parameters ?? (checksum && checksum === bundledModel?.files?.model?.sha256
      ? bundledModel.parameters : undefined);
    const levels = Object.keys(variant.reasoning?.levels || {});
    const full = variant.server['ctx-size'] || model.context;
    models.push({
      id: 'saias-' + id,
      profile: id,
      variant: variant.id,
      modelVersion: catalogs.modelVersion(entry),
      pinned: Boolean(entry.pinned),
      name: model.name,
      parameters,
      context: forClient(entry.placement).option?.ctx || full,
      // The context of the catalog; a client gets less when this device cannot hold it all.
      fullContext: full,
      contexts: Object.fromEntries(Object.keys(clients.CLIENTS).map(c => {
        // null: too small a context for that client, or none that keeps its floor runs on this device.
        if (clients.floorFor(c, full) === null || !serves(entry.placement, c)) return [c, null];
        return [c, forClient(entry.placement, c).option?.ctx || full];
      })),
      vision: Boolean(model.vision),
      reasoning: levels.some(l => l !== 'none'),
      rank: catalog.profiles[id].rank,
    });
  }
  // Most capable first (catalog rank): the default for agent and coding tools.
  return models.sort((a, b) => b.rank - a.rank);
}

function requireInstalled() {
  const models = installedModels();
  if (!models.length) throw new Error('SAIAS is not installed. Run Install-SAIAS.cmd (or "saias install") first.');
  return models;
}

// The model for a tool: the requested profile if installed, else the most capable one.
function pickModel(models, profile) {
  if (profile) {
    const wanted = models.find(m => m.profile === profile || m.id === profile);
    if (!wanted) throw new Error(`Profile "${profile}" is not installed. Installed: ${models.map(m => m.profile).join(', ')}`);
    return wanted;
  }
  return models[0];
}

async function hubRunning() {
  try {
    const r = await fetch(`${HUB_URL}/saias/status`, { signal: AbortSignal.timeout(1500) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

module.exports = { HUB_PORT, HUB_URL, installedModels, requireInstalled, pickModel, hubRunning };
