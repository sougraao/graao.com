import test from 'node:test';
import assert from 'node:assert/strict';
import { blankAgency, hydrateAgency, executeAgency } from '../agency-model.mjs';
import { requireAgencyCommand } from '../authorization.mjs';

const run = (agency, type, id, data) => executeAgency(agency, { type, id, data }, { actor: 'Ana' });
const step = (id, name, phase, days = 1, marker = '') => ({ id, name, phase, days, marker });
const generalSteps = () => [step('a', 'Briefing', 'todo'), step('b', 'Produção', 'doing', 3), step('c', 'Revisão', 'doing'), step('d', 'Entregue', 'done', 0)];
const rejects = (fn, pattern) => assert.throws(fn, error => error.status === 400 && pattern.test(error.message));
const postFlow = agency => agency.productionFlows.find(f => f.id === 'flow-post');

test('Agência nova e antiga recebem os dois modelos', () => {
  assert.equal(blankAgency().productionFlows.length, 2);
  assert.equal(blankAgency().productionFlowsVersion, 'preset-1');
  assert.deepEqual(blankAgency().productionPush, []);
  const old = blankAgency();
  delete old.productionFlows; delete old.productionFlowsVersion; delete old.productionPush;
  const hydrated = hydrateAgency(old, 'agency');
  assert.deepEqual(hydrated.productionFlows.map(f => f.id), ['flow-post', 'flow-general']);
  assert.equal(hydrated.productionFlowsVersion, 'preset-1');
  assert.deepEqual(hydrated.productionPush, []);
});

test('Cria, edita e arquiva; a versão muda a cada gravação', () => {
  const agency = blankAgency();
  const versions = [agency.productionFlowsVersion];
  const id = run(agency, 'production-flow-save', undefined, { name: '  Vídeo  ', kind: 'general', steps: generalSteps() });
  versions.push(agency.productionFlowsVersion);
  const created = agency.productionFlows.find(f => f.id === id);
  assert.equal(created.name, 'Vídeo');
  assert.equal(created.archived, false);
  assert.equal(agency.productionFlows.length, 3);
  const steps = generalSteps(); steps.splice(2, 0, { name: 'Nova', phase: 'doing', days: 2 });
  assert.equal(run(agency, 'production-flow-save', id, { name: 'Vídeo 2', steps }), id);
  versions.push(agency.productionFlowsVersion);
  const edited = agency.productionFlows.find(f => f.id === id);
  assert.equal(edited.kind, 'general');
  assert.equal(edited.steps.length, 5);
  assert.ok(edited.steps[2].id);
  run(agency, 'production-flow-archive', id, { archived: true });
  versions.push(agency.productionFlowsVersion);
  assert.equal(agency.productionFlows.find(f => f.id === id).archived, true);
  assert.equal(new Set(versions).size, versions.length);
  assert.ok(agency.audit.some(row => row.action === 'Production flow saved'));
  rejects(() => run(agency, 'production-flow-archive', 'nao-existe', { archived: true }), /Fluxo não encontrado/);
  rejects(() => run(agency, 'production-flow-save', undefined, { name: 'X', steps: generalSteps() }), /tipo do fluxo/);
});

test('Spec 4.5: kind e marcas não mudam num fluxo salvo', () => {
  const agency = blankAgency();
  const base = () => structuredClone(postFlow(agency));
  rejects(() => run(agency, 'production-flow-save', 'flow-post', { ...base(), kind: 'general' }), /Duplique o fluxo/);
  const noApproval = base(); noApproval.steps = noApproval.steps.filter(s => s.id !== 'post-aprovacao');
  rejects(() => run(agency, 'production-flow-save', 'flow-post', noApproval), /Duplique o fluxo/);
  const moved = base(); moved.steps.find(s => s.id === 'post-agendado').phase = 'doing';
  rejects(() => run(agency, 'production-flow-save', 'flow-post', moved), /Duplique o fluxo/);
  assert.equal(postFlow(agency).steps.length, 7);
});

test('Spec 4.5: pode renomear, mudar dias, reordenar etapas sem marca e remover etapa sem marca', () => {
  const agency = blankAgency();
  const next = structuredClone(postFlow(agency));
  next.name = 'Post Instagram';
  next.steps.find(s => s.id === 'post-agendado').name = 'Programado';
  next.steps.find(s => s.id === 'post-agendado').days = 3;
  const [pauta, redacao, design, revisao, ...rest] = next.steps;
  next.steps = [pauta, design, redacao, ...rest.slice(0, 0), ...rest];
  assert.equal(revisao.id, 'post-revisao');
  run(agency, 'production-flow-save', 'flow-post', next);
  const saved = postFlow(agency);
  assert.equal(saved.name, 'Post Instagram');
  assert.deepEqual(saved.steps.map(s => s.id).slice(0, 3), ['post-pauta', 'post-design', 'post-redacao']);
  assert.equal(saved.steps.length, 6);
  assert.equal(saved.steps.find(s => s.id === 'post-agendado').name, 'Programado');
});

test('Reordenar que quebra a ordem das marcas é recusado', () => {
  const agency = blankAgency();
  const next = structuredClone(postFlow(agency));
  const [approval] = next.steps.splice(4, 1);
  next.steps.splice(5, 0, approval);
  rejects(() => run(agency, 'production-flow-save', 'flow-post', next), /antes de "Agendado"/);
});

