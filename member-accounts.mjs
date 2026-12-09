// A conta do membro: uma por e-mail em toda a plataforma, ligada ao registro do portal de cada subconta em que a pessoa
// entra. O registro guarda `profileId` e uma cópia do nome e da foto da conta (`display`), que as comunidades mostram no
// lugar do nome do cadastro. Sem as tabelas (migração não aplicada), tudo segue sem conta e sem erro.
import { randomBytes } from 'node:crypto';
import { cleanProfileInput, publicProfile } from './member-profiles.mjs';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const unavailable = error => error?.code === 'profiles_unavailable';
const nameOf = member => member.name || (member.email || '').split('@')[0] || 'Membro';
const sameDisplay = (member, account) => member.display?.name === account.name && member.display?.photo === account.photo;
// A foto enviada pela pessoa: o caminho relativo (vale em qualquer domínio da agência) e a chave no R2 do app.
const photoKey = path => /^\/fotos-perfil\/([A-Za-z0-9_-]{22})\.jpg$/.exec(path || '')?.[1] || '';
export const photoObject = key => `profiles/${key}.jpg`;
const MAX_PHOTO = 300 * 1024;
// O tipo pela assinatura dos bytes, nunca pelo que o navegador declara.
const imageType = bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? 'image/jpeg'
  : bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png'
    : bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : '';

