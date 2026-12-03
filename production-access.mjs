// Quem tem a Produção numa subconta (spec 6.1, 6.3, 7.4 e 11.1). Tudo sai só do documento da agência.
// A regra do módulo fica em userAccess (agency-model.mjs) e em effectiveAccess (authorization.mjs); aqui só se junta.
import { inTrash, userAccess } from './agency-model.mjs';
import { effectiveAccess, hasModule } from './authorization.mjs';

const OWNER = 'owner';
const admins = ['Agency Owner', 'Agency Admin', 'Account Admin'];

/**
 * A pessoa de uma requisição: o id do usuário ou `owner`, o dono da agência (que não tem linha em `agency.users`).
 * Não diz se ela tem a Produção: isso é o `hasModule(who, 'production')` do `effectiveAccess` da própria requisição.
 */
export const personOf = who => who?.userId || OWNER;

/** Pode excluir qualquer demanda: só pelo papel. O dono entra como 'Agency Owner'; quem não tem papel (chave de API, sistema), não. */
export const isProductionAdmin = who => Boolean(who) && admins.includes(who.role);

/**
 * A pessoa (`owner` ou o id de um usuário) tem a Produção nesta subconta? Id desconhecido ou removido: não.
 * Serve para terceiros (a pessoa de uma etapa, quem recebe um aviso); quem faz a requisição é conferido pelo
 * `effectiveAccess` dela. Não confere se a subconta é da agência: ela já tem de ter passado por `canOpen` ou vir
 * do `listWorkspaces` da agência.
 */
export function canProduce(agency, personId, workspaceId) {
  if (!agency || typeof personId !== 'string' || !personId || typeof workspaceId !== 'string' || !workspaceId) return false;
  if (inTrash(agency, workspaceId)) return false;
  const actor = userAccess(agency, personId === OWNER ? '' : personId);
  return Boolean(actor) && hasModule(effectiveAccess(agency, actor, workspaceId), 'production');
}

/**
 * As subcontas em que `who` (quem faz a requisição) tem a Produção, dentre as ativas (spec 7.4).
 * `ids` null quer dizer todas (agência com a Produção); `open` é o conjunto para filtrar linhas do índice.
 */
export function productionWorkspaceIds(agency, who, activeWorkspaces) {
  const active = (activeWorkspaces || []).map(w => w.id);
  if (who.agency) return { ids: who.production ? null : [], open: new Set(who.production ? active : []) };
  const me = personOf(who);
  const ids = active.filter(id => (who.accounts || []).includes(id) && canProduce(agency, me, id));
  return { ids, open: new Set(ids) };
}

/** As pessoas da subconta, o dono primeiro: só quem tem a Produção ali. */
export function productionPeople(agency, workspaceId) {
  const people = canProduce(agency, OWNER, workspaceId)
    ? [{ id: OWNER, name: agency.profile?.name || 'Dono da agência', role: 'Agency Owner' }] : [];
  for (const user of agency.users || []) {
    if (user?.id && canProduce(agency, user.id, workspaceId)) {
      people.push({ id: user.id, name: `${user.first || ''} ${user.last || ''}`.trim(), role: user.role });
    }
  }
  return people;
}
