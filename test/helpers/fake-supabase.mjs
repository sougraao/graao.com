// O login do Supabase de mentira, para os testes e para a prévia local da rede social. Aceita qualquer senha.
import { randomUUID } from 'node:crypto';

const token = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const userOf = who => ({ id: who.id, email: who.email, email_confirmed_at: '2026-12-10T15:00:00Z', user_metadata: { full_name: who.name }, aud: 'authenticated', role: 'authenticated' });
const accessOf = who => token({ alg: 'HS256', typ: 'JWT' }) + '.' + token({ sub: who.id, exp: Math.floor(Date.now() / 1000) + 3600, aud: 'authenticated' }) + '.fake';

/** @param {Array<{ id: string, email: string, name: string }>} people quem já tem conta; o cadastro acrescenta aqui */
export function fakeSupabase(people) {
  const calls = [];
  return {
    calls,
    env: { GRAAO_SOCIAL_SUPABASE_URL: 'https://socialtest.supabase.co', GRAAO_SOCIAL_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_local_fixture' },
    async request(input, init) {
      const url = new URL(input instanceof Request ? input.url : input), headers = new Headers(init?.headers);
      calls.push({ path: url.pathname, method: init?.method || 'GET' });
      if (url.pathname.endsWith('/token')) {
        const who = people.find(row => row.email === JSON.parse(init.body).email);
        if (!who) return Response.json({ error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, { status: 400 });
        return Response.json({ access_token: accessOf(who), refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user: userOf(who) });
      }
      if (url.pathname.endsWith('/user')) {
        const { sub } = JSON.parse(Buffer.from(headers.get('authorization').split('.')[1], 'base64url'));
        return Response.json(userOf(people.find(row => row.id === sub)));
      }
      if (url.pathname.endsWith('/signup')) {
        const { email, data } = JSON.parse(init.body), who = { id: randomUUID(), email, name: data?.full_name || '' };
        if (!people.some(row => row.email === email)) people.push(who);
        return Response.json({ ...userOf(who), email_confirmed_at: null, identities: [] });
      }
      if (url.pathname.endsWith('/logout')) return Response.json({});
      if (url.pathname.endsWith('/settings')) return Response.json({ external: { google: false } });
      throw new Error('Pedido inesperado ao Supabase: ' + url);
    },
  };
}
