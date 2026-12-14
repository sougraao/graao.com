// A prévia local da rede social: pessoas fictícias, login de mentira e banco em memória. Usada por rede-social-demo.mjs.
import { fakeSupabase } from '../test/helpers/fake-supabase.mjs';
import { createTestRedeDb, founderCode } from '../test/helpers/rede-db.mjs';
import { TERMS_VERSION } from '../rede/people.mjs';

const people = [
  { id: '11111111-1111-4111-8111-111111111111', email: 'rafa@exemplo.test', name: 'Rafa Nogueira', handle: 'rafa.nogueira' },
  { id: '22222222-2222-4222-8222-222222222222', email: 'nina@exemplo.test', name: 'Nina Sampaio', handle: 'nina' },
  { id: '33333333-3333-4333-8333-333333333333', email: 'laura@exemplo.test', name: 'Laura Mendes' },
];

// As fotos da prévia ficam na memória e saem pelo mesmo endereço do site, que é o que a política de imagens aceita.
function memoryBucket() {
  const files = new Map();
  return {
    put: async (key, bytes, type) => { files.set('/previa/' + key, { bytes, type }); },
    remove: async key => { files.delete('/previa/' + key); },
    downloadUrl: key => '/previa/' + key,
    serveFrom(server) {
      const [app] = server.listeners('request');
      server.removeAllListeners('request');
      server.on('request', (req, res) => {
        const file = files.get(req.url);
        if (!file) return app(req, res);
        res.writeHead(200, { 'Content-Type': file.type });
        res.end(file.bytes);
      });
    },
  };
}

export async function redePreview() {
  const r2 = memoryBucket();
  const db = await createTestRedeDb(), supabase = fakeSupabase(people);
  const join = (who, code) => db.rpc('go_rede_person_create', { p_auth: who.id, p_code: code, p_open: true,
    p: { name: who.name, handle: who.handle, birth_date: '1990-05-20', terms_version: TERMS_VERSION } });
  const codeOf = async person => (await db.rpc('go_rede_invites_of', { p_person: person.id })).find(invite => !invite.used_at).code;
  const rafa = await join(people[0], await founderCode(db));
  await join(people[1], await codeOf(rafa));
  return {
    // O jogo roda à parte, na pasta dele: npm start em a-agencia.
    env: { ...supabase.env, GRAAO_REDE: '1', GRAAO_REDE_CONVITES: '1', GRAAO_REDE_JOGO: process.env.GRAAO_REDE_JOGO ?? 'http://localhost:4180' },
    options: { redeDb: db, socialAuthRequest: supabase.request, r2 },
    async start(base, server) {
      r2.serveFrom(server);
      console.log(`Entrada: ${base}/rede-social`);
      console.log('Qualquer senha serve. rafa@exemplo.test e nina@exemplo.test já têm perfil; laura@exemplo.test ainda não se cadastrou.');
      console.log(`Convite de Rafa: ${base}/convite/${await codeOf(rafa)}`);
    },
  };
}
