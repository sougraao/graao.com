import test from 'node:test';
import assert from 'node:assert/strict';
import { accountToolset } from '../account-ask-tools.mjs';
import { blankAgency } from '../agency-model.mjs';
import { blank, execute } from '../model.mjs';
import { proposalHref } from '../ui/proposal-card.js';

// Conteúdo automático pelo chat da subconta: a IA lê o quadro e a pesquisa, e cada mudança vira uma linha do cartão
// "Confirmar ações" que só roda quando a pessoa confirma. Nada é postado nas redes.
const full = { modules: null, production: false, act: true, name: 'Ana Dona' };

function setup({ who = full } = {}) {
  const agency = blankAgency();
  agency.accounts = { w1: { name: 'Café Lua', status: 'Active', handle: 'cafelua' } };
  const state = blank('Café Lua');
  state.profile.timezone = 'America/Sao_Paulo';
  const commands = [];
  const runCommand = async command => {
    commands.push(structuredClone(command));
    const id = execute(state, { ...command, actor: 'Ana Dona' });
    return { id, state };
  };
  const tools = accountToolset({ who, agency, workspace: 'w1', loadView: async () => state, runCommand });
  return { state, tools, commands };
}
const propose = async (tools, name, args, items = []) => {
  const out = await tools.run(name, args, items);
  assert.equal(out.result.ok, true, `${name}: ${JSON.stringify(out.result)}`);
  return out.proposal;
};

test('as ferramentas de conteúdo aparecem para quem tem Marketing, e só para ele', () => {
  const names = setup().tools.defs.map(def => def.function.name);
  for (const name of ['get_content_studio', 'list_content_cards', 'get_content_card', 'get_content_research', 'save_content_settings', 'add_content_idea',
    'move_content_card', 'adjust_content_card', 'edit_content_card', 'prioritize_content_card', 'add_content_lesson', 'run_content_step', 'setup_content_automation',
    'set_content_results', 'get_content_review', 'save_content_review']) {
    assert.ok(names.includes(name), name);
  }
  const contactsOnly = setup({ who: { ...full, modules: ['contacts'] } }).tools.defs.map(def => def.function.name);
  assert.ok(!contactsOnly.some(name => /content/.test(name)));
});

