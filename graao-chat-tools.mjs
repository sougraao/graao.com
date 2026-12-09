// Ferramentas da Produção para o chat com IA.
// - Pergunte ao Graao (agência, spec 4.1 e 4.2): ver a produção de um cliente e criar demandas, na hora.
// - Pergunte ao <subconta>: as mesmas, sem escolher cliente, mais ver, mover, comentar e alterar demandas. A escrita
//   só é preparada aqui (acha os nomes, confere e monta o comando e a linha do cartão, sem mudar nada); quem executa
//   é a confirmação da pessoa (account-ask-tools.mjs).
// A escrita passa pelo mesmo runCommand das telas, como a pessoa que perguntou; a permissão é a da tela.
// Todo erro volta ao modelo como { ok: false, erro, opcoes? }, para ele explicar ou perguntar ao usuário.
import { openClients } from './mentions.mjs';
import { productionPeople } from './production-access.mjs';
import { mentionToken } from './ui/mention-format.js';
import { stepOf, turnOf } from './ui/production-data.js';
import { zonedIso } from './ui/social-data.js';

export const CREATE_LIMIT = 5;
const DUE_HELP = 'Informe o prazo como AAAA-MM-DD ou AAAA-MM-DDTHH:mm.';
const DUE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/;
const REF = /^\$\d+$/;
const LIST = 50;
const fold = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const bare = value => fold(value).replace(/^[@#]/, '');
const personName = p => `${p?.first || ''} ${p?.last || ''}`.trim();
const plainObject = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
const clip = (text, size) => {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > size ? `${clean.slice(0, size - 1)}…` : clean;
};

const who = 'Aceita o identificador (@luiz), o id ou o nome.';
const demandFields = {
  titulo: { type: 'string', description: 'Título curto da demanda.' },
  fluxo: { type: 'string', description: 'Nome do fluxo. Sem ele, vai o fluxo de demanda avulsa.' },
  responsavel: { type: 'string', description: `Quem fica com a demanda: vira o dono e a pessoa de toda etapa que não estiver em "pessoas". ${who}` },
  pessoas: { type: 'object', additionalProperties: { type: 'string' }, description: `Pessoa por etapa, quando o pedido divide o trabalho: { "Design": "@ana" }. A chave é o nome da etapa; o valor é a pessoa. ${who}` },
  prazo: { type: 'string', description: 'Prazo final no fuso da subconta: AAAA-MM-DD (vale 18:00) ou AAAA-MM-DDTHH:mm. Converta "em uma semana" pela data de hoje.' },
  briefing: { type: 'string', description: 'O briefing montado na conversa, até 5.000 caracteres.' }
};
const fn = (name, description, properties, required = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } }
});

export const chatToolDefs = [
  fn('ver_producao_do_cliente', 'Mostra a Produção de uma subconta (cliente): os fluxos ativos com as etapas, as pessoas que podem receber demandas ali e a equipe padrão. Use antes de criar uma demanda quando precisar dos nomes dos fluxos, das etapas ou das pessoas.',
    { cliente: { type: 'string', description: 'A subconta. Aceita o identificador (@soci), o id ou o nome.' } }, ['cliente']),
  fn('criar_demanda', 'Cria uma demanda na Produção de uma subconta, como a pessoa que pediu. Só use quando o usuário pedir para criar, cadastrar ou distribuir uma demanda, depois de saber o cliente, o título e o prazo. Nunca diga que criou sem esta ferramenta devolver ok.',
    { cliente: { type: 'string', description: 'A subconta. Aceita o identificador (@soci), o id ou o nome.' }, ...demandFields }, ['cliente', 'titulo', 'prazo'])
];

const demandArg = { type: 'string', description: 'A demanda: o código (D-0042) ou o título. Para a demanda que um item anterior desta mesma proposta cria, use "$n", com n a posição desse item (1, 2…).' };
const proposed = 'Nada muda até a pessoa confirmar no cartão: não diga que fez.';
const production = (tool, access) => ({ ...tool, module: 'production', access });

