// The MCP tool catalog: what an AI can read and do in one sub-account. Reads come from the same filtered view the
// screens get (workspaceView) and writes go through the same commands (/api/action), so a tool can never see or do
// more than the key or person behind it.
import { denies } from './authorization.mjs';
import { contentSummary, studioOf, today } from './content-model.mjs';
import { contentColumn, contentDemandOf, contentPlan, contentRows, postView } from './content-demands.mjs';
import { contentHasText, postOf } from './production-model.mjs';
import { defaultBoard } from './ui/brand-data.js';
import { liveGoalProgress } from './live-model.mjs';
import { artExtras, artImageModes, artQualities, contentConfig, contentFormats, engagement, formatName, interviewLeft, interviewQuestions, personModes, slidesWithImages, topicKey, weeklyReview } from './ui/content-data.js';
import { stepOf } from './ui/production-data.js';
import { countsAsRaised } from './ui/live-data.js';

const fail = (message, status = 400) => { throw denies(message, status); };

// ---- Input schemas -------------------------------------------------------------------------
const text = (description, more = {}) => ({ type: 'string', description, ...more });
const flag = description => ({ type: 'boolean', description });
const choice = (values, description) => ({ type: 'string', enum: values, description });
const texts = description => ({ type: 'array', items: { type: 'string' }, description });
const number = (description, more = {}) => ({ type: 'number', description, ...more });
const paging = {
  limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Quantos itens devolver (padrão 20, máximo 100).' },
  offset: { type: 'integer', minimum: 0, description: 'Quantos itens pular; use o nextOffset da resposta anterior.' }
};

const typeNames = { string: 'texto', number: 'número', integer: 'número inteiro', boolean: 'verdadeiro ou falso', array: 'lista' };
const isType = (type, value) => type === 'array' ? Array.isArray(value)
  : type === 'integer' ? Number.isInteger(value)
    : type === 'number' ? typeof value === 'number' && Number.isFinite(value) : typeof value === type;

/** The arguments of a call, checked against the tool's schema: an AI that invents a field is told so. */
export function checkArguments(schema, args) {
  if (args === undefined || args === null) args = {};
  if (typeof args !== 'object' || Array.isArray(args)) fail('Envie os argumentos como um objeto.');
  for (const name of schema.required || []) if (args[name] === undefined || args[name] === '') fail(`Informe o campo "${name}".`);
  for (const [name, value] of Object.entries(args)) {
    const rule = Object.hasOwn(schema.properties, name) ? schema.properties[name] : null;
    if (!rule) fail(`Campo desconhecido: "${name}".`);
    if (!isType(rule.type, value) || (rule.items && value.some(item => typeof item !== rule.items.type))) fail(`O campo "${name}" precisa ser ${typeNames[rule.type]}.`);
    if (rule.enum && !rule.enum.includes(value)) fail(`O campo "${name}" aceita: ${rule.enum.join(', ')}.`);
    if (rule.minimum !== undefined && value < rule.minimum) fail(`O campo "${name}" precisa ser no mínimo ${rule.minimum}.`);
    if (rule.maximum !== undefined && value > rule.maximum) fail(`O campo "${name}" precisa ser no máximo ${rule.maximum}.`);
  }
  return args;
}

// ---- Reading helpers -----------------------------------------------------------------------
function page(key, rows, args, shape) {
  const limit = args.limit ?? 20, offset = args.offset ?? 0;
  const next = offset + limit;
  return { [key]: rows.slice(offset, next).map(shape), total: rows.length, ...(next < rows.length ? { nextOffset: next } : {}) };
}
const newest = field => (a, b) => String(b[field] || b.created || '').localeCompare(String(a[field] || a.created || ''));
const moment = (value, name) => {
  if (value === undefined) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? at : fail(`O campo "${name}" precisa ser uma data ISO, como 2026-12-01T14:00:00Z.`);
};
const rowOf = (state, key, id, label) => (state[key] || []).find(row => row.id === id) || fail(`${label} não encontrado(a).`, 404);
const nameOf = (state, id) => state.contacts.find(row => row.id === id)?.name || '';
const contains = (value, query) => String(value || '').toLowerCase().includes(query);

const contactShape = ({ id, name, email, phone, company, tags, created }) => ({ id, name, email, phone, company, tags: tags || [], created });
const postShape = state => post => ({
  id: post.id, summary: post.summary, status: post.status, scheduleDate: post.scheduleDate, type: post.type, error: post.error || '',
  accounts: (post.accountIds || []).map(id => state.socialAccounts.find(row => row.id === id)?.name).filter(Boolean)
});
const messageShape = ({ id, channel, direction, body, subject, created, failed }) => ({ id, channel, direction, body, ...(subject ? { subject } : {}), created, ...(failed ? { failed: true } : {}) });

const sendChannels = ['WhatsApp', 'Email', 'Instagram', 'Facebook'];
const failureText = {
  'not-connected': 'o canal não está conectado nesta subconta', not_connected: 'o canal não está conectado nesta subconta',
  no_phone: 'o contato não tem telefone', no_email: 'o contato não tem e-mail', provider_error: 'o provedor recusou o envio'
};

// ---- Catalog -------------------------------------------------------------------------------
// [name, module, access, title, description, properties, required, run]. access: 'read', 'write' (changes the
// sub-account) or 'send' (reaches people outside it). run gets { state, args, act } and act runs one command.
const read = (name, module, title, description, properties, run, required = []) => ({ name, module, access: 'read', title, description, properties, required, run });
const write = (name, module, title, description, properties, required, run, access = 'write') => ({ name, module, access, title, description, properties, required, run });