test('pelo chat: perfil, ideia, texto, aprovação e descarte, cada um só depois de confirmar', async () => {
  const { state, tools, commands } = setup();
  const settings = await propose(tools, 'save_content_settings', { about: 'Cafeteria de bairro em Curitiba', audience: 'Quem trabalha perto', postsPerDay: 2,
    searchTerms: ['café especial'], freebies: ['ROTEIRO: guia de cafés da cidade'], images: 'all' });
  assert.equal(settings.line, 'Salvar no conteúdo automático: quem é a marca, público, posts por dia: 2, materiais do "Comenta", termos de busca, imagens da arte: uma por slide (pagas, na OpenAI)');
  const look = await propose(tools, 'save_content_settings', { paidAuto: true, artStyle: 'Foto editorial em luz natural', artNever: ['gente sorrindo para a câmera'], artExtras: ['pill'] });
  assert.equal(look.line, 'Salvar no conteúdo automático: permitir que as automações gerem imagens pagas (cada imagem é cobrada na OpenAI de quem salvou a automação), estilo visual, o que nunca aparece na arte, enfeites da arte: botão "comenta palavra" no último slide');
  assert.equal((await tools.run('save_content_settings', { artExtras: ['brilho'] }, [])).result.ok, false);
  assert.equal((await tools.run('save_content_settings', { freebies: ['sem palavra'] }, [])).result.ok, false);
  assert.equal((await tools.run('save_content_settings', {}, [])).result.ok, false);
  assert.equal(commands.length, 0, 'propor não muda nada');

  const idea = await propose(tools, 'add_content_idea', { title: 'Por que o café coado voltou', format: 'carrossel', priority: true });
  assert.equal(idea.line, 'Anotar a ideia "Por que o café coado voltou" em Ideias · formato Carrossel · com prioridade');
  assert.equal(idea.creates, 'card');
  const prioritized = await propose(tools, 'prioritize_content_card', { cardId: '$1', priority: false }, [idea]);
  assert.equal(prioritized.line, 'Tirar a prioridade do card criado acima (Por que o café coado voltou)');

  const results = await tools.execute([settings, idea, look]);
  assert.deepEqual(results.map(row => row.ok), [true, true, true]);
  assert.equal(results[1].kind, 'card');
  assert.equal(proposalHref(results[1].kind, results[1].id), '#marketing/content');
  assert.equal(state.contentStudio.art.paidAuto, true);
  assert.equal(state.contentStudio.art.style, 'Foto editorial em luz natural');
  assert.deepEqual(state.contentStudio.art.never, ['gente sorrindo para a câmera']);
  assert.deepEqual(state.contentStudio.art.extras, ['pill']);
  assert.equal(state.contentStudio.profile.about, 'Cafeteria de bairro em Curitiba');
  assert.deepEqual(state.contentStudio.profile.freebies, [{ word: 'ROTEIRO', material: 'guia de cafés da cidade' }]);
  assert.deepEqual(state.contentStudio.sources.terms, ['café especial']);
  assert.equal(state.contentStudio.art.images, 'all');
  const card = state.contentCards[0];
  assert.equal(card.number, 1);
  assert.equal(card.priority, true);

  // Sem texto não aprova: o cartão já recusa.
  assert.equal((await tools.run('move_content_card', { cardId: '#1', to: 'approved' }, [])).result.ok, false);

  const edit = await propose(tools, 'edit_content_card', { cardId: '1', hook: 'O coado voltou e não é moda', slides: ['O coado voltou\nE tem motivo.', 'Comenta ROTEIRO'], word: 'roteiro', postAt: '2026-12-09' });
  assert.equal(edit.line, 'Editar o card #1 "Por que o café coado voltou" · gancho · 2 slides · "Comenta ROTEIRO" · postar em 09/12');
  assert.deepEqual((await tools.execute([edit])).map(row => row.ok), [true]);
  assert.deepEqual(card.slides.map(slide => [slide.title, slide.text]), [['O coado voltou', 'E tem motivo.'], ['Comenta ROTEIRO', '']]);
  assert.equal(card.word, 'ROTEIRO');
  assert.equal(card.material, 'guia de cafés da cidade');

  const approve = await propose(tools, 'move_content_card', { cardId: '1', to: 'approved' });
  assert.equal(approve.line, 'Aprovar o texto do card #1 "Por que o café coado voltou"');
  await tools.execute([approve]);
  assert.equal(card.column, 'approved');
  assert.match(card.history.at(-1).text, /aprovado por Ana Dona/);

  assert.equal((await tools.run('move_content_card', { cardId: '1', to: 'archived' }, [])).result.ok, false, 'descartar pede o motivo');
  const discard = await propose(tools, 'move_content_card', { cardId: '1', to: 'archived', note: 'assunto repetido' });
  assert.equal(discard.line, 'Descartar o card #1 "Por que o café coado voltou" · motivo: "assunto repetido"');
  await tools.execute([discard]);
  assert.equal(card.column, 'archived');
  const restore = await propose(tools, 'move_content_card', { cardId: '1', to: 'restore' });
  await tools.execute([restore]);
  assert.equal(card.column, 'approved');
});

