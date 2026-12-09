import test from 'node:test';
import assert from 'node:assert/strict';
import { accountToolset } from '../account-ask-tools.mjs';
import { blankAgency } from '../agency-model.mjs';
import { mcpTools } from '../mcp-tools.mjs';
import { blank, execute } from '../model.mjs';
import { presetFlows } from '../ui/production-data.js';

// O conjunto de ferramentas do chat da subconta: catálogo do MCP sem exclusões mais a Produção, filtrado pelos
// módulos de quem pergunta; leitura roda, escrita vira proposta e só roda em execute.
const full = { modules: null, production: true, act: true, name: 'Ana Dona' };

function setup({ who = full, failOn = 0 } = {}) {
  const agency = blankAgency();
  Object.assign(agency.profile, { first: 'Ana', last: 'Dona', name: 'Ana Dona', handle: 'ana' });
  agency.users.push({ id: 'u-luiz', first: 'Luiz', last: 'Costa', role: 'Agency User', handle: 'luiz' });
  agency.accounts = { w1: { name: 'Soci', status: 'Active', handle: 'soci' } };
  const state = blank('Soci');
  state.productionFlows = presetFlows();
  state.profile.timezone = 'America/Sao_Paulo';
  state.contacts.push({ id: 'c-ana', name: 'Ana Souza', email: 'ana@x.test', phone: '+5511988887777', company: 'Clínica Sol', tags: ['vip'], notes: 'Prefere de manhã', created: '2026-11-01T12:00:00.000Z' });
  const commands = [];
  let calls = 0;
  const runCommand = async command => {
    calls += 1;
    commands.push(structuredClone(command));
    if (calls === failOn) throw Object.assign(new Error('Recusado pelo servidor.'), { status: 400 });
    const id = execute(state, { ...command, actor: 'Ana Dona', person: { id: 'owner', name: 'Ana Dona', admin: true } });
    return { id, state };
  };
  const tools = accountToolset({ who, agency, workspace: 'w1', loadView: async () => state, runCommand });
  return { agency, state, tools, commands };
}

test('sem act não há conjunto de ferramentas', () => {
  assert.equal(setup({ who: { ...full, act: false } }).tools, null);
});

test('as ferramentas vão no formato da OpenAI, sem exclusões, e só dos módulos da pessoa', () => {
  const { tools } = setup();
  const names = tools.defs.map(t => t.function.name);
  assert.equal(tools.rounds, 6);
  for (const name of ['list_crm_contacts', 'create_contact', 'send_social_message', 'ver_producao', 'criar_demanda', 'mover_demanda']) assert.ok(names.includes(name), name);
  assert.ok(!names.some(name => /delete|excluir|apagar/i.test(name)));
  for (const def of tools.defs) assert.deepEqual(Object.keys(def).sort(), ['function', 'type']);
  const contactsOnly = setup({ who: { ...full, modules: ['contacts'], production: false } }).tools;
  const limited = contactsOnly.defs.map(t => t.function.name);
  assert.ok(limited.includes('create_contact'));
  assert.ok(!limited.includes('criar_demanda'), 'sem o módulo Produção não há criar_demanda');
  assert.ok(!limited.includes('send_social_message'));
});

test('ferramenta fora dos módulos ou desconhecida volta como erro, sem quebrar', async () => {
  const { tools } = setup({ who: { ...full, modules: ['contacts'], production: false } });
  const out = await tools.run('criar_demanda', { titulo: 'Banner', prazo: '2026-12-15' }, []);
  assert.equal(out.result.ok, false);
  assert.equal(out.proposal, undefined);
  assert.equal((await tools.run('apagar_tudo', {}, [])).result.ok, false);
});

test('contatos chegam à IA sem e-mail, telefone e observações, e a busca por e-mail acha o contato', async () => {
  const { tools } = setup();
  const found = await tools.run('list_crm_contacts', { query: 'ana@x.test' }, []);
  assert.equal(found.proposal, undefined);
  assert.deepEqual(found.result.contacts.map(c => c.name), ['Ana Souza']);
  const one = await tools.run('get_contact', { contactId: 'c-ana' }, []);
  assert.equal(one.result.contact.company, 'Clínica Sol');
  for (const out of [found, one]) {
    const json = JSON.stringify(out.result);
    for (const secret of ['ana@x.test', '988887777', 'Prefere de manhã']) assert.ok(!json.includes(secret), `${secret} vazou: ${json}`);
  }
});