const catalog = [
  // Marketing
  read('list_social_accounts', 'marketing', 'Listar redes sociais', 'Lista as redes sociais conectadas na subconta e a situação de cada uma.', {}, ({ state }) => {
    const accounts = state.socialAccounts.map(({ id, provider, name, handle, status }) => ({ id, provider, name, handle, status }));
    return { accounts, count: accounts.length };
  }),
  read('list_scheduled_posts', 'marketing', 'Listar posts', 'Lista os posts do planejador social, do mais recente para o mais antigo.',
    { status: choice(['all', 'scheduled', 'in_review', 'draft', 'in_progress', 'published', 'failed'], 'Situação do post (padrão: todas).'), ...paging },
    ({ state, args }) => page('posts', state.socialPosts.filter(post => !args.status || args.status === 'all' || post.status === args.status).sort(newest('scheduleDate')), args, postShape(state))),
  read('get_social_analytics', 'marketing', 'Resumo dos posts', 'Conta os posts por situação e lista as redes conectadas. Não traz curtidas nem alcance.', {}, ({ state }) => {
    const count = status => state.socialPosts.filter(post => post.status === status).length;
    return {
      totalAccounts: state.socialAccounts.length,
      connectedAccounts: state.socialAccounts.filter(row => row.status === 'connected').map(row => `${row.name} (${row.provider})`),
      postsSummary: { total: state.socialPosts.length, published: count('published'), scheduled: count('scheduled'), inReview: count('in_review'), draft: count('draft'), failed: count('failed') }
    };
  }),
  write('create_social_post', 'marketing', 'Criar post', 'Cria um rascunho, agenda ou publica um post. Sem data e sem modo, vira rascunho.', {
    summary: text('Texto do post.'), accountIds: texts('IDs das redes (de list_social_accounts).'),
    scheduleDate: text('Data e hora ISO, como 2026-12-01T14:00:00Z.'),
    mode: choice(['schedule', 'draft', 'now'], '"schedule" agenda, "draft" guarda o rascunho, "now" publica em seguida.'),
    type: choice(['post', 'story', 'reel'], 'Formato (padrão: post).'), mediaUrls: texts('Endereços https de imagens ou de um vídeo.'),
    link: text('Link do post.'), firstComment: text('Primeiro comentário.'), needsApproval: flag('Se verdadeiro, o post espera aprovação antes de sair.')
  }, ['summary', 'accountIds'], async ({ args, act }) => {
    const { mediaUrls = [], ...data } = args;
    const { id, state } = await act({ type: 'social-post', data: { ...data, mode: args.mode || (args.scheduleDate ? 'schedule' : 'draft'), media: mediaUrls.map(url => ({ url })) } });
    return { success: true, postId: id, status: state.socialPosts.find(post => post.id === id)?.status };
  }, 'send'),
  write('reschedule_social_post', 'marketing', 'Reagendar post', 'Muda a data de um post que ainda não saiu.',
    { postId: text('ID do post.'), scheduleDate: text('Nova data e hora ISO.') }, ['postId', 'scheduleDate'],
    async ({ args, act }) => { await act({ type: 'social-reschedule', id: args.postId, data: { scheduleDate: args.scheduleDate } }); return { success: true, postId: args.postId }; }, 'send'),
  write('review_social_post', 'marketing', 'Aprovar ou recusar post', 'Aprova (o post fica agendado) ou recusa (volta a rascunho) um post em revisão.',
    { postId: text('ID do post.'), decision: choice(['approved', 'rejected'], 'Decisão.'), note: text('Comentário para a equipe.') }, ['postId', 'decision'],
    async ({ args, act }) => { await act({ type: 'social-review', id: args.postId, data: { decision: args.decision, note: args.note } }); return { success: true, postId: args.postId }; }, 'send'),

  // Contacts and tasks
  read('list_crm_contacts', 'contacts', 'Listar contatos', 'Busca contatos por nome, e-mail, telefone, empresa ou etiqueta.',
    { query: text('Trecho do nome, e-mail, telefone ou empresa.'), tag: text('Etiqueta exata.'), ...paging }, ({ state, args }) => {
      const query = (args.query || '').toLowerCase();
      const rows = state.contacts.filter(row => (!args.tag || (row.tags || []).includes(args.tag)) &&
        (!query || [row.name, row.email, row.phone, row.company].some(value => contains(value, query))));
      return page('contacts', rows, args, contactShape);
    }),
  read('get_contact', 'contacts', 'Ver contato', 'Mostra um contato com notas, campos personalizados e tarefas.', { contactId: text('ID do contato.') }, ({ state, args }) => {
    const row = rowOf(state, 'contacts', args.contactId, 'Contato');
    const custom = Object.fromEntries(Object.entries(row.custom || {}).map(([id, value]) => [state.customFields.find(field => field.id === id)?.name || id, value]));
    return { contact: { ...contactShape(row), notes: row.notes || '', dnd: Boolean(row.dnd), custom },
      tasks: state.tasks.filter(task => task.contactId === row.id).map(({ id, title, due, done }) => ({ id, title, due, done })) };
  }, ['contactId']),
  write('create_contact', 'contacts', 'Criar contato', 'Cadastra um contato. Recusa e-mail ou telefone repetido, se a subconta não aceita duplicados.', {
    name: text('Nome.'), email: text('E-mail.'), phone: text('Telefone com DDI e DDD.'), company: text('Empresa.'), tags: texts('Etiquetas.'), notes: text('Observações.')
  }, ['name'], async ({ args, act }) => ({ success: true, contactId: (await act({ type: 'save', key: 'contacts', data: args })).id })),
  write('update_contact', 'contacts', 'Atualizar contato', 'Muda só os campos informados de um contato.', {
    contactId: text('ID do contato.'), name: text('Nome.'), email: text('E-mail.'), phone: text('Telefone.'), company: text('Empresa.'), notes: text('Observações (substitui as atuais).'),
    addTags: texts('Etiquetas para incluir.'), removeTags: texts('Etiquetas para tirar.'), dnd: flag('Não perturbe.')
  }, ['contactId'], async ({ state, args, act }) => {
    const { contactId, addTags = [], removeTags = [], ...changes } = args;
    const row = rowOf(state, 'contacts', contactId, 'Contato');
    const tags = [...new Set([...(row.tags || []), ...addTags])].filter(tag => !removeTags.includes(tag));
    await act({ type: 'save', key: 'contacts', id: contactId, data: { ...row, ...changes, tags } });
    return { success: true, contactId };
  }),
  read('list_tasks', 'contacts', 'Listar tarefas', 'Lista as tarefas, pela data de vencimento.',
    { status: choice(['open', 'done', 'all'], 'Situação (padrão: open).'), contactId: text('Só as deste contato.'), ...paging }, ({ state, args }) => {
      const status = args.status || 'open';
      const rows = state.tasks.filter(row => (status === 'all' || Boolean(row.done) === (status === 'done')) && (!args.contactId || row.contactId === args.contactId));
      return page('tasks', rows.sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9'))), args,
        ({ id, title, due, done, contactId, owner, notes }) => ({ id, title, due, done: Boolean(done), contactId, contact: nameOf(state, contactId), owner, notes }));
    }),
  write('create_task', 'contacts', 'Criar tarefa', 'Cria uma tarefa, ligada ou não a um contato.',
    { title: text('Título.'), contactId: text('ID do contato.'), due: text('Vencimento em data ISO.'), notes: text('Detalhes.'), owner: text('Responsável.') }, ['title'],
    async ({ args, act }) => ({ success: true, taskId: (await act({ type: 'save', key: 'tasks', data: args })).id })),
  write('complete_task', 'contacts', 'Concluir tarefa', 'Marca uma tarefa como concluída.', { taskId: text('ID da tarefa.') }, ['taskId'], async ({ state, args, act }) => {
    await act({ type: 'save', key: 'tasks', id: args.taskId, data: { ...rowOf(state, 'tasks', args.taskId, 'Tarefa'), done: true } });
    return { success: true, taskId: args.taskId };
  }),

  // Opportunities
  read('list_pipelines', 'opportunities', 'Listar funis', 'Lista os funis de venda e as etapas de cada um.', {}, ({ state }) => ({
    pipelines: state.pipelines.map(({ id, name }) => ({ id, name, stages: state.stages.filter(stage => stage.pipelineId === id).map(stage => ({ id: stage.id, name: stage.name })) }))
  })),
  read('list_opportunities', 'opportunities', 'Listar oportunidades', 'Lista as oportunidades, das mais recentes para as mais antigas.',
    { pipelineId: text('Só deste funil.'), stageId: text('Só desta etapa.'), contactId: text('Só deste contato.'), status: choice(['Open', 'Won', 'Lost', 'Abandoned'], 'Situação.'), ...paging },
    ({ state, args }) => page('opportunities', state.opportunities.filter(row => (!args.pipelineId || row.pipelineId === args.pipelineId) && (!args.stageId || row.stage === args.stageId) &&
      (!args.contactId || row.contactId === args.contactId) && (!args.status || row.status === args.status)).sort(newest('updated')), args,
    ({ id, title, contactId, stage, pipelineId, value, status, owner, closeDate }) => ({ id, title, contactId, contact: nameOf(state, contactId), stageId: stage,
      stage: state.stages.find(row => row.id === stage)?.name || '', pipelineId, value, status, owner, closeDate }))),
  write('create_opportunity', 'opportunities', 'Criar oportunidade', 'Cria uma oportunidade numa etapa do funil.',
    { title: text('Nome.'), contactId: text('ID do contato.'), stageId: text('ID da etapa (de list_pipelines).'), value: number('Valor.', { minimum: 0 }), source: text('Origem.'), closeDate: text('Previsão de fechamento, AAAA-MM-DD.') },
    ['title', 'contactId', 'stageId'], async ({ args, act }) => {
      const { stageId, ...data } = args;
      return { success: true, opportunityId: (await act({ type: 'save', key: 'opportunities', data: { ...data, stage: stageId } })).id };
    }),
  write('move_opportunity', 'opportunities', 'Mover oportunidade', 'Leva uma oportunidade para outra etapa.',
    { opportunityId: text('ID da oportunidade.'), stageId: text('ID da etapa de destino.') }, ['opportunityId', 'stageId'],
    async ({ args, act }) => { await act({ type: 'opportunity-move', id: args.opportunityId, data: { stage: args.stageId } }); return { success: true, opportunityId: args.opportunityId }; }),
  write('set_opportunity_status', 'opportunities', 'Mudar situação da oportunidade', 'Marca uma oportunidade como aberta, ganha, perdida ou abandonada.',
    { opportunityId: text('ID da oportunidade.'), status: choice(['Open', 'Won', 'Lost', 'Abandoned'], 'Situação.'), lostReason: text('Motivo, quando perdida.') }, ['opportunityId', 'status'],
    async ({ state, args, act }) => {
      const row = rowOf(state, 'opportunities', args.opportunityId, 'Oportunidade');
      await act({ type: 'save', key: 'opportunities', id: row.id, data: { ...row, status: args.status, lostReason: args.lostReason ?? row.lostReason } });
      return { success: true, opportunityId: row.id };
    }),

  // Calendars
  read('list_appointments', 'calendars', 'Listar compromissos', 'Lista os compromissos por data de início.',
    { from: text('Início do período, em data ISO.'), to: text('Fim do período, em data ISO.'), contactId: text('Só deste contato.'), ...paging }, ({ state, args }) => {
      const from = moment(args.from, 'from'), to = moment(args.to, 'to');
      const rows = state.appointments.filter(row => (from === null || Date.parse(row.start) >= from) && (to === null || Date.parse(row.start) < to) && (!args.contactId || row.contactId === args.contactId));
      return page('appointments', rows.sort((a, b) => String(a.start).localeCompare(String(b.start))), args,
        ({ id, title, contactId, start, end, status, notes }) => ({ id, title, contactId, contact: nameOf(state, contactId), start, end, status, notes }));
    }),
  write('create_appointment', 'calendars', 'Marcar compromisso', 'Marca um compromisso. Recusa conflito de horário com o mesmo profissional ou recurso.',
    { title: text('Título.'), start: text('Início em data ISO.'), end: text('Fim em data ISO.'), contactId: text('ID do contato.'), notes: text('Observações.') }, ['title', 'start', 'end'],
    async ({ args, act }) => ({ success: true, appointmentId: (await act({ type: 'save', key: 'appointments', data: args })).id })),
  write('cancel_appointment', 'calendars', 'Cancelar compromisso', 'Cancela um compromisso, sem apagar.', { appointmentId: text('ID do compromisso.') }, ['appointmentId'], async ({ state, args, act }) => {
    const row = rowOf(state, 'appointments', args.appointmentId, 'Compromisso');
    await act({ type: 'save', key: 'appointments', id: row.id, data: { ...row, status: 'Canceled' } });
    return { success: true, appointmentId: row.id };
  }),

  // Conversations
  read('list_conversations', 'conversations', 'Listar conversas', 'Lista as conversas, da mensagem mais recente para a mais antiga.',
    { unreadOnly: flag('Só conversas com mensagem não lida.'), ...paging }, ({ state, args }) => {
      const byContact = new Map();
      for (const message of state.messages) {
        const row = byContact.get(message.contactId) || { contactId: message.contactId, contact: nameOf(state, message.contactId), unread: 0 };
        if (message.direction === 'Inbound' && !message.read) row.unread++;
        if (!row.at || String(message.created) >= row.at) Object.assign(row, { lastMessage: message.body, channel: message.channel, direction: message.direction, at: String(message.created) });
        byContact.set(message.contactId, row);
      }
      const rows = [...byContact.values()].filter(row => !args.unreadOnly || row.unread).sort((a, b) => b.at.localeCompare(a.at));
      return page('conversations', rows, args, row => row);
    }),
  read('get_conversation', 'conversations', 'Ver conversa', 'Mostra as mensagens mais recentes de um contato, em ordem de chegada.',
    { contactId: text('ID do contato.'), limit: paging.limit }, ({ state, args }) => {
      const row = rowOf(state, 'contacts', args.contactId, 'Contato');
      const messages = state.messages.filter(message => message.contactId === row.id);
      return { contact: { id: row.id, name: row.name }, messages: messages.slice(-(args.limit ?? 20)).map(messageShape), total: messages.length };
    }, ['contactId']),
  write('send_social_message', 'conversations', 'Enviar mensagem', 'Envia uma mensagem a um contato e registra na conversa. A resposta diz se ela saiu de verdade.',
    { contactId: text('ID do contato.'), body: text('Texto.'), channel: choice([...sendChannels, 'SMS', 'Live chat', 'Note'], 'Canal de envio. "Note" grava uma nota interna.'), subject: text('Assunto, só no e-mail.') },
    ['contactId', 'body', 'channel'], async ({ state, args, act }) => {
      if (args.channel === 'Note') return note({ args, act });
      if (!sendChannels.includes(args.channel)) fail(`O canal ${args.channel} não envia por aqui. Use: ${sendChannels.join(', ')}.`);
      if (rowOf(state, 'contacts', args.contactId, 'Contato').dnd) fail('Este contato está em não perturbe.', 409);
      const { id, delivery } = await act({ type: 'message', data: { ...args, direction: 'Outbound' } });
      const sent = Boolean(delivery?.sent);
      const reason = delivery ? delivery.reason || 'provider_error' : 'no_phone';
      return { sent, messageId: id, ...(sent ? {} : { reason: failureText[reason] || reason }) };
    }, 'send'),
  write('add_contact_note', 'conversations', 'Anotar na conversa', 'Grava uma nota interna na conversa. O contato não recebe.',
    { contactId: text('ID do contato.'), body: text('Texto da nota.') }, ['contactId', 'body'], ({ args, act }) => note({ args, act })),

  // Automation, payments, sites
  read('list_workflows', 'automation', 'Listar fluxos', 'Lista os fluxos de automação e se estão publicados.', paging,
    ({ state, args }) => page('workflows', state.workflows, args, ({ id, name, active }) => ({ id, name, active: Boolean(active) }))),
  write('enroll_contact_in_workflow', 'automation', 'Inscrever em fluxo', 'Inscreve um contato num fluxo publicado. As ações do fluxo, inclusive envios, passam a rodar.',
    { workflowId: text('ID do fluxo.'), contactId: text('ID do contato.') }, ['workflowId', 'contactId'],
    async ({ args, act }) => { await act({ type: 'workflow-enroll', id: args.workflowId, data: { contactId: args.contactId } }); return { success: true }; }, 'send'),
  read('list_invoices', 'payments', 'Listar faturas', 'Lista as faturas, das mais recentes para as mais antigas.',
    { status: choice(['Draft', 'Open', 'Paid', 'Void'], 'Situação.'), contactId: text('Só deste contato.'), ...paging },
    ({ state, args }) => page('invoices', state.invoices.filter(row => (!args.status || row.status === args.status) && (!args.contactId || row.contactId === args.contactId)).sort(newest('created')), args,
      ({ id, title, contactId, value, due, status }) => ({ id, title, contactId, contact: nameOf(state, contactId), value, due, status }))),
  read('list_sites', 'sites', 'Listar sites', 'Lista os sites e funis do estúdio e quando foram publicados.', paging,
    ({ state, args }) => page('sites', state.studioProjects, args, ({ id, name, kind, publishedAt }) => ({ id, name, kind, publishedAt: publishedAt || '' })))
];