test('pelo chat: ajuste, etapas e automações entram na fila com a OpenAI de quem confirmou', async () => {
  const { state, tools } = setup();
  execute(state, { type: 'content-settings', data: { profile: { about: 'Cafeteria', audience: 'Vizinhos' } } });
  const id = execute(state, { type: 'content-idea', data: { title: 'Coado em casa' } });
  execute(state, { type: 'content-card', id, data: { slides: [{ title: 'Coado', text: 'Em 4 passos.' }], caption: 'Salve para fazer amanhã.' } });
  execute(state, { type: 'content-move', id, data: { to: 'review' } });

  const adjust = await propose(tools, 'adjust_content_card', { cardId: '#1', note: 'mais curto' });
  assert.equal(adjust.line, 'Pedir ajuste no card #1 "Coado em casa": "mais curto" · a IA reescreve com a sua OpenAI');
  await tools.execute([adjust]);
  assert.deepEqual(state.workflowOutbox.at(-1), { kind: 'content', action: 'rewrite', cardId: id, note: 'mais curto', aiKey: null });

  assert.equal((await propose(tools, 'run_content_step', { step: 'research', topics: 5 })).line, 'Rodar agora a pesquisa do dia (5 assuntos) com a sua OpenAI');
  assert.equal((await propose(tools, 'run_content_step', { step: 'write' })).line, 'Escrever agora os posts que faltam para a meta do dia com a sua OpenAI');
  assert.equal((await tools.run('run_content_step', { step: 'art', cardId: '1' }, [])).result.ok, false, 'arte só de card aprovado');
  execute(state, { type: 'content-move', id, data: { to: 'approved' } });
  const art = await propose(tools, 'run_content_step', { step: 'art', cardId: '1' });
  assert.equal(art.line, 'Montar a arte do card #1 "Coado em casa" na Prancheta com a sua OpenAI, sem imagem com IA');
  execute(state, { type: 'content-settings', data: { art: { images: 'cover' } } });
  assert.equal((await propose(tools, 'run_content_step', { step: 'art', cardId: '1' })).line, 'Montar a arte do card #1 "Coado em casa" na Prancheta com a sua OpenAI, gerando 1 imagem paga');
  await tools.execute([art]);
  assert.deepEqual(state.workflowOutbox.at(-1), { kind: 'content', action: 'art', cardId: id, aiKey: null });

  assert.equal((await tools.run('setup_content_automation', { time: '7h' }, [])).result.ok, false);
  const setupFlows = await propose(tools, 'setup_content_automation', { time: '06:30', weekdays: true });
  assert.equal(setupFlows.line, 'Ligar as automações de conteúdo: pesquisa às 06:30 de segunda a sexta, copy logo depois da pesquisa e arte (sem imagem paga) quando um card for aprovado · usam a sua OpenAI');
  const [done] = await tools.execute([setupFlows]);
  assert.equal(done.ok, true);
  const flows = state.workflows.filter(row => row.contentFlow);
  assert.deepEqual(flows.map(row => row.contentFlow).sort(), ['art', 'research', 'write']);
  const { frequency, time } = flows.find(row => row.contentFlow === 'research').triggers[0].config;
  assert.deepEqual({ frequency, time }, { frequency: 'weekdays', time: '06:30' });
  assert.match((await propose(tools, 'setup_content_automation', {})).line, /^Atualizar e ligar as automações de conteúdo: pesquisa às 07:00 todo dia/);

  execute(state, { type: 'content-move', id, data: { to: 'review' } });
  assert.equal((await propose(tools, 'move_content_card', { cardId: '1', to: 'approved' })).line,
    'Aprovar o texto do card #1 "Coado em casa" · a automação monta a arte na Prancheta');
  const lesson = await propose(tools, 'add_content_lesson', { rule: 'Nunca citar preço de concorrente', said: 'não fala do preço dos outros' });
  assert.equal(lesson.line, 'Guardar para sempre a lição do conteúdo automático: "Nunca citar preço de concorrente"');
  await tools.execute([lesson]);
  assert.equal(state.contentStudio.profile.lessons.at(-1).rule, 'Nunca citar preço de concorrente');
});

