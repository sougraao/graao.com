// Lives como módulo próprio nas permissões: comandos, dados, página pública e migração de quem já tinha Sites.
import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleOfRecord, subAccountModules } from '../ui/agency-data.js';
import { requireWorkspaceCommand, workspaceView } from '../authorization.mjs';
import { blankAgency, hydrateAgency } from '../agency-model.mjs';
import { seed, execute } from '../model.mjs';

const access = modules => ({ modules, production: false });

test('Lives é um módulo da subconta, com os registros e os comandos das lives', () => {
  assert.ok(subAccountModules.some(([key, label]) => key === 'lives' && label === 'Lives'));
  assert.equal(moduleOfRecord.liveSessions, 'lives');
  assert.equal(moduleOfRecord.liveSuperchats, 'lives');
  const command = { type: 'live-superchat-create', id: 'x', data: {} };
  assert.throws(() => requireWorkspaceCommand(access(['sites']), command), /permissão/);
  assert.doesNotThrow(() => requireWorkspaceCommand(access(['lives']), command));
  assert.throws(() => requireWorkspaceCommand(access(['sites']), { type: 'save', key: 'liveSessions', data: {} }), /permissão/);
});

test('Quem não tem Lives não recebe as lives; quem tem só Lives não recebe os sites', () => {
  const s = seed();
  execute(s, { type: 'save', key: 'liveSessions', data: { title: 'Live', youtubeUrl: 'dQw4w9WgXcQ' } });
  s.forms.push({ id: 'f1', name: 'Contato', kind: 'form', fields: [] });
  const sitesOnly = workspaceView(access(['sites']), s).state;
  assert.equal(sitesOnly.liveSessions.length, 0);
  assert.ok(sitesOnly.forms.length > 0);
  const livesOnly = workspaceView(access(['lives']), s).state;
  assert.equal(livesOnly.liveSessions.length, 1);
  assert.equal(livesOnly.forms.length, 0);
});

test('Quem já tinha Sites ganha Lives uma vez; tirar Lives depois fica valendo', () => {
  const agency = blankAgency();
  agency.users = [
    { id: 'u1', first: 'Ana', last: 'S', role: 'Account User', permissions: ['contacts', 'sites'] },
    { id: 'u2', first: 'Bia', last: 'L', role: 'Account User', permissions: ['contacts'] },
    { id: 'u3', first: 'Caio', last: 'D', role: 'Account User', permissions: null }
  ];
  agency.plans = [{ id: 'p1', name: 'Plano', modules: ['sites', 'marketing'] }, { id: 'p2', name: 'Sem sites', modules: ['contacts'] }];
  hydrateAgency(agency, 'agency-x');
  assert.deepEqual(agency.users[0].permissions, ['contacts', 'sites', 'lives']);
  assert.deepEqual(agency.users[1].permissions, ['contacts']);
  assert.equal(agency.users[2].permissions, null, 'acesso a tudo continua acesso a tudo');
  assert.deepEqual(agency.plans[0].modules, ['sites', 'marketing', 'lives']);
  assert.deepEqual(agency.plans[1].modules, ['contacts']);

  agency.users[0].permissions = ['contacts', 'sites'];
  hydrateAgency(agency, 'agency-x');
  assert.deepEqual(agency.users[0].permissions, ['contacts', 'sites'], 'a migração não roda de novo');
});
