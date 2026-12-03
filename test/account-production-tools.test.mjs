import test from 'node:test';
import assert from 'node:assert/strict';
import { blankAgency } from '../agency-model.mjs';
import { accountProductionTools, prepareProductionWrite, readProduction } from '../graao-chat-tools.mjs';
import { blank, execute } from '../model.mjs';
import { presetFlows } from '../ui/production-data.js';

// Ferramentas da Produção para o chat da subconta aberta: sem "cliente", preparar sem mudar nada, ler as demandas.
function setup() {
  const agency = blankAgency();
  Object.assign(agency.profile, { first: 'Ana', last: 'Dona', name: 'Ana Dona', handle: 'ana' });
  agency.users.push(
    { id: 'u-luiz', first: 'Luiz', last: 'Costa', role: 'Agency User', handle: 'luiz' },
    { id: 'u-luiza', first: 'Luiza', last: 'Melo', role: 'Agency User', handle: 'luiza' },
    { id: 'u-caio', first: 'Caio', last: 'Reis', role: 'Agency User', handle: 'caio', permissionMode: 'restricted', permissions: ['contacts'] }
  );
  agency.accounts = { w1: { name: 'Soci', status: 'Active', handle: 'soci' } };
  const state = blank('Soci');
  state.productionFlows = presetFlows();
  state.profile.timezone = 'America/Sao_Paulo';
  const ctx = { agency, workspace: 'w1', state, zone: 'America/Sao_Paulo' };
  const run = command => execute(state, { ...command, person: { id: 'owner', name: 'Ana Dona', admin: true } });
  const demand = (title, extra = {}) => {
    const id = run({ type: 'demand-save', data: { flowId: 'flow-general', title, due: '2026-12-10T21:00:00.000Z', briefing: '', owner: 'u-luiz', people: {}, ...extra } });
    return state.demands.find(d => d.id === id);
  };
  return { agency, state, ctx, run, demand };
}

test('as ferramentas da subconta não pedem cliente e dizem módulo e se leem ou escrevem', () => {
  assert.deepEqual(accountProductionTools.map(t => t.function.name), ['ver_producao', 'ver_demandas', 'criar_demanda', 'mover_demanda', 'comentar_demanda', 'alterar_demanda']);
  for (const tool of accountProductionTools) {
    assert.equal(tool.type, 'function');
    assert.equal(tool.module, 'production');
    assert.equal(tool.access, /^ver_/.test(tool.function.name) ? 'read' : 'write');
    assert.equal(tool.function.parameters.properties.cliente, undefined, tool.function.name);
  }
});

test('preparar criar_demanda acha fluxo, etapa e pessoa pelo nome e não muda nada', () => {
  const { state, ctx } = setup();
  const before = JSON.stringify(state);
  const out = prepareProductionWrite('criar_demanda', { titulo: 'Carrossel de dezembro', fluxo: 'post para redes', prazo: '2026-12-15', pessoas: { design: 'luiza' } }, ctx);
  assert.equal(out.creates, 'demand');
  assert.equal(out.command.type, 'demand-save');
  assert.equal(out.command.id, undefined);
  assert.equal(out.command.data.flowId, 'flow-post');
  assert.equal(out.command.data.due, '2026-12-15T21:00:00.000Z');
  assert.equal(out.command.data.people['post-design'], 'u-luiza');
  assert.deepEqual(out.command.data.accountIds, []);
  assert.equal(out.line, 'Criar demanda "Carrossel de dezembro" no fluxo Post para redes · prazo 15/12 18:00 · Design: Luiza Melo');
  assert.equal(JSON.stringify(state), before);
});