/** As ferramentas da Produção no chat da subconta aberta (sem "cliente"). module e access ficam ao lado da definição. */
export const accountProductionTools = [
  production(fn('ver_producao', 'Mostra a Produção desta subconta: os fluxos ativos com as etapas, quem pode receber demandas e a equipe padrão. Use antes de propor uma demanda quando precisar dos nomes dos fluxos, das etapas ou das pessoas.', {}), 'read'),
  production(fn('ver_demandas', `Lista as demandas abertas desta subconta (até ${LIST}, pelo prazo), com código, fluxo, etapa e de quem é a vez. Use para achar uma demanda antes de mover, comentar ou alterar.`, {
    fluxo: { type: 'string', description: 'Só as deste fluxo (nome).' },
    etapa: { type: 'string', description: 'Só as que estão nesta etapa (nome).' },
    pessoa: { type: 'string', description: `Só as que estão na vez desta pessoa. ${who}` },
    ate: { type: 'string', description: 'Só as com prazo até esta data (AAAA-MM-DD), no fuso da subconta.' }
  }), 'read'),
  production(fn('criar_demanda', `Propõe criar uma demanda na Produção desta subconta, depois de saber o título e o prazo. ${proposed}`, demandFields, ['titulo', 'prazo']), 'write'),
  production(fn('mover_demanda', `Propõe mover uma demanda para outra etapa do fluxo dela. ${proposed}`, {
    demanda: demandArg, etapa: { type: 'string', description: 'O nome da etapa de destino.' }
  }, ['demanda', 'etapa']), 'write'),
  production(fn('comentar_demanda', `Propõe um comentário numa demanda. ${proposed}`, {
    demanda: demandArg, texto: { type: 'string', description: 'O comentário, até 2.000 caracteres.' }
  }, ['demanda', 'texto']), 'write'),
  production(fn('alterar_demanda', `Propõe mudar o prazo, o briefing, o responsável ou a pessoa de uma etapa de uma demanda. Mande só o que muda. ${proposed}`, {
    demanda: demandArg, prazo: demandFields.prazo, briefing: { type: 'string', description: 'O briefing novo inteiro, até 5.000 caracteres.' },
    responsavel: demandFields.responsavel, pessoas: demandFields.pessoas
  }, ['demanda']), 'write')
];

/** O prazo em UTC. Só a data quer dizer 18:00 no fuso da subconta. */
export function dueFor(prazo, zone = 'America/Sao_Paulo') {
  const m = DUE.exec(String(prazo ?? '').trim());
  if (!m) throw new Error(DUE_HELP);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const h = m[4] === undefined ? 18 : Number(m[4]), mi = m[5] === undefined ? 0 : Number(m[5]);
  const real = mo >= 1 && mo <= 12 && d >= 1 && new Date(Date.UTC(y, mo - 1, d)).getUTCDate() === d && h <= 23 && mi <= 59;
  if (!real) throw new Error(DUE_HELP);
  return zonedIso({ y, m: mo, d, h, mi }, zone);
}

/** Data e hora no fuso da subconta: "15/12 18:00" no cartão, "15/12/2026 18:00" com o ano. */
function whenOf(iso, zone, year = false) {
  const options = { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...(year && { year: 'numeric' }) };
  let format;
  try { format = new Intl.DateTimeFormat('pt-BR', { ...options, timeZone: zone }); } catch { format = new Intl.DateTimeFormat('pt-BR', { ...options, timeZone: 'America/Sao_Paulo' }); }
  return format.format(new Date(iso)).replace(', ', ' ');
}

const optionOf = item => (item.handle ? `${item.name} (@${item.handle})` : item.name);

