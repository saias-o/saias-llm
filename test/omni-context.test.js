'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { COMPACT_INPUT_TOKENS, countInputTokens, hasMedia } = require('../src/omni-context');

const base = 'http://127.0.0.1:8090';
const input = { model: 'saias-omni', messages: [{ role: 'user', content: 'Associe cet appareil.' }],
  tools: [{ name: 'pair_device' }] };

test('Omni compact counts the full Anthropic request with the model tokenizer', async () => {
  const signal = new AbortController().signal;
  const tokens = await countInputTokens(base, '/v1/messages', input, signal, async (url, options) => {
    assert.equal(url, base + '/v1/messages/count_tokens');
    assert.deepEqual(JSON.parse(options.body), input);
    assert.equal(options.signal, signal);
    return Response.json({ input_tokens: 10000 });
  });
  assert.equal(tokens, COMPACT_INPUT_TOKENS);
});

test('Omni compact counts tool schemas and special tokens in the rendered chat prompt', async () => {
  const prompt = '<|im_start|>system\npair_device<|im_end|>';
  const tokens = await countInputTokens(base, '/v1/chat/completions', input, undefined, async (url, options) => {
    if (url === base + '/apply-template') {
      assert.deepEqual(JSON.parse(options.body), input);
      return Response.json({ prompt });
    }
    assert.equal(url, base + '/tokenize');
    assert.deepEqual(JSON.parse(options.body), { content: prompt, add_special: true, parse_special: true });
    return Response.json({ tokens: Array(COMPACT_INPUT_TOKENS + 1).fill(1) });
  });
  assert.equal(tokens, COMPACT_INPUT_TOKENS + 1);
});

test('Omni compact rejects an unavailable tokenizer instead of treating it as zero tokens', async () => {
  await assert.rejects(countInputTokens(base, '/v1/messages', input, undefined, async () => Response.json({})),
    /did not return an input token count/);
});

test('Omni compact detects image inputs even inside tool results', () => {
  assert.equal(hasMedia(input.messages), false);
  assert.equal(hasMedia([{ role: 'user', content: [{ type: 'tool_result', content: [{ type: 'image' }] }] }]), true);
  assert.equal(hasMedia([{ role: 'user', content: [{ type: 'image_url' }] }]), true);
});
