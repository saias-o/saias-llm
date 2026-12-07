'use strict';

// Minimal OpenAI Chat Completions client for evaluations and benchmarks.

// node:http rather than fetch: fetch gives up when no response header arrives within 300 s
// (undici's headersTimeout), and a non-streamed answer has no header before the prompt is read.
// On a CPU, reading a 16k-token prompt can take longer than that.
function post(url, headers, body, timeoutMs) {
  const { request } = require(url.startsWith('https:') ? 'node:https' : 'node:http');
  return new Promise((resolve, reject) => {
    const req = request(url, { method: 'POST', headers: { ...headers, 'Content-Length': Buffer.byteLength(body) } }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`no answer within ${Math.round(timeoutMs / 1000)} s`)));
    req.on('error', reject);
    req.end(body);
  });
}

async function chat(target, body, { timeoutMs = 10 * 60 * 1000 } = {}) {
  const started = Date.now();
  const res = await post(`${target.endpoint}/chat/completions`,
    { 'Content-Type': 'application/json', Authorization: `Bearer ${target.apiKey || 'saias-local'}` },
    JSON.stringify({ model: target.model, stream: false, ...body }), timeoutMs);
  const text = res.text;
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`); }
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${json.error?.message || text.slice(0, 200)}`);
  const choice = json.choices?.[0] || {};
  return {
    message: choice.message || { role: 'assistant', content: '' },
    finishReason: choice.finish_reason,
    usage: json.usage || {},
    timings: json.timings || null, // llama-server: prompt_per_second, predicted_per_second, ...
    ms: Date.now() - started,
  };
}

// Text of an assistant message without the reasoning part.
function contentOf(message) {
  const c = message?.content;
  if (Array.isArray(c)) return c.map(p => p.text || '').join('');
  return String(c || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

function toolCallsOf(message) {
  return (message?.tool_calls || []).map(call => {
    let args = null;
    try { args = JSON.parse(call.function?.arguments || '{}'); } catch { /* invalid JSON arguments */ }
    return { id: call.id, name: call.function?.name, raw: call.function?.arguments, args };
  });
}

module.exports = { chat, contentOf, toolCallsOf };
