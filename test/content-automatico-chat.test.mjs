import test from 'node:test';
import assert from 'node:assert/strict';
import { accountToolset } from '../account-ask-tools.mjs';
import { blankAgency } from '../agency-model.mjs';
import { blank, execute } from '../model.mjs';
import { presetFlows } from '../ui/production-data.js';
import { proposalHref } from '../ui/proposal-card.js';

// Conteúdo automático pelo chat da subconta, sobre as demandas da Produção (Post para redes): a IA lê, anota ideias,
// aprova o texto (move a demanda da Redação para o Design), pede ajuste e roda as etapas. Cada mudança vira uma linha
// do cartão "Confirmar ações" e só roda quando a pessoa confirma. Nada é postado nas redes.
const full = { modules: null, production: true, act: true, name: 'Ana Dona' };
const ana = { id: 'owner', name: 'Ana Dona', admin: true };
const short = [{ title: 'O coado voltou', text: 'E tem motivo.' }, { title: 'Em casa', text: 'Em 4 passos.' }];

function setup({ who = full, state = null } = {}) {
  const agency = blankAgency();
  agency.accounts = { w1: { name: 'Café Lua', status: 'Active', handle: 'cafelua' } };
  if (!state) {
    state = blank('Café Lua');
    state.profile.timezone = 'America/Sao_Paulo';
    state.productionFlows = presetFlows();
  }
  const commands = [];
  const runCommand = async command => {
    commands.push(structuredClone(command));
    const id = execute(state, { ...command, actor: 'Ana Dona', person: ana });
    return { id, state };
  };
  const tools = accountToolset({ who, agency, workspace: 'w1', loadView: async () => state, runCommand });
  return { state, tools, commands };
}
const run = (state, type, data = {}, extra = {}) => execute(state, { type, data, actor: 'Ana Dona', person: ana, ...extra });
const propose = async (tools, name, args, items = []) => {
  const out = await tools.run(name, args, items);
  assert.equal(out.result.ok, true, `${name}: ${JSON.stringify(out.result)}`);
  return out.proposal;
};
const refused = async (tools, name, args) => {
  const out = await tools.run(name, args, []);
  assert.equal(out.result.ok, false, `${name} devia recusar`);
  return out.result.erro;
};
/** Uma demanda de post com texto, na Redação, como a copy do dia deixa. */
function written(state, title) {
  const id = run(state, 'content-idea', { title });
  run(state, 'content-apply', { action: 'write', config: {}, posts: [{ candidate: `demand:${id}`, title, format: 'carrossel', goal: 'alcance', hook: title, caption: `${title}\nSalva.`, slides: short }] });
  return state.demands.find(row => row.id === id);
}
const ready = state => run(state, 'content-settings', { profile: { about: 'Cafeteria de bairro em Curitiba', audience: 'Quem trabalha perto', handle: '@cafelua' } });

test('as ferramentas de conteúdo aparecem conforme o módulo de quem conversa', () => {
  const names = who => setup({ who: { ...full, ...who } }).tools.defs.map(def => def.function.name);
  const all = names({});
  for (const name of ['get_content_studio', 'list_content_posts', 'get_content_post', 'get_content_research', 'add_content_idea', 'adopt_research_topic', 'approve_content_text',
    'adjust_content_post', 'edit_content_post', 'set_write_with_ai', 'set_content_results', 'add_content_lesson', 'get_content_review', 'save_content_review', 'save_content_settings',
    'set_content_automation_options', 'run_content_step', 'setup_content_automation', 'check_content_art', 'test_content_style']) assert.ok(all.includes(name), name);
  for (const name of ['list_content_cards', 'get_content_card', 'move_content_card', 'prioritize_content_card', 'edit_content_card', 'adjust_content_card']) assert.ok(!all.includes(name), `${name} saiu`);

  const marketing = names({ modules: ['marketing'], production: false });
  for (const name of ['get_content_studio', 'get_content_research', 'save_content_settings', 'add_content_lesson', 'get_content_review', 'save_content_review']) assert.ok(marketing.includes(name), name);
  for (const name of ['approve_content_text', 'list_content_posts', 'add_content_idea', 'run_content_step', 'set_content_automation_options']) assert.ok(!marketing.includes(name), `Marketing não vê ${name}`);

  const production = names({ modules: [], production: true });
  for (const name of ['list_content_posts', 'get_content_post', 'add_content_idea', 'adopt_research_topic', 'approve_content_text', 'adjust_content_post', 'edit_content_post',
    'set_write_with_ai', 'set_content_results', 'run_content_step']) assert.ok(production.includes(name), name);
  assert.ok(!production.includes('get_content_studio'));

  const automation = names({ modules: ['automation'], production: false });
  assert.deepEqual(automation.filter(name => /content/.test(name)).sort(), ['set_content_automation_options', 'setup_content_automation']);
  assert.ok(!names({ modules: ['contacts'], production: false }).some(name => /content/.test(name)));
});