// ---- Lives --------------------------------------------------------------------------------
const liveOf = (state, id) => rowOf(state, 'liveSessions', id, 'Live');
const liveStatusName = { draft: 'rascunho', live: 'ao vivo', ended: 'encerrada' };
const raisedOf = (state, live) => {
  const paid = (state.liveSuperchats || []).filter(row => row.liveId === live.id && countsAsRaised(row));
  return { superchats: paid.length, raised: Math.round(paid.reduce((sum, row) => sum + Number(row.amount || 0), 0) * 100) / 100 };
};
const superchatShape = ({ id, authorName, amount, message, source, status, test, created }) =>
  ({ id, authorName, amount, message, source, status, ...(test ? { test: true } : {}), ...(source === 'workflow' ? { automation: true } : {}), created });
function liveDetail(state, live) {
  const rows = (state.liveSuperchats || []).filter(row => row.liveId === live.id);
  const { goal, current, percent } = liveGoalProgress(state, live);
  const byPerson = new Map();
  for (const row of rows.filter(countsAsRaised)) {
    const key = (row.contactId || row.authorName || '').toLowerCase();
    const cur = byPerson.get(key) || { name: row.authorName, amount: 0 };
    cur.amount = Math.round((cur.amount + Number(row.amount || 0)) * 100) / 100;
    byPerson.set(key, cur);
  }
  return {
    id: live.id, title: live.title, status: live.status, active: Boolean(live.active), youtubeUrl: live.youtubeUrl || '', minAmount: live.minAmount,
    paused: Boolean(live.paused), ...raisedOf(state, live),
    goal: goal.enabled ? { target: goal.target, current, percent, unit: goal.unit } : null,
    poll: live.poll?.enabled ? { question: live.poll.question, status: live.poll.status, options: (live.poll.options || []).map(({ id, label, votes }) => ({ id, label, votes })) } : null,
    topSupporters: [...byPerson.values()].sort((a, b) => b.amount - a.amount).slice(0, 5),
    lastRaffleWinner: live.raffle?.lastWinner ? { name: live.raffle.lastWinner.name, drawnAt: live.raffle.lastWinner.drawnAt } : null,
    recentSuperchats: rows.sort(newest('created')).slice(0, 10).map(superchatShape)
  };
}
const liveTools = [
  read('list_lives', 'lives', 'Listar lives', 'Lista as lives do YouTube da subconta, com a situação, quantos SuperChats pagos e quanto arrecadou.',
    { status: choice(['draft', 'live', 'ended'], 'Só lives nesta situação.'), ...paging },
    ({ state, args }) => page('lives', (state.liveSessions || []).filter(row => !args.status || row.status === args.status).sort(newest('updated')), args,
      live => ({ id: live.id, title: live.title, status: live.status, active: Boolean(live.active), ...raisedOf(state, live), updated: live.updated || live.created }))),
  read('get_live', 'lives', 'Ver live', 'Mostra uma live: meta, enquete, maiores apoiadores, último sorteado e os SuperChats mais recentes.',
    { liveId: text('ID da live.') }, ({ state, args }) => liveDetail(state, liveOf(state, args.liveId)), ['liveId']),
  read('list_live_superchats', 'lives', 'Listar SuperChats', 'Lista os SuperChats de uma live, do mais recente para o mais antigo. Testes e alertas de automação vêm marcados e não contam na arrecadação.',
    { liveId: text('ID da live.'), status: choice(['pending', 'paid', 'shown', 'skipped'], 'Só nesta situação (pending = PIX ainda não pago).'), ...paging },
    ({ state, args }) => { liveOf(state, args.liveId); return page('superchats', (state.liveSuperchats || []).filter(row => row.liveId === args.liveId && (!args.status || row.status === args.status)).sort(newest('created')), args, superchatShape); },
    ['liveId']),
  write('set_live_status', 'lives', 'Mudar situação da live', 'Marca a live como ao vivo, encerrada ou rascunho. Ao vivo e encerrada disparam o gatilho "Live começou ou terminou" das automações.',
    { liveId: text('ID da live.'), status: choice(['live', 'ended', 'draft'], 'Nova situação.') }, ['liveId', 'status'],
    async ({ args, act }) => { await act({ type: 'live-overlay-control', id: args.liveId, data: { liveId: args.liveId, op: 'status', status: args.status } }); return { success: true, liveId: args.liveId, status: args.status }; }),
  write('show_live_alert', 'lives', 'Mostrar alerta na live', 'Põe uma mensagem na tela do OBS de uma live ao vivo, como um SuperChat sem valor (não entra na arrecadação). Quem assiste vê.',
    { liveId: text('ID da live.'), message: text('Mensagem na tela (até 500 caracteres).', { maxLength: 500 }), name: text('Título do alerta (vazio = nome da live).', { maxLength: 80 }), pin: flag('Fixar na tela até trocar.') },
    ['liveId', 'message'],
    async ({ args, act }) => ({ success: true, superchatId: (await act({ type: 'live-alert', id: args.liveId, data: { liveId: args.liveId, message: args.message, name: args.name, pin: args.pin } })).id }), 'send'),
  write('save_live_poll', 'lives', 'Criar ou mudar enquete da live', 'Abre, muda ou fecha a enquete da live (2 a 5 opções). Trocar as opções ou pedir para zerar recomeça a contagem de votos.',
    { liveId: text('ID da live.'), question: text('Pergunta.', { maxLength: 140 }), options: texts('Opções, de 2 a 5.'), status: choice(['open', 'closed', 'draft'], 'open abre para votar, closed encerra.'), resetVotes: flag('Zerar os votos.') },
    ['liveId'],
    async ({ state, args, act }) => {
      const live = liveOf(state, args.liveId);
      const options = args.options ? args.options.map(label => ({ label })) : (live.poll?.options || []);
      await act({ type: 'live-poll-save', id: args.liveId, data: { liveId: args.liveId, question: args.question, options, status: args.status, resetVotes: Boolean(args.resetVotes || args.options) } });
      return { success: true, liveId: args.liveId };
    }),
  write('draw_live_raffle', 'lives', 'Sortear na live', 'Sorteia um nome entre quem mandou SuperChat (pelos filtros do sorteio da live) e mostra o ganhador no OBS.',
    { liveId: text('ID da live.') }, ['liveId'],
    async ({ args, act }) => { const { id: winner } = await act({ type: 'live-raffle-draw', id: args.liveId, data: { liveId: args.liveId } }); return { success: true, winner: { name: winner?.name, amount: winner?.amount } }; }),
  write('control_live_overlay', 'lives', 'Controlar o overlay da live', 'Pausa os alertas no OBS, volta a mostrar ou limpa a tela (tira o fixado e a fila).',
    { liveId: text('ID da live.'), action: choice(['pause', 'resume', 'clear-screen'], 'O que fazer.') }, ['liveId', 'action'],
    async ({ args, act }) => { await act({ type: 'live-overlay-control', id: args.liveId, data: { liveId: args.liveId, op: args.action } }); return { success: true, liveId: args.liveId }; })
];
catalog.push(...liveTools);

