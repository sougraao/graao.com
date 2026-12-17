// Calendário unificado: o registro de tudo que tem data na subconta. Para cada tipo diz como ler (dia, hora,
// título), se pode mover (e o motivo, se não pode), qual comando grava o dia novo e onde o item abre.
// Puro: lê o estado `s` (o mesmo de `blank()`, que a tela guarda em `c.s`) e devolve o objeto que `mutate` recebe.
// Dias são AAAA-MM-DD no fuso do workspace; a conta de dias é em UTC (event-timeline.js); data com hora
// mantém a hora local. Toda gravação leva o registro inteiro (o `save` sobrepõe o que chega).
import { movable, shiftDay } from './event-timeline.js';
import { postData, zonedIso, zonedParts } from './social-data.js';

export { shiftDay };

/** [kind, rótulo], na ordem do filtro de tipos. */
export const agendaKinds = [
  ['appointments', 'Agendamentos'], ['meetings', 'Reuniões'], ['socialPosts', 'Posts'], ['demands', 'Demandas'],
  ['eventPlans', 'Eventos'], ['eventItems', 'Roteiro de eventos'], ['tasks', 'Tarefas'], ['opportunities', 'Oportunidades'],
  ['invoices', 'Faturas'], ['emailCampaigns', 'E-mails'], ['webinars', 'Webinars'], ['communityEvents', 'Comunidade']
];

const ZONE = 'America/Sao_Paulo', DAY = 864e5;
const pad = value => String(value).padStart(2, '0');
const valid = iso => typeof iso === 'string' && iso !== '' && !Number.isNaN(Date.parse(iso));
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
/** Dia e hora locais de um instante. */
function local(iso, zone) {
  if (!valid(iso)) return null;
  const p = zonedParts(iso, zone);
  return { day: `${p.y}-${pad(p.m)}-${pad(p.d)}`, time: `${pad(p.h)}:${pad(p.mi)}` };
}
/** Último dia de um intervalo: o fim exato à meia-noite não ocupa o dia seguinte. */
const lastDay = (start, end, zone) => local(new Date(Math.max(Date.parse(start), Date.parse(end) - 1)).toISOString(), zone)?.day;

/** O mesmo horário local de `instant`, no dia `day` (AAAA-MM-DD) do fuso. Horário de verão não desloca a hora. */
export function instantOnDay(instant, day, zone = ZONE) {
  if (!valid(instant)) return '';
  const p = zonedParts(instant, zone), [y, m, d] = day.split('-').map(Number);
  return zonedIso({ y, m, d, h: p.h, mi: p.mi, s: p.s }, zone);
}
/** Anda `days` dias de calendário mantendo a hora local (o fim de um intervalo acompanha o início). */
const shifted = (instant, days, zone) => { const at = local(instant, zone); return at ? instantOnDay(instant, shiftDay(at.day, days), zone) : ''; };
/** Campos só de data (formulário `type="date"`): o dia é o que a tela do módulo mostra, `due.slice(0, 10)`. */
const onDay = (value, day) => `${day}${String(value).slice(10)}`;

// Cópias geradas por um evento orquestrado (tarefa, post, campanha) aparecem só como o item do roteiro; o
// agendamento do evento, só como o evento. Uma cópia cujo item saiu do roteiro (ou ficou sem data) volta a aparecer.
function hiddenCopies(s) {
  const out = { tasks: new Set(), socialPosts: new Set(), emailCampaigns: new Set(), appointments: new Set() };
  for (const event of s.eventPlans || []) {
    const bindings = event.orchestration?.items || {};
    if (event.orchestration?.appointmentId) out.appointments.add(event.orchestration.appointmentId);
    for (const row of event.plan?.items || []) {
      const bound = row.date && bindings[row.id];
      if (!bound) continue;
      if (bound.taskId) out.tasks.add(bound.taskId);
      if (bound.socialPostId) out.socialPosts.add(bound.socialPostId);
      if (bound.emailCampaignId) out.emailCampaigns.add(bound.emailCampaignId);
    }
  }
  return out;
}
/** Post e campanha ligados a um item do roteiro, com a data de agora (para saber depois se a cascata os moveu). */
function copiesOf(s, event, itemId) {
  const bound = event.orchestration?.items?.[itemId] || {}, out = [];
  const post = bound.socialPostId && (s.socialPosts || []).find(row => row.id === bound.socialPostId);
  if (post) out.push({ kind: 'socialPosts', id: post.id, at: post.scheduleDate || '' });
  const campaign = bound.emailCampaignId && (s.emailCampaigns || []).find(row => row.id === bound.emailCampaignId);
  if (campaign) out.push({ kind: 'emailCampaigns', id: campaign.id, at: campaign.scheduledAt || '' });
  return out;
}

