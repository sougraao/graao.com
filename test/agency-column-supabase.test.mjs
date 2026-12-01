// Subcontas de uma agência no Supabase: o filtro vai na coluna gerada agency_id, que não abre o state. Com
// state->>agencyId o Postgres lia o documento de toda linha da tabela (subcontas, setup-sites-*, linhas ghl-import-*)
// e, com o cache frio, passava dos 3 s da chave anon: 500 em GET /api/agency e POST /api/agency/setup-templates.
// Enquanto a migração não está aplicada, o PostgREST responde 42703 e o filtro volta a ser o antigo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseStore } from '../storage.mjs';

/** Data API falsa: guarda os parâmetros de cada pedido; sem a coluna, um filtro em agency_id dá o erro do Postgres. */
function capture({ rows = [], column = true, missingCode = '42703' } = {}) {
  const seen = [];
  let at = 0;
  const store = createSupabaseStore({ projectUrl: 'https://abc.supabase.co', publishableKey: 'pk', storageKey: 'a'.repeat(64), clock: () => at,
    request: async url => {
      const q = new URL(url).searchParams;
      seen.push(q);
      if (!column && q.has('agency_id')) return Response.json({ code: missingCode, message: 'column go_workspaces.agency_id does not exist' }, { status: 400 });
      return Response.json(rows);
    } });
  return { store, seen, later: ms => { at += ms; }, take: () => seen.splice(0) };
}

test('list(agência) filtra pela coluna agency_id e não toca no state', async () => {
  const { store, seen } = capture({ rows: [{ id: 'loja', name: 'Loja' }] });
  assert.deepEqual(await store.list('agency-1'), [{ id: 'loja', name: 'Loja' }]);
  const [q] = seen;
  assert.equal(q.get('agency_id'), 'eq.agency-1');
  assert.equal(q.get('state->>agencyId'), null);
  assert.equal(q.get('select'), 'id,name');
  assert.equal(q.get('order'), 'created_at.asc,id.asc');
});

test('list(null), da agência raiz, pede agency_id=is.null; list() não filtra', async () => {
  const { store, take } = capture();
  await store.list(null);
  const [root] = take();
  assert.equal(root.get('agency_id'), 'is.null');
  assert.equal(root.get('state->>agencyId'), null);
  await store.list();
  const [all] = take();
  assert.equal(all.has('agency_id'), false);
  assert.equal(all.has('state->>agencyId'), false);
});

test('belongsToAgency filtra pelo id e pela coluna agency_id', async () => {
  const yes = capture({ rows: [{ id: 'loja' }] });
  assert.equal(await yes.store.belongsToAgency('loja', 'agency-1'), true);
  const [q] = yes.seen;
  assert.equal(q.get('id'), 'eq.loja');
  assert.equal(q.get('agency_id'), 'eq.agency-1');
  assert.equal(q.get('state->>agencyId'), null);
  assert.equal(q.get('select'), 'id');
  const no = capture();
  assert.equal(await no.store.belongsToAgency('loja', null), false);
  assert.equal(no.seen[0].get('agency_id'), 'is.null');
});

test('Sem a coluna (42703), list e belongsToAgency voltam ao filtro state->>agencyId', async () => {
  const { store, take } = capture({ rows: [{ id: 'loja', name: 'Loja' }], column: false });
  assert.deepEqual(await store.list('agency-1'), [{ id: 'loja', name: 'Loja' }]);
  const [tried, old] = take();
  assert.equal(tried.get('agency_id'), 'eq.agency-1');
  assert.equal(old.get('agency_id'), null);
  assert.equal(old.get('state->>agencyId'), 'eq.agency-1');
  assert.equal(old.get('select'), 'id,name');
  assert.equal(old.get('order'), 'created_at.asc,id.asc');
  assert.equal(await store.belongsToAgency('loja', null), true);
  const [only] = take();
  assert.equal(only.get('state->>agencyId'), 'is.null', 'a falta da coluna fica lembrada: um pedido só');
  assert.equal(only.get('id'), 'eq.loja');
});

test('A falta da coluna é lembrada por cinco minutos; depois a coluna é tentada de novo', async () => {
  const api = capture({ column: false });
  await api.store.list('agency-1');
  api.take();
  api.later(5 * 60_000 - 1);
  await api.store.list('agency-1');
  assert.deepEqual(api.take().map(q => q.has('agency_id')), [false]);
  api.later(1);
  await api.store.list('agency-1');
  assert.deepEqual(api.take().map(q => q.has('agency_id')), [true, false]);
});

test('PGRST204 (coluna fora do cache do PostgREST) também volta ao filtro antigo', async () => {
  const { store, take } = capture({ rows: [{ id: 'loja' }], column: false, missingCode: 'PGRST204' });
  assert.equal(await store.belongsToAgency('loja', 'agency-1'), true);
  assert.deepEqual(take().map(q => q.get('state->>agencyId')), [null, 'eq.agency-1']);
});

test('Outro erro do banco não troca de filtro: sobe como antes', async () => {
  const seen = [];
  const store = createSupabaseStore({ projectUrl: 'https://abc.supabase.co', publishableKey: 'pk', storageKey: 'a'.repeat(64),
    request: async url => { seen.push(new URL(url).searchParams); return Response.json({ code: '57014', message: 'canceling statement due to statement timeout' }, { status: 500 }); } });
  await assert.rejects(store.list('agency-1'), { message: 'Supabase Data API request failed (500).', dataApiCode: '57014' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].get('agency_id'), 'eq.agency-1');
});