// ---- Conteúdo automático --------------------------------------------------------------------
// Os posts do conteúdo automático são demandas da Produção (Post para redes): a pesquisa do dia abre as mais quentes na
// etapa de entrada, a copy do dia escreve o "Texto do post" e a pessoa aprova movendo a demanda da etapa do texto para a
// seguinte. A IA do chat lê, anota ideias, aprova, pede ajuste e roda as etapas; nada é postado daqui, e só a pessoa
// aprova (pelo cartão). As opções de cada automação (fontes, posts por dia, formatos, imagens) moram nela, em Automações.
const formatIds = contentFormats.map(([id]) => id);
const demandRef = text('Código da demanda (D-0042, 0042 ou 42) ou o ID dela.');
const demandOf = (state, ref) => contentDemandOf(state, ref);
const zoneName = state => state.profile?.timezone || 'America/Sao_Paulo';
const contentFlowStep = (state, demand) => stepOf((state.productionFlows || []).find(flow => flow.id === demand.flowId), demand.stepId);
const publishedPost = (state, demand) => contentColumn(state, demand) === 'posted' || postOf(state, demand)?.status === 'published';
/** O código da demanda em que a pauta da pesquisa virou, se virou. */
const topicDemand = (state, title) => (state.demands || []).find(row => row.content && [row.content.topic, row.title].some(value => value && topicKey(value) === topicKey(title)))?.code || '';
const postRow = state => demand => ({ code: demand.code, title: demand.content?.title || demand.title, step: contentFlowStep(state, demand)?.name || '', heat: demand.content?.heat ?? null, due: demand.due || '' });
/** Os campos do perfil e da arte que save_content_settings aceita: [campo, rótulo do cartão]. */
const profileFields = [['about', 'quem é a marca'], ['audience', 'público'], ['offer', 'oferta'], ['handle', '@ do perfil'], ['cta', 'chamada final'],
  ['vocative', 'como chama o público'], ['tone', 'tom'], ['use', 'palavras que usa'], ['avoid', 'palavras que evita'], ['forbidden', 'o que nunca dizer'],
  ['hooks', 'ganchos que funcionam'], ['notes', 'observações'], ['freebies', 'materiais do "Comenta"'],
  ['aim', 'objetivo do perfil'], ['person', '"eu" ou "nós"'], ['admired', 'perfis que admira'], ['bestPost', 'post que mais deu certo']];
/** As fontes da pesquisa do dia que set_content_automation_options aceita: [argumento, campo da automação, rótulo]. */
const sourceFields = [['searchTerms', 'terms', 'termos de busca'], ['sites', 'sites', 'sites'], ['youtube', 'youtube', 'canais do YouTube'],
  ['reddit', 'reddit', 'comunidades do Reddit'], ['instagram', 'instagram', 'perfis do Instagram'], ['avoidSources', 'avoid', 'o que não pesquisar']];
const freebieOf = value => { const at = String(value).indexOf(':'); return at > 0 ? { word: value.slice(0, at).trim(), material: value.slice(at + 1).trim() } : null; };
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
const withoutKeys = config => Object.fromEntries(Object.entries(config).filter(([key]) => !/key/i.test(key)));

