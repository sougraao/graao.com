// O servidor inteiro com a rede social ligada: banco em memória e um login do Supabase de mentira.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { makeServer } from '../../server.mjs';
import { createSqliteStore } from '../../storage.mjs';
import { fakeSupabase } from './fake-supabase.mjs';
import { createTestRedeDb, founderCode } from './rede-db.mjs';

export const ana = { id: '5c34d555-7b3b-4d8c-8fe5-04875179bd90', email: 'ana@example.test', name: 'Ana Souza' };
export const bia = { id: '0d9d8c5e-2f0a-4a53-9f57-3f8f0f5b9a11', email: 'bia@example.test', name: 'Bia Reis' };
const registration = { name: 'Ana Souza', handle: 'ana.souza', birthDate: '1990-05-20', acceptTerms: true };

export async function redeApp(t, { rede = '1', convites = '1', people = [ana, bia], env = {}, dbFactory, ...options } = {}) {
  const db = dbFactory ? dbFactory() : await createTestRedeDb();
  const store = createSqliteStore(':memory:'), supabase = fakeSupabase([...people]), { calls } = supabase;
  const platformEnv = {
    ...supabase.env, GRAAO_REDE: rede, GRAAO_REDE_CONVITES: convites, ...env,
  };
  const { server } = makeServer({
    store, port: 0, auth: null, allowLocalAccess: true, socialScheduler: false, pushEnv: {}, platformEnv, r2: null, redeDb: db,
    socialAuthRequest: supabase.request,
    ...options,
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await db.close?.(); });
  const base = 'http://127.0.0.1:' + server.address().port;

  const get = (path, cookie = '', headers = {}) => fetch(base + path, { redirect: 'manual', headers: { ...headers, ...(cookie && { cookie }) } });
  const post = (path, body, cookie = '', headers = {}) => fetch(base + path, {
    method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', accept: 'application/json', origin: base, ...headers, ...(cookie && { cookie }) }, body: JSON.stringify(body),
  });
  const cookiesOf = response => response.headers.getSetCookie().filter(line => !line.includes('Max-Age=0')).map(line => line.split(';')[0]).join('; ');

  const group = await (await post('/api/action', { type: 'save', key: 'communities', data: { name: 'Clube', category: 'Hobbies', description: 'Um clube', visibility: 'public', memberPosts: true } })).json();
  platformEnv.GRAAO_SOCIAL_WORKSPACE = 'demo';
  platformEnv.GRAAO_SOCIAL_COMMUNITY = group.result?.id || group.id;
  const signIn = async who => {
    const response = await post('/rede-social/auth/entrar', { email: who.email, senha: 'senha-de-teste' });
    assert.equal(response.status, 200);
    return cookiesOf(response);
  };
  const code = () => founderCode(db);
  return {
    base, db, store, calls, env: platformEnv, get, post, cookiesOf, signIn, code, registration,
    members: async () => { try { return store.load('portal-demo').members; } catch { return []; } },
    /** Entra e conclui o cadastro. Devolve o cookie e a pessoa. */
    async join(who, handle, extra = {}) {
      const cookie = await signIn(who);
      const response = await post('/api/rede/cadastro', { ...registration, name: who.name, handle, invite: await code(), ...extra }, cookie);
      assert.equal(response.status, 200, await response.clone().text());
      return { cookie, person: await db.rpc('go_rede_person_by_auth', { p_auth: who.id }) };
    },
  };
}
