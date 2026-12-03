import test from 'node:test';
import assert from 'node:assert/strict';
import { blankAgency, userAccess } from '../agency-model.mjs';
import { chatToolDefs, dueFor, findOne, runChatTool } from '../graao-chat-tools.mjs';
import { blank, execute } from '../model.mjs';
import { personOf } from '../production-access.mjs';
import { presetFlows } from '../ui/production-data.js';

// Spec 4.1 e 4.2: as ferramentas do chat, com um contexto falso que roda o comando de verdade no estado.
function setup({ forbidden = false } = {}) {
  const agency = blankAgency();
  Object.assign(agency.profile, { first: 'Ana', last: 'Dona', name: 'Ana Dona', handle: 'ana' });
  agency.users.push(
    { id: 'u-luiz', first: 'Luiz', last: 'Costa', role: 'Agency User', handle: 'luiz' },
    { id: 'u-luiza', first: 'Luiza', last: 'Melo', role: 'Agency User', handle: 'luiza' },
    { id: 'u-caio', first: 'Caio', last: 'Reis', role: 'Agency User', handle: 'caio', permissionMode: 'restricted', permissions: ['contacts'] }
  );
  agency.accounts = { w1: { name: 'Soci', status: 'Active', handle: 'soci' }, w2: { name: 'Lumière', status: 'Active', handle: 'lumiere' } };
  const workspaces = [{ id: 'w1', name: 'Soci' }, { id: 'w2', name: 'Lumière' }];
  const states = {};
  for (const w of workspaces) {
    const s = blank(w.name);
    s.productionFlows = presetFlows();
    s.profile.timezone = 'America/Sao_Paulo';
    states[w.id] = s;
  }
  const who = { ...userAccess(agency, ''), userId: '', name: 'Ana Dona' };
  const commands = [];
  const ctx = {
    agency, who, workspaces,
    loadState: async ws => states[ws],
    access: async () => {
      if (forbidden) throw Object.assign(new Error('Seu usuário não tem acesso à Produção desta subconta.'), { status: 403 });
      return who;
    },
    runCommand: async ({ who: actor, id, command }) => {
      commands.push(structuredClone(command));
      const s = states[id];
      const result = execute(s, { ...command, person: { id: personOf(actor), name: actor.name, admin: true } });
      return { id: result, state: s };
    },
    created: { count: 0 }
  };
  return { agency, states, ctx, commands };
}
const create = (ctx, extra = {}) => runChatTool('criar_demanda', { cliente: '@soci', titulo: 'Banner de Natal', responsavel: 'luiz', prazo: '2026-12-08', briefing: 'Formato 19:9', ...extra }, ctx);

test('as duas ferramentas estão declaradas no formato da OpenAI', () => {
  assert.deepEqual(chatToolDefs.map(t => t.function.name), ['ver_producao_do_cliente', 'criar_demanda']);
  for (const t of chatToolDefs) assert.equal(t.type, 'function');
  const create = chatToolDefs[1].function.parameters;
  assert.deepEqual(create.required, ['cliente', 'titulo', 'prazo']);
  assert.match(create.properties.cliente.description, /identificador/i);
  assert.match(create.properties.responsavel.description, /nome/i);
});

test('prazo: só a data quer dizer 18:00 no fuso da subconta', () => {
  assert.equal(dueFor('2026-12-08', 'America/Sao_Paulo'), '2026-12-08T21:00:00.000Z');
  assert.equal(dueFor('2026-12-08T09:30', 'America/Sao_Paulo'), '2026-12-08T12:30:00.000Z');
  for (const bad of ['08/12', '2026-02-30', '2026-12-08T25:00', '']) {
    assert.throws(() => dueFor(bad, 'America/Sao_Paulo'), { message: 'Informe o prazo como AAAA-MM-DD ou AAAA-MM-DDTHH:mm.' });
  }
});

test('findOne: identificador, id, nome exato e depois um único "contém", sem acento', () => {
  const people = [{ id: 'u1', handle: 'luiz', name: 'Luiz Costa' }, { id: 'u2', handle: 'luiza', name: 'Luiza Melo' }, { id: 'u3', handle: 'jo', name: 'João' }];
  const fields = ['handle', 'id', 'name'];
  assert.equal(findOne(people, '@luiz', fields).match.id, 'u1');
  assert.equal(findOne(people, 'u2', fields).match.id, 'u2');
  assert.equal(findOne(people, 'joao', fields).match.id, 'u3');
  assert.equal(findOne(people, 'melo', fields).match.id, 'u2');
  assert.deepEqual(findOne(people, 'Lu', fields).options, ['Luiz Costa (@luiz)', 'Luiza Melo (@luiza)']);
  assert.equal(findOne(people, 'ninguém', fields).options.length, 3);
});