/**
 * Acha um item pela consulta: identificador exato, depois id, depois nome exato, depois um único nome que contém.
 * `fields` é a ordem dos campos exatos; o último é o nome, que também vale para "contém". Sem maiúsculas nem acentos.
 * Sem um único resultado: `options` traz os que bateram (`ambiguous: true`) ou, se nenhum bateu, todos (até 30).
 */
export function findOne(items, query, fields) {
  const q = bare(query);
  const list = items || [];
  if (q) {
    for (const field of fields) {
      const hit = list.filter(item => item[field] && bare(item[field]) === q);
      if (hit.length === 1) return { match: hit[0] };
      if (hit.length > 1) return { options: hit.map(optionOf), ambiguous: true };
    }
    const name = fields.at(-1);
    const part = list.filter(item => fold(item[name]).includes(q));
    if (part.length === 1) return { match: part[0] };
    if (part.length > 1) return { options: part.map(optionOf), ambiguous: true };
  }
  return { options: list.slice(0, 30).map(optionOf) };
}

export class ToolError extends Error {
  constructor(message, options) { super(message); this.options = options; }
}
const pick = (items, query, fields, { none, many }) => {
  const found = findOne(items, query, fields);
  if (found.match) return found.match;
  throw new ToolError(found.ambiguous ? many(query) : none(query), found.options);
};

/** O erro de uma ferramenta como o modelo o recebe. */
export function failureOf(error) {
  const result = { ok: false, erro: String(error?.message || 'Não foi possível concluir.') };
  if (error instanceof ToolError && error.options?.length) result.opcoes = error.options;
  return result;
}

function clientsOf(ctx) {
  return openClients(ctx.agency, ctx.who, ctx.workspaces).map(w => ({
    id: w.id, handle: ctx.agency.accounts?.[w.id]?.handle || '', name: ctx.agency.accounts?.[w.id]?.name || w.name || w.id
  }));
}
const findClient = (ctx, query) => pick(clientsOf(ctx), query, ['handle', 'id', 'name'], {
  none: q => `Não achei a subconta "${q}". Pergunte ao usuário qual é.`, many: q => `Mais de uma subconta bate com "${q}". Pergunte ao usuário qual é.`
});
/** A subconta aberta, no mesmo formato de um cliente da agência. */
const clientIn = ctx => ctx.client || {
  id: ctx.workspace, handle: ctx.agency.accounts?.[ctx.workspace]?.handle || '',
  name: ctx.agency.accounts?.[ctx.workspace]?.name || ctx.state?.profile?.name || ctx.workspace
};

function handleOf(agency, id) {
  return id === 'owner' ? agency.profile?.handle || '' : agency.users?.find(u => u.id === id)?.handle || '';
}
/** Quem pode receber demandas na subconta, com o identificador. */
function poolOf(agency, workspace) {
  return productionPeople(agency, workspace).map(p => ({ id: p.id, name: p.name || p.id, handle: handleOf(agency, p.id), role: p.role }));
}
function findPerson(agency, pool, query, client) {
  const found = findOne(pool, query, ['handle', 'id', 'name']);
  if (found.match) return found.match;
  // Alguém da agência que não tem a Produção aqui: diz quem é e devolve quem pode receber.
  const everyone = [{ id: 'owner', name: agency.profile?.name || personName(agency.profile) || 'Dono da agência', handle: agency.profile?.handle || '' },
    ...(agency.users || []).filter(u => u?.id).map(u => ({ id: u.id, name: personName(u) || u.email || u.id, handle: u.handle || '' }))];
  const outside = findOne(everyone, query, ['handle', 'id', 'name']).match;
  if (outside) throw new ToolError(`${outside.name} não tem a Produção na subconta ${client.name}. Escolha quem pode receber.`, pool.map(optionOf));
  if (found.ambiguous) throw new ToolError(`Mais de uma pessoa bate com "${query}". Pergunte ao usuário qual é.`, found.options);
  throw new ToolError(`Não achei a pessoa "${query}" entre quem pode receber demandas nesta subconta.`, pool.map(optionOf));
}

