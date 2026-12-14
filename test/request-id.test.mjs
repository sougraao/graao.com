// X-Request-Id em toda resposta (x-vercel-id quando existe) e HSTS só em https.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { makeServer } from '../server.mjs';
import { requestIdOf } from '../request-id.mjs';
import { createSqliteStore } from '../storage.mjs';

async function serve(t) {
  const { server, host, ready } = makeServer({ store: createSqliteStore(':memory:'), auth: null, allowLocalAccess: true, port: 0, socialScheduler: false });
  await ready;
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const port = server.address().port;
  return (path, headers = {}) => new Promise((ok, fail) => {
    const req = request({ host, port, path, headers: { host: `${host}:${port}`, ...headers } }, res => { let body = ''; res.on('data', c => body += c); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body })); });
    req.on('error', fail); req.end();
  });
}

test('every response carries X-Request-Id; x-vercel-id is reused', async t => {
  const get = await serve(t);
  for (const path of ['/api/versao', '/api/state?workspace=demo', '/nao-existe']) {
    const r = await get(path);
    assert.match(r.headers['x-request-id'], /^[0-9a-f]{12}$/, path);
  }
  const first = await get('/api/versao'), second = await get('/api/versao');
  assert.notEqual(first.headers['x-request-id'], second.headers['x-request-id'], 'each request gets its own code');
  const failed = await get('/nao-existe');
  assert.equal(failed.status, 404);
  assert.equal(JSON.parse(failed.body).requestId, failed.headers['x-request-id']);
});

test('x-vercel-id is reused only on Vercel and only when plain', async t => {
  const req = id => ({ headers: { 'x-vercel-id': id } });
  assert.equal(requestIdOf(req('gru1::abcde-1234'), true), 'gru1::abcde-1234');
  for (const junk of ['a b]x', 'x'.repeat(65), 'café', '']) assert.match(requestIdOf(req(junk), true), /^[0-9a-f]{12}$/, junk);
  assert.match(requestIdOf(req('gru1::abcde-1234'), false), /^[0-9a-f]{12}$/, 'off Vercel the client does not choose the id');
  const get = await serve(t);
  const r = await get('/api/versao', { 'x-vercel-id': 'gru1::abcde-1234' });
  assert.match(r.headers['x-request-id'], /^[0-9a-f]{12}$/);
});

test('HSTS only over https', async t => {
  const get = await serve(t);
  assert.equal((await get('/api/versao')).headers['strict-transport-security'], undefined);
  assert.equal((await get('/api/versao', { 'x-forwarded-proto': 'http' })).headers['strict-transport-security'], undefined);
  assert.equal((await get('/api/versao', { 'x-forwarded-proto': 'https' })).headers['strict-transport-security'], 'max-age=31536000');
  assert.equal((await get('/api/versao', { 'x-forwarded-proto': 'https,http' })).headers['strict-transport-security'], 'max-age=31536000');
});
