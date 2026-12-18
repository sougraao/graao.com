// Exclusão definitiva de uma subconta (lixeira vencida): apaga a linha dela e tudo o que fica fora dela,
// para não sobrar dado nem token de cliente no banco, no R2 ou no servidor de WhatsApp (WuzAPI).
//
// Fica de propósito: o livro de cobrança (go_billing_ledger, só aceita inserir), o histórico da agência
// (sai em 730 dias) e os arquivos media-asset-<hash>, que podem ser de outras subcontas.

// Linhas `<tipo>-<subconta>` em go_workspaces: tokens de anúncios, Google e redes sociais, domínio de e-mail,
// portal do cliente, comunidade e as conversas do Chat com IA (Pergunte à subconta).
export const SATELLITE_KINDS = ['ads', 'google', 'social', 'email', 'portal', 'community', 'ask', 'mural'];

// Quanto esperar entre tentativas quando o R2 ou o WuzAPI falham, e quando desistir deles.
export const PURGE_RETRY_MS = 60 * 60 * 1000;
export const PURGE_GIVE_UP_MS = 7 * 24 * 60 * 60 * 1000;

export function satelliteRows(id, state) {
  const sites = (state?.studioProjects || []).map(project => project?.id).filter(Boolean).map(project => `studio-${project}`);
  return [...SATELLITE_KINDS.map(kind => `${kind}-${id}`), ...sites];
}

export function createAccountPurge({ store, r2, whatsapp }) {
  const load = async id => { try { return await store.load(id); } catch (e) { if (e?.status === 404) return null; throw e; } };

  // O que está fora do graao (WuzAPI e R2), em ordem. Devolve as falhas em vez de lançar. Para na primeira falha,
  // para a subconta que espera na lixeira não perder os arquivos à toa; com `force` (desistência) tenta tudo.
  async function external(agencyId, id, { force = false } = {}) {
    const steps = [
      ['WhatsApp', () => whatsapp?.removeWorkspace?.(agencyId, id)],
      ['Arquivos (R2)', () => r2?.removePrefix(`ws/${id}/`)]
    ];
    const failures = [];
    for (const [label, run] of steps) {
      try { await run(); } catch (e) { failures.push(`${label}: ${e.message}`); if (!force) break; }
    }
    return failures;
  }

  // O que está no banco do graao, menos a linha da subconta (quem chama apaga por último, depois de conferir a agência).
  // Um site do AI Studio só sai se for mesmo desta subconta.
  async function local(id) {
    const state = await load(id);
    for (const row of satelliteRows(id, state)) {
      if (row.startsWith('studio-')) {
        const site = await load(row);
        if (site && site.workspace !== id) continue;
      }
      await store.remove(row);
    }
    await store.tracking?.removeWorkspace?.(id);
    // Sem a tabela de vetores (migração não aplicada) não há o que apagar.
    try { await store.knowledge?.removeWorkspace?.(id); }
    catch (error) { if (error?.code !== 'knowledge_unavailable') throw error; }
    // As execuções arquivadas dos workflows (go_workflow_runs). Sem a tabela, não há o que apagar.
    try { await store.runs?.removeWorkspace?.(id); }
    catch (error) { if (error?.code !== 'runs_unavailable') throw error; }
    // O índice de produção (Minhas demandas) e os eventos de produção (metas, painel). Sem as tabelas, não há o que apagar.
    try { await store.productionReplace?.(id, []); }
    catch (error) { if (error?.code !== 'production_unavailable') throw error; }
    try { await store.productionEventsRemoveWorkspace?.(id); }
    catch (error) { if (error?.code !== 'production_events_unavailable') throw error; }
    // O índice de comunidades das contas de membro (a conta fica: pode estar em outras subcontas).
    try { await store.profiles?.removeWorkspace?.(id); }
    catch (error) { if (error?.code !== 'profiles_unavailable') throw error; }
  }

  return { external, local };
}