test('preparar criar_demanda com responsável o põe em toda etapa sem pessoa e o mostra no cartão', () => {
  const { ctx } = setup();
  const out = prepareProductionWrite('criar_demanda', { titulo: 'Banner', prazo: '2026-12-08T09:30', responsavel: '@luiz' }, ctx);
  assert.equal(out.command.data.flowId, 'flow-general');
  assert.equal(out.command.data.owner, 'u-luiz');
  assert.equal(out.command.data.people['gen-producao'], 'u-luiz');
  assert.equal(out.line, 'Criar demanda "Banner" no fluxo Demanda avulsa · prazo 08/12 09:30 · responsável: Luiz Costa');
  assert.throws(() => prepareProductionWrite('criar_demanda', { titulo: 'Banner', prazo: '2026-12-08', responsavel: 'caio' }, ctx), /Caio Reis não tem a Produção na subconta Soci/);
});

test('mover_demanda pelo código manda de qual etapa sai', () => {
  const { ctx, demand } = setup();
  const d = demand('Banner de Natal');
  const out = prepareProductionWrite('mover_demanda', { demanda: 'd-0001', etapa: 'produção' }, ctx);
  assert.deepEqual(out.command, { type: 'demand-move', id: d.id, data: { from: 'gen-briefing', to: 'gen-producao' } });
  assert.equal(out.demandId, d.id);
  assert.equal(out.line, 'Mover D-0001 "Banner de Natal" de Briefing para Produção');
  assert.throws(() => prepareProductionWrite('mover_demanda', { demanda: 'D-0001', etapa: 'Edição' }, ctx), error => {
    assert.match(error.message, /não tem a etapa "Edição"/);
    assert.deepEqual(error.options, ['Briefing', 'Produção', 'Revisão', 'Aprovação', 'Entregue']);
    return true;
  });
  assert.throws(() => prepareProductionWrite('mover_demanda', { demanda: 'D-0001', etapa: 'Briefing' }, ctx), /já está na etapa Briefing/);
});

test('comentar_demanda pelo título monta o comando e mostra o texto no cartão', () => {
  const { ctx, demand } = setup();
  const d = demand('Banner de Natal');
  const out = prepareProductionWrite('comentar_demanda', { demanda: 'banner de natal', texto: 'Usar a foto nova' }, ctx);
  assert.deepEqual(out.command, { type: 'demand-comment', id: d.id, data: { text: 'Usar a foto nova' } });
  assert.equal(out.line, 'Comentar em D-0001 "Banner de Natal": "Usar a foto nova"');
  assert.throws(() => prepareProductionWrite('comentar_demanda', { demanda: 'D-0001', texto: '  ' }, ctx), /Escreva o comentário/);
});

test('demanda com título repetido pede o código', () => {
  const { ctx, demand } = setup();
  demand('Banner');
  demand('Banner');
  assert.throws(() => prepareProductionWrite('comentar_demanda', { demanda: 'Banner', texto: 'oi' }, ctx), error => {
    assert.match(error.message, /código/);
    assert.deepEqual(error.options, ['D-0001 Banner', 'D-0002 Banner']);
    return true;
  });
  assert.throws(() => prepareProductionWrite('comentar_demanda', { demanda: 'Cartaz', texto: 'oi' }, ctx), /Não achei a demanda "Cartaz"/);
});

test('alterar_demanda sem nada para mudar é recusado', () => {
  const { ctx, demand } = setup();
  demand('Banner');
  assert.throws(() => prepareProductionWrite('alterar_demanda', { demanda: 'D-0001' }, ctx), { message: 'Diga o que mudar na demanda.' });
});

test('alterar_demanda troca o prazo e a pessoa de uma etapa, mantendo as outras', () => {
  const { ctx, demand } = setup();
  const d = demand('Banner', { people: { 'gen-revisao': 'owner' } });
  const out = prepareProductionWrite('alterar_demanda', { demanda: 'D-0001', prazo: '2026-12-20', pessoas: { 'Produção': 'luiza' } }, ctx);
  assert.equal(out.command.type, 'demand-save');
  assert.equal(out.command.id, d.id);
  assert.equal(out.command.data.due, '2026-12-20T21:00:00.000Z');
  assert.deepEqual(out.command.data.people, { 'gen-revisao': 'owner', 'gen-producao': 'u-luiza' });
  assert.equal(out.command.data.owner, undefined);
  assert.equal(out.line, 'Alterar D-0001 "Banner": prazo 20/12 18:00 · Produção: Luiza Melo');
  const brief = prepareProductionWrite('alterar_demanda', { demanda: 'D-0001', briefing: 'Novo texto', responsavel: 'luiza' }, ctx);
  assert.equal(brief.command.data.owner, 'u-luiza');
  assert.equal(brief.command.data.briefing, 'Novo texto');
  assert.equal(brief.line, 'Alterar D-0001 "Banner": responsável: Luiza Melo · briefing novo');
});