/** Ocorrências de um evento da comunidade (a mesma conta de community-events.mjs, que o navegador não carrega). */
function occurrences(event) {
  const first = Date.parse(event.start), length = Date.parse(event.end) - first, recurrence = event.recurrence || 'none';
  const count = recurrence === 'none' ? 1 : event.occurrences || 1, out = [];
  for (let index = 0; index < count; index++) {
    let at = first;
    if (recurrence === 'weekly') at = first + index * 7 * DAY;
    if (recurrence === 'monthly') {
      const date = new Date(first), day = date.getUTCDate();
      date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + index);
      date.setUTCDate(Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()));
      at = date.getTime();
    }
    out.push({ index, start: new Date(at).toISOString(), end: new Date(at + length).toISOString() });
  }
  return out;
}

const postTitle = post => String(post.summary || '').trim().split('\n')[0].slice(0, 80) || 'Post';
// `select`: o que a tela de destino abre ao desenhar (`c.pendingOpen`); sem ele o endereço (`tab` com o id) já abre o item.
const view = (name, tab, select) => ({ view: name, tab, ...(select ? { select } : {}) });

// Uma entrada por tipo. `read` devolve as linhas do tipo; `record` acha o registro de um item; `command` monta a
// gravação do dia novo a partir de uma cópia do registro atual.
const sources = {
  appointments: {
    read: (s, { zone, now, hidden }) => (s.appointments || []).filter(row => !hidden.appointments.has(row.id) && valid(row.start)).map(row => ({
      id: row.id, title: row.title, ...local(row.start, zone), endDay: valid(row.end) ? lastDay(row.start, row.end, zone) : undefined,
      locked: ['Canceled', 'Cancelled', 'Completed'].includes(row.status) || Date.parse(row.end) <= now ? 'Agendamento já encerrado.' : '',
      open: { edit: 'appointments' }
    })),
    record: (s, item) => (s.appointments || []).find(row => row.id === item.id),
    command: (row, day, { zone }) => {
      const days = daysBetween(local(row.start, zone).day, day);
      return { type: 'save', key: 'appointments', id: row.id, data: { ...row, start: instantOnDay(row.start, day, zone), end: shifted(row.end, days, zone) } };
    }
  },
  meetings: {
    read: (s, { zone }) => {
      const appointments = new Set((s.appointments || []).map(row => row.id));
      return (s.meetings || []).filter(row => valid(row.date) && !(row.appointmentId && appointments.has(row.appointmentId))).map(row => ({
        id: row.id, title: row.title, ...local(row.date, zone), locked: String(row.transcript || '').trim() ? 'Reunião já gravada.' : '', open: view('calendars', 'meetings', row.id)
      }));
    },
    record: (s, item) => (s.meetings || []).find(row => row.id === item.id),
    command: (row, day, { zone }) => ({ type: 'save', key: 'meetings', id: row.id, data: { ...row, date: instantOnDay(row.date, day, zone) } })
  },
  socialPosts: {
    read: (s, { zone, hidden }) => {
      // O post de uma demanda aparece só como a demanda (mover a demanda move o post).
      const ofDemand = new Set((s.demands || []).map(row => row.postId).filter(Boolean));
      return (s.socialPosts || []).filter(row => valid(row.scheduleDate) && !hidden.socialPosts.has(row.id) && !ofDemand.has(row.id)).map(row => ({
        id: row.id, title: postTitle(row), ...local(row.scheduleDate, zone), open: view('marketing', 'social', row.id),
        locked: row.status === 'published' ? 'Post já publicado.' : row.status === 'in_progress' ? 'Publicando agora.' : row.recurrence?.freq ? 'Post recorrente: mude no Planejador social.' : ''
      }));
    },
    record: (s, item) => (s.socialPosts || []).find(row => row.id === item.id),
    // Como `reschedulePost` (social-model.mjs): o rascunho continua rascunho.
    command: (row, day, { zone }) => ({ type: 'social-post', id: row.id, data: { ...postData(row), scheduleDate: instantOnDay(row.scheduleDate, day, zone), mode: row.status === 'draft' ? 'draft' : 'schedule' } })
  },
  demands: {
    read: (s, { zone }) => (s.demands || []).filter(row => valid(row.due)).map(row => ({
      id: row.id, title: row.title, ...local(row.due, zone), locked: row.closedAt ? 'Demanda concluída.' : '', open: view('production', row.id)
    })),
    record: (s, item) => (s.demands || []).find(row => row.id === item.id),
    // `demand-save` só muda o que chega; mudar o prazo já remarca o post da demanda.
    command: (row, day, { zone }) => ({ type: 'demand-save', id: row.id, data: { due: instantOnDay(row.due, day, zone) } })
  },
  eventPlans: {
    read: s => (s.eventPlans || []).filter(row => row.eventDate).map(row => ({ id: row.id, title: row.title, day: row.eventDate, locked: '', open: view('marketing', 'events', row.id) })),
    record: (s, item) => (s.eventPlans || []).find(row => row.id === item.id),
    // Só o que muda, como o Planejador de eventos: regravar o registro inteiro levaria uma orquestração velha junto.
    command: (row, day) => ({ type: 'save', key: 'eventPlans', id: row.id, data: { eventDate: day, revision: row.revision || 0 } })
  },
  eventItems: {
    // `copies`: o post e a campanha gerados, com a data de agora, para o `afterMoveNote`.
    read: s => (s.eventPlans || []).flatMap(event => (event.plan?.items || []).filter(row => row.date).map(row => {
      const copies = copiesOf(s, event, row.id);
      return { id: event.id, subId: row.id, title: row.title, day: row.date, time: row.time || undefined, locked: movable(event, row), open: view('marketing', 'events', event.id), ...(copies.length ? { copies } : {}) };
    })),
    record: (s, item) => (s.eventPlans || []).find(row => row.id === item.id),
    // O servidor remarca junto a tarefa, o post, a campanha e o agendamento gerados (eventPlanCascade).
    // `sendNow`: a mensagem agendada cuja saída imediata a pessoa confirmou (o servidor exige, como na Linha do tempo).
    command: (row, day, { item, sendNow }) => ({ type: 'save', key: 'eventPlans', id: row.id, data: {
      plan: { ...row.plan, items: row.plan.items.map(entry => entry.id === item.subId ? { ...entry, date: day } : entry) }, revision: row.revision || 0,
      ...(sendNow ? { sendNow: item.subId } : {})
    } })
  },
  tasks: {
    read: (s, { hidden }) => (s.tasks || []).filter(row => valid(row.due) && !hidden.tasks.has(row.id)).map(row => ({
      id: row.id, title: row.title, day: row.due.slice(0, 10), locked: row.done ? 'Tarefa concluída.' : '', open: { edit: 'tasks' }
    })),
    record: (s, item) => (s.tasks || []).find(row => row.id === item.id),
    command: (row, day) => ({ type: 'save', key: 'tasks', id: row.id, data: { ...row, due: onDay(row.due, day) } })
  },
  opportunities: {
    read: s => (s.opportunities || []).filter(row => row.closeDate).map(row => ({
      id: row.id, title: row.title, day: row.closeDate.slice(0, 10), locked: ['Won', 'Lost'].includes(row.status) ? 'Oportunidade encerrada.' : '', open: { edit: 'opportunities' }
    })),
    record: (s, item) => (s.opportunities || []).find(row => row.id === item.id),
    command: (row, day) => ({ type: 'save', key: 'opportunities', id: row.id, data: { ...row, closeDate: day } })
  },
  invoices: {
    read: s => (s.invoices || []).filter(row => valid(row.due)).map(row => ({
      id: row.id, title: row.title, day: row.due.slice(0, 10), locked: ['Paid', 'Void'].includes(row.status) ? 'Fatura paga ou cancelada.' : '', open: { edit: 'invoices' }
    })),
    record: (s, item) => (s.invoices || []).find(row => row.id === item.id),
    command: (row, day) => ({ type: 'save', key: 'invoices', id: row.id, data: { ...row, due: onDay(row.due, day) } })
  },
  emailCampaigns: {
    // Rascunho não tem data; enviando ou enviada já saiu.
    read: (s, { zone, hidden }) => (s.emailCampaigns || []).filter(row => row.status === 'scheduled' && valid(row.scheduledAt) && !hidden.emailCampaigns.has(row.id)).map(row => ({
      id: row.id, title: row.name, ...local(row.scheduledAt, zone), locked: '', open: view('marketing', `email-report/${row.id}`)
    })),
    record: (s, item) => (s.emailCampaigns || []).find(row => row.id === item.id),
    command: (row, day, { zone }) => ({ type: 'email-campaign-reschedule', id: row.id, data: { at: instantOnDay(row.scheduledAt, day, zone) } })
  },
  webinars: {
    // Uma linha por sessão. Sessão que já começou não se move; com inscritos, só no editor do webinar.
    read: (s, { zone, now }) => (s.webinars || []).flatMap(webinar => (webinar.sessions || []).filter(session => valid(session.start)).map(session => {
      const end = new Date(Date.parse(session.start) + (Number(session.duration) || 60) * 60000).toISOString();
      const registered = (s.webinarRegistrations || []).some(row => row.webinarId === webinar.id && row.sessionId === session.id);
      return {
        id: webinar.id, subId: session.id, title: webinar.name, ...local(session.start, zone), endDay: lastDay(session.start, end, zone),
        locked: Date.parse(session.start) <= now ? 'Sessão já aconteceu.' : registered ? 'Tem inscritos: remarque no editor do webinar.' : '',
        open: view('sites', `webinar/${webinar.id}`)
      };
    })),
    record: (s, item) => (s.webinars || []).find(row => row.id === item.id),
    command: (row, day, { zone, item }) => ({ type: 'save', key: 'webinars', id: row.id, data: {
      ...row, sessions: row.sessions.map(session => session.id === item.subId ? { ...session, start: instantOnDay(session.start, day, zone) } : session)
    } })
  },
  communityEvents: {
    // Uma linha por ocorrência; a série recorrente se muda no editor. Abre na comunidade do evento.
    read: (s, { zone, now }) => (s.communityEvents || []).filter(row => valid(row.start) && valid(row.end)).flatMap(event => {
      const series = (event.recurrence || 'none') !== 'none';
      // Com ingresso vendido, a data muda só no editor do evento, como o webinar com inscritos.
      const sold = (s.invoices || []).some(row => row.eventTicket?.eventId === event.id && row.status !== 'Void');
      return occurrences(event).map(at => ({
        id: event.id, subId: series ? String(at.index) : undefined, title: event.title, ...local(at.start, zone), endDay: lastDay(at.start, at.end, zone),
        locked: Date.parse(at.start) <= now ? 'Evento já aconteceu.' : series ? 'Evento recorrente: mude a série no editor.' : sold ? 'Tem ingresso vendido: remarque no editor do evento.' : '',
        open: view('memberships', `community/${event.communityId}`)
      }));
    }),
    record: (s, item) => (s.communityEvents || []).find(row => row.id === item.id),
    command: (row, day, { zone }) => {
      const days = daysBetween(local(row.start, zone).day, day);
      return { type: 'save', key: 'communityEvents', id: row.id, data: { ...row, start: instantOnDay(row.start, day, zone), end: shifted(row.end, days, zone) } };
    }
  }
};