const contentTools = [
  read('get_content_studio', 'marketing', 'Ver conteúdo automático', 'Mostra o conteúdo automático da subconta: quantas demandas de post em cada etapa da Produção, as que esperam a aprovação do texto, a última pesquisa, se as automações (pesquisa, copy, arte e revisão da semana) existem e estão ligadas, as opções de cada uma, como foi a última rodada de cada etapa, a voz da marca padrão e o perfil e o estilo da arte do conteúdo. Em "interview" vêm as perguntas da entrevista que faltam: para montar o perfil pelo chat, faça uma pergunta por vez, com o exemplo, espere a resposta (a pessoa pode dizer "pula"), se a resposta ficar vaga faça uma pergunta de volta, e salve as respostas com save_content_settings a cada 3 ou 4 perguntas e no fim. No fim, mostre um resumo de 6 linhas e pergunte se está certo.', {},
    ({ state }) => {
      const studio = studioOf(state);
      const voice = defaultBoard(state.brandBoards)?.voice || {};
      const { postsPerDay: _count, formats: _formats, ...profile } = studio.profile;
      const { paidAuto: _paid, images: _images, quality: _quality, ...art } = studio.art;
      const left = interviewLeft(studio.profile, voice);
      return { ...contentSummary(state), voice: { summary: voice.summary || '', audience: voice.audience || '', use: voice.use || [], avoid: voice.avoid || [] }, profile, art,
        options: Object.fromEntries(['research', 'write', 'art'].map(key => [key, withoutKeys(contentConfig(state, key))])),
        interview: { total: interviewQuestions.length, answered: interviewQuestions.length - left.length - (studio.profile.interview?.skipped || []).length,
          left: left.map(item => ({ field: item.field, question: item.question, example: item.example })) } };
    }),
  read('list_content_posts', 'production', 'Listar posts do conteúdo', 'Lista as demandas de post do conteúdo automático na Produção, as mais novas primeiro: código, título, etapa, calor da pauta (0 a 100, das que vieram da pesquisa) e prazo. Sem "step", só as abertas.',
    { step: text('Só as demandas nesta etapa (nome, como Redação, ou ID). Inclui as já publicadas.'), query: text('Trecho do título.'), ...paging },
    ({ state, args }) => {
      const query = (args.query || '').toLowerCase(), wanted = (args.step || '').trim().toLowerCase();
      const rows = (state.demands || []).filter(row => row.content)
        .filter(row => wanted ? [row.stepId, contentFlowStep(state, row)?.name].some(value => String(value || '').toLowerCase() === wanted) : !row.closedAt)
        .filter(row => !query || contains(row.content?.title || row.title, query))
        .sort((a, b) => String(b.code || '').localeCompare(String(a.code || '')));
      return page('posts', rows, args, postRow(state));
    }),
  read('get_content_post', 'production', 'Ver post do conteúdo', 'Mostra uma demanda de post do conteúdo automático inteira: etapa, gancho, slides, legenda, fontes, pedidos de ajuste abertos, a arte na Prancheta com a última conferência, os números (se já saiu) e o histórico.',
    { demand: demandRef }, ({ state, args }) => {
      const demand = demandOf(state, args.demand), c = demand.content;
      return { post: { ...postView(demand, postOf(state, demand), state), ai: c.ai !== false, origin: c.origin, ...(c.pranchetaId ? { art: `#prancheta/editor/${c.pranchetaId}` } : {}),
        ...(c.artCheck ? { artCheck: { errors: c.artCheck.errors.map(row => row.text), warnings: c.artCheck.warnings.map(row => row.text) } } : {}),
        ...(c.results ? { results: c.results, engagement: engagement(c) } : {}), ...(c.late ? { writtenLate: c.late } : {}), link: `#production/${demand.id}` },
      history: (demand.history || []).slice(-8) };
    }, ['demand']),
  read('get_content_research', 'marketing', 'Ver pesquisa do dia', 'Mostra a pesquisa de pautas de um dia (padrão: a mais recente): cada assunto com a nota de calor (0 a 100), as fontes com link e data, o ângulo, o gancho sugerido, os cuidados e, em "demand", o código da demanda em que a pauta virou. Uma pauta sem demanda vira demanda com adopt_research_topic (pelo índice na lista).',
    { date: text('Dia da pesquisa, AAAA-MM-DD (padrão: a mais recente).') }, ({ state, args }) => {
      const radars = state.contentRadars || [];
      const radar = args.date ? radars.filter(row => row.date === args.date).at(-1) : radars.at(-1);
      if (!radar) return { research: null, aviso: args.date ? 'Não houve pesquisa neste dia.' : 'Ainda não houve pesquisa. Rode a etapa "research" ou ligue as automações.' };
      const warnings = { ...(radar.late ? { rodouAtrasada: `às ${radar.late}` } : {}), ...(radar.sourcesTotal ? { fontesLidas: `${radar.sourcesRead ?? 0} de ${radar.sourcesTotal}` } : {}),
        ...(radar.failed?.length ? { fontesQueFalharam: radar.failed } : {}) };
      return { radarId: radar.id, date: radar.date, origin: radar.origin, notes: radar.notes, ...warnings, topics: radar.topics.map(({ title, heat, what, why, angle, hook, format, word, care, sources }, index) =>
        ({ index, title, heat, what, why, angle, hook, format: formatName(format), ...(word ? { word } : {}), ...(care ? { care } : {}), sources, ...(topicDemand(state, title) ? { demand: topicDemand(state, title) } : {}) })), skipped: radar.skipped || [] };
    }),
  write('save_content_settings', 'marketing', 'Salvar perfil de conteúdo', 'Muda o perfil do conteúdo automático e o jeito da arte (Marketing → Marca, na marca padrão): quem é a marca, público e palavras (a voz da marca), tom, materiais do "Comenta PALAVRA", estilo visual e fotos nas capas. Só os campos enviados mudam; uma lista enviada substitui a anterior. Fontes da pesquisa, posts por dia, formatos e imagens pagas ficam nas automações: use set_content_automation_options.', {
    about: text('Quem é a marca, em poucas frases.'), audience: text('Para quem a marca fala.'), offer: text('O que a marca vende.'), handle: text('@ do perfil no Instagram.'),
    cta: text('Chamada final padrão.'), vocative: text('Como a marca chama o público (ex.: "pessoal").'), tone: text('Tom de voz.'), use: texts('Palavras e expressões que a marca usa.'),
    avoid: texts('Palavras que a marca evita (a conferência de voz aponta).'), forbidden: text('O que a marca nunca diz.'), hooks: text('Ganchos que já funcionaram.'), notes: text('Outras observações.'),
    freebies: texts('Materiais do "Comenta PALAVRA", cada um como "PALAVRA: o que a pessoa recebe". Sem material cadastrado, a IA não usa "Comenta".'),
    artStyle: text('Estilo visual da marca em uma frase (ex.: "foto editorial em luz natural, tons quentes, muito respiro").'), artCover: text('Como é a capa de referência da marca.'),
    artNever: texts('O que nunca aparece na arte, um item por linha.'),
    aim: text('Objetivo do perfil: o que a pessoa quer que aconteça quando alguém segue.'), person: choice(['eu', 'nos'], 'Se o perfil fala em "eu" ou em "nós".'),
    admired: texts('Perfis que a pessoa admira, cada um com o que ela gosta nele.'), bestPost: text('O post que mais deu certo e por que funcionou.'),
    artPerson: choice(personModes.map(([id]) => id), 'Se a pessoa aparece nas capas: no, sometimes (escolhe na demanda) ou yes (a capa usa uma foto real dela, sem IA). As fotos são mandadas pela tela.'),
    skipQuestions: texts(`Perguntas da entrevista que a pessoa pulou (o campo de cada uma: ${interviewQuestions.map(item => item.field).join(', ')}).`), artExtras: texts(`Enfeites permitidos na arte (lista inteira; vazia tira todos): ${artExtras.map(([id, name]) => `${id} (${name})`).join(', ')}. Só os que aparecem nas referências da marca.`)
  }, [], async ({ args, act }) => {
    const profile = {}, art = {};
    for (const [key] of profileFields) if (args[key] !== undefined) profile[key] = key === 'freebies' ? args.freebies.map(freebieOf).filter(Boolean) : args[key];
    if (args.artPerson !== undefined) art.person = args.artPerson;
    if (args.skipQuestions !== undefined) profile.interview = { skipped: args.skipQuestions, done: false };
    for (const [arg, key] of [['artStyle', 'style'], ['artCover', 'cover'], ['artNever', 'never'], ['artExtras', 'extras']]) if (args[arg] !== undefined) art[key] = args[arg];
    await act({ type: 'content-settings', data: { ...(Object.keys(profile).length && { profile }), ...(Object.keys(art).length && { art }) } });
    return { success: true };
  }),
  write('add_content_idea', 'production', 'Anotar ideia de conteúdo', 'Anota uma ideia como demanda de post na etapa de entrada da Produção (Post para redes), marcada para a IA escrever: a copy do dia escreve primeiro as demandas da entrada, pelo prazo.',
    { title: text('A ideia, em uma frase.'), notes: text('O que o post precisa dizer (vai para o briefing).'), hook: text('Gancho, se já tiver.'), format: choice(formatIds, 'Formato.') },
    ['title'], async ({ args, act }) => ({ success: true, demandId: (await act({ type: 'content-idea', data: args })).id })),
  write('adopt_research_topic', 'production', 'Virar demanda a pauta', 'Transforma uma pauta da pesquisa do dia (pelo índice em get_content_research) numa demanda de post na etapa de entrada da Produção. Pauta que já virou demanda não vira de novo.',
    { index: { type: 'integer', minimum: 0, maximum: 20, description: 'O índice da pauta na pesquisa (o "index" de get_content_research).' }, radarId: text('A pesquisa (o "radarId"; padrão: a mais recente).') },
    ['index'], async ({ args, act }) => ({ success: true, demandId: (await act({ type: 'content-adopt', data: { index: args.index, ...(args.radarId && { radarId: args.radarId }) } })).id })),
  write('approve_content_text', 'production', 'Aprovar texto do post', 'Aprova o texto de uma demanda de post: move a demanda da etapa do texto (Redação) para a seguinte (Design), onde a automação de arte monta o carrossel na Prancheta. Só para demanda na etapa do texto e com texto. Nada é postado nas redes.',
    { demand: demandRef }, ['demand'], async ({ state, args, act }) => {
      const { demand, from, to } = approval(state, args.demand);
      await act({ type: 'demand-move', id: demand.id, data: { from: from.id, to: to.id } });
      return { success: true, demandId: demand.id };
    }),
  write('adjust_content_post', 'production', 'Pedir ajuste no post', 'Pede um ajuste no texto de uma demanda de post: ela volta para a etapa do texto e a IA reescreve seguindo o pedido, com a OpenAI de quem confirmar. Depois, pergunte se a correção vale só para este post ou para sempre; se for para sempre, proponha add_content_lesson com a regra.',
    { demand: demandRef, note: text('O que mudar, como a pessoa disse.') }, ['demand', 'note'], async ({ state, args, act }) => {
      const demand = demandOf(state, args.demand);
      await act({ type: 'content-adjust', id: demand.id, data: { note: args.note } });
      return { success: true, demandId: demand.id };
    }),
  write('edit_content_post', 'production', 'Editar texto do post', 'Troca o "Texto do post" de uma demanda que ainda não foi publicada. Só os campos enviados mudam; os slides enviados substituem os anteriores. A legenda vai para o post ligado e pede também o módulo Marketing.', {
    demand: demandRef, title: text('Título.'), hook: text('Gancho (primeira frase).'), caption: text('Legenda.'),
    slides: texts('Um item por slide, na ordem: a primeira linha é o título do slide e o resto é o texto.'), format: choice(formatIds, 'Formato.'),
    word: text('Palavra do "Comenta PALAVRA" (precisa estar nos materiais cadastrados).'),
    personCover: flag('Capa com a foto real da pessoa (verdadeiro) ou sem ela (falso). Precisa de fotos guardadas na Marca.')
  }, ['demand'], async ({ state, args, act }) => {
    const demand = demandOf(state, args.demand);
    const { demand: _ref, slides, ...fields } = args;
    const data = { ...fields, ...(slides && { slides: slides.map((item, index) => {
      const [title, ...rest] = String(item).split('\n');
      return { title: title.trim(), text: rest.join('\n').trim(), art: demand.content.slides?.[index]?.art || '' };
    }) }) };
    await act({ type: 'content-post', id: demand.id, data });
    return { success: true, demandId: demand.id };
  }),
  write('set_write_with_ai', 'production', 'Escrever com IA', 'Marca uma demanda de post para a IA escrever o texto (a copy do dia escreve as demandas da etapa de entrada marcadas) ou tira a marca, para a equipe escrever.',
    { demand: demandRef, ai: flag('Verdadeiro: a IA escreve. Falso: a equipe escreve.') }, ['demand', 'ai'], async ({ state, args, act }) => {
      const demand = contentDemandOf(state, args.demand, { anyPost: true });
      await act({ type: 'content-ai', id: demand.id, data: { ai: args.ai } });
      return { success: true, demandId: demand.id };
    }),
  write('check_content_art', 'production', 'Conferir a arte de novo', 'Confere de novo a arte da demanda na Prancheta (texto saindo do slide ou colado na borda, texto pequeno, texto em cima de texto, contraste baixo, imagem que sumiu). Use depois que a pessoa corrigir a arte. Sem erro, a demanda na etapa da arte segue para a seguinte; com erro, ela fica e a resposta diz quantos erros há (os detalhes saem em get_content_post, em artCheck).',
    { demand: demandRef }, ['demand'], async ({ state, args, act }) => {
      const demand = demandOf(state, args.demand);
      const out = (await act({ type: 'content-check', id: demand.id })).id;
      return { success: true, demandId: demand.id, errors: out.errors, warnings: out.warnings, step: out.step };
    }),
  write('test_content_style', 'marketing', 'Montar o teste de estilo', 'Monta na Prancheta uma capa e dois slides no estilo salvo do conteúdo automático (o último texto escrito, ou um texto de exemplo), ao lado das artes de referência que a pessoa mandou pela tela. Sem IA e sem custo. Depois a pessoa abre, compara e confirma o estilo em Marketing → Marca.',
    {}, [], async ({ act }) => ({ success: true, pranchetaId: (await act({ type: 'content-style-test', data: {} })).id, link: '#marketing/brand' })),
  write('add_content_lesson', 'marketing', 'Guardar lição de conteúdo', 'Guarda para sempre uma regra que a IA segue nas próximas pesquisas e textos. Só para correção que vale para sempre: antes, pergunte "vale só para este post ou para sempre?"; se for só deste post, não guarde. Escreva a regra em uma linha, no imperativo ("Nunca...", "Sempre...", "Troque X por Y"); o cartão mostra a regra para a pessoa conferir.',
    { rule: text('A regra em uma linha, no imperativo.'), said: text('O que a pessoa disse, nas palavras dela.'), demand: text('A demanda que originou a correção (código), se houver.') }, ['rule'],
    async ({ args, act }) => ({ success: true, lessonId: (await act({ type: 'content-lesson', data: args })).id })),
  write('set_content_results', 'production', 'Anotar números do post', 'Anota os números de um post já publicado: curtidas e comentários (o engajamento é curtidas + 3 × comentários) e, se a pessoa tiver, salvamentos, compartilhamentos e visualizações. Os ganchos que mais engajam passam a orientar a copy do dia. Nunca invente números: pergunte à pessoa.',
    { demand: demandRef, likes: { type: 'integer', minimum: 0, description: 'Curtidas.' }, comments: { type: 'integer', minimum: 0, description: 'Comentários.' },
      saves: { type: 'integer', minimum: 0, description: 'Salvamentos.' }, shares: { type: 'integer', minimum: 0, description: 'Compartilhamentos.' }, views: { type: 'integer', minimum: 0, description: 'Visualizações (Reels).' } },
    ['demand'], async ({ state, args, act }) => {
      const demand = demandOf(state, args.demand);
      const { demand: _ref, ...numbers } = args;
      await act({ type: 'content-results', id: demand.id, data: numbers });
      return { success: true, demandId: demand.id };
    }),
  read('get_content_review', 'marketing', 'Ver revisão da semana', 'Mostra a revisão da semana do conteúdo automático: os posts publicados nos últimos 7 dias com os números e o engajamento (curtidas + 3 × comentários), o melhor e o pior, a referência do perfil, os posts sem números, as demandas paradas (texto esperando aprovação ou pronto para postar há mais de 3 dias, ideias com mais de 30 dias), o que a pesquisa rendeu, as lições e as últimas revisões gravadas. Para conduzir a revisão: mostre o melhor e o pior com o motivo provável e pergunte se a pessoa concorda; pergunte os números que faltam; pergunte o que fazer com as demandas paradas; mostre as lições repetidas ou que se contradizem; termine com até 3 decisões e grave com save_content_review.', {},
    ({ state }) => {
      const studio = studioOf(state);
      return { ...weeklyReview({ cards: contentRows(state), radars: state.contentRadars || [], lessons: studio.profile.lessons }),
        lessons: studio.profile.lessons.map(item => ({ id: item.id, rule: item.rule, ...(item.demand ? { demand: item.demand } : {}) })), lastReviews: studio.reviews.slice(-3) };
    }),
  write('save_content_review', 'marketing', 'Gravar revisão da semana', 'Grava a revisão da semana com as decisões para a semana que vem (até 3) e as notas. Os números da semana entram sozinhos.',
    { decisions: texts('As decisões para a semana que vem, de 1 a 3.'), notes: text('Notas da revisão.') }, [],
    async ({ args, act }) => ({ success: true, reviewId: (await act({ type: 'content-review', data: { decisions: args.decisions || [], notes: args.notes || '' } })).id })),
  write('set_content_automation_options', 'automation', 'Mudar opções das automações de conteúdo', 'Muda as opções das automações do conteúdo automático (em Automações): as fontes da pesquisa do dia, quantos posts a copy escreve por dia e em que formatos, o horário fixo da copy e as imagens com IA da arte (pagas, cobradas na OpenAI de quem salvou a automação: só mude quando a pessoa disser com todas as letras que pode). Só os campos enviados mudam; uma lista enviada substitui a anterior.', {
    searchTerms: texts('Termos que a pesquisa do dia busca (até 10).'), sites: texts('Sites para acompanhar.'), youtube: texts('Canais do YouTube.'), reddit: texts('Comunidades do Reddit.'),
    instagram: texts('Perfis do Instagram.'), avoidSources: text('Assuntos ou fontes que a pesquisa não usa.'),
    count: { type: 'integer', minimum: 1, maximum: 5, description: 'Quantos posts a copy do dia escreve (1 a 5).' }, formats: texts(`Formatos aceitos: ${formatIds.join(', ')}.`),
    writeTime: text('Horário fixo da copy, HH:MM, depois da pesquisa (ex.: 09:30). Texto vazio volta para "logo depois da pesquisa".'),
    images: choice(artImageModes.map(([id]) => id), 'Imagens com IA na arte: none (nenhuma, o padrão), cover (só a capa) ou all (uma por slide).'), quality: choice(artQualities.map(([id]) => id), 'Qualidade das imagens.')
  }, [], async ({ args, act }) => {
    const sources = Object.fromEntries(sourceFields.filter(([arg]) => args[arg] !== undefined).map(([arg, key]) => [key, args[arg]]));
    const data = { ...(Object.keys(sources).length && { sources }), ...(args.count !== undefined && { count: args.count }), ...(args.formats !== undefined && { formats: args.formats.join(',') }),
      ...(args.writeTime !== undefined && { writeTime: args.writeTime }), ...(args.images !== undefined && { images: args.images }), ...(args.quality !== undefined && { quality: args.quality }) };
    return { success: true, changed: (await act({ type: 'content-automation-options', data })).id };
  }),
  write('run_content_step', 'production', 'Rodar etapa de conteúdo', 'Roda agora uma etapa do conteúdo automático, com a OpenAI de quem confirmar e as opções da automação dela: research (pesquisa do dia; as pautas mais quentes viram demandas), write (escreve as demandas da etapa de entrada que faltam para a meta do dia) ou art (monta o carrossel de uma demanda com texto na Prancheta). O resultado chega na Produção em alguns minutos.',
    { step: choice(['research', 'write', 'art'], 'A etapa.'), demand: text('A demanda com texto, para a arte (código, como D-0042).') },
    ['step'], async ({ state, args, act }) => {
      const demand = args.step === 'art' ? demandOf(state, args.demand || fail('Diga qual demanda vai para a arte (campo "demand").')) : null;
      await act({ type: 'content-run', ...(demand && { id: demand.id }), data: { step: args.step, ...(demand && { demandId: demand.id }) } });
      return { success: true, step: args.step, ...(demand && { demandId: demand.id }), aviso: 'Etapa na fila: o resultado aparece na Produção em alguns minutos.' };
    }),
  write('setup_content_automation', 'automation', 'Ligar automações de conteúdo', 'Cria as automações do conteúdo automático que faltam, em Automações: a pesquisa do dia no horário marcado, a copy logo depois da pesquisa (ou num horário fixo), a arte quando a demanda entra na etapa da arte e, se pedir, o lembrete da revisão da semana. Usam a OpenAI de quem confirmar. As que já existem ficam como estão (mude as opções com set_content_automation_options). Os horários do kit são pesquisa 09:00 e copy 09:30.',
    { time: text('Horário da pesquisa, HH:MM no fuso da subconta (padrão 07:00).'), writeTime: text('Horário fixo da copy, HH:MM, depois da pesquisa (ex.: 09:30). Sem o campo, a copy roda logo depois da pesquisa.'), weekdays: flag('Só de segunda a sexta.'), active: flag('Falso cria as automações desligadas.'),
      review: flag('Verdadeiro cria também o lembrete da revisão da semana (domingo às 18h, no chat interno).') },
    [], async ({ args, act }) => ({ success: true, workflows: (await act({ type: 'content-setup', data: { time: args.time, weekdays: args.weekdays === true, active: args.active !== false, ...(args.review !== undefined && { review: args.review === true }), ...(args.writeTime !== undefined && { writeTime: args.writeTime }) } })).id }))
];
catalog.push(...contentTools);