const activeFlows = state => (state?.productionFlows || []).filter(f => !f.archived);
const unhandled = items => items.map(item => ({ ...item, handle: '' }));
const findFlow = (flows, query) => pick(unhandled(flows), query, ['id', 'name'], {
  none: q => `Não achei o fluxo "${q}" nesta subconta.`, many: q => `Mais de um fluxo bate com "${q}".`
});
const findStep = (flow, steps, query) => pick(unhandled(steps), query, ['id', 'name'], {
  none: q => `O fluxo ${flow.name} não tem a etapa "${q}".`, many: q => `Mais de uma etapa bate com "${q}".`
});

/** Pessoa por etapa pelo nome da etapa e da pessoa, com as partes da linha do cartão ("Design: Rafa"). */
function stepPeople(agency, pool, flow, steps, given, client) {
  const people = {}, named = [];
  for (const [stepName, personQuery] of Object.entries(plainObject(given))) {
    const step = findStep(flow, steps, stepName);
    const person = findPerson(agency, pool, personQuery, client);
    people[step.id] = person.id;
    named.push(`${step.name}: ${person.name}`);
  }
  return { people, named };
}

/**
 * A demanda pelo código, id ou título. "$n" aponta para a demanda que o item n desta proposta cria (`ctx.refs`,
 * Map "$n" → { kind, flowId, title }): ela ainda não existe, então vale a primeira etapa do fluxo dela.
 */
function findDemand(ctx, query) {
  const value = String(query ?? '').trim();
  if (REF.test(value)) {
    const ref = ctx.refs?.get(value);
    if (ref?.kind !== 'demand') throw new ToolError(`"${value}" não aponta para uma demanda criada antes nesta proposta.`);
    const flow = (ctx.state?.productionFlows || []).find(f => f.id === ref.flowId);
    const title = clip(ref.title, 80);
    return { demand: { id: value, title: ref.title, flowId: ref.flowId, stepId: flow?.steps?.[0]?.id || '', people: {}, owner: '' }, flow,
      label: `a demanda criada acima ("${title}")`, at: `na demanda criada acima ("${title}")` };
  }
  const demands = (ctx.state?.demands || []).map(d => ({ ...d, name: `${d.code} ${d.title}`, handle: '' }));
  const demand = pick(demands, value, ['code', 'id', 'title'], {
    none: q => `Não achei a demanda "${q}" nesta subconta.`, many: q => `Mais de uma demanda bate com "${q}". Pergunte ao usuário qual é, pelo código.`
  });
  const label = `${demand.code} "${clip(demand.title, 80)}"`;
  return { demand, flow: (ctx.state?.productionFlows || []).find(f => f.id === demand.flowId), label, at: `em ${label}` };
}

function prepareCreate(args, ctx) {
  const title = String(args.titulo ?? '').trim();
  if (!title) throw new ToolError('Informe o título da demanda.');
  const { agency, state, zone } = ctx, client = clientIn(ctx);
  const due = dueFor(args.prazo, zone);
  const flows = activeFlows(state);
  const flow = args.fluxo ? findFlow(flows, args.fluxo) : flows.find(f => f.kind === 'general');
  if (!flow) throw new ToolError('Esta subconta não tem fluxo de demanda avulsa ativo. Diga qual fluxo usar.', flows.map(f => f.name));
  const pool = poolOf(agency, client.id);
  const steps = (flow.steps || []).filter(s => s.phase !== 'done');
  const { people, named } = stepPeople(agency, pool, flow, steps, args.pessoas, client);
  const owner = args.responsavel ? findPerson(agency, pool, args.responsavel, client) : null;
  if (owner) for (const step of steps) people[step.id] ??= owner.id;
  const data = { flowId: flow.id, title, people, due, briefing: String(args.briefing ?? '').slice(0, 5000), ...(owner && { owner: owner.id }), ...(flow.kind === 'post' && { accountIds: [] }) };
  const line = [`Criar demanda "${clip(title, 120)}" no fluxo ${flow.name}`, `prazo ${whenOf(due, zone)}`, owner && `responsável: ${owner.name}`, ...named].filter(Boolean).join(' · ');
  return { command: { type: 'demand-save', data }, line, creates: 'demand' };
}

