// Menções no Chat interno (08/12), como nos comentários da Produção: @pessoa avisa quem foi citado, #tela cita uma
// ferramenta da subconta e #D-0001 cita uma demanda. A lista de pessoas é de quem lê o Chat interno da subconta, e cada
// um só cita o que pode abrir: quem não tem a Produção não vê nem cita demandas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { presetFlows } from '../ui/production-data.js';
import { mentionToken } from '../ui/mention-format.js';
import { startBilling } from './helpers/abacate.mjs';

const due = '2027-12-15T13:00:00.000Z';

async function setup(t) {
  const b = await startBilling(t);
  await b.state();
  b.store.change('demo', s => { s.productionFlows = presetFlows(); });
  await b.send('/api/agency/action', { type: 'profile', data: { first: 'Dona', last: 'Ana', email: 'ana@example.test', handle: 'ana' } });
  const user = async (first, role, extra = {}) => (await b.send('/api/agency/action', { type: 'save', key: 'users', data: { first, last: 'Equipe', email: `${first.toLowerCase()}${Math.random()}@example.test`, role, ...extra } })).body.result;
  const as = id => (id ? { 'X-Go-User': id } : {});
  const say = (body, userId, extra = {}) => b.send('/api/action?workspace=demo', { type: 'team-message', data: { body, ...extra } }, as(userId));
  const saved = await b.send('/api/action?workspace=demo', { type: 'demand-save', data: { title: 'Banner', flowId: 'flow-general', due } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const demand = b.store.load('demo').demands.find(d => d.id === saved.body.id);
  // A fila de avisos é processada logo depois do comando: guarda cada aviso de menção no momento em que é gravado.
  const queued = new Map();
  const change = b.store.change.bind(b.store);
  b.store.change = (id, mutate) => change(id, s => {
    const out = mutate(s);
    for (const item of s.workflowOutbox || []) if (item.kind === 'chat-push') queued.set(`${item.tag}:${item.personId}`, { ...item });
    return out;
  });
  const notices = () => [...queued.values()];
  const last = () => b.store.load('demo').teamMessages.at(-1);
  // Só o Chat interno, sem a Produção e sem as conversas com clientes: a designer do pedido de 03/12.
  const diana = await user('Diana', 'Account User', { accounts: ['demo'], permissionMode: 'restricted', permissions: ['team-chat'] });
  return { b, user, as, say, demand, notices, last, diana };
}

test('menção no Chat interno vira marca e avisa quem foi citado', async t => {
  const { user, say, demand, notices, last } = await setup(t);
  const bia = await user('Bia', 'Agency User');
  const sent = await say(`@bia veja a #${demand.code} e #calendarios`);
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.equal(last().body, `${mentionToken({ kind: 'pessoa', target: bia }, 'bia')} veja a ${mentionToken({ kind: 'demanda', target: `demo/${demand.id}` }, `${demand.code} Banner`)} e ${mentionToken({ kind: 'tela', target: 'calendars@demo' }, 'Calendários')}`);
  const [notice] = notices();
  assert.equal(notice.personId, bia);
  assert.equal(notice.title, 'Dona Ana mencionou você no Chat interno');
  assert.equal(notice.body, `@bia veja a #${demand.code} Banner e #Calendários`);
  assert.equal(notice.url, '/app?workspace=demo#conversations');
  assert.equal(notice.tag, `chat-${last().id}`);
});

test('quem só tem o Chat interno abre a lista de menções do chat, sem as demandas', async t => {
  const { b, as, diana, user } = await setup(t);
  const caio = await user('Caio', 'Account User', { accounts: ['demo'], permissionMode: 'restricted', permissions: ['conversations'] });
  const dir = await b.send('/api/mentions/directory?scope=demo&for=chat', undefined, as(diana));
  assert.equal(dir.status, 200, JSON.stringify(dir.body));
  const ids = dir.body.people.map(p => p.id);
  assert.ok(ids.includes('owner') && ids.includes(diana), JSON.stringify(ids));
  assert.ok(!ids.includes(caio), 'Caio não lê o Chat interno');
  assert.deepEqual(dir.body.demands, []);
  assert.ok(!dir.body.screens.some(s => s.key === 'production'));
  // A lista dos comentários da Produção continua pedindo a Produção.
  assert.equal((await b.send('/api/mentions/directory?scope=demo', undefined, as(diana))).status, 403);
  // Quem não lê o Chat interno não abre a lista do chat.
  assert.equal((await b.send('/api/mentions/directory?scope=demo&for=chat', undefined, as(caio))).status, 403);
});

test('a lista do chat traz as demandas para quem tem a Produção', async t => {
  const { b, demand } = await setup(t);
  const dir = await b.send('/api/mentions/directory?scope=demo&for=chat');
  assert.equal(dir.status, 200);
  assert.deepEqual(dir.body.demands.map(d => d.code), [demand.code]);
});

test('sem a Produção a demanda fica texto, e a menção à pessoa vale', async t => {
  const { say, demand, notices, last, diana } = await setup(t);
  await say(`@ana olha a #${demand.code}`, diana);
  assert.equal(last().body, `${mentionToken({ kind: 'pessoa', target: 'owner' }, 'ana')} olha a #${demand.code}`);
  assert.equal(last().author, 'Diana Equipe');
  assert.deepEqual(notices().map(n => [n.personId, n.title]), [['owner', 'Diana Equipe mencionou você no Chat interno']]);
});

test('pessoa que não lê o Chat interno fica texto e não recebe aviso', async t => {
  const { user, say, notices, last } = await setup(t);
  await user('Caio', 'Account User', { accounts: ['demo'], permissionMode: 'restricted', permissions: ['conversations'] });
  await say('@caio veja');
  assert.equal(last().body, '@caio veja');
  assert.deepEqual(notices(), []);
});

test('quem se menciona não recebe aviso', async t => {
  const { say, notices, last } = await setup(t);
  await say('@ana lembrar');
  assert.equal(last().body, `${mentionToken({ kind: 'pessoa', target: 'owner' }, 'ana')} lembrar`);
  assert.deepEqual(notices(), []);
});

test('lista de menções mandada pelo navegador é descartada', async t => {
  const { user, say, notices } = await setup(t);
  const bia = await user('Bia', 'Agency User');
  await say('sem menção', '', { mentions: [bia] });
  assert.deepEqual(notices(), []);
});

test('marca forjada para quem não lê o chat vira texto', async t => {
  const { user, say, notices, last } = await setup(t);
  const caio = await user('Caio', 'Account User', { accounts: ['demo'], permissionMode: 'restricted', permissions: ['conversations'] });
  await say(`${mentionToken({ kind: 'pessoa', target: caio }, 'caio')} oi`);
  assert.equal(last().body, 'caio oi');
  assert.deepEqual(notices(), []);
});

test('no máximo 10 avisos por mensagem', async t => {
  const { user, say, notices } = await setup(t);
  const names = ['Ari', 'Bea', 'Cid', 'Duda', 'Eva', 'Fabi', 'Gil', 'Hugo', 'Ivo', 'Jade', 'Kai', 'Lia'];
  for (const name of names) await user(name, 'Agency User');
  await say(names.map(n => `@${n.toLowerCase()}`).join(' '));
  assert.equal(notices().length, 10);
});

test('a mensagem do chat mostra as menções como pílulas e o aviso de automação fica texto', async () => {
  const { teamContent } = await import('../ui/inbox.js');
  const body = `${mentionToken({ kind: 'pessoa', target: 'owner' }, 'ana')} <b>veja</b> ${mentionToken({ kind: 'tela', target: 'calendars@demo' }, 'Calendários')}`;
  const html = teamContent({ author: 'Bia', body });
  assert.match(html, /<button type="button" class="mention mention-pessoa" data-mention="pessoa:owner"/);
  assert.match(html, /<a class="mention mention-tela" data-mention="tela:calendars@demo"[^>]*href="\/app\?workspace=demo#/);
  assert.match(html, /&lt;b&gt;veja&lt;\/b&gt;/);
  const notice = teamContent({ author: 'Automação', kind: 'automation', body });
  assert.doesNotMatch(notice, /class="mention/);
  assert.match(notice, /@\[ana\]\(pessoa:owner\)/);
});