const settings = (s, { zone, now } = {}) => ({ zone: zone || s.profile?.timezone || ZONE, now: now === undefined ? Date.now() : new Date(now).getTime() });

/**
 * Tudo que tem data, um item por registro (por sessão de webinar e por ocorrência de evento da comunidade), sem
 * repetir os itens ligados: demanda com post, evento orquestrado e reunião de um agendamento aparecem uma vez.
 * `now` (ms, ISO ou Date) decide o que já passou; `zone` padrão é o fuso do workspace.
 */
export function agendaItems(s, options = {}) {
  const ctx = { ...settings(s, options), hidden: hiddenCopies(s) };
  return agendaKinds.flatMap(([kind]) => sources[kind].read(s, ctx).map(({ id, subId, endDay, time, ...rest }) => ({
    key: [kind, id, subId].filter(part => part !== undefined).join(':'), kind, id, ...(subId !== undefined ? { subId } : {}),
    ...rest, ...(endDay ? { endDay } : {}), ...(time ? { time } : {})
  }))).sort((a, b) => a.day.localeCompare(b.day) || (a.time || '').localeCompare(b.time || '') || String(a.title).localeCompare(String(b.title), 'pt-BR'));
}

/**
 * O comando que `mutate` recebe para levar o item ao dia `day`, montado do registro atual (inteiro) em `s`.
 * Lança com o motivo da trava, ou se o item não existe mais.
 */
