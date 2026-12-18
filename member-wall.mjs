// O mural do perfil (etapa 3): recados, depoimentos e fãs entre os membros de uma subconta. Um documento por subconta,
// `mural-<workspace>`, com as chaves pelo id do membro no portal (funciona mesmo para quem não tem a conta da etapa 2).
// Quem escreve, vira fã ou denuncia é quem tem comunidade ativa em comum com o dono do mural nesta subconta, e a equipe;
// nunca no próprio mural. O mural nunca carrega junto com a comunidade: só no perfil e na contagem de não lidos.
import { randomUUID } from 'node:crypto';
import { heldReason } from './community-config.mjs';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const str = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const MAX_TEXT = 1000, MAX_SCRAPS = 500, PAGE = 20, FACES = 6;
const blankWall = () => ({ scraps: [], testimonials: [], fans: {}, seenAt: '' });
// O que a pessoa escreve conta: recado, depoimento, fã e denúncia pedem comunidade em comum.
const WRITES = ['scrap', 'testimonial', 'fan', 'scrap-report', 'testimonial-report'];

export function makeMemberWall({ store, clientPortal, community, accounts, change }) {
  const docId = workspace => `mural-${workspace}`;
  async function load(workspace) {
    try { return await store.load(docId(workspace)); }
    catch (error) { if (error.status !== 404) throw error; return { walls: {} }; }
  }
  // Como o documento das comunidades: a primeira gravação cria o mural da subconta.
  async function write(workspace, mutate) {
    try { return await store.change(docId(workspace), mutate); }
    catch (error) {
      if (error.status !== 404 || error.message !== 'Workspace not found.') throw error;
      try { await store.insert(docId(workspace), { profile: { name: 'Mural' }, walls: {} }); }
      catch (inserted) { if (inserted.status !== 409) throw inserted; }
      return store.change(docId(workspace), mutate);
    }
  }

  // Retenção: as palavras de todas as comunidades da subconta e o anti-spam, sempre (a equipe nunca é retida).
  const holdOf = (state, text) => heldReason({ moderation: { keywords: [...new Set(state.communities.flatMap(group => group.moderation?.keywords || []))], spamPack: true } }, text);

  // Quem olha e quem é o dono: o próprio, a equipe ou quem tem comunidade ativa em comum aqui.
  async function context(workspace, viewer, ownerId, staff) {
    const [state, portal] = await Promise.all([store.load(workspace), clientPortal.directory(workspace)]);
    const members = portal.members || [];
    const owner = members.find(row => row.id === ownerId && !row.revokedAt) || fail('Perfil indisponível.', 404);
    const who = staff ? 'staff' : viewer?.id || '';
    const mine = !staff && who === owner.id;
    const common = !staff && !mine && Boolean(who) && (await community.profileGroups(workspace, state, owner.id, who)).common;
    return { workspace, state, members, owner, who, mine, staff, common, sees: staff || mine || common };
  }

  // O nome de quem escreveu: o da conta (cópia `display`), o do cadastro ou "Membro", nunca um pedaço do e-mail. A equipe
  // assina com o nome da subconta.
  function author({ state, members }, id) {
    if (id === 'staff') return { id: '', name: state.profile?.name || 'Equipe', photo: '', staff: true };
    const row = members.find(item => item.id === id);
    return { id: row && !row.revokedAt ? id : '', name: row?.display?.name || row?.name || 'Membro', photo: row?.display?.photo || row?.photo || '', staff: false };
  }

  const unreadOf = (wall, ownerId) => [...wall.scraps, ...wall.testimonials]
    .filter(row => !row.held && row.authorId !== ownerId && (!wall.seenAt || row.created > wall.seenAt)).length;

  function pageOf(ctx, wall, { offset = 0, allFans = false } = {}) {
    const { owner, who, mine, staff, common } = ctx;
    const canWrite = !mine && (staff || common);
    const held = row => !row.held ? '' : staff ? row.held : 'Em análise';
    const visible = row => !row.held || staff || row.authorId === who;
    const reported = row => (row.reports || []).some(report => report.memberId === who);
    const item = row => ({ id: row.id, author: author(ctx, row.authorId), body: row.body, created: row.created });
    const scraps = wall.scraps.filter(visible).reverse(), start = Math.max(0, Math.floor(Number(offset) || 0));
    const fans = Object.entries(wall.fans).sort((a, b) => b[1].localeCompare(a[1])).map(([id]) => id);
    const own = who ? wall.testimonials.find(row => row.authorId === who) : null;
    return {
      ownerId: owner.id, mine, open: ctx.open !== false, canWrite, fan: Boolean(who && wall.fans[who]),
      scraps: scraps.slice(start, start + PAGE).map(row => ({ ...item(row), own: Boolean(who) && row.authorId === who, held: held(row), canDelete: mine || staff || row.authorId === who,
        canReport: canWrite && !staff && row.authorId !== who && !row.held, reported: reported(row) })),
      moreScraps: start + PAGE < scraps.length,
      testimonials: wall.testimonials.filter(row => row.status === 'approved' && !row.held).map(row => ({ ...item(row), canDelete: mine || staff || row.authorId === who,
        canReport: canWrite && !staff && row.authorId !== who, reported: reported(row) })),
      pending: mine ? wall.testimonials.filter(row => row.status === 'pending' && !row.held).map(item) : [],
      myTestimonial: own ? { id: own.id, body: own.body, status: own.status, held: held(own) } : null,
      fans: { count: fans.length, list: (allFans ? fans : fans.slice(0, FACES)).map(id => author(ctx, id)) },
      ...(mine ? { unread: unreadOf(wall, owner.id) } : {})
    };
  }

  async function page(workspace, viewer, ownerId, { staff = false, offset = 0, allFans = false } = {}) {
    const ctx = await context(workspace, viewer, ownerId, staff);
    if (!ctx.sees) fail('Perfil indisponível.', 404);
    ctx.open = await accounts.wallOpen(ctx.owner);
    return pageOf(ctx, (await load(workspace)).walls?.[ownerId] || blankWall(), { offset, allFans });
  }

  async function act(workspace, viewer, ownerId, input = {}, { staff = false } = {}) {
    const ctx = await context(workspace, viewer, ownerId, staff);
    const action = String(input?.action || ''), { owner, who, mine } = ctx;
    if (WRITES.includes(action)) {
      if (mine) fail('Você não pode escrever no seu próprio perfil.', 403);
      if (!staff && !ctx.common) fail('Você precisa participar de uma comunidade com esta pessoa.', 403);
    } else if (!ctx.sees) fail('Perfil indisponível.', 404);
    ctx.open = await accounts.wallOpen(owner);
    const body = ['scrap', 'testimonial'].includes(action) ? str(input.body, MAX_TEXT) || fail(action === 'scrap' ? 'Escreva o recado.' : 'Escreva o depoimento.') : '';
    if (action === 'scrap' && !ctx.open) fail('Este mural não recebe recados.', 409);
    const hold = body && !staff ? holdOf(ctx.state, body) : '';
    let notify = null;
    const wall = await write(workspace, doc => {
      doc.walls ||= {};
      const wall = doc.walls[owner.id] ||= blankWall();
      // Sempre depois da última escrita deste mural: duas no mesmo milissegundo ainda saem do mais novo ao mais antigo.
      const last = Math.max(0, ...[...wall.scraps, ...wall.testimonials].map(row => Date.parse(row.created) || 0));
      const at = new Date(Math.max(Date.now(), last + 1)).toISOString(), id = str(input.id, 60);
      const scrap = () => wall.scraps.find(row => row.id === id) || fail('Recado não encontrado.', 404);
      const testimonial = () => wall.testimonials.find(row => row.id === id) || fail('Depoimento não encontrado.', 404);
      const report = row => { row.reports ||= []; if (!row.reports.some(item => item.memberId === who)) row.reports.push({ memberId: who, reason: str(input.reason, 200), at }); };
      notify = null;
      if (action === 'scrap') {
        wall.scraps.push({ id: randomUUID(), authorId: who, body, created: at, ...(hold ? { held: hold } : {}), reports: [] });
        if (wall.scraps.length > MAX_SCRAPS) wall.scraps.splice(0, wall.scraps.length - MAX_SCRAPS);
        if (!hold) notify = notice('scrap', { body });
      } else if (action === 'scrap-delete') {
        const row = scrap();
        if (!mine && !staff && row.authorId !== who) fail('Você não pode apagar este recado.', 403);
        wall.scraps = wall.scraps.filter(item => item !== row);
      } else if (action === 'scrap-report') {
        report(scrap());
      } else if (action === 'testimonial') {
        // Um por autor: escrever de novo troca o texto e volta a esperar o dono.
        const row = wall.testimonials.find(item => item.authorId === who);
        const next = { id: row?.id || randomUUID(), authorId: who, body, created: at, status: 'pending', ...(hold ? { held: hold } : {}) };
        wall.testimonials = [...wall.testimonials.filter(item => item !== row), next];
        if (!hold) notify = notice('testimonial', next);
      } else if (action === 'testimonial-delete') {
        const row = testimonial();
        if (!mine && !staff && row.authorId !== who) fail('Você não pode apagar este depoimento.', 403);
        wall.testimonials = wall.testimonials.filter(item => item !== row);
      } else if (action === 'testimonial-report') {
        report(testimonial());
      } else if (['testimonial-accept', 'testimonial-refuse'].includes(action)) {
        if (!mine) fail('Só a pessoa do perfil aceita ou recusa depoimentos.', 403);
        const row = testimonial();
        if (action === 'testimonial-accept') row.status = 'approved';
        else wall.testimonials = wall.testimonials.filter(item => item !== row);
      } else if (action === 'fan') {
        if (wall.fans[who]) delete wall.fans[who];
        else wall.fans[who] = at;
      } else if (action === 'seen') {
        if (!mine) fail('Só a pessoa do perfil marca o mural como visto.', 403);
        wall.seenAt = at;
      } else fail('Ação do mural não encontrada.', 404);
      return wall;
    });
    await push(ctx, notify, who);
    return pageOf(ctx, wall);
  }

  // O aviso no celular do dono (quando ele ativou as notificações do portal). Uma falha aqui nunca desfaz o recado.
  async function push(ctx, notify, authorId) {
    const { workspace, owner } = ctx;
    if (!notify || !owner.contactId) return;
    await change(workspace, { type: 'push-contact', data: { contactId: owner.contactId, title: `${notify.title} ${author(ctx, authorId).name}`, body: notify.body,
      url: `/portal/${workspace}#perfil=${owner.id}`, tag: `mural-${owner.id}` } }).catch(problem => console.error(`Wall push (${workspace}): ${problem.message}`));
  }
  const notice = (kind, row) => kind === 'scrap' ? { title: 'Novo recado de', body: row.body.slice(0, 120) } : { title: 'Novo depoimento de', body: 'Aceite ou recuse no seu perfil.' };

  // Painel Perfis (equipe): o que foi retido ou denunciado em qualquer mural da subconta, do mais novo ao mais antigo.
  async function queue(workspace) {
    const [state, portal, doc] = await Promise.all([store.load(workspace), clientPortal.directory(workspace), load(workspace)]);
    const ctx = { state, members: portal.members || [] };
    const items = [];
    for (const [ownerId, wall] of Object.entries(doc.walls || {})) {
      for (const [kind, rows] of [['scrap', wall.scraps], ['testimonial', wall.testimonials]]) {
        for (const row of rows) {
          if (!row.held && !row.reports?.length) continue;
          items.push({ ownerId, owner: author(ctx, ownerId).name, kind, id: row.id, author: author(ctx, row.authorId).name, body: row.body, created: row.created,
            held: row.held || '', reports: (row.reports || []).map(report => ({ name: author(ctx, report.memberId).name, reason: report.reason || '' })) });
        }
      }
    }
    return { items: items.sort((a, b) => b.created.localeCompare(a.created)) };
  }

  // Liberar: some o "retido" e as denúncias (um retido liberado manda o aviso que não saiu). Apagar: sai do mural.
  async function moderate(workspace, input = {}) {
    const kind = input?.kind === 'testimonial' ? 'testimonial' : 'scrap', action = String(input?.action || ''), id = str(input?.id, 60), ownerId = str(input?.ownerId, 60);
    if (!['release', 'delete'].includes(action)) fail('Ação de moderação não encontrada.');
    let released = null;
    await write(workspace, doc => {
      const wall = doc.walls?.[ownerId];
      const list = kind === 'scrap' ? wall?.scraps : wall?.testimonials;
      const row = list?.find(item => item.id === id) || fail(kind === 'scrap' ? 'Recado não encontrado.' : 'Depoimento não encontrado.', 404);
      released = null;
      if (action === 'delete') list.splice(list.indexOf(row), 1);
      else {
        if (row.held) released = { ...row };
        delete row.held;
        row.reports = [];
      }
    });
    if (released) {
      const [state, portal] = await Promise.all([store.load(workspace), clientPortal.directory(workspace)]);
      const members = portal.members || [], owner = members.find(row => row.id === ownerId && !row.revokedAt);
      if (owner) await push({ workspace, state, members, owner }, notice(kind, released), released.authorId);
    }
    return queue(workspace);
  }

  // "Recados" no portal: quantos recados e depoimentos chegaram desde a última visita ao próprio mural.
  async function unread(workspace, member) {
    const wall = (await load(workspace)).walls?.[member.id];
    return { memberId: member.id, unread: wall ? unreadOf(wall, member.id) : 0 };
  }

  return { page, act, unread, queue, moderate };
}
