import test from 'node:test';
import assert from 'node:assert/strict';
import { presetFlows } from '../ui/production-data.js';
import { startBilling } from './helpers/abacate.mjs';

// Spec 5.4 e 5.5: diretório para as sugestões e cartões das menções, com o acesso de quem pede.
const hour = 3_600_000;
const row = (workspace, demand, extra = {}) => ({ key: `${workspace}:${demand}`, agency_id: 'agency', workspace_id: workspace, demand_id: demand, code: 'D-0001', title: 'Banner',
  flow_id: 'flow-general', flow_name: 'Demanda avulsa', kind: 'general', step_id: 'gen-producao', step_name: 'Produção', phase: 'doing', person_id: 'owner', owner_id: 'owner',
  step_due: new Date(Date.now() + 3 * 24 * hour).toISOString(), due: new Date(Date.now() + 5 * 24 * hour).toISOString(), post_status: '', closed_at: null, updated_at: new Date().toISOString(), ...extra });

async function setup(t) {
  const b = await startBilling(t);
  await b.state();
  b.store.change('demo', s => { s.productionFlows = presetFlows(); });
  const user = async (first, role, extra = {}) => (await b.send('/api/agency/action', { type: 'save', key: 'users', data: { first, last: 'Teste', email: `${first.toLowerCase()}${Math.random()}@example.test`, role, ...extra } })).body.result;
  const outra = (await b.send('/api/agency/accounts', { name: 'Outra Loja' })).body.result;
  const loads = [];
  const load = b.store.load.bind(b.store);
  b.store.load = id => { loads.push(id); return load(id); };
  const subLoads = () => loads.filter(id => id !== 'agency' && !id.startsWith('_'));
  const cards = (refs, { detail = false, headers = {} } = {}) => b.send(`/api/mentions/cards?refs=${refs.map(encodeURIComponent).join(',')}${detail ? '&detail=1' : ''}`, undefined, headers);
  return { b, user, outra, loads, subLoads, cards };
}

test('diretório da agência: o dono vê pessoas e clientes com identificador; Account User só as subcontas dele', async t => {
  const { b, user, outra } = await setup(t);
  const bia = await user('Bia', 'Account User', { accounts: ['demo'], production: true });
  const mine = await b.send('/api/mentions/directory?scope=agency');
  assert.equal(mine.status, 200, JSON.stringify(mine.body));
  assert.ok(mine.body.people.some(p => p.id === 'owner' && p.handle));
  assert.ok(mine.body.people.some(p => p.id === bia && p.handle === 'bia'));
  assert.deepEqual(mine.body.clients.map(c => c.id).sort(), ['demo', outra].sort());
  assert.ok(mine.body.clients.every(c => c.handle));
  const hers = await b.send('/api/mentions/directory?scope=agency', undefined, { 'X-Go-User': bia });
  assert.equal(hers.status, 200);
  assert.deepEqual(hers.body.clients.map(c => c.id), ['demo']);
  assert.ok(hers.body.screens.every(s => s.scope === 'account'), 'sem telas da agência para função de conta');
});