test('uma demanda criada antes na mesma proposta vale como "$n"', () => {
  const { ctx } = setup();
  const refs = new Map([['$1', { kind: 'demand', flowId: 'flow-general', title: 'Banner' }], ['$2', { kind: 'contact' }]]);
  const out = prepareProductionWrite('comentar_demanda', { demanda: '$1', texto: 'Usar a foto nova' }, { ...ctx, refs });
  assert.deepEqual(out.command, { type: 'demand-comment', id: '$1', data: { text: 'Usar a foto nova' } });
  assert.equal(out.line, 'Comentar na demanda criada acima ("Banner"): "Usar a foto nova"');
  const move = prepareProductionWrite('mover_demanda', { demanda: '$1', etapa: 'Revisão' }, { ...ctx, refs });
  assert.deepEqual(move.command.data, { from: 'gen-briefing', to: 'gen-revisao' });
  for (const bad of ['$2', '$3']) assert.throws(() => prepareProductionWrite('comentar_demanda', { demanda: bad, texto: 'oi' }, { ...ctx, refs }), /não aponta para uma demanda criada antes/);
});

test('ver_demandas traz só as abertas da subconta, filtradas por pessoa', () => {
  const { state, ctx, run, demand } = setup();
  const a = demand('Banner', { due: '2026-12-12T21:00:00.000Z' });
  demand('Cartaz', { owner: 'u-luiza', due: '2026-12-09T21:00:00.000Z' });
  const closed = demand('Folder');
  run({ type: 'demand-move', id: closed.id, data: { from: 'gen-briefing', to: 'gen-entregue' } });
  const before = JSON.stringify(state);
  const all = readProduction('ver_demandas', {}, ctx).result;
  assert.equal(all.ok, true, JSON.stringify(all));
  assert.deepEqual(all.demandas.map(d => d.titulo), ['Cartaz', 'Banner']);
  assert.deepEqual(all.demandas[1], { codigo: 'D-0001', titulo: 'Banner', fluxo: 'Demanda avulsa', etapa: 'Briefing', vez: 'Luiz Costa', prazo: '12/12/2026 18:00' });
  assert.deepEqual(readProduction('ver_demandas', { pessoa: '@luiz' }, ctx).result.demandas.map(d => d.codigo), [a.code]);
  assert.deepEqual(readProduction('ver_demandas', { ate: '2026-12-10' }, ctx).result.demandas.map(d => d.titulo), ['Cartaz']);
  assert.deepEqual(readProduction('ver_demandas', { etapa: 'Entregue' }, ctx).result.demandas, []);
  const unknown = readProduction('ver_demandas', { pessoa: 'Zé' }, ctx).result;
  assert.equal(unknown.ok, false);
  assert.ok(unknown.opcoes.includes('Luiz Costa (@luiz)'));
  assert.equal(JSON.stringify(state), before);
});

test('ver_producao mostra a Produção da subconta aberta sem escolher cliente', () => {
  const { state, ctx } = setup();
  state.productionTeam = { owner: 'u-luiz', flows: {} };
  const { result } = readProduction('ver_producao', {}, ctx);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.cliente.nome, 'Soci');
  assert.ok(result.fluxos.some(f => f.nome === 'Demanda avulsa'));
  assert.ok(!result.pessoas.some(p => p.id === 'u-caio'));
  assert.equal(result.equipe.dono, 'Luiz Costa');
});