function prepareMove(args, ctx) {
  const { demand, flow, label } = findDemand(ctx, args.demanda);
  if (!flow) throw new ToolError('O fluxo desta demanda não existe mais.');
  const to = findStep(flow, flow.steps || [], args.etapa);
  if (to.id === demand.stepId) throw new ToolError(`A demanda já está na etapa ${to.name}.`);
  const from = stepOf(flow, demand.stepId);
  return { command: { type: 'demand-move', id: demand.id, data: { from: demand.stepId, to: to.id } }, line: `Mover ${label} de ${from?.name || 'onde está'} para ${to.name}`, demandId: demand.id };
}

function prepareComment(args, ctx) {
  const { demand, at } = findDemand(ctx, args.demanda);
  const text = String(args.texto ?? '').trim();
  if (!text) throw new ToolError('Escreva o comentário.');
  return { command: { type: 'demand-comment', id: demand.id, data: { text: text.slice(0, 2000) } }, line: `Comentar ${at}: "${clip(text, 160)}"`, demandId: demand.id };
}

function prepareEdit(args, ctx) {
  const { demand, flow, label } = findDemand(ctx, args.demanda);
  const briefing = typeof args.briefing === 'string' ? args.briefing.trim() : '';
  if (!args.prazo && !briefing && !args.responsavel && !Object.keys(plainObject(args.pessoas)).length) throw new ToolError('Diga o que mudar na demanda.');
  if (!flow) throw new ToolError('O fluxo desta demanda não existe mais.');
  const { agency, zone } = ctx, client = clientIn(ctx), data = {}, parts = [];
  if (args.prazo) {
    data.due = dueFor(args.prazo, zone);
    parts.push(`prazo ${whenOf(data.due, zone)}`);
  }
  const pool = poolOf(agency, client.id);
  const steps = (flow.steps || []).filter(s => s.phase !== 'done');
  const { people, named } = stepPeople(agency, pool, flow, steps, args.pessoas, client);
  const owner = args.responsavel ? findPerson(agency, pool, args.responsavel, client) : null;
  if (owner) {
    data.owner = owner.id;
    parts.push(`responsável: ${owner.name}`);
    for (const step of steps) people[step.id] ??= owner.id;
  }
  // O modelo da Produção troca as pessoas por inteiro: as etapas que o pedido não citou ficam como estão.
  if (Object.keys(people).length) data.people = { ...plainObject(demand.people), ...people };
  parts.push(...named);
  if (briefing) {
    data.briefing = briefing.slice(0, 5000);
    parts.push('briefing novo');
  }
  return { command: { type: 'demand-save', id: demand.id, data }, line: `Alterar ${label}: ${parts.join(' · ')}`, demandId: demand.id };
}

const preparers = { criar_demanda: prepareCreate, mover_demanda: prepareMove, comentar_demanda: prepareComment, alterar_demanda: prepareEdit };

/**
 * Prepara uma escrita da Produção na subconta aberta, sem mudar nada: { command, line, creates?, demandId? }.
 * `ctx`: { agency, workspace, state (o que a pessoa vê), zone, refs? }. Argumento que não confere lança ToolError.
 */
export function prepareProductionWrite(name, args, ctx) {
  if (!Object.hasOwn(preparers, name)) throw new ToolError(`Ferramenta desconhecida: ${name}.`);
  return preparers[name](plainObject(args), ctx);
}