test('diretório da subconta pede a Produção e traz as demandas', async t => {
  const { b, user } = await setup(t);
  const caio = await user('Caio', 'Account User', { accounts: ['demo'] });
  assert.equal((await b.send('/api/mentions/directory?scope=demo', undefined, { 'X-Go-User': caio })).status, 403);
  const saved = await b.send('/api/action?workspace=demo', { type: 'demand-save', data: { title: 'Banner', flowId: 'flow-general', due: '2027-12-15T13:00:00.000Z' } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const dir = await b.send('/api/mentions/directory?scope=demo');
  assert.equal(dir.status, 200);
  assert.deepEqual(dir.body.demands.map(d => d.title), ['Banner']);
  assert.deepEqual(dir.body.clients, []);
  assert.ok(dir.body.people.some(p => p.id === 'owner'));
});

test('cartões de pessoa, cliente, tela e demanda não abrem nenhuma subconta', async t => {
  const { b, user, subLoads, cards } = await setup(t);
  const bia = await user('Bia', 'Account User', { accounts: ['demo'], production: true });
  await b.store.productionUpsert([row('demo', 'd1', { person_id: bia })]);
  const refs = [`pessoa:${bia}|bia`, 'cliente:demo|demo', 'tela:production@demo|Produção', 'tela:agency/my-demands|Minhas demandas', 'demanda:demo/d1|D-0001 Banner'];
  const before = subLoads().length;
  const light = await cards(refs);
  const full = await cards(refs, { detail: true });
  assert.equal(subLoads().length, before, JSON.stringify(subLoads()));
  assert.equal(light.status, 200, JSON.stringify(light.body));
  assert.equal(light.body[`pessoa:${bia}`].label, 'bia');
  assert.equal(light.body[`pessoa:${bia}`].card, undefined);
  assert.equal(light.body['tela:production@demo'].label, 'Produção');
  assert.equal(light.body['demanda:demo/d1'].label, 'D-0001 Banner');
  const person = full.body[`pessoa:${bia}`].card;
  assert.equal(person.name, 'Bia Teste');
  assert.equal(person.turn, 1);
  assert.equal(person.teamUrl, '/app#agency/settings/users');
  assert.equal(full.body['cliente:demo'].card.url, '/app?workspace=demo#dashboard');
  assert.equal(full.body['cliente:demo'].card.open, 1);
  assert.equal(full.body['demanda:demo/d1'].card.step, 'Produção');
  assert.equal(full.body['demanda:demo/d1'].card.url, '/app?workspace=demo#production/d1');
  assert.equal(full.body['tela:agency/my-demands'].card.url, '/app#agency/my-demands');
});

test('cartão de post com detalhe abre a subconta uma vez', async t => {
  const { b, subLoads, cards } = await setup(t);
  b.store.change('demo', s => { s.socialPosts.push({ id: 'p1', summary: 'Natal chegando', status: 'draft', scheduleDate: '2027-12-20T12:00:00.000Z', accountIds: [] }); });
  const before = subLoads().length;
  const light = await cards(['post:demo/p1|Natal']);
  assert.equal(light.body['post:demo/p1'].label, 'Natal');
  assert.equal(subLoads().length, before);
  const full = await cards(['post:demo/p1|Natal', 'post:demo/zz|Velho'], { detail: true });
  assert.equal(subLoads().filter(id => id === 'demo').length, 1);
  assert.equal(full.body['post:demo/p1'].card.text, 'Natal chegando');
  assert.deepEqual(full.body['post:demo/zz'], { label: 'Velho', deleted: true });
});

test('cartão de pessoa só leva o link da Equipe para quem tem configurações', async t => {
  const { user, cards } = await setup(t);
  const davi = await user('Davi', 'Agency User');
  const seen = await cards(['pessoa:owner|dono'], { detail: true, headers: { 'X-Go-User': davi } });
  assert.equal(seen.status, 200);
  assert.ok(seen.body['pessoa:owner'].card);
  assert.equal(seen.body['pessoa:owner'].card.teamUrl, undefined);
});

test('cliente fora do acesso e pessoa desconhecida voltam null', async t => {
  const { user, outra, cards } = await setup(t);
  const bia = await user('Bia', 'Account User', { accounts: ['demo'], production: true });
  const seen = await cards([`cliente:${outra}|outra`, 'pessoa:u-nada|x', `tela:production@${outra}|Produção`], { headers: { 'X-Go-User': bia } });
  assert.equal(seen.status, 200);
  assert.equal(seen.body[`cliente:${outra}`], null);
  assert.equal(seen.body['pessoa:u-nada'], null);
  assert.equal(seen.body[`tela:production@${outra}`], null);
});

test('demanda excluída volta riscada com o rótulo pedido', async t => {
  const { cards } = await setup(t);
  const seen = await cards(['demanda:demo/sumiu|D-0001 Banner antigo']);
  assert.deepEqual(seen.body['demanda:demo/sumiu'], { label: 'D-0001 Banner antigo', deleted: true });
});

test('mais de 30 menções num pedido: 400', async t => {
  const { cards } = await setup(t);
  const seen = await cards(Array.from({ length: 31 }, (_, i) => `pessoa:u${i}|x`));
  assert.equal(seen.status, 400);
  assert.equal(seen.body.error, 'Peça no máximo 30 menções por vez.');
});