export function makeMemberAccounts({ store, clientPortal, community, r2 = null }) {
  const profiles = () => store.profiles;
  const quietly = async (work, fallback = null) => {
    try { return await work(); }
    catch (error) { if (unavailable(error)) return fallback; throw error; }
  };
  const accountOf = member => member?.profileId && profiles() ? quietly(() => profiles().byId(member.profileId)) : null;

  // Liga o membro à conta do seu e-mail (criada na primeira vez), só numa sessão que a pessoa provou pelo e-mail
  // (`verified`; o login já é). A equipe nunca ganha conta. Quem apagou o perfil só ganha conta nova no próximo login
  // (`signIn`); a cópia que ficou numa subconta sem comunidade sai na próxima visita.
  async function link(workspace, member, { staff = false, signIn = false, verified = signIn } = {}) {
    if (staff || !member?.email || !profiles()) return member;
    return quietly(async () => {
      const current = member.profileId && await profiles().byId(member.profileId);
      if (current) return sameDisplay(member, current) ? member : clientPortal.updateMember(workspace, member.id, { display: { name: current.name, photo: current.photo } });
      if (member.profileId && !signIn) return clientPortal.updateMember(workspace, member.id, { profileId: null, display: null, unlinked: true });
      if (!verified || (member.unlinkedAt && !signIn)) return member;
      const account = await profiles().byEmail(member.email)
        || await profiles().create({ email: member.email, name: nameOf(member), photo: member.photo || '' });
      const linked = await clientPortal.updateMember(workspace, member.id, { profileId: account.id, display: { name: account.name, photo: account.photo }, unlinked: false });
      await sync(workspace, member.id);
      return linked;
    }, member);
  }

  // Refaz as linhas desta subconta no índice de comunidades da conta de cada membro (um id ou vários, como na adição
  // em massa): uma leitura da subconta para todos, e só os membros com conta.
  async function sync(workspace, memberIds) {
    const ids = new Set([memberIds].flat().filter(Boolean));
    if (!profiles() || !ids.size) return;
    const linked = ((await clientPortal.directory(workspace)).members || []).filter(row => ids.has(row.id) && row.profileId);
    if (!linked.length) return;
    const index = await community.membershipIndex(workspace, await store.load(workspace), linked.map(row => row.id));
    for (const member of linked) await quietly(() => profiles().replaceMemberships(member.profileId, workspace, member.revokedAt ? [] : index.get(member.id) || []));
  }

  // Cross-sub-account powers need a session the member proved by e-mail (or a pass from one), never a copied link.
  const enabled = (member, { staff = false, verified = false } = {}) => !staff && verified && Boolean(member?.profileId);

  // O perfil dentro da subconta: o próprio, a equipe e quem tem comunidade ativa em comum aqui. Sem conta, o mínimo do
  // cadastro (nome e foto do portal).
  async function view(workspace, viewer, targetId, { staff = false } = {}) {
    const target = (await clientPortal.directory(workspace)).members?.find(row => row.id === targetId && !row.revokedAt) || fail('Perfil indisponível.', 404);
    const mine = !staff && viewer?.id === target.id;
    const { common, groups } = await community.profileGroups(workspace, await store.load(workspace), target.id, staff ? '' : viewer?.id);
    if (!mine && !staff && !common) fail('Perfil indisponível.', 404);
    const { wallOpen, ...fields } = publicProfile(await accountOf(target) || {
      name: target.display?.name || nameOf(target), photo: target.display?.photo || target.photo || '' });
    return { memberId: target.id, mine, ...fields, memberSince: target.joinedAt || '', groups };
  }

  // "Meu perfil": o perfil com o que só a própria pessoa vê.
  async function own(workspace, member) {
    const account = await accountOf(member) || fail('Seu perfil ainda não está disponível.', 409);
    return { ...await view(workspace, member, member.id), wallOpen: account.wallOpen, photoUpload: Boolean(r2) };
  }

  // O registro do portal da conta em cada subconta do índice (e na atual), para mudar a cópia ou desligar a conta.
  async function eachSeat(workspace, member, account, patch) {
    const rows = await quietly(() => profiles().memberships(account.id), []);
    const seats = new Map([[`${workspace} ${member.id}`, [workspace, member.id]], ...rows.map(row => [`${row.workspaceId} ${row.memberId}`, [row.workspaceId, row.memberId]])]);
    for (const [place, memberId] of seats.values()) {
      await clientPortal.updateMember(place, memberId, patch).catch(problem => { if (problem.status !== 404) throw problem; });
    }
  }
  const spread = (workspace, member, account) => eachSeat(workspace, member, account, { display: { name: account.name, photo: account.photo } });

  async function save(workspace, member, input) {
    const account = await accountOf(member) || fail('Seu perfil ainda não está disponível.', 409);
    const updated = await profiles().update(account.id, cleanProfileInput(input));
    await spread(workspace, member, updated);
    return own(workspace, member);
  }

  async function photo(workspace, member, input) {
    if (!r2) fail('A troca de foto não está disponível.', 409);
    const account = await accountOf(member) || fail('Seu perfil ainda não está disponível.', 409);
    const encoded = /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(input?.data || ''))?.[1];
    const bytes = encoded ? Buffer.from(encoded, 'base64') : Buffer.alloc(0);
    const type = imageType(bytes) || fail('Envie uma foto JPEG, PNG ou WebP.');
    if (bytes.length > MAX_PHOTO) fail('A foto passa de 300 KB.');
    const key = randomBytes(16).toString('base64url');
    await r2.put(photoObject(key), bytes, type);
    const updated = await profiles().update(account.id, { photo: `/fotos-perfil/${key}.jpg` });
    await removePhoto(account.photo);
    await spread(workspace, member, updated);
    return own(workspace, member);
  }

  async function removePhoto(path) {
    const key = photoKey(path);
    if (key && r2) await r2.remove(photoObject(key)).catch(problem => console.error(`Profile photo removal: ${problem.message}`));
  }

  // Apaga a conta e o índice, e limpa as cópias nas subcontas. O que a pessoa escreveu nas comunidades fica.
  async function remove(workspace, member) {
    const account = await accountOf(member) || fail('Seu perfil ainda não está disponível.', 409);
    await eachSeat(workspace, member, account, { profileId: null, display: null, unlinked: true });
    await removePhoto(account.photo);
    await profiles().remove(account.id);
    return { deleted: true };
  }

  // "Minhas comunidades": as desta subconta primeiro, depois as das outras, agrupadas por subconta.
  async function mine(workspace, member) {
    const account = await accountOf(member) || fail('Entre no portal para ver suas comunidades.', 403);
    await sync(workspace, member.id);
    const rows = await quietly(() => profiles().memberships(account.id), []);
    const others = new Map();
    for (const row of rows.filter(item => item.workspaceId !== workspace)) {
      if (!others.has(row.workspaceId)) others.set(row.workspaceId, { workspaceName: row.workspaceName, items: [] });
      others.get(row.workspaceId).items.push({ workspaceId: row.workspaceId, communityId: row.communityId, name: row.communityName, status: row.status });
    }
    return { current: rows.filter(row => row.workspaceId === workspace).map(row => ({ communityId: row.communityId, name: row.communityName, status: row.status })),
      others: [...others.values()] };
  }

  // O passe para a comunidade de outra subconta: um link de entrada de uso único lá. Destino fechado (subconta parada,
  // portal desligado, membro revogado, comunidade inativa) tira a linha do índice e responde 410.
  async function pass(workspace, member, { workspaceId, communityId }, { now = Date.now(), originFor, available = async () => {} } = {}) {
    const account = await accountOf(member) || fail('Entre no portal para ver suas comunidades.', 403);
    if (workspaceId === workspace) fail('Abra esta comunidade pelo portal atual.');
    const rows = await quietly(() => profiles().memberships(account.id), []);
    const row = rows.find(item => item.workspaceId === workspaceId && item.communityId === communityId && ['active', 'requested'].includes(item.status))
      || fail('Comunidade não encontrada.', 404);
    await clientPortal.notePass(workspace, member.id, now);
    const closed = async () => {
      await quietly(() => profiles().removeMembership(account.id, workspaceId, communityId));
      fail('Esta comunidade não está mais disponível.', 410);
    };
    try { await available(workspaceId); }
    catch (error) { if (error.publicAccount || error.status === 404) await closed(); throw error; }
    let state = null;
    try { state = await store.load(workspaceId); }
    catch (error) { if (error.status !== 404) throw error; }
    if (!state?.communities?.some(group => group.id === communityId && group.active !== false)) await closed();
    let token;
    try { token = await clientPortal.passLink(workspaceId, row.memberId, now); }
    catch (error) { if (error.status === 410) await closed(); throw error; }
    return { url: `${await originFor(workspaceId, state)}/portal/${workspaceId}#access=${token}&comunidade=${communityId}` };
  }

  // O mural recebe recados? Fechado só por quem tem conta e desmarcou "Receber recados" (sem conta, aberto).
  const wallOpen = async member => (await accountOf(member))?.wallOpen !== false;

  return { link, sync, enabled, view, own, save, photo, remove, mine, pass, wallOpen };
}