test('aprovar o texto pelo chat move a demanda da Redação para o Design, só depois de confirmar', async () => {
  const { state, tools, commands } = setup();
  ready(state);
  const demand = written(state, 'Por que o café coado voltou');
  assert.equal(demand.stepId, 'post-redacao');
  commands.length = 0;

  const approve = await propose(tools, 'approve_content_text', { demand: 'D-0001' });
  assert.equal(approve.line, 'Aprovar o texto da D-0001 "Por que o café coado voltou" · vai de Redação para Design');
  assert.equal(commands.length, 0, 'propor não muda nada');
  assert.equal(demand.stepId, 'post-redacao');

  // Quem não tem a Produção não aprova: nem propõe, nem roda a proposta de outra pessoa.
  const outsider = setup({ who: { ...full, production: false }, state });
  assert.match(await refused(outsider.tools, 'approve_content_text', { demand: 'D-0001' }), /permissão/);
  const [denied] = await outsider.tools.execute([approve]);
  assert.equal(denied.ok, false);
  assert.equal(demand.stepId, 'post-redacao', 'a demanda não muda');

  const [done] = await tools.execute([approve]);
  assert.equal(done.ok, true);
  assert.equal(demand.stepId, 'post-design');
  assert.deepEqual(commands.at(-1), { type: 'demand-move', id: demand.id, data: { from: 'post-redacao', to: 'post-design' } });
  assert.equal(done.kind, 'demand');
  assert.equal(proposalHref(done.kind, done.id), `#production/${demand.id}`);

  assert.equal(await refused(tools, 'approve_content_text', { demand: 'D-0001' }), 'A D-0001 está em Design, não espera aprovação de texto.');
  assert.match(await refused(tools, 'approve_content_text', { demand: 'D-0099' }), /não encontrad/);
});