test('resultado de leitura grande é cortado em 6.000 caracteres', async () => {
  const { state, tools } = setup();
  for (let i = 0; i < 100; i++) state.contacts.push({ id: `c-${i}`, name: `Contato com um nome bem comprido número ${i}`, company: 'Empresa de nome comprido para encher a resposta', tags: ['etiqueta-um', 'etiqueta-dois'], created: '2026-11-01T12:00:00.000Z' });
  const out = await tools.run('list_crm_contacts', { limit: 100 }, []);
  assert.ok(JSON.stringify(out.result).length <= 6500, JSON.stringify(out.result).length);
  assert.match(out.result.aviso, /cortado/);
});

test('a escrita vira proposta com a linha do servidor e não roda', async () => {
  const { state, tools, commands } = setup();
  const before = JSON.stringify(state);
  const out = await tools.run('send_social_message', { contactId: 'c-ana', body: 'Oi, tudo bem?', channel: 'WhatsApp' }, []);
  assert.deepEqual(out.proposal, { tool: 'send_social_message', args: { contactId: 'c-ana', body: 'Oi, tudo bem?', channel: 'WhatsApp' }, line: 'Enviar WhatsApp para Ana Souza: "Oi, tudo bem?"', send: true });
  assert.deepEqual(out.result, { ok: true, proposta: out.proposal.line });
  const demand = await tools.run('criar_demanda', { titulo: 'Carrossel', prazo: '2026-12-15', responsavel: 'luiz' }, []);
  assert.deepEqual(demand.proposal, { tool: 'criar_demanda', args: { titulo: 'Carrossel', prazo: '2026-12-15', responsavel: 'luiz' },
    line: 'Criar demanda "Carrossel" no fluxo Demanda avulsa · prazo 15/12 18:00 · responsável: Luiz Costa', send: false, creates: 'demand' });
  assert.deepEqual(demand.result, { ok: true, proposta: demand.proposal.line, referencia: '$1' });
  assert.equal(commands.length, 0);
  assert.equal(JSON.stringify(state), before);
});

test('toda escrita do catálogo do MCP sabe dizer o que faz; as que criam dizem o quê', () => {
  for (const tool of mcpTools.filter(t => t.access !== 'read')) assert.equal(typeof tool.describe, 'function', tool.name);
  assert.deepEqual(Object.fromEntries(mcpTools.filter(t => t.creates).map(t => [t.name, t.creates])),
    { create_social_post: 'post', create_contact: 'contact', create_task: 'task', create_opportunity: 'opportunity', create_appointment: 'appointment', add_content_idea: 'demand', adopt_research_topic: 'demand' });
});

test('linhas do cartão do catálogo: nomes do estado e datas no fuso da subconta', async () => {
  const { tools } = setup();
  const line = async (name, args) => (await tools.run(name, args, [])).proposal?.line;
  assert.equal(await line('create_contact', { name: 'Maria Lima', email: 'maria@x.test', tags: ['lead'] }), 'Criar contato Maria Lima · e-mail: maria@x.test · etiquetas: lead');
  assert.equal(await line('create_task', { title: 'Ligar', contactId: 'c-ana', due: '2026-12-15T13:00:00Z' }), 'Criar tarefa "Ligar" para Ana Souza · vence 15/12 10:00');
  assert.equal(await line('create_appointment', { title: 'Consulta', start: '2026-12-16T13:00:00Z', end: '2026-12-16T14:00:00Z', contactId: 'c-ana' }), 'Marcar "Consulta" em 16/12 10:00–11:00 com Ana Souza');
  assert.equal(await line('update_contact', { contactId: 'c-ana', company: 'Clínica Lua', addTags: ['retorno'] }), 'Atualizar o contato Ana Souza · empresa: Clínica Lua · etiquetas: +retorno');
  const missing = await tools.run('create_task', { title: 'Ligar', contactId: 'c-nao-existe' }, []);
  assert.equal(missing.result.ok, false);
  assert.match(missing.result.erro, /Contato não encontrado/);
});

test('referência para um item anterior vale; para frente ou de tipo errado é recusada', async () => {
  const { tools } = setup();
  const items = [];
  const contact = await tools.run('create_contact', { name: 'Maria Lima' }, items);
  assert.equal(contact.proposal.creates, 'contact');
  items.push(contact.proposal);
  const visit = await tools.run('create_appointment', { title: 'Consulta', start: '2026-12-16T13:00:00Z', end: '2026-12-16T14:00:00Z', contactId: '$1' }, items);
  assert.equal(visit.result.ok, true, JSON.stringify(visit.result));
  assert.equal(visit.proposal.line, 'Marcar "Consulta" em 16/12 10:00–11:00 com o contato criado acima (Maria Lima)');
  const ahead = await tools.run('create_appointment', { title: 'Consulta', start: '2026-12-16T13:00:00Z', end: '2026-12-16T14:00:00Z', contactId: '$2' }, items);
  assert.equal(ahead.result.ok, false);
  assert.match(ahead.result.erro, /"\$2" não aponta para um contato criado antes/);
  const task = await tools.run('create_task', { title: 'Ligar' }, []);
  const wrong = await tools.run('create_appointment', { title: 'Consulta', start: '2026-12-16T13:00:00Z', end: '2026-12-16T14:00:00Z', contactId: '$1' }, [task.proposal]);
  assert.equal(wrong.result.ok, false);
  const demand = await tools.run('criar_demanda', { titulo: 'Banner', prazo: '2026-12-15' }, []);
  const comment = await tools.run('comentar_demanda', { demanda: '$1', texto: 'Usar a foto nova' }, [demand.proposal]);
  assert.equal(comment.proposal.line, 'Comentar na demanda criada acima ("Banner"): "Usar a foto nova"');
});