test('criar_demanda cria no fluxo avulso com o responsável em todas as etapas', async () => {
  const { states, ctx, commands } = setup();
  const out = await create(ctx);
  assert.equal(out.result.ok, true, JSON.stringify(out.result));
  const [demand] = states.w1.demands;
  const flow = states.w1.productionFlows.find(f => f.id === demand.flowId);
  assert.equal(flow.kind, 'general');
  assert.equal(demand.owner, 'u-luiz');
  for (const step of flow.steps.filter(s => s.phase !== 'done')) assert.equal(demand.people[step.id], 'u-luiz', step.name);
  assert.equal(demand.due, '2026-12-08T21:00:00.000Z');
  assert.equal(demand.briefing, 'Formato 19:9');
  assert.equal(commands[0].type, 'demand-save');
  assert.equal(out.action.type, 'demand');
  assert.equal(out.action.code, 'D-0001');
  assert.equal(out.action.workspace, 'w1');
  assert.equal(out.action.turn, 'Luiz Costa');
  assert.equal(out.action.client, 'soci');
  assert.equal(out.action.url, `/app?workspace=w1#production/${demand.id}`);
  // O modelo não recebe endereço: com um link sem domínio ele inventava um (app.graao.co, 3/12/2026). A demanda vai na
  // resposta pela marca, e o Abrir fica no cartão.
  assert.equal(out.result.demanda.link, undefined);
  assert.doesNotMatch(JSON.stringify(out.result), /\/app\?workspace=/);
  assert.equal(out.result.demanda.mencoes.demanda, `#[D-0001 Banner de Natal](demanda:w1/${demand.id})`);
  assert.equal(out.result.demanda.mencoes.cliente, '@soci');
  assert.equal(out.result.demanda.mencoes.vez, '@luiz');
  assert.equal(ctx.created.count, 1);
});

test('fluxo de post cria o rascunho sem redes; pessoas por etapa pelo nome', async () => {
  const { states, ctx, commands } = setup();
  const post = states.w1.productionFlows.find(f => f.kind === 'post');
  const design = post.steps.find(s => /design/i.test(s.name));
  const out = await create(ctx, { fluxo: post.name, responsavel: undefined, pessoas: { [design.name]: 'Luiza Melo' } });
  assert.equal(out.result.ok, true, JSON.stringify(out.result));
  assert.deepEqual(commands[0].data.accountIds, []);
  assert.equal(states.w1.demands[0].people[design.id], 'u-luiza');
});

test('responsável ambíguo devolve as opções e não cria nada', async () => {
  const { states, ctx } = setup();
  const out = await create(ctx, { responsavel: 'Lu' });
  assert.equal(out.result.ok, false);
  assert.deepEqual(out.result.opcoes, ['Luiz Costa (@luiz)', 'Luiza Melo (@luiza)']);
  assert.equal(states.w1.demands.length, 0);
  assert.equal(out.action, undefined);
});

test('responsável sem a Produção na subconta é recusado e vem quem pode receber', async () => {
  const { states, ctx } = setup();
  const out = await create(ctx, { responsavel: 'caio' });
  assert.equal(out.result.ok, false);
  assert.match(out.result.erro, /Caio Reis não tem a Produção/);
  assert.ok(out.result.opcoes.includes('Luiz Costa (@luiz)'));
  assert.ok(!out.result.opcoes.some(o => /Caio/.test(o)));
  assert.equal(states.w1.demands.length, 0);
});

test('acesso recusado pelo servidor volta como erro para o modelo', async () => {
  const { states, ctx } = setup({ forbidden: true });
  const out = await create(ctx);
  assert.deepEqual(out.result, { ok: false, erro: 'Seu usuário não tem acesso à Produção desta subconta.' });
  assert.equal(states.w1.demands.length, 0);
});

test('no máximo 5 demandas por resposta', async () => {
  const { states, ctx } = setup();
  for (let i = 0; i < 5; i++) assert.equal((await create(ctx, { titulo: `Peça ${i}` })).result.ok, true);
  const sixth = await create(ctx, { titulo: 'Peça 6' });
  assert.deepEqual(sixth.result, { ok: false, erro: 'Crio no máximo 5 demandas por resposta.' });
  assert.equal(states.w1.demands.length, 5);
});

test('prazo inválido e cliente desconhecido voltam como erro', async () => {
  const { ctx } = setup();
  assert.equal((await create(ctx, { prazo: '08/12' })).result.erro, 'Informe o prazo como AAAA-MM-DD ou AAAA-MM-DDTHH:mm.');
  const unknown = await create(ctx, { cliente: 'Padaria' });
  assert.equal(unknown.result.ok, false);
  assert.deepEqual(unknown.result.opcoes, ['Soci (@soci)', 'Lumière (@lumiere)']);
  assert.equal((await runChatTool('apagar_tudo', {}, ctx)).result.ok, false);
});

test('ver_producao_do_cliente devolve fluxos, pessoas com identificador e a equipe padrão', async () => {
  const { states, ctx } = setup();
  const general = states.w1.productionFlows.find(f => f.kind === 'general');
  states.w1.productionTeam = { owner: 'u-luiz', flows: { [general.id]: { [general.steps[0].id]: 'u-luiza' } } };
  const { result } = await runChatTool('ver_producao_do_cliente', { cliente: 'w1' }, ctx);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.cliente.mencao, '@soci');
  assert.ok(result.fluxos.some(f => f.nome === general.name && f.etapas.includes(general.steps[0].name)));
  const luiz = result.pessoas.find(p => p.id === 'u-luiz');
  assert.equal(luiz.mencao, '@luiz');
  assert.ok(!result.pessoas.some(p => p.id === 'u-caio'), 'só quem tem a Produção');
  assert.equal(result.equipe.dono, 'Luiz Costa');
  assert.equal(result.equipe.fluxos[general.name][general.steps[0].name], 'Luiza Melo');
});