test('pelo chat: ideia, pauta da pesquisa, ajuste, edição, IA e números viram demandas e linhas do cartão', async () => {
  const { state, tools } = setup();
  ready(state);
  const idea = await propose(tools, 'add_content_idea', { title: 'Leite vegetal no coado', format: 'carrossel', notes: 'Testamos três marcas.' });
  assert.equal(idea.line, 'Anotar a ideia "Leite vegetal no coado" como demanda em Pauta · formato Carrossel · a IA escreve o texto');
  assert.equal(idea.creates, 'demand');
  const manual = await propose(tools, 'set_write_with_ai', { demand: '$1', ai: false }, [idea]);
  assert.equal(manual.line, 'A IA não escreve a demanda criada acima (Leite vegetal no coado): a equipe escreve o texto');
  const results = await tools.execute([idea, manual]);
  assert.deepEqual(results.map(row => row.ok), [true, true]);
  const made = state.demands.find(row => row.id === results[0].id);
  assert.equal(results[0].kind, 'demand');
  assert.equal(made.stepId, 'post-pauta');
  assert.equal(made.briefing, 'Testamos três marcas.');
  assert.equal(made.content.ai, false);

  run(state, 'content-apply', { action: 'research', maxIdeas: 0, radar: { topics: [
    { title: 'Coado volta às cafeterias', what: 'x', sources: [{ title: 'Jornal', url: 'https://exemplo.test/b', date: '2026-12-06' }], score: { novelty: 20, signal: 25, audience: 20, conversation: 15 } }
  ] } });
  const adopt = await propose(tools, 'adopt_research_topic', { index: 0 });
  assert.equal(adopt.line, 'Virar demanda a pauta "Coado volta às cafeterias" da pesquisa de hoje (calor 80)');
  const [adopted] = await tools.execute([adopt]);
  assert.equal(adopted.ok, true);
  const code = state.demands.find(row => row.id === adopted.id).code;
  const research = (await tools.run('get_content_research', {}, [])).result;
  assert.equal(research.topics[0].demand, code);
  assert.match(await refused(tools, 'adopt_research_topic', { index: 0 }), /já virou demanda/);

  const demand = written(state, 'Coado em casa');
  const adjust = await propose(tools, 'adjust_content_post', { demand: demand.code, note: 'mais curto' });
  assert.equal(adjust.line, `Pedir ajuste na ${demand.code} "Coado em casa": "mais curto" · a IA reescreve com a sua OpenAI`);
  await tools.execute([adjust]);
  assert.equal(state.workflowOutbox.at(-1).action, 'rewrite');
  assert.equal(state.workflowOutbox.at(-1).demandId, demand.id);

  const edit = await propose(tools, 'edit_content_post', { demand: demand.code, hook: 'O coado voltou e não é moda', slides: ['O coado voltou\nE tem motivo.', 'Salva este post'] });
  assert.equal(edit.line, `Editar o texto da ${demand.code} "Coado em casa" · gancho · 2 slides`);
  await tools.execute([edit]);
  assert.equal(demand.content.hook, 'O coado voltou e não é moda');
  assert.deepEqual(demand.content.slides.map(slide => [slide.title, slide.text]), [['O coado voltou', 'E tem motivo.'], ['Salva este post', '']]);
  assert.match(await refused(tools, 'edit_content_post', { demand: demand.code }), /Diga o que mudar/);

  assert.match(await refused(tools, 'set_content_results', { demand: demand.code, likes: 10 }), /publicado/);
  assert.match(await refused(tools, 'set_content_results', { demand: demand.code }), /curtidas ou os comentários/);

  const lesson = await propose(tools, 'add_content_lesson', { rule: 'Nunca citar preço de concorrente', said: 'não fala do preço dos outros', demand: demand.code });
  assert.equal(lesson.line, 'Guardar para sempre a lição do conteúdo automático: "Nunca citar preço de concorrente"');
  await tools.execute([lesson]);
  assert.equal(state.contentStudio.profile.lessons.at(-1).demand, demand.code);
});