test('Limites: 31º fluxo e 21ª etapa são recusados', () => {
  const agency = blankAgency();
  for (let i = agency.productionFlows.length; i < 30; i++) run(agency, 'production-flow-save', undefined, { name: `Fluxo ${i}`, kind: 'general', steps: generalSteps() });
  assert.equal(agency.productionFlows.length, 30);
  rejects(() => run(agency, 'production-flow-save', undefined, { name: 'Um a mais', kind: 'general', steps: generalSteps() }), /no máximo 30 fluxos/);
  rejects(() => run(agency, 'production-flow-duplicate', 'flow-post', {}), /no máximo 30 fluxos/);
  run(agency, 'production-flow-archive', 'flow-general', { archived: true });
  rejects(() => run(agency, 'production-flow-save', undefined, { name: 'Um a mais', kind: 'general', steps: generalSteps() }), /no máximo 30 fluxos/);
  const long = Array.from({ length: 21 }, (_, i) => step(`s${i}`, `Etapa ${i}`, i === 20 ? 'done' : 'doing'));
  rejects(() => run(agency, 'production-flow-save', 'flow-general', { name: 'Longo', steps: long }), /no máximo 20 etapas/);
});

test('Só Owner e Admin', () => {
  const agency = blankAgency();
  for (const type of ['production-flow-save', 'production-flow-duplicate', 'production-flow-archive', 'production-flow-delete']) {
    assert.throws(() => requireAgencyCommand({ role: 'Agency User', settings: false }, { type }, agency), error => error.status === 403);
    assert.doesNotThrow(() => requireAgencyCommand({ role: 'Agency Admin', settings: true }, { type }, agency));
  }
});

test('Duplicar gera ids novos e mantém as marcas', () => {
  const agency = blankAgency();
  const id = run(agency, 'production-flow-duplicate', 'flow-post', {});
  const copy = agency.productionFlows.find(f => f.id === id), source = postFlow(agency);
  assert.notEqual(id, 'flow-post');
  assert.equal(copy.name, 'Cópia de Post para redes');
  assert.equal(copy.kind, 'post');
  assert.equal(copy.archived, false);
  assert.deepEqual(copy.steps.map(s => s.marker), source.steps.map(s => s.marker));
  assert.deepEqual(copy.steps.map(s => s.phase), source.steps.map(s => s.phase));
  const sourceIds = new Set(source.steps.map(s => s.id));
  assert.ok(copy.steps.every(s => s.id && !sourceIds.has(s.id)));
  assert.equal(new Set(copy.steps.map(s => s.id)).size, copy.steps.length);
});

test('Excluir tira o fluxo sem demandas, troca a versão e fica no histórico', () => {
  const agency = blankAgency();
  const version = agency.productionFlowsVersion;
  const id = executeAgency(agency, { type: 'production-flow-delete', id: 'flow-general' }, { actor: 'Ana', flowUse: { demands: 0, accounts: [] } });
  assert.equal(id, 'flow-general');
  assert.deepEqual(agency.productionFlows.map(f => f.id), ['flow-post']);
  assert.notEqual(agency.productionFlowsVersion, version);
  assert.ok(agency.audit.some(entry => entry.action === 'Production flow deleted' && entry.target === 'Demanda avulsa'));
  // Arquivado também sai.
  run(agency, 'production-flow-archive', 'flow-post', { archived: true });
  executeAgency(agency, { type: 'production-flow-delete', id: 'flow-post' }, { actor: 'Ana', flowUse: { demands: 0, accounts: [] } });
  assert.deepEqual(agency.productionFlows, []);
});

test('Excluir fluxo com demandas pede a contagem confirmada; sem a contagem ou que não existe, recusa', () => {
  const agency = blankAgency();
  const del = (id, flowUse, data) => executeAgency(agency, { type: 'production-flow-delete', id, data }, { actor: 'Ana', flowUse });
  const version = agency.productionFlowsVersion;
  const asks = (fn, pattern, demands) => assert.throws(fn, error => error.status === 409 && error.code === 'FLOW_HAS_DEMANDS' && error.demands === demands && pattern.test(error.message));
  asks(() => del('flow-post', { demands: 1, accounts: ['Padaria'] }), /^1 demanda usa este fluxo \(Padaria\)\. Ela sai junto com o fluxo/, 1);
  asks(() => del('flow-post', { demands: 7, accounts: ['A', 'B', 'C', 'D', 'E'] }), /7 demandas usam este fluxo \(A, B, C e mais 2\)\. As 7 saem/, 7);
  // Confirmou 1, mas agora são 2: confirma de novo.
  asks(() => del('flow-post', { demands: 2, accounts: ['Padaria'] }, { demands: 1 }), /2 demandas/, 2);
  asks(() => del('flow-post', { demands: 2, accounts: ['Padaria'] }, { demands: '2' }), /2 demandas/, 2);
  rejects(() => del('flow-post', undefined), /conferir as demandas/);
  rejects(() => run(agency, 'production-flow-delete', 'flow-post', {}), /conferir as demandas/);
  assert.throws(() => del('nao-existe', { demands: 0, accounts: [] }), /Fluxo não encontrado/);
  assert.deepEqual(agency.productionFlows.map(f => f.id), ['flow-post', 'flow-general']);
  assert.equal(agency.productionFlowsVersion, version);
  // Com a contagem certa, o fluxo sai e o histórico diz quantas demandas foram junto.
  assert.equal(del('flow-post', { demands: 2, accounts: ['Padaria'] }, { demands: 2 }), 'flow-post');
  assert.deepEqual(agency.productionFlows.map(f => f.id), ['flow-general']);
  assert.ok(agency.audit.some(entry => entry.action === 'Production flow deleted' && entry.target === 'Post para redes' && entry.details === '2 demandas excluídas junto'));
});
