// Catálogo compartilhado da produção: modelos de fluxo, validação, prazos por etapa e vez.
import test from 'node:test';
import assert from 'node:assert/strict';
import { presetFlows, flowProblems, stepDeadlines, turnOf, dueBucket } from '../ui/production-data.js';

test('Modelos prontos seguem a spec 4.2', () => {
  const [post, general] = presetFlows();
  assert.deepEqual(post.steps.map(s => [s.id, s.phase, s.days, s.marker]), [
    ['post-pauta','todo',1,''], ['post-redacao','doing',2,''], ['post-design','doing',2,''], ['post-revisao','doing',1,''],
    ['post-aprovacao','approval',2,'client_approval'], ['post-agendado','done',1,'scheduled'], ['post-publicado','done',0,'published']]);
  assert.deepEqual(general.steps.map(s => s.id), ['gen-briefing','gen-producao','gen-revisao','gen-aprovacao','gen-entregue']);
  assert.deepEqual(presetFlows().map(flowProblems), [[], []]);
});
test('Prazos por etapa: exemplo da spec 5.3', () => {
  const due = '2026-12-15T13:00:00.000Z'; // 10:00 em São Paulo
  const local = iso => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });
  const d = stepDeadlines(presetFlows()[0], due, 'America/Sao_Paulo');
  assert.deepEqual(Object.values(d).map(local), ['07/12','09/12','11/12','12/12','14/12','15/12','15/12']);
});
test('Fuso com horário de verão: o prazo cai no dia local certo', () => {
  const d = stepDeadlines(presetFlows()[0], '2027-03-16T14:00:00.000Z', 'America/New_York'); // 10:00 em NY, depois da troca de 14/03
  const ny = iso => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  assert.equal(ny(d['post-pauta']), '03/08, 10'); // 8 dias antes, mesma hora local
});
test('flowProblems recusa o que a spec 4.1 proíbe', () => {
  const post = presetFlows()[0];
  const without = { ...post, steps: post.steps.filter(s => s.marker !== 'published') };
  assert.match(flowProblems(without).join(' '), /Publicado/);
  assert.ok(flowProblems({ ...post, steps: [{ ...post.steps[0], phase: 'done' }, ...post.steps.slice(1)] }).length);
  assert.ok(flowProblems({ ...post, steps: [...post.steps, { ...post.steps[6], id: 'x' }] }).length, 'marca repetida');
  assert.ok(flowProblems({ ...presetFlows()[1], steps: [{ ...presetFlows()[1].steps[0], marker: 'scheduled' }, ...presetFlows()[1].steps.slice(1)] }).length, 'marca em fluxo general');
  assert.ok(flowProblems({ ...post, name: 'x'.repeat(41) }).length);
});
test('flowProblems: ordem das marcas, fase da marca, dias, ids e limites', () => {
  const post = presetFlows()[0], s = post.steps;
  const swap = (i, j) => { const a = [...s]; [a[i], a[j]] = [a[j], a[i]]; return a; };
  const edit = (i, patch) => ({ ...post, steps: s.map((x, k) => k === i ? { ...x, ...patch } : x) });
  assert.ok(flowProblems({ ...post, steps: swap(5, 6) }).length, 'published antes de scheduled');
  assert.ok(flowProblems({ ...post, steps: swap(4, 5) }).length, 'aprovação do cliente depois de agendado');
  assert.ok(flowProblems(edit(5, { phase: 'doing' })).length, 'fase da marca');
  assert.ok(flowProblems(edit(1, { days: 61 })).length, 'days > 60');
  assert.ok(flowProblems(edit(1, { days: 1.5 })).length, 'days fracionário');
  assert.ok(flowProblems(edit(1, { id: s[0].id })).length, 'id repetido');
  assert.ok(flowProblems(edit(1, { phase: 'xx' })).length, 'fase inválida');
  assert.ok(flowProblems(edit(1, { name: 'y'.repeat(41) })).length, 'nome de etapa longo');
  const gen = presetFlows()[1];
  const many = Array.from({ length: 21 }, (_, i) => ({ id: 's' + i, name: 'E' + i, phase: i === 0 ? 'todo' : i === 20 ? 'done' : 'doing', days: 0, marker: '' }));
  assert.ok(flowProblems({ ...gen, steps: many }).length, '21 etapas');
  assert.deepEqual(flowProblems({ ...gen, steps: many.slice(0, 20).map((x, i) => i === 19 ? { ...x, phase: 'done' } : x) }), [], '20 etapas é o limite');
  assert.ok(flowProblems({ ...gen, steps: gen.steps.slice(0, 1) }).length, 'menos de 2 etapas');
  assert.ok(flowProblems({ ...gen, steps: [...gen.steps.slice(0, 4), { ...gen.steps[4], phase: 'doing' }] }).length, 'última etapa fora de done');
});
test('dueBucket e turnOf', () => {
  const now = Date.parse('2026-12-10T15:00:00.000Z');
  assert.deepEqual(['2026-12-09T15:00:00Z','2026-12-10T20:00:00Z','2026-12-14T12:00:00Z','2026-12-30T12:00:00Z'].map(i => dueBucket(i, now, 'America/Sao_Paulo')), ['late','today','week','later']);
  const flow = presetFlows()[0];
  assert.equal(turnOf({ stepId: 'post-design', owner: 'owner', people: { 'post-design': 'u1' } }, flow), 'u1');
  assert.equal(turnOf({ stepId: 'post-redacao', owner: 'owner', people: {} }, flow), 'owner');
  assert.equal(turnOf({ stepId: 'post-publicado', owner: 'owner', people: {} }, flow), '');
  assert.equal(turnOf({ stepId: 'nao-existe', owner: 'owner', people: {} }, flow), '');
});