test('pelo chat: as receitas e as etapas, cada uma com a OpenAI de quem confirmou', async () => {
  const { state, tools } = setup();
  ready(state);
  assert.match(await refused(tools, 'setup_content_automation', { time: '7h' }), /HH:MM/);
  const recipes = await propose(tools, 'setup_content_automation', { time: '06:30', weekdays: true });
  assert.equal(recipes.line, 'Ligar as automações de conteúdo: pesquisa às 06:30 de segunda a sexta, copy logo depois da pesquisa e arte (sem imagem paga) quando a demanda entrar em Design · usam a sua OpenAI');
  assert.deepEqual((await tools.execute([recipes])).map(row => row.ok), [true]);
  assert.deepEqual(state.workflows.filter(row => row.contentFlow).map(row => row.contentFlow).sort(), ['art', 'research', 'review', 'write']);
  assert.equal(state.workflows.find(row => row.contentFlow === 'review').active, false, 'o lembrete da revisão só liga quando pedido');
  assert.match(await refused(tools, 'setup_content_automation', {}), /já existem/);

  const options = await propose(tools, 'set_content_automation_options', { searchTerms: ['café especial'], count: 2, formats: ['carrossel', 'reels'], images: 'cover', writeTime: '09:30' });
  assert.equal(options.line, 'Mudar as automações de conteúdo: termos de busca da pesquisa, 2 posts por dia, formatos Carrossel e Roteiro de Reels, imagens da arte: só a capa (pagas, na OpenAI), copy às 09:30');
  assert.match(await refused(tools, 'set_content_automation_options', {}), /Diga o que mudar/);
  assert.match(await refused(tools, 'set_content_automation_options', { formats: ['story'] }), /Formatos/);
  await tools.execute([options]);
  const config = key => state.workflows.find(row => row.contentFlow === key);
  assert.equal(config('research').steps[0].config.terms, 'café especial');
  assert.equal(config('write').steps[0].config.count, 2);
  assert.equal(config('write').steps[0].config.formats, 'carrossel,reels');
  assert.equal(config('art').steps[0].config.images, 'cover');
  assert.equal(config('write').triggers[0].config.time, '09:30');

  // O perfil não guarda mais o que é de cada automação.
  assert.match(await refused(tools, 'save_content_settings', { postsPerDay: 2 }), /Campo desconhecido/);
  const settings = await propose(tools, 'save_content_settings', { tone: 'leve', freebies: ['ROTEIRO: guia de cafés da cidade'], artStyle: 'Foto editorial em luz natural' });
  assert.equal(settings.line, 'Salvar no conteúdo automático: tom, materiais do "Comenta", estilo visual');
  await tools.execute([settings]);
  assert.deepEqual(state.contentStudio.profile.freebies, [{ word: 'ROTEIRO', material: 'guia de cafés da cidade' }]);

  assert.equal((await propose(tools, 'run_content_step', { step: 'research' })).line, 'Rodar agora a pesquisa do dia com a sua OpenAI');
  assert.equal((await propose(tools, 'run_content_step', { step: 'write' })).line, 'Escrever agora os posts que faltam para a meta do dia com a sua OpenAI');
  assert.match(await refused(tools, 'run_content_step', { step: 'art' }), /qual demanda/);
  const demand = written(state, 'Coado em casa');
  const art = await propose(tools, 'run_content_step', { step: 'art', demand: demand.code });
  assert.equal(art.line, `Montar a arte da ${demand.code} "Coado em casa" na Prancheta com a sua OpenAI, gerando 1 imagem paga`);
  await tools.execute([art]);
  assert.equal(state.workflowOutbox.at(-1).action, 'art');
  assert.equal(state.workflowOutbox.at(-1).demandId, demand.id);
});

test('pelo chat: o resumo, a lista e a demanda, sem a chave de ninguém', async () => {
  const { state, tools } = setup();
  run(state, 'content-settings', { profile: { about: 'Cafeteria', audience: 'Vizinhos', handle: '@cafelua' }, aiKey: { session: 'u-ana', user: '', agency: 'agency' } });
  const first = written(state, 'Coado em casa');
  for (const title of ['Leite vegetal', 'Café gelado']) run(state, 'content-idea', { title });

  const studio = (await tools.run('get_content_studio', {}, [])).result;
  assert.equal(studio.ok, true);
  assert.deepEqual(studio.steps.slice(0, 2), [{ name: 'Pauta', count: 2 }, { name: 'Redação', count: 1 }]);
  assert.deepEqual(studio.waiting, [{ code: first.code, title: 'Coado em casa' }]);
  assert.equal(studio.profileReady, true);
  assert.ok(!JSON.stringify(studio).includes('u-ana'), 'a chave de quem salvou não vai para a IA');

  const listed = (await tools.run('list_content_posts', {}, [])).result;
  assert.deepEqual(listed.posts.map(post => post.code), ['D-0003', 'D-0002', 'D-0001']);
  assert.deepEqual(Object.keys(listed.posts[2]).sort(), ['code', 'due', 'heat', 'step', 'title']);
  assert.equal(listed.posts[2].step, 'Redação');
  assert.equal((await tools.run('list_content_posts', { step: 'Pauta' }, [])).result.total, 2);
  assert.equal((await tools.run('list_content_posts', { query: 'leite' }, [])).result.total, 1);
  assert.ok(!JSON.stringify(listed).includes('u-ana'));

  const one = (await tools.run('get_content_post', { demand: first.code }, [])).result;
  assert.equal(one.post.code, first.code);
  assert.equal(one.post.caption, 'Coado em casa\nSalva.');
  assert.deepEqual(one.post.slides.map(slide => slide.title), ['O coado voltou', 'Em casa']);
  assert.ok(Array.isArray(one.history));
  assert.equal((await tools.run('get_content_post', { demand: 'D-0099' }, [])).result.ok, false);
});

