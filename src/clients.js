'use strict';

// The clients that need a minimum context from any SAIAS model they use. Each one reaches the hub
// under its own path (http://127.0.0.1:8090/client/hermes/v1), so the hub knows who is asking and
// loads the placement measured for that client. Every other client (SAIAS Chat, Llama Chat,
// OpenCode, Codex, Claude Code) gets the full context of the catalog.

const CLIENTS = {
  // An agent turn carries tools, skills and the history of the task.
  hermes: { name: 'Hermes', contextFloor: 200000 },
  // The voice client keeps short conversations and a few screenshots.
  omni: { name: 'Omni', contextFloor: 20000 },
};

const DEFAULT = 'default';
const PREFIX = /^\/client\/([a-z0-9-]+)(\/.*)?$/;

// { hermes: 200000, omni: 20000 }
function floors() {
  return Object.fromEntries(Object.entries(CLIENTS).map(([id, c]) => [id, c.contextFloor]));
}

// The smallest context a client accepts from a model whose full context is `full`; the default
// client keeps the full context. -> number, or null when the model cannot serve that client.
function floorFor(client, full) {
  const floor = CLIENTS[client]?.contextFloor;
  if (!floor) return full ?? 0;
  return full && floor > full ? null : floor;
}

// "/client/hermes/v1/models" -> { client: "hermes", path: "/v1/models" }.
function fromPath(pathname) {
  const m = pathname.match(PREFIX);
  return m ? { client: m[1], path: m[2] || '/' } : { client: DEFAULT, path: pathname };
}

function clientName(id) {
  return CLIENTS[id]?.name || 'SAIAS Chat and the other tools';
}

module.exports = { CLIENTS, DEFAULT, floors, floorFor, fromPath, clientName };