/** Fluxos ativos com as etapas, quem pode receber demandas e a equipe padrão. */
function productionOf(agency, client, state) {
  const pool = poolOf(agency, client.id);
  const nameOf = id => pool.find(p => p.id === id)?.name || '';
  const flows = activeFlows(state);
  const team = state?.productionTeam || {};
  const teamFlows = {};
  for (const flow of flows) {
    const chosen = team.flows?.[flow.id] || {};
    const row = {};
    for (const step of flow.steps || []) if (nameOf(chosen[step.id])) row[step.name] = nameOf(chosen[step.id]);
    if (Object.keys(row).length) teamFlows[flow.name] = row;
  }
  return {
    ok: true,
    cliente: { id: client.id, nome: client.name, identificador: client.handle, mencao: client.handle ? `@${client.handle}` : client.name },
    fluxos: flows.map(f => ({ id: f.id, nome: f.name, tipo: f.kind === 'post' ? 'post' : 'avulsa', etapas: (f.steps || []).map(s => s.name) })),
    pessoas: pool.map(p => ({ id: p.id, nome: p.name, identificador: p.handle, funcao: p.role, mencao: p.handle ? `@${p.handle}` : '' })),
    equipe: { dono: nameOf(team.owner), fluxos: teamFlows }
  };
}