test('pelo chat: o resumo, a lista, o card e a pesquisa, sem a chave de ninguém', async () => {
  const { state, tools } = setup();
  execute(state, { type: 'content-settings', data: { profile: { about: 'Cafeteria', audience: 'Vizinhos', handle: '@cafelua' }, aiKey: { session: 'u-ana', user: '', agency: 'agency' } } });
  for (const title of ['Coado em casa', 'Leite vegetal', 'Café gelado']) execute(state, { type: 'content-idea', data: { title } });
  execute(state, { type: 'content-card', id: state.contentCards[0].id, data: { caption: 'Legenda', slides: [{ title: 'Um', text: 'Dois' }], sources: [{ title: 'Pesquisa', url: 'https://exemplo.test/a', date: '2026-12-06' }] } });
  execute(state, { type: 'content-move', id: state.contentCards[0].id, data: { to: 'review' } });

  const studio = (await tools.run('get_content_studio', {}, [])).result;
  assert.equal(studio.ok, true);
  assert.deepEqual(studio.counts, { ideas: 2, review: 1, approved: 0, ready: 0, posted: 0, archived: 0 });
  assert.deepEqual(studio.waiting, [{ number: 1, title: 'Coado em casa' }]);
  assert.equal(studio.profile.handle, '@cafelua');
  assert.equal(studio.profileReady, true);
  assert.ok(!JSON.stringify(studio).includes('u-ana'), 'a chave de quem salvou não vai para a IA');

  const listed = (await tools.run('list_content_cards', { column: 'ideas' }, [])).result;
  assert.deepEqual(listed.cards.map(card => card.number), [3, 2]);
  assert.equal(listed.cards[0].columnName, 'Ideias');
  assert.equal((await tools.run('list_content_cards', { query: 'leite' }, [])).result.total, 1);

  const one = (await tools.run('get_content_card', { cardId: '#1' }, [])).result;
  assert.equal(one.card.caption, 'Legenda');
  assert.deepEqual(one.slides, [{ title: 'Um', text: 'Dois', art: '' }]);
  assert.equal(one.sources[0].url, 'https://exemplo.test/a');
  assert.equal((await tools.run('get_content_card', { cardId: '#99' }, [])).result.ok, false);

  assert.match((await tools.run('get_content_research', {}, [])).result.aviso, /Ainda não houve pesquisa/);
  execute(state, { type: 'content-apply', data: { action: 'research', radar: { topics: [
    { title: 'Coado volta às cafeterias', what: 'x', sources: [{ title: 'Jornal', url: 'https://exemplo.test/b', date: '2026-12-06' }], score: { novelty: 20, signal: 25, audience: 20, conversation: 15 } }
  ] } } });
  const research = (await tools.run('get_content_research', {}, [])).result;
  assert.equal(research.topics[0].title, 'Coado volta às cafeterias');
  assert.equal(research.topics[0].heat, 80);
  assert.equal(research.topics[0].format, 'Carrossel');
});

test('o contexto do chat traz o quadro de conteúdo: o que espera aprovação e a última pesquisa', async () => {
  const { buildAccountContext } = await import('../account-ask.mjs');
  const { state } = setup();
  assert.doesNotMatch(buildAccountContext({ name: 'Café Lua', view: state, access: full }), /Conteúdo automático/, 'sem conteúdo, nada no contexto');
  execute(state, { type: 'content-settings', data: { profile: { about: 'Cafeteria', audience: 'Vizinhos' } } });
  const id = execute(state, { type: 'content-idea', data: { title: 'Coado em casa' } });
  execute(state, { type: 'content-card', id, data: { caption: 'Legenda' } });
  execute(state, { type: 'content-move', id, data: { to: 'review' } });
  execute(state, { type: 'content-idea', data: { title: 'Café gelado' } });
  const context = buildAccountContext({ name: 'Café Lua', view: state, access: full });
  assert.match(context, /Conteúdo automático: 1 em Ideias, 1 em Texto para aprovar, 0 em Aprovado, fazer arte, 0 em Pronto para postar, 0 em Postado\./);
  assert.match(context, /Esperando aprovação do texto: #1 Coado em casa\./);
  assert.doesNotMatch(buildAccountContext({ name: 'Café Lua', view: state, access: { ...full, modules: ['contacts'] } }), /Conteúdo automático/);
});
