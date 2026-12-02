import test from 'node:test';
import assert from 'node:assert/strict';
import { blankAgency, userAccess } from '../agency-model.mjs';
import { checkMentions, mentionDirectory } from '../mentions.mjs';

// Spec 5.6: conferência das menções no servidor, com as permissões de quem escreve.
function fixture({ luizProduction = true } = {}) {
  const agency = blankAgency();
  Object.assign(agency.profile, { first: 'Ana', last: 'Dona', name: 'Ana Dona', handle: 'ana' });
  agency.users.push(
    { id: 'u-luiz', first: 'Luiz', last: 'Costa', role: 'Agency User', handle: 'luiz', ...(luizProduction ? {} : { permissionMode: 'restricted', permissions: ['contacts'] }) },
    { id: 'u-bia', first: 'Bia', last: 'Lima', role: 'Account User', accounts: ['w1'], production: true, handle: 'bia' }
  );
  agency.accounts = {
    w1: { name: 'Soci', status: 'Active', handle: 'soci' },
    w2: { name: 'Lumière', status: 'Active', handle: 'lumiere' },
    w3: { name: 'Antiga', status: 'Closed', handle: 'antiga', trash: { at: '2026-11-01T00:00:00.000Z' } }
  };
  const workspaces = [{ id: 'w1', name: 'Soci' }, { id: 'w2', name: 'Lumière' }, { id: 'w3', name: 'Antiga' }];
  return { agency, workspaces };
}
const owner = agency => ({ ...userAccess(agency, ''), userId: '' });
const as = (agency, id) => ({ ...userAccess(agency, id), userId: id });
const labels = { 'demanda:w1/d1': 'D-0001 Banner' };
const recordLabel = async (kind, workspace, id) => labels[`${kind}:${workspace}/${id}`] ?? (kind === 'demanda' ? `D-9 ${workspace}` : null);
const chat = (agency, who, workspaces) => mentionDirectory({ agency, who, workspaces, scope: 'agency' });
const check = (text, directory, extra = {}) => checkMentions(text, { directory, recordLabel, ...extra });

test('no chat, o dono menciona pessoa e cliente pela forma curta', async () => {
  const { agency, workspaces } = fixture();
  const out = await check('Fale com @luiz sobre @soci', chat(agency, owner(agency), workspaces));
  assert.equal(out.text, 'Fale com @[luiz](pessoa:u-luiz) sobre @[soci](cliente:w1)');
  assert.deepEqual(out.people, ['u-luiz']);
  assert.deepEqual(out.refs, ['pessoa:u-luiz', 'cliente:w1']);
});

test('no chat, Bia não menciona cliente que não abre nem subconta na lixeira', async () => {
  const { agency, workspaces } = fixture();
  const dir = chat(agency, as(agency, 'u-bia'), workspaces);
  assert.deepEqual(dir.clients.map(c => c.id), ['w1']);
  assert.ok(dir.screens.every(s => s.scope === 'account'), 'funÃ§Ã£o de conta nÃ£o cita telas da agÃªncia');
  assert.equal((await check('#minhas-demandas', dir)).text, '#minhas-demandas');
  assert.equal((await check('@lumiere', dir)).text, '@lumiere');
  assert.equal((await check('@[x](cliente:w3)', dir)).text, 'x');
  assert.equal((await check('@[x](cliente:w3)', chat(agency, owner(agency), workspaces))).text, 'x');
});

test('rótulo de pessoa vira o identificador atual', async () => {
  const { agency, workspaces } = fixture();
  assert.equal((await check('@[luizinho](pessoa:u-luiz)', chat(agency, owner(agency), workspaces))).text, '@[luiz](pessoa:u-luiz)');
});

test('#tela de subconta no chat vale só com um cliente na mensagem', async () => {
  const { agency, workspaces } = fixture();
  const dir = chat(agency, owner(agency), workspaces);
  assert.equal((await check('#producao da @soci', dir)).text, '#[Produção](tela:production@w1) da @[soci](cliente:w1)');
  assert.equal((await check('#producao de @soci e @lumiere', dir)).text, '#producao de @[soci](cliente:w1) e @[lumiere](cliente:w2)');
  assert.equal((await check('#producao', dir)).text, '#producao');
  assert.equal((await check('#minhas-demandas', dir)).text, '#[Minhas demandas](tela:agency/my-demands)');
});

test('no comentário, cliente fica texto e #D-0001 vira a demanda da subconta', async () => {
  const { agency } = fixture();
  const state = { demands: [{ id: 'd1', code: 'D-0001', title: 'Banner' }] };
  const dir = mentionDirectory({ agency, who: owner(agency), scope: 'w1', state });
  assert.equal((await check('@soci', dir)).text, '@soci');
  assert.equal((await check('#D-0001', dir)).text, '#[D-0001 Banner](demanda:w1/d1)');
  assert.equal((await check('#producao', dir)).text, '#[Produção](tela:production@w1)');
  assert.equal((await check('#minhas-demandas', dir)).text, '#minhas-demandas');
});

test('no comentário, @luiz só vira menção se ele tem a Produção na subconta', async () => {
  const state = { demands: [] };
  const yes = fixture();
  const withProduction = await check('@luiz', mentionDirectory({ agency: yes.agency, who: owner(yes.agency), scope: 'w1', state }));
  assert.equal(withProduction.text, '@[luiz](pessoa:u-luiz)');
  assert.deepEqual(withProduction.people, ['u-luiz']);
  const no = fixture({ luizProduction: false });
  const without = await check('@luiz', mentionDirectory({ agency: no.agency, who: owner(no.agency), scope: 'w1', state }));
  assert.equal(without.text, '@luiz');
  assert.deepEqual(without.people, []);
});

test('registro que não existe mais vira texto', async () => {
  const { agency, workspaces } = fixture();
  assert.equal((await check('#[x](demanda:w1/zz)', chat(agency, owner(agency), workspaces), { recordLabel: async () => null })).text, 'x');
});

test('marcas de registro de no máximo 5 subcontas por mensagem', async () => {
  const { agency } = fixture();
  const workspaces = ['w1', 'w2', 'w4', 'w5', 'w6', 'w7'].map(id => ({ id, name: id }));
  for (const w of workspaces) agency.accounts[w.id] ??= { name: w.id, status: 'Active', handle: `c-${w.id}` };
  const dir = chat(agency, owner(agency), workspaces);
  const text = workspaces.map(w => `#[x](demanda:${w.id}/d)`).join(' ');
  const out = await check(text, dir);
  assert.equal(out.text, `${workspaces.slice(0, 5).map(w => `#[D-9 ${w.id}](demanda:${w.id}/d)`).join(' ')} x`);
});

test('menção dentro de código sai igual à entrada', async () => {
  const { agency, workspaces } = fixture();
  const dir = chat(agency, owner(agency), workspaces);
  for (const text of ['`@luiz`', '```\n@[luiz](pessoa:u-luiz)\n```']) {
    const out = await check(text, dir);
    assert.equal(out.text, text);
    assert.deepEqual(out.people, []);
  }
});
