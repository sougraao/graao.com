// Ferramentas do Pergunte ao Graao (spec 4.1 e 4.2): ver a produção de um cliente e criar demandas.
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
const fold = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const bare = value => fold(value).replace(/^[@#]/, '');
const personName = p => `${p?.first || ''} ${p?.last || ''}`.trim();

const who = 'Aceita o identificador (@luiz), o id ou o nome.';
export const chatToolDefs = [
  {
    type: 'function',
    function: {
      name: 'ver_producao_do_cliente',
      description: 'Mostra a Produção de uma subconta (cliente): os fluxos ativos com as etapas, as pessoas que podem receber demandas ali e a equipe padrão. Use antes de criar uma demanda quando precisar dos nomes dos fluxos, das etapas ou das pessoas.',
      parameters: {
        type: 'object',
        properties: { cliente: { type: 'string', description: 'A subconta. Aceita o identificador (@soci), o id ou o nome.' } },
        required: ['cliente'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'criar_demanda',
      description: 'Cria uma demanda na Produção de uma subconta, como a pessoa que pediu. Só use quando o usuário pedir para criar, cadastrar ou distribuir uma demanda, depois de saber o cliente, o título e o prazo. Nunca diga que criou sem esta ferramenta devolver ok.',
      parameters: {
        type: 'object',
        properties: {
          cliente: { type: 'string', description: 'A subconta. Aceita o identificador (@soci), o id ou o nome.' },
          titulo: { type: 'string', description: 'Título curto da demanda.' },
          fluxo: { type: 'string', description: 'Nome do fluxo. Sem ele, vai o fluxo de demanda avulsa.' },
          responsavel: { type: 'string', description: `Quem fica com a demanda: vira o dono e a pessoa de toda etapa que não estiver em "pessoas". ${who}` },
          pessoas: { type: 'object', additionalProperties: { type: 'string' }, description: `Pessoa por etapa, quando o pedido divide o trabalho: { "Design": "@ana" }. A chave é o nome da etapa; o valor é a pessoa. ${who}` },
          prazo: { type: 'string', description: 'Prazo final no fuso da subconta: AAAA-MM-DD (vale 18:00) ou AAAA-MM-DDTHH:mm. Converta "em uma semana" pela data de hoje.' },
          briefing: { type: 'string', description: 'O briefing montado na conversa, até 5.000 caracteres.' }
        },
        required: ['cliente', 'titulo', 'prazo'],
        additionalProperties: false
      }
    }
  }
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

class ToolError extends Error {
  constructor(message, options) { super(message); this.options = options; }
}
const pick = (items, query, fields, { none, many }) => {
  const found = findOne(items, query, fields);
  if (found.match) return found.match;
  throw new ToolError(found.ambiguous ? many(query) : none(query), found.options);
};

function clientsOf(ctx) {
  return openClients(ctx.agency, ctx.who, ctx.workspaces).map(w => ({
    id: w.id, handle: ctx.agency.accounts?.[w.id]?.handle || '', name: ctx.agency.accounts?.[w.id]?.name || w.name || w.id
  }));
}
const findClient = (ctx, query) => pick(clientsOf(ctx), query, ['handle', 'id', 'name'], {
  none: q => `Não achei a subconta "${q}". Pergunte ao usuário qual é.`, many: q => `Mais de uma subconta bate com "${q}". Pergunte ao usuário qual é.`
});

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

async function openWorkspace(ctx, client) {
  const whoWs = await ctx.access(client.id);
  const state = await ctx.loadState(client.id);
  return { whoWs, state, zone: state?.profile?.timezone || 'America/Sao_Paulo' };
}

async function seeProduction(args, ctx) {
  const client = findClient(ctx, args.cliente);
  const { state } = await openWorkspace(ctx, client);
  const pool = poolOf(ctx.agency, client.id);
  const nameOf = id => pool.find(p => p.id === id)?.name || '';
  const flows = (state.productionFlows || []).filter(f => !f.archived);
  const team = state.productionTeam || {};
  const teamFlows = {};
  for (const flow of flows) {
    const chosen = team.flows?.[flow.id] || {};
    const row = {};
    for (const step of flow.steps || []) if (nameOf(chosen[step.id])) row[step.name] = nameOf(chosen[step.id]);
    if (Object.keys(row).length) teamFlows[flow.name] = row;
  }
  return {
    result: {
      ok: true,
      cliente: { id: client.id, nome: client.name, identificador: client.handle, mencao: client.handle ? `@${client.handle}` : client.name },
      fluxos: flows.map(f => ({ id: f.id, nome: f.name, tipo: f.kind === 'post' ? 'post' : 'avulsa', etapas: (f.steps || []).map(s => s.name) })),
      pessoas: pool.map(p => ({ id: p.id, nome: p.name, identificador: p.handle, funcao: p.role, mencao: p.handle ? `@${p.handle}` : '' })),
      equipe: { dono: nameOf(team.owner), fluxos: teamFlows }
    }
  };
}

async function createDemand(args, ctx) {
  if ((ctx.created?.count || 0) >= CREATE_LIMIT) throw new ToolError(`Crio no máximo ${CREATE_LIMIT} demandas por resposta.`);
  const title = String(args.titulo ?? '').trim();
  if (!title) throw new ToolError('Informe o título da demanda.');
  const client = findClient(ctx, args.cliente);
  const { whoWs, state, zone } = await openWorkspace(ctx, client);
  const due = dueFor(args.prazo, zone);
  const flows = (state.productionFlows || []).filter(f => !f.archived);
  const flow = args.fluxo
    ? pick(flows.map(f => ({ ...f, handle: '' })), args.fluxo, ['id', 'name'], {
      none: q => `Não achei o fluxo "${q}" nesta subconta.`, many: q => `Mais de um fluxo bate com "${q}".`
    })
    : flows.find(f => f.kind === 'general');
  if (!flow) throw new ToolError('Esta subconta não tem fluxo de demanda avulsa ativo. Diga qual fluxo usar.', flows.map(f => f.name));
  const pool = poolOf(ctx.agency, client.id);
  const steps = (flow.steps || []).filter(s => s.phase !== 'done');
  const people = {};
  for (const [stepName, personQuery] of Object.entries(args.pessoas && typeof args.pessoas === 'object' ? args.pessoas : {})) {
    const step = pick(steps.map(s => ({ ...s, handle: '' })), stepName, ['id', 'name'], {
      none: q => `O fluxo ${flow.name} não tem a etapa "${q}".`, many: q => `Mais de uma etapa bate com "${q}".`
    });
    people[step.id] = findPerson(ctx.agency, pool, personQuery, client).id;
  }
  const owner = args.responsavel ? findPerson(ctx.agency, pool, args.responsavel, client) : null;
  if (owner) for (const step of steps) people[step.id] ??= owner.id;
  const data = { flowId: flow.id, title, people, due, briefing: String(args.briefing ?? '').slice(0, 5000), ...(owner && { owner: owner.id }), ...(flow.kind === 'post' && { accountIds: [] }) };
  const out = await ctx.runCommand({ who: whoWs, id: client.id, command: { type: 'demand-save', data } });
  if (ctx.created) ctx.created.count = (ctx.created.count || 0) + 1;
  const demand = (out.state?.demands || []).find(d => d.id === out.id);
  if (!demand) throw new ToolError('A demanda foi criada, mas não consegui ler de volta. Peça para o usuário abrir a Produção.');
  const saved = (out.state.productionFlows || []).find(f => f.id === demand.flowId) || flow;
  const step = stepOf(saved, demand.stepId);
  const turnId = turnOf(demand, saved);
  const turn = pool.find(p => p.id === turnId);
  const url = `/app?workspace=${encodeURIComponent(client.id)}#production/${encodeURIComponent(demand.id)}`;
  const clientMention = client.handle ? `@${client.handle}` : client.name;
  return {
    result: {
      ok: true,
      demanda: {
        codigo: demand.code, titulo: demand.title, cliente: client.name, fluxo: saved.name, etapa: step?.name || '', vez: turn?.name || '', prazo: demand.due, link: url,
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

const tools = { ver_producao_do_cliente: seeProduction, criar_demanda: createDemand };

/**
 * Roda uma ferramenta. `ctx`: { agency, who, workspaces, loadState(ws), access(ws) → who da subconta,
 * runCommand({ who, id, command }) → { id, state }, created: { count } }. Erro nunca escapa: vira { ok: false }.
 */
export async function runChatTool(name, args, ctx) {
  try {
    if (!Object.hasOwn(tools, name)) throw new ToolError(`Ferramenta desconhecida: ${name}.`);
    return await tools[name](args && typeof args === 'object' ? args : {}, ctx);
  } catch (error) {
    const result = { ok: false, erro: String(error?.message || 'Não foi possível concluir.') };
    if (error instanceof ToolError && error.options?.length) result.opcoes = error.options;
    return { result };
  }
}
