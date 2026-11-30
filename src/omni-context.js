'use strict';

const COMPACT_INPUT_TOKENS = 10000;
const MEDIA = new Set(['image', 'image_url', 'input_image', 'audio', 'input_audio', 'audio_url']);

function hasMedia(content) {
  if (Array.isArray(content)) return content.some(hasMedia);
  if (!content || typeof content !== 'object') return false;
  return MEDIA.has(content.type) || hasMedia(content.content);
}

async function countInputTokens(base, pathname, input, signal, fetchImpl = fetch) {
  const post = async (endpoint, body) => {
    const response = await fetchImpl(base + endpoint, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body), signal,
    });
    if (!response.ok) throw new Error(`The model could not count the input (HTTP ${response.status}).`);
    return response.json();
  };
  let count;
  if (pathname === '/v1/messages') {
    const result = await post('/v1/messages/count_tokens', input);
    count = result.input_tokens;
  } else {
    const { prompt } = await post('/apply-template', input);
    if (typeof prompt !== 'string') throw new Error('The model did not apply its chat template.');
    const result = await post('/tokenize', { content: prompt, add_special: true, parse_special: true });
    count = result.tokens?.length;
  }
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('The model did not return an input token count.');
  return count;
}

module.exports = { COMPACT_INPUT_TOKENS, countInputTokens, hasMedia };