function listDemands(args, ctx) {
  const { agency, state, zone } = ctx, client = clientIn(ctx);
  const flowById = new Map((state?.productionFlows || []).map(f => [f.id, f]));
  const pool = poolOf(agency, client.id);
  let rows = (state?.demands || []).filter(d => {
    const step = stepOf(flowById.get(d.flowId), d.stepId);
    return step && step.phase !== 'done';
  });
  const flow = args.fluxo ? findFlow(activeFlows(state), args.fluxo) : null;
  if (flow) rows = rows.filter(d => d.flowId === flow.id);
  if (args.etapa) {
    const steps = (flow ? [flow] : activeFlows(state)).flatMap(f => f.steps || []);
    const q = bare(args.etapa);
    const ids = new Set(steps.filter(s => bare(s.id) === q || bare(s.name) === q).map(s => s.id));
    if (!ids.size) throw new ToolError(`Não achei a etapa "${args.etapa}"${flow ? ` no fluxo ${flow.name}` : ''}.`, [...new Set(steps.map(s => s.name))]);
    rows = rows.filter(d => ids.has(d.stepId));
  }
  if (args.pessoa) {
    const person = findPerson(agency, pool, args.pessoa, client);
    rows = rows.filter(d => turnOf(d, flowById.get(d.flowId)) === person.id);
  }
  if (args.ate) {
    const text = String(args.ate).trim();
    const limit = Date.parse(dueFor(/^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T23:59` : text, zone));
    rows = rows.filter(d => Date.parse(d.due) <= limit);
  }
  rows.sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9')));
  const nameOf = id => pool.find(p => p.id === id)?.name || '';
  const demandas = rows.slice(0, LIST).map(d => {
    const own = flowById.get(d.flowId);
    // As do conteúdo automático vêm marcadas, com o calor da pauta (0 a 100) quando vieram da pesquisa.
    return { codigo: d.code, titulo: d.title, fluxo: own?.name || '', etapa: stepOf(own, d.stepId)?.name || '', vez: nameOf(turnOf(d, own)), prazo: d.due ? whenOf(d.due, zone, true) : '',
      ...(d.content && { conteudo: true, ...(Number.isFinite(d.content.heat) && { calor: d.content.heat }) }) };
  });
  return { ok: true, demandas, ...(rows.length > LIST && { total: rows.length }) };
}

const readers = {
  ver_producao: (args, ctx) => productionOf(ctx.agency, clientIn(ctx), ctx.state),
  ver_demandas: listDemands
};

/** Roda uma leitura da Produção na subconta aberta (mesmo `ctx` do preparar). Erro vira { ok: false }. */
export function readProduction(name, args, ctx) {
  try {
    if (!Object.hasOwn(readers, name)) throw new ToolError(`Ferramenta desconhecida: ${name}.`);
    return { result: readers[name](plainObject(args), ctx) };
  } catch (error) {
    return { result: failureOf(error) };
  }
}

/**
 * A demanda criada como o chat a mostra: `result` para o modelo e `action`, o cartão gravado em metadata.actions.
 * `client`: { id, handle, name } da subconta; `state` já com a demanda.
 */
export function demandReport(agency, client, state, demandId) {
  const demand = (state?.demands || []).find(d => d.id === demandId);
  if (!demand) throw new ToolError('A demanda foi criada, mas não consegui ler de volta. Peça para o usuário abrir a Produção.');
  const pool = poolOf(agency, client.id);
  const saved = (state.productionFlows || []).find(f => f.id === demand.flowId);
  const step = stepOf(saved, demand.stepId);
  const turnId = turnOf(demand, saved);
  const turn = pool.find(p => p.id === turnId);
  const url = `/app?workspace=${encodeURIComponent(client.id)}#production/${encodeURIComponent(demand.id)}`;
  const clientMention = client.handle ? `@${client.handle}` : client.name;
  return {
    result: {
      ok: true,
      demanda: {
        // Sem endereço para o modelo: com um link sem domínio ele inventava um (app.graao.co). O Abrir fica no cartão.
        codigo: demand.code, titulo: demand.title, cliente: client.name, fluxo: saved?.name || '', etapa: step?.name || '', vez: turn?.name || '', prazo: demand.due,
        mencoes: {
          demanda: mentionToken({ kind: 'demanda', target: `${client.id}/${demand.id}` }, `${demand.code} ${demand.title}`),
          cliente: clientMention,
          vez: turn?.handle ? `@${turn.handle}` : turn?.name || ''
        }
      }
    },
    action: { type: 'demand', workspace: client.id, id: demand.id, code: demand.code, title: demand.title, client: client.handle || client.name, step: step?.name || '', turn: turn?.name || '', turnHandle: turn?.handle || '', due: demand.due, url }
  };
}
/** A subconta como cliente do cartão, para quem só tem o id. */
export const clientOf = (agency, workspace, state) => clientIn({ agency, workspace, state });

async function openWorkspace(ctx, client) {
  const whoWs = await ctx.access(client.id);
  const state = await ctx.loadState(client.id);
  return { whoWs, state, zone: state?.profile?.timezone || 'America/Sao_Paulo' };
}

async function seeProduction(args, ctx) {
  const client = findClient(ctx, args.cliente);
  const { state } = await openWorkspace(ctx, client);
  return { result: productionOf(ctx.agency, client, state) };
}

async function createDemand(args, ctx) {
  if ((ctx.created?.count || 0) >= CREATE_LIMIT) throw new ToolError(`Crio no máximo ${CREATE_LIMIT} demandas por resposta.`);
  const client = findClient(ctx, args.cliente);
  const { whoWs, state, zone } = await openWorkspace(ctx, client);
  const { command } = prepareProductionWrite('criar_demanda', args, { agency: ctx.agency, workspace: client.id, client, state, zone });
  const out = await ctx.runCommand({ who: whoWs, id: client.id, command });
  if (ctx.created) ctx.created.count = (ctx.created.count || 0) + 1;
  return demandReport(ctx.agency, client, out.state, out.id);
}

const tools = { ver_producao_do_cliente: seeProduction, criar_demanda: createDemand };

/**
 * Roda uma ferramenta. `ctx`: { agency, who, workspaces, loadState(ws), access(ws) → who da subconta,
 * runCommand({ who, id, command }) → { id, state }, created: { count } }. Erro nunca escapa: vira { ok: false }.
 */
export async function runChatTool(name, args, ctx) {
  try {
    if (!Object.hasOwn(tools, name)) throw new ToolError(`Ferramenta desconhecida: ${name}.`);
    return await tools[name](plainObject(args), ctx);
  } catch (error) {
    return { result: failureOf(error) };
  }
}