export function moveCommand(s, item, day, options = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) throw Error('Escolha um dia válido.');
  const ctx = settings(s, options), current = sources[item?.kind] && agendaItems(s, ctx).find(row => row.key === item.key);
  if (!current) throw Error('Este item não existe mais.');
  if (current.locked) throw Error(current.locked);
  const source = sources[item.kind];
  return source.command(structuredClone(source.record(s, current)), day, { zone: ctx.zone, item: current, sendNow: Boolean(options.sendNow) });
}

/**
 * Chamado depois que a gravação de um item do roteiro de evento deu certo, com o `s` já atualizado, o item como
 * estava antes de mover (de `agendaItems`) e o dia novo. O servidor tenta levar junto o post e a campanha gerados;
 * o que não pôde ir (post publicado, campanha enviada, data recusada) fica onde estava e o evento grava assim
 * mesmo. Devolve o aviso para mostrar, ou '' quando tudo acompanhou.
 */
export function afterMoveNote(s, item, day) {
  if (item?.kind !== 'eventItems' || !day || day === item.day) return '';
  const event = (s.eventPlans || []).find(row => row.id === item.id);
  // Sem o retrato de antes, só o status diz se a cópia ficou para trás.
  const copies = item.copies || (event ? copiesOf(s, event, item.subId).map(copy => ({ ...copy, at: undefined })) : []);
  const notes = [];
  for (const copy of copies) {
    if (copy.kind === 'socialPosts') {
      const post = (s.socialPosts || []).find(row => row.id === copy.id);
      if (post?.status === 'published') notes.push(`O post “${item.title}” já saiu e não foi remarcado.`);
      else if (post && copy.at !== undefined && (post.scheduleDate || '') === copy.at) notes.push(`O post “${item.title}” não foi remarcado.`);
    } else {
      const campaign = (s.emailCampaigns || []).find(row => row.id === copy.id);
      if (['testing', 'sending', 'sent'].includes(campaign?.status)) notes.push(`A campanha “${item.title}” já saiu e não foi remarcada.`);
      else if (campaign?.status === 'scheduled' && copy.at !== undefined && (campaign.scheduledAt || '') === copy.at) notes.push(`A campanha “${item.title}” não foi remarcada.`);
    }
  }
  return notes.join(' ');
}
