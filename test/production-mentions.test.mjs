import test from 'node:test';
import assert from 'node:assert/strict';
import { presetFlows } from '../ui/production-data.js';
import { startBilling } from './helpers/abacate.mjs';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';

// Spec 5.6 e 5.7: o comentário chega conferido e quem foi mencionado recebe um aviso.
const due = '2027-12-15T13:00:00.000Z';

async function setup(t) {
  const b = await startBilling(t);
  await b.state();
  b.store.change('demo', s => { s.productionFlows = presetFlows(); });
  await b.send('/api/agency/action', { type: 'profile', data: { first: 'Dona', last: 'Ana', email: 'ana@example.test', handle: 'ana' } });
  const user = async (first, role, extra = {}) => (await b.send('/api/agency/action', { type: 'save', key: 'users', data: { first, last: 'Equipe', email: `${first.toLowerCase()}${Math.random()}@example.test`, role, ...extra } })).body.result;
  const action = (body, headers) => b.send('/api/action?workspace=demo', body, headers);
  const saved = await action({ type: 'demand-save', data: { title: 'Post de Natal', flowId: 'flow-general', due } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const demandId = saved.body.id;
  const comment = (data, headers) => action({ type: 'demand-comment', id: demandId, data }, headers);
  // A fila de avisos é processada logo depois do comando: guarda cada aviso de menção no momento em que é gravado.
  const queued = new Map();
  const change = b.store.change.bind(b.store);
  b.store.change = (id, mutate) => change(id, s => {
    const out = mutate(s);
    for (const item of s.workflowOutbox || []) if (item.kind === 'production-push' && String(item.tag).startsWith('mention-')) queued.set(`${item.tag}:${item.personId}`, { ...item });
    return out;
  });
  const mentions = () => [...queued.values()];
  const lastComment = () => b.store.load('demo').demands.find(d => d.id === demandId).comments.at(-1);
  return { b, user, comment, mentions, lastComment };
}

test('menção a Bia no comentário vira marca e avisa a Bia', async t => {
  const { user, comment, mentions, lastComment } = await setup(t);
  const bia = await user('Bia', 'Agency User');
  const sent = await comment({ text: '@bia veja' });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.equal(lastComment().text, `@[bia](pessoa:${bia}) veja`);
  const [notice] = mentions();
  assert.equal(notice.personId, bia);
  assert.equal(notice.title, 'Dona Ana mencionou você: Post de Natal');
  assert.match(notice.url, /#production\//);
  assert.equal(notice.tag, `mention-${lastComment().id}`);
});

test('quem se menciona não recebe aviso', async t => {
  const { comment, mentions, lastComment } = await setup(t);
  await comment({ text: '@ana lembrar' });
  assert.equal(lastComment().text, '@[ana](pessoa:owner) lembrar');
  assert.deepEqual(mentions(), []);
});

test('pessoa sem a Produção na subconta fica texto e não recebe aviso', async t => {
  const { user, comment, mentions, lastComment } = await setup(t);
  await user('Caio', 'Account User', { accounts: ['demo'] });
  await comment({ text: '@caio veja' });
  assert.equal(lastComment().text, '@caio veja');
  assert.deepEqual(mentions(), []);
});

test('lista de menções mandada pelo navegador é descartada', async t => {
  const { user, comment, mentions } = await setup(t);
  const bia = await user('Bia', 'Agency User');
  await comment({ text: 'sem menção', mentions: [bia] });
  assert.deepEqual(mentions(), []);
});

test('no máximo 10 avisos por comentário', async t => {
  const { user, comment, mentions } = await setup(t);
  const names = ['Ari', 'Bea', 'Cid', 'Duda', 'Eva', 'Fabi', 'Gil', 'Hugo', 'Ivo', 'Jade', 'Kai', 'Lia'];
  for (const name of names) await user(name, 'Agency User');
  await comment({ text: names.map(n => `@${n.toLowerCase()}`).join(' ') });
  assert.equal(mentions().length, 10);
});

test('o aviso leva o nome do perfil de quem comenta, não o nome do login', async t => {
  // No login real, a sessão do dono pode vir só com o e-mail como nome; o comentário mostra o nome do perfil.
  const owner = { id: 'dono-login', email: 'login@exemplo.test', name: 'login@exemplo.test' };
  const auth = { user: async () => owner, hasSession: () => true, session: async () => owner };
  const store = createSqliteStore(':memory:');
  const { server, host } = makeServer({ allowLocalAccess: false, auth, agencyOwnerId: owner.id, store, port: 0, socialScheduler: false });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const send = async (path, body) => {
    const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  await fetch(`${base}/api/agency`);
  assert.equal((await send('/api/agency/action', { type: 'profile', data: { first: 'Dona', last: 'Ana', email: 'ana@example.test', handle: 'ana' } })).status, 200);
  const bia = (await send('/api/agency/action', { type: 'save', key: 'users', data: { first: 'Bia', last: 'Equipe', email: 'bia@example.test', role: 'Agency User' } })).body.result;
  await store.change('demo', s => { s.productionFlows = presetFlows(); });
  const saved = await send('/api/action?workspace=demo', { type: 'demand-save', data: { title: 'Post de Natal', flowId: 'flow-general', due } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const queued = [];
  const change = store.change.bind(store);
  store.change = (id, mutate) => change(id, s => {
    const out = mutate(s);
    for (const item of s.workflowOutbox || []) if (String(item.tag).startsWith('mention-') && !queued.some(q => q.tag === item.tag)) queued.push({ ...item });
    return out;
  });
  const sent = await send('/api/action?workspace=demo', { type: 'demand-comment', id: saved.body.id, data: { text: '@bia veja' } });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.equal(queued.length, 1);
  assert.equal(queued[0].personId, bia);
  assert.equal(queued[0].title, 'Dona Ana mencionou você: Post de Natal');
});