/** A aprovação do texto pelo chat: a demanda na etapa do texto, com texto, e a etapa seguinte. */
function approval(state, ref) {
  const demand = demandOf(state, ref);
  const plan = contentPlan(state, { flowId: demand.flowId, textStep: demand.content.textStep });
  if (plan.problem) fail(`Não dá para aprovar: ${plan.problem}.`, 409);
  const steps = plan.flow.steps || [], from = contentFlowStep(state, demand);
  if (demand.closedAt || demand.stepId !== plan.text.id) fail(`A ${demand.code} está em ${from?.name || 'outra etapa'}, não espera aprovação de texto.`, 409);
  if (!contentHasText(state, demand)) fail(`A ${demand.code} ainda não tem texto para aprovar.`, 409);
  const to = steps[steps.findIndex(step => step.id === demand.stepId) + 1] || fail(`A ${demand.code} já está na última etapa do fluxo.`, 409);
  return { demand, from, to };
}

async function note({ args, act }) {
  const { id } = await act({ type: 'message', data: { contactId: args.contactId, body: args.body, channel: 'Note', direction: 'Outbound' } });
  return { success: true, messageId: id };
}

// ---- Card lines (Pergunte ao <subconta>) ---------------------------------------------------
// The chat proposes writes and a person confirms them on a card. Each line says what will happen in plain
// Portuguese, from the arguments and the state (names, dates in the sub-account's time zone), never from text the
// model wrote about the action. `refs`: Map "$n" → { kind, title } for what an earlier item of the same proposal
// creates. `creates`: what the tool makes; its result carries `${creates}Id`.
const createdAbove = { contact: 'o contato criado acima', task: 'a tarefa criada acima', opportunity: 'a oportunidade criada acima', appointment: 'o compromisso criado acima', post: 'o post criado acima', demand: 'a demanda criada acima' };
const shortText = (value, size = 160) => {
  const clean = String(value ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > size ? `${clean.slice(0, size - 1)}…` : clean;
};
const quoted = (value, size) => `"${shortText(value, size)}"`;
const zoneOf = state => state.profile?.timezone || 'America/Sao_Paulo';
function clock(state, value, name, parts) {
  const at = moment(value, name);
  let format;
  try { format = new Intl.DateTimeFormat('pt-BR', { ...parts, hourCycle: 'h23', timeZone: zoneOf(state) }); } catch { format = new Intl.DateTimeFormat('pt-BR', { ...parts, hourCycle: 'h23', timeZone: 'America/Sao_Paulo' }); }
  return format.format(new Date(at)).replace(', ', ' ');
}
const when = (state, value, name) => clock(state, value, name, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const hour = (state, value, name) => clock(state, value, name, { hour: '2-digit', minute: '2-digit' });
const day = (state, value, name) => clock(state, value, name, { day: '2-digit', month: '2-digit' });
function money(state, value) {
  try { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: state.profile?.currency || 'BRL' }).format(value); }
  catch { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value); }
}
const createdLine = ref => `${createdAbove[ref.kind] || 'o item criado acima'}${ref.title ? ` (${shortText(ref.title, 60)})` : ''}`;
const contactLine = (state, refs, id) => (refs?.has(id) ? createdLine(refs.get(id)) : rowOf(state, 'contacts', id, 'Contato').name || 'Sem nome');
const postLine = (state, refs, id) => (refs?.has(id) ? createdLine(refs.get(id)) : `o post ${quoted(rowOf(state, 'socialPosts', id, 'Post').summary, 80)}`);
const stageLine = (state, id) => (state.stages.find(row => row.id === id) || fail('Etapa não encontrada.', 404)).name;
const opportunityLine = (state, refs, id) => (refs?.has(id) ? createdLine(refs.get(id)) : `a oportunidade ${quoted(rowOf(state, 'opportunities', id, 'Oportunidade').title, 80)}`);
/** A demanda de conteúdo no cartão: "a D-0042 \"título\"" (com d/n na frente vira "da"/"na"), ou a criada acima. */
const demandLine = (state, refs, ref, options) => {
  if (refs?.has(ref)) return createdLine(refs.get(ref));
  const demand = contentDemandOf(state, ref, options);
  return `a ${demand.code} ${quoted(demand.content?.title || demand.title || 'sem título', 80)}`;
};
const statusName = { Open: 'aberta', Won: 'ganha', Lost: 'perdida', Abandoned: 'abandonada' };
const channelName = { WhatsApp: 'WhatsApp', Email: 'e-mail', Instagram: 'Instagram', Facebook: 'Facebook' };

