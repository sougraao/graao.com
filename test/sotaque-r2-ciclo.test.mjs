import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { applyLifecycle, lifecycleXml } from '../scripts/sotaque-r2-ciclo.mjs';

const credentials = { accountId: 'a'.repeat(32), accessKeyId: 'chave-teste', secretAccessKey: 'segredo-teste', bucket: 'sotaque-teste' };

test('ciclo do R2: aluno/ 90 dias e tutor/ 30 dias, assinado e com Content-MD5', async () => {
  const calls = [];
  await applyLifecycle({ ...credentials, request: async (url, options) => { calls.push({ url, options }); return new Response(null, { status: 200 }); } });
  const [{ url, options }] = calls;
  assert.equal(url, `https://${'a'.repeat(32)}.r2.cloudflarestorage.com/sotaque-teste?lifecycle=`);
  assert.equal(options.method, 'PUT');
  assert.match(options.body, /<Prefix>aluno\/<\/Prefix>.*<Days>90<\/Days>.*<Prefix>tutor\/<\/Prefix>.*<Days>30<\/Days>/);
  assert.equal(options.headers['content-md5'], createHash('md5').update(lifecycleXml()).digest('base64'));
  assert.match(options.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=chave-teste\/.*SignedHeaders=content-md5;content-type;host;/);
});

test('ciclo do R2: recusa e variáveis faltando viram mensagem curta, sem segredo', async () => {
  await assert.rejects(applyLifecycle({ ...credentials, request: async () => new Response('x', { status: 403 }) }), /HTTP 403/);
  await assert.rejects(applyLifecycle({ ...credentials, bucket: '' }), /SOTAQUE_R2_BUCKET/);
});
