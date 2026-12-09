// findAgency no Supabase: só as linhas de agência podem abrir o state. O Postgres testa os filtros do mais barato para o
// mais caro; com state=cs.{…} (um operador) na frente do OR do id (dois), ele lia o documento de toda linha da tabela
// (subcontas, setups, pedaços do GHL) e, com o cache frio, passava dos 3 s da chave anon: 500 em /api/ghl-import/part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseStore } from '../storage.mjs';

function capture(rows = []) {
  const seen = [];
  const store = createSupabaseStore({ projectUrl: 'https://abc.supabase.co', publishableKey: 'pk', storageKey: 'a'.repeat(64),
    request: async url => { seen.push(new URL(url).searchParams); return Response.json(rows); } });
  return { store, seen };
}

test('findAgency filtra pelo id com um operador só e testa o state por chave (dois operadores)', async () => {
  const { store, seen } = capture([{ id: 'agency-1', state: { ghlImports: [{ codeHash: 'h' }] } }]);
  const found = await store.findAgency({ ghlImports: [{ codeHash: 'h' }] });
  assert.deepEqual(found, { id: 'agency-1', state: { ghlImports: [{ codeHash: 'h' }] } });
  const [q] = seen;
  assert.equal(q.get('id'), 'like.agency*');
  assert.equal(q.get('or'), '(id.eq.agency,id.like.agency-*)');
  assert.equal(q.get('state->ghlImports'), 'cs.[{"codeHash":"h"}]');
  assert.equal(q.get('state'), null, 'sem state=cs.{…}, que custa um operador e passaria na frente do id');
  assert.equal(q.get('select'), 'id,state');
  assert.equal(q.get('order'), 'created_at.asc,id.asc');
  assert.equal(q.get('limit'), '1');
});

test('findAgency com várias chaves manda um filtro por chave', async () => {
  const { store, seen } = capture();
  assert.equal(await store.findAgency({ users: [{ email: 'a@b.co', loginEnabled: true }], company: { domain: 'x.com' } }), null);
  assert.equal(seen[0].get('state->users'), 'cs.[{"email":"a@b.co","loginEnabled":true}]');
  assert.equal(seen[0].get('state->company'), 'cs.{"domain":"x.com"}');
});

test('findAgency com valor simples no topo mantém state=cs.{…} (um array conteria o valor e mudaria a resposta)', async () => {
  const { store, seen } = capture();
  await store.findAgency({ plan: 'pro' });
  assert.equal(seen[0].get('state'), 'cs.{"plan":"pro"}');
  assert.equal(seen[0].get('state->plan'), null);
  assert.equal(seen[0].get('id'), 'like.agency*');
});
