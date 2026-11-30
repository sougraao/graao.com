import test from 'node:test';
import assert from 'node:assert/strict';
import { embeddingDimensions, embeddingModel, openAIEmbeddings } from '../openai.mjs';
import { usageCost, usageKinds } from '../ui/ai-data.js';

const reply = (body, status = 200) => async () => ({ ok: status < 400, status, json: async () => body });

test('openAIEmbeddings sends model and dimensions and returns vectors in index order', async () => {
  let call;
  const request = async (url, init) => { call = { url, body: JSON.parse(init.body) }; return reply({
    model: 'text-embedding-3-small-x', usage: { prompt_tokens: 7, total_tokens: 7 },
    data: [{ index: 1, embedding: [2] }, { index: 0, embedding: [1] }] })(); };
  const usages = [];
  const result = await openAIEmbeddings(['a', 'b'], { apiKey: 'sk-x', request, onUsage: u => usages.push(u) });
  assert.equal(call.url, 'https://api.openai.com/v1/embeddings');
  assert.deepEqual(call.body, { model: embeddingModel, input: ['a', 'b'], dimensions: embeddingDimensions });
  assert.equal(embeddingDimensions, 512);
  assert.deepEqual(result.vectors, [[1], [2]]);
  assert.equal(usages.length, 1);
  assert.deepEqual(usages[0].usage, { input_tokens: 7, output_tokens: 0 });
  assert.equal(typeof usages[0].ms, 'number');
});

test('openAIEmbeddings reports failures to onUsage and rethrows', async () => {
  const usages = [];
  await assert.rejects(openAIEmbeddings(['a'], { apiKey: 'sk-x', request: reply({}, 401), onUsage: u => usages.push(u) }),
    /recusou a chave/);
  assert.equal(usages.length, 1);
  assert.deepEqual(usages[0].usage, {});
  assert.ok(usages[0].error);
});

test('openAIEmbeddings rejects more than 100 inputs and a short response', async () => {
  await assert.rejects(openAIEmbeddings(Array(101).fill('x'), { apiKey: 'sk-x', request: reply({}) }));
  await assert.rejects(openAIEmbeddings(['a', 'b'], { apiKey: 'sk-x',
    request: reply({ usage: {}, data: [{ index: 0, embedding: [1] }] }) }), /indexar/);
});

test('embedding price and usage kind', () => {
  assert.equal(usageCost('text-embedding-3-small', 1_000_000, 0), 0.02);
  assert.ok(usageKinds.some(([kind]) => kind === 'kb-index'));
});
