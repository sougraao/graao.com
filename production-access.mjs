// Quem tem a Produção numa subconta (spec 6.1, 6.3, 7.4 e 11.1). Tudo sai só do documento da agência.
// A regra do módulo fica em userAccess (agency-model.mjs) e em effectiveAccess (authorization.mjs); aqui só se junta.
import { inTrash, userAccess } from './agency-model.mjs';
import { effectiveAccess, hasModule } from './authorization.mjs';

const OWNER = 'owner';
const admins = ['Agency Owner', 'Agency Admin', 'Account Admin'];

/** A pessoa de uma requisição: o id do usuário ou `owner`, o dono da agência (que não tem linha em `agency.users`). */
export const personOf = who => who?.userId || OWNER;

/** Pode excluir qualquer demanda: administradores e o dono da agência. */
export const isProductionAdmin = who => Boolean(who) && (!who.userId || admins.includes(who.role));

/** A pessoa (`owner` ou o id de um usuário) tem a Produção nesta subconta? Id desconhecido ou removido: não. */
export function canProduce(agency, personId, workspaceId) {
  if (!agency || typeof personId !== 'string' || !personId || typeof workspaceId !== 'string' || !workspaceId) return false;
  if (inTrash(agency, workspaceId)) return false;
  const actor = userAccess(agency, personId === OWNER ? '' : personId);
  return Boolean(actor) && hasModule(effectiveAccess(agency, actor, workspaceId), 'production');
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