const cards = {
  create_social_post: {
    creates: 'post',
    describe: ({ args, state }) => {
      const accounts = args.accountIds.map(id => (state.socialAccounts.find(row => row.id === id) || fail('Rede social não encontrada.', 404)).name);
      const mode = args.mode || (args.scheduleDate ? 'schedule' : 'draft');
      if (mode === 'schedule' && !args.scheduleDate) fail('Informe o campo "scheduleDate" para agendar.');
      const verb = mode === 'now' ? 'Publicar agora' : mode === 'schedule' ? `Agendar para ${when(state, args.scheduleDate, 'scheduleDate')}` : 'Guardar como rascunho';
      return `${verb} o post ${quoted(args.summary, 120)} em ${accounts.join(', ') || 'nenhuma rede'}${args.needsApproval ? ' · espera aprovação' : ''}`;
    }
  },
  reschedule_social_post: { describe: ({ args, state, refs }) => `Reagendar ${postLine(state, refs, args.postId)} para ${when(state, args.scheduleDate, 'scheduleDate')}` },
  review_social_post: {
    describe: ({ args, state, refs }) => `${args.decision === 'approved' ? 'Aprovar' : 'Recusar'} ${postLine(state, refs, args.postId)}${args.note ? ` · comentário: ${quoted(args.note)}` : ''}`
  },
  create_contact: {
    creates: 'contact',
    describe: ({ args }) => [`Criar contato ${shortText(args.name, 80)}`, args.company && `empresa: ${shortText(args.company, 80)}`, args.email && `e-mail: ${args.email}`,
      args.phone && `telefone: ${args.phone}`, args.tags?.length && `etiquetas: ${args.tags.join(', ')}`, args.notes && 'com observações'].filter(Boolean).join(' · ')
  },
  update_contact: {
    describe: ({ args, state, refs }) => {
      const tags = [...(args.addTags || []).map(tag => `+${tag}`), ...(args.removeTags || []).map(tag => `−${tag}`)];
      const changes = [args.name && `nome: ${shortText(args.name, 80)}`, args.company && `empresa: ${shortText(args.company, 80)}`, args.email && `e-mail: ${args.email}`,
        args.phone && `telefone: ${args.phone}`, args.notes !== undefined && 'observações novas', tags.length && `etiquetas: ${tags.join(' ')}`,
        args.dnd !== undefined && `não perturbe: ${args.dnd ? 'ligado' : 'desligado'}`].filter(Boolean);
      if (!changes.length) fail('Diga o que mudar no contato.');
      return [`Atualizar ${refs?.has(args.contactId) ? createdLine(refs.get(args.contactId)) : `o contato ${contactLine(state, refs, args.contactId)}`}`, ...changes].join(' · ');
    }
  },
  create_task: {
    creates: 'task',
    describe: ({ args, state, refs }) => [`Criar tarefa ${quoted(args.title, 120)}${args.contactId ? ` para ${contactLine(state, refs, args.contactId)}` : ''}`,
      args.due && `vence ${when(state, args.due, 'due')}`, args.owner && `responsável: ${shortText(args.owner, 80)}`].filter(Boolean).join(' · ')
  },
  complete_task: { describe: ({ args, state, refs }) => `Concluir ${refs?.has(args.taskId) ? createdLine(refs.get(args.taskId)) : `a tarefa ${quoted(rowOf(state, 'tasks', args.taskId, 'Tarefa').title, 120)}`}` },
  create_opportunity: {
    creates: 'opportunity',
    describe: ({ args, state, refs }) => [`Criar oportunidade ${quoted(args.title, 120)} para ${contactLine(state, refs, args.contactId)} na etapa ${stageLine(state, args.stageId)}`,
      args.value !== undefined && `valor ${money(state, args.value)}`, args.closeDate && `previsão ${day(state, args.closeDate, 'closeDate')}`].filter(Boolean).join(' · ')
  },
  move_opportunity: { describe: ({ args, state, refs }) => `Mover ${opportunityLine(state, refs, args.opportunityId)} para a etapa ${stageLine(state, args.stageId)}` },
  set_opportunity_status: {
    describe: ({ args, state, refs }) => `Marcar ${opportunityLine(state, refs, args.opportunityId)} como ${statusName[args.status]}${args.lostReason ? ` · motivo: ${quoted(args.lostReason)}` : ''}`
  },
  create_appointment: {
    creates: 'appointment',
    describe: ({ args, state, refs }) => {
      const end = day(state, args.end, 'end') === day(state, args.start, 'start') ? hour(state, args.end, 'end') : when(state, args.end, 'end');
      return `Marcar ${quoted(args.title, 120)} em ${when(state, args.start, 'start')}–${end}${args.contactId ? ` com ${contactLine(state, refs, args.contactId)}` : ''}`;
    }
  },
  cancel_appointment: {
    describe: ({ args, state, refs }) => {
      if (refs?.has(args.appointmentId)) return `Cancelar ${createdLine(refs.get(args.appointmentId))}`;
      const row = rowOf(state, 'appointments', args.appointmentId, 'Compromisso');
      return `Cancelar o compromisso ${quoted(row.title, 120)} de ${when(state, row.start, 'start')}`;
    }
  },
  send_social_message: {
    describe: ({ args, state, refs }) => {
      const contact = contactLine(state, refs, args.contactId);
      if (args.channel === 'Note') return `Anotar na conversa com ${contact}: ${quoted(args.body)}`;
      if (!sendChannels.includes(args.channel)) fail(`O canal ${args.channel} não envia por aqui. Use: ${sendChannels.join(', ')}.`);
      if (!refs?.has(args.contactId) && rowOf(state, 'contacts', args.contactId, 'Contato').dnd) fail('Este contato está em não perturbe.', 409);
      return `Enviar ${channelName[args.channel]} para ${contact}: ${args.subject ? `${quoted(args.subject, 80)} · ` : ''}${quoted(args.body)}`;
    }
  },
  add_contact_note: { describe: ({ args, state, refs }) => `Anotar na conversa com ${contactLine(state, refs, args.contactId)}: ${quoted(args.body)}` },
  set_live_status: { describe: ({ args, state }) => `Marcar a live ${quoted(liveOf(state, args.liveId).title, 100)} como ${liveStatusName[args.status]}` },
  show_live_alert: {
    describe: ({ args, state }) => {
      const live = liveOf(state, args.liveId);
      if (live.status === 'ended' || !live.active) fail('Esta live está encerrada ou desativada: o alerta não aparece.', 409);
      return [`Mostrar na tela da live ${quoted(live.title, 100)}: ${args.name ? `${quoted(args.name, 80)} · ` : ''}${quoted(args.message)}`, args.pin && 'fixado'].filter(Boolean).join(' · ');
    }
  },
  save_live_poll: {
    describe: ({ args, state }) => {
      const live = liveOf(state, args.liveId);
      return [`Enquete da live ${quoted(live.title, 100)}`, args.question && `pergunta ${quoted(args.question, 140)}`, args.options && `opções: ${args.options.map(o => shortText(o, 40)).join(', ')}`,
        args.status && { open: 'aberta', closed: 'encerrada', draft: 'rascunho' }[args.status], (args.resetVotes || args.options) && 'votos zerados'].filter(Boolean).join(' · ');
    }
  },
  draw_live_raffle: { describe: ({ args, state }) => `Sortear um nome na live ${quoted(liveOf(state, args.liveId).title, 100)} e mostrar no OBS` },
  control_live_overlay: {
    describe: ({ args, state }) => `${{ pause: 'Pausar os alertas', resume: 'Voltar a mostrar os alertas', 'clear-screen': 'Limpar a tela' }[args.action]} no OBS da live ${quoted(liveOf(state, args.liveId).title, 100)}`
  },
  save_content_settings: {
    describe: ({ args }) => {
      const nameIn = (list, id) => list.find(([key]) => key === id)?.[1].toLowerCase() || id;
      const labels = [...profileFields.filter(([key]) => args[key] !== undefined).map(([, label]) => label),
        args.artStyle !== undefined && 'estilo visual', args.artCover !== undefined && 'capa de referência',
        args.artNever !== undefined && 'o que nunca aparece na arte', args.artPerson && `aparece nas capas: ${nameIn(personModes, args.artPerson)}`,
        args.skipQuestions?.length && `perguntas puladas: ${args.skipQuestions.length}`, args.artExtras !== undefined && `enfeites da arte: ${args.artExtras.length ? args.artExtras.map(id => nameIn(artExtras, id)).join(', ') : 'nenhum'}`].filter(Boolean);
      if (args.artExtras?.some(id => !artExtras.some(([key]) => key === id))) fail(`Enfeites aceitos: ${artExtras.map(([id]) => id).join(', ')}.`);
      if (!labels.length) fail('Diga o que mudar no perfil de conteúdo.');
      if (args.freebies && args.freebies.some(item => !freebieOf(item))) fail('Escreva cada material como "PALAVRA: o que a pessoa recebe".');
      return `Salvar no conteúdo automático: ${labels.join(', ')}`;
    }
  },
  add_content_idea: {
    creates: 'demand',
    describe: ({ args, state }) => {
      const plan = contentPlan(state, contentConfig(state, 'research'));
      if (plan.problem) fail(`Não dá para anotar a ideia: ${plan.problem}.`, 409);
      return [`Anotar a ideia ${quoted(args.title, 120)} como demanda em ${plan.entry.name}`, args.format && `formato ${formatName(args.format)}`, 'a IA escreve o texto'].filter(Boolean).join(' · ');
    }
  },
  adopt_research_topic: {
    creates: 'demand',
    describe: ({ args, state }) => {
      const radars = state.contentRadars || [];
      const radar = args.radarId ? radars.find(row => row.id === args.radarId) : radars.at(-1);
      if (!radar) fail('Pesquisa não encontrada.', 404);
      const topic = radar.topics?.[args.index] || fail('Pauta não encontrada nesta pesquisa.', 404);
      const code = topicDemand(state, topic.title);
      if (code) fail(`Esta pauta já virou demanda (${code}).`, 409);
      const day = radar.date === today(zoneName(state)).day ? 'de hoje' : `de ${String(radar.date).split('-').reverse().slice(0, 2).join('/')}`;
      return `Virar demanda a pauta ${quoted(topic.title, 120)} da pesquisa ${day} (calor ${topic.heat})`;
    }
  },
  approve_content_text: {
    describe: ({ args, state, refs }) => {
      if (refs?.has(args.demand)) fail('A demanda criada acima ainda não tem texto para aprovar.', 409);
      const { demand, from, to } = approval(state, args.demand);
      const artFlow = (state.workflows || []).some(row => row.contentFlow === 'art' && row.active);
      return [`Aprovar o texto d${demandLine(state, refs, demand.code)} · vai de ${from.name} para ${to.name}`, artFlow && 'a automação monta a arte na Prancheta'].filter(Boolean).join(' · ');
    }
  },
  adjust_content_post: {
    describe: ({ args, state, refs }) => {
      if (!refs?.has(args.demand)) {
        const demand = demandOf(state, args.demand);
        if (!contentHasText(state, demand)) fail(`A ${demand.code} ainda não tem texto para ajustar.`, 409);
        if (demand.closedAt || publishedPost(state, demand)) fail('Post publicado não recebe ajuste.', 409);
      }
      return `Pedir ajuste n${demandLine(state, refs, args.demand)}: ${quoted(args.note)} · a IA reescreve com a sua OpenAI`;
    }
  },
  edit_content_post: {
    describe: ({ args, state, refs }) => {
      const changes = [args.title !== undefined && `título ${quoted(args.title, 80)}`, args.hook !== undefined && 'gancho', args.caption !== undefined && 'legenda',
        args.slides && `${args.slides.length} slide${args.slides.length === 1 ? '' : 's'}`, args.format && `formato ${formatName(args.format)}`,
        args.word !== undefined && (args.word ? `"Comenta ${shortText(args.word, 30).toUpperCase()}"` : 'sem "Comenta"'),
        args.personCover !== undefined && (args.personCover ? 'capa com a foto da pessoa' : 'capa sem a foto da pessoa')].filter(Boolean);
      if (!changes.length) fail('Diga o que mudar no texto do post.');
      if (!refs?.has(args.demand) && publishedPost(state, demandOf(state, args.demand))) fail('Este post já foi publicado: o texto não muda mais.', 409);
      return [`Editar o texto d${demandLine(state, refs, args.demand)}`, ...changes].join(' · ');
    }
  },
  set_write_with_ai: {
    describe: ({ args, state, refs }) => args.ai
      ? `Marcar ${demandLine(state, refs, args.demand, { anyPost: true })} para a IA escrever o texto`
      : `A IA não escreve ${demandLine(state, refs, args.demand, { anyPost: true })}: a equipe escreve o texto`
  },
  test_content_style: { describe: ({ state }) => `Montar o teste de estilo do conteúdo automático na Prancheta${(state.contentStudio?.art?.references || []).length ? `, ao lado de ${(state.contentStudio.art.references).length} referência(s) da marca` : ', sem referências da marca (mande pela tela para comparar)'}` },
  check_content_art: {
    describe: ({ args, state, refs }) => {
      if (refs?.has(args.demand)) fail('A demanda criada acima ainda não tem arte na Prancheta.', 409);
      if (!demandOf(state, args.demand).content.pranchetaId) fail('Esta demanda ainda não tem arte na Prancheta.', 409);
      return `Conferir de novo a arte d${demandLine(state, refs, args.demand)}`;
    }
  },
  add_content_lesson: {
    describe: ({ args, state }) => {
      const like = (state.contentStudio?.profile?.lessons || []).find(item => item.rule.toLowerCase() === String(args.rule || '').trim().toLowerCase());
      return `Guardar para sempre a lição do conteúdo automático: ${quoted(args.rule)}${like ? ' (substitui a igual que já existe)' : ''}`;
    }
  },
  set_content_results: {
    describe: ({ args, state, refs }) => {
      const parts = [['likes', 'curtidas'], ['comments', 'comentários'], ['saves', 'salvamentos'], ['shares', 'compartilhamentos'], ['views', 'visualizações']]
        .filter(([key]) => args[key] !== undefined && args[key] !== null).map(([key, label]) => `${args[key]} ${label}`);
      if (args.likes === undefined && args.comments === undefined) fail('Diga pelo menos as curtidas ou os comentários.');
      if (refs?.has(args.demand) || !publishedPost(state, demandOf(state, args.demand))) fail('Anote os números depois que o post for publicado.', 409);
      return `Anotar os números d${demandLine(state, refs, args.demand)}: ${parts.join(', ')}`;
    }
  },
  save_content_review: {
    describe: ({ args }) => {
      const decisions = (args.decisions || []).filter(item => String(item).trim());
      if (!decisions.length && !String(args.notes || '').trim()) fail('Diga pelo menos uma decisão para a semana que vem.');
      return `Gravar a revisão da semana do conteúdo automático${decisions.length ? `: ${decisions.slice(0, 3).map(item => quoted(item, 80)).join('; ')}` : ''}`;
    }
  },
  set_content_automation_options: {
    describe: ({ args, state }) => {
      const nameIn = (list, id) => list.find(([key]) => key === id)?.[1].toLowerCase() || id;
      if (args.formats?.some(id => !formatIds.includes(id))) fail(`Formatos aceitos: ${formatIds.join(', ')}.`);
      if (args.formats && !args.formats.length) fail('Escolha pelo menos um formato.');
      if (args.writeTime && !hhmm.test(args.writeTime)) fail('Horário da copy no formato HH:MM, como 09:30.');
      const sources = sourceFields.filter(([arg]) => args[arg] !== undefined).map(([, , label]) => label);
      const and = items => items.length > 1 ? `${items.slice(0, -1).join(', ')} e ${items.at(-1)}` : items.join('');
      const labels = [sources.length && `${and(sources)} da pesquisa`, args.count && `${args.count} post${args.count === 1 ? '' : 's'} por dia`,
        args.formats && `formato${args.formats.length === 1 ? '' : 's'} ${and(args.formats.map(formatName))}`,
        args.images && `imagens da arte: ${nameIn(artImageModes, args.images)}${args.images === 'none' ? '' : ' (pagas, na OpenAI)'}`, args.quality && `qualidade das imagens: ${nameIn(artQualities, args.quality)}`,
        args.writeTime !== undefined && (args.writeTime ? `copy às ${args.writeTime}` : 'copy logo depois da pesquisa')].filter(Boolean);
      if (!labels.length) fail('Diga o que mudar: fontes da pesquisa, posts por dia, formatos, imagens, qualidade ou horário da copy.');
      const need = [sources.length && 'research', (args.count || args.formats || args.writeTime !== undefined) && 'write', (args.images || args.quality) && 'art'].filter(Boolean);
      const missing = need.filter(key => !(state.workflows || []).some(row => row.contentFlow === key));
      if (missing.length) fail('Crie antes as automações de conteúdo (setup_content_automation ou Automações → Criar fluxo de trabalho).', 409);
      return `Mudar as automações de conteúdo: ${labels.join(', ')}`;
    }
  },
  run_content_step: {
    describe: ({ args, state, refs }) => {
      if (args.step !== 'art') {
        const name = args.step === 'research' ? 'Conteúdo · Pesquisa do dia' : 'Conteúdo · Copy do dia';
        if (!(state.workflows || []).some(row => row.contentFlow === args.step)) fail(`Crie a automação ${name} em Automações antes de rodar (setup_content_automation).`, 409);
        return args.step === 'research' ? 'Rodar agora a pesquisa do dia com a sua OpenAI' : 'Escrever agora os posts que faltam para a meta do dia com a sua OpenAI';
      }
      if (!args.demand) fail('Diga qual demanda vai para a arte (campo "demand").');
      if (refs?.has(args.demand)) fail('A demanda criada acima ainda não tem texto para a arte.', 409);
      const demand = demandOf(state, args.demand);
      if (!contentHasText(state, demand)) fail(`A ${demand.code} ainda não tem texto para a arte.`, 409);
      const paid = slidesWithImages(demand.content, contentConfig(state, 'art').images || 'none').length;
      const images = paid ? `, gerando ${paid} imagem${paid === 1 ? '' : 'ns'} paga${paid === 1 ? '' : 's'}` : ', sem imagem com IA';
      return `Montar a arte d${demandLine(state, refs, args.demand)} na Prancheta com a sua OpenAI${images}`;
    }
  },
  setup_content_automation: {
    describe: ({ args, state }) => {
      if (args.time !== undefined && !hhmm.test(args.time)) fail('Horário no formato HH:MM, como 07:00.');
      if (args.writeTime && !hhmm.test(args.writeTime)) fail('Horário da copy no formato HH:MM, como 09:30.');
      const exists = key => (state.workflows || []).some(row => row.contentFlow === key);
      const keys = ['research', 'write', 'art', ...(args.review === true ? ['review'] : [])];
      if (keys.every(exists)) fail('As automações de conteúdo já existem: mude as opções com set_content_automation_options ou em Automações.', 409);
      const plan = contentPlan(state, contentConfig(state, 'art'));
      const verb = keys.some(exists) ? 'Criar as automações de conteúdo que faltam' : args.active === false ? 'Criar desligadas as automações de conteúdo' : 'Ligar as automações de conteúdo';
      const review = args.review === true ? ' · lembrete da revisão da semana aos domingos às 18h' : '';
      return `${verb}: pesquisa às ${args.time || '07:00'} ${args.weekdays ? 'de segunda a sexta' : 'todo dia'}, ${args.writeTime ? `copy às ${args.writeTime}` : 'copy logo depois da pesquisa'} e arte (sem imagem paga) quando a demanda entrar em ${plan.problem ? 'Design' : plan.art.name} · usam a sua OpenAI${review}`;
    }
  },
  enroll_contact_in_workflow: {
    describe: ({ args, state, refs }) => `Inscrever ${contactLine(state, refs, args.contactId)} no fluxo ${shortText(rowOf(state, 'workflows', args.workflowId, 'Fluxo').name, 80)}`
  }
};

export const mcpTools = catalog.map(tool => ({
  ...tool,
  ...cards[tool.name],
  scope: `${tool.module}.${tool.access === 'read' ? 'read' : 'write'}`,
  inputSchema: { type: 'object', properties: tool.properties, required: tool.required, additionalProperties: false }
}));
