// A conta do membro: uma por e-mail em toda a plataforma, ligada ao registro do portal de cada subconta em que a pessoa
// entra. O registro guarda `profileId` e uma cópia do nome e da foto da conta (`display`), que as comunidades mostram no
// lugar do nome do cadastro. Sem as tabelas (migração não aplicada), tudo segue sem conta e sem erro.

const unavailable = error => error?.code === 'profiles_unavailable';
const nameOf = member => member.name || (member.email || '').split('@')[0] || 'Membro';

export function makeMemberAccounts({ store, clientPortal, community }) {
  const profiles = () => store.profiles;

  // Liga o membro à conta do seu e-mail (criada na primeira vez). A equipe nunca ganha conta.
  async function link(workspace, member, { staff = false } = {}) {
    if (staff || !member?.email || !profiles()) return member;
    try {
      if (member.profileId && await profiles().byId(member.profileId)) return member;
      const account = await profiles().byEmail(member.email)
        || await profiles().create({ email: member.email, name: nameOf(member), photo: member.photo || '' });
      const linked = await clientPortal.updateMember(workspace, member.id, { profileId: account.id, display: { name: account.name, photo: account.photo } });
      await sync(workspace, member.id);
      return linked;
    } catch (error) {
      if (unavailable(error)) return member;
      throw error;
    }
  }

  // Refaz as linhas desta subconta no índice de comunidades da conta.
  async function sync(workspace, memberId) {
    if (!profiles() || !memberId) return;
    const member = (await clientPortal.directory(workspace)).members?.find(row => row.id === memberId);
    if (!member?.profileId) return;
    const rows = member.revokedAt ? [] : await community.membershipRows(workspace, await store.load(workspace), memberId);
    try { await profiles().replaceMemberships(member.profileId, workspace, rows); }
    catch (error) { if (!unavailable(error)) throw error; }
  }

  const enabled = (member, { staff = false } = {}) => !staff && Boolean(member?.profileId);

  return { link, sync, enabled };
}