test('o contexto do chat traz as demandas de conteúdo que esperam a aprovação do texto e a última pesquisa', async () => {
  const { buildAccountContext } = await import('../account-ask.mjs');
  const { state } = setup();
  assert.doesNotMatch(buildAccountContext({ name: 'Café Lua', view: state, access: full }), /Conteúdo automático/, 'sem conteúdo, nada no contexto');
  ready(state);
  const demand = written(state, 'Coado em casa');
  run(state, 'content-idea', { title: 'Café gelado' });
  const context = buildAccountContext({ name: 'Café Lua', view: state, access: full });
  assert.match(context, /Conteúdo automático \(Produção → Post para redes\): 1 em Pauta, 1 em Redação, 0 em Design, 0 em Revisão\./);
  assert.match(context, new RegExp(`Esperando aprovação do texto \\(na Redação\\): ${demand.code} Coado em casa\\.`));
  assert.doesNotMatch(buildAccountContext({ name: 'Café Lua', view: state, access: { ...full, modules: ['contacts'], production: false } }), /Conteúdo automático/);
});

test('ver_demandas marca as demandas do conteúdo automático, com o calor da pauta', async () => {
  const { readProduction } = await import('../graao-chat-tools.mjs');
  const { state } = setup();
  ready(state);
  run(state, 'content-apply', { action: 'research', maxIdeas: 1, radar: { topics: [
    { title: 'Coado volta às cafeterias', what: 'x', sources: [{ title: 'Jornal', url: 'https://exemplo.test/b', date: '2026-12-06' }], score: { novelty: 20, signal: 25, audience: 20, conversation: 15 } }
  ] } });
  run(state, 'demand-save', { flowId: 'flow-general', title: 'Trocar a fachada', due: '2026-12-20T21:00:00.000Z', briefing: '', people: {} });
  const agency = blankAgency();
  agency.accounts = { w1: { name: 'Café Lua', status: 'Active', handle: 'cafelua' } };
  const { result } = readProduction('ver_demandas', {}, { agency, workspace: 'w1', state, zone: 'America/Sao_Paulo' });
  const byTitle = Object.fromEntries(result.demandas.map(row => [row.titulo, row]));
  assert.equal(byTitle['Coado volta às cafeterias'].conteudo, true);
  assert.equal(byTitle['Coado volta às cafeterias'].calor, 80);
  assert.equal(byTitle['Trocar a fachada'].conteudo, undefined);
});

// Revisão final, I6: o "Escrever com IA" pelo chat serve para a demanda de post feita à mão, que ainda não é de conteúdo.
test('pelo chat: marcar uma demanda de post feita à mão para a IA escrever', async () => {
  const { state, tools } = setup();
  ready(state);
  const ahead = new Date(Date.now() + 12 * 864e5).toISOString();
  const id = run(state, 'demand-save', { title: 'Post da equipe', flowId: 'flow-post', due: ahead });
  const code = state.demands.find(row => row.id === id).code;
  const marked = await propose(tools, 'set_write_with_ai', { demand: code, ai: true });
  assert.match(marked.line, /Post da equipe/);
  const [done] = await tools.execute([marked]);
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.equal(state.demands.find(row => row.id === id).content.ai, true);
});