test('mais de 10 itens é recusado', async () => {
  const { tools } = setup();
  const items = [];
  for (let i = 0; i < 10; i++) items.push((await tools.run('create_task', { title: `Tarefa ${i}` }, items)).proposal);
  const eleventh = await tools.run('create_task', { title: 'Tarefa 11' }, items);
  assert.equal(eleventh.result.ok, false);
  assert.match(eleventh.result.erro, /10/);
  assert.equal(eleventh.proposal, undefined);
});

test('execute roda em ordem, troca a referência pelo id criado e devolve o cartão da demanda', async () => {
  const { state, tools } = setup();
  const items = [];
  for (const [name, args] of [['create_contact', { name: 'Maria Lima' }], ['create_appointment', { title: 'Consulta', start: '2026-12-16T13:00:00Z', end: '2026-12-16T14:00:00Z', contactId: '$1' }],
    ['criar_demanda', { titulo: 'Banner', prazo: '2026-12-15', responsavel: 'luiz' }], ['comentar_demanda', { demanda: '$3', texto: 'Usar a foto nova' }], ['mover_demanda', { demanda: '$3', etapa: 'Produção' }]]) {
    const out = await tools.run(name, args, items);
    assert.equal(out.result.ok, true, `${name}: ${JSON.stringify(out.result)}`);
    items.push(out.proposal);
  }
  const results = await tools.execute(items);
  assert.ok(results.every(r => r.ok), JSON.stringify(results));
  const maria = state.contacts.find(c => c.name === 'Maria Lima');
  assert.deepEqual(results[0], { ok: true, id: maria.id, kind: 'contact' });
  assert.equal(state.appointments.find(a => a.id === results[1].id).contactId, maria.id);
  const demand = state.demands[0];
  assert.equal(results[2].id, demand.id);
  assert.equal(results[2].kind, 'demand');
  assert.equal(results[2].action.code, 'D-0001');
  assert.equal(results[2].action.type, 'demand');
  assert.equal(demand.comments[0].text, 'Usar a foto nova');
  assert.equal(demand.stepId, 'gen-producao');
  assert.deepEqual(results[3], { ok: true, id: demand.id, kind: 'demand' });
});

test('o dependente é pulado quando o item de que ele depende falha', async () => {
  const { tools } = setup({ failOn: 1 });
  const items = [];
  items.push((await tools.run('create_contact', { name: 'Maria Lima' }, items)).proposal);
  items.push((await tools.run('create_task', { title: 'Ligar', contactId: '$1' }, items)).proposal);
  items.push((await tools.run('create_task', { title: 'Separar material' }, items)).proposal);
  const results = await tools.execute(items);
  assert.deepEqual(results[0], { ok: false, error: 'Recusado pelo servidor.' });
  assert.deepEqual(results[1], { ok: false, skipped: true });
  assert.equal(results[2].ok, true);
});

test('quem perdeu o módulo antes do clique recebe o erro no item', async () => {
  const { tools } = setup();
  const items = [(await tools.run('create_task', { title: 'Ligar' }, [])).proposal];
  const later = setup({ who: { ...full, modules: ['calendars'] } }).tools;
  const [result] = await later.execute(items);
  assert.equal(result.ok, false);
  assert.match(result.error, /permissão/);
});

test('a linha de andamento: leitura consulta, escrita prepara', () => {
  const { tools } = setup();
  assert.equal(tools.label('list_crm_contacts', {}, ''), 'Consultando: Listar contatos…');
  assert.equal(tools.label('list_crm_contacts', {}, 'ok'), 'Consulta feita: Listar contatos');
  assert.equal(tools.label('criar_demanda', {}, ''), 'Preparando: Criar demanda…');
  assert.equal(tools.label('criar_demanda', {}, 'failed'), 'Não preparado: Criar demanda');
  assert.equal(tools.label('desconhecida', {}, ''), 'Consultando…');
});
