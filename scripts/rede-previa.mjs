// A prévia local da rede social: pessoas fictícias, login de mentira e banco em memória. Usada por rede-social-demo.mjs.
import { fakeSupabase } from '../test/helpers/fake-supabase.mjs';
import { createTestRedeDb, founderCode } from '../test/helpers/rede-db.mjs';
import { TERMS_VERSION } from '../rede/people.mjs';
import { makeLearners } from '../sotaque/learners.mjs';
import { makeQueue } from '../sotaque/queue.mjs';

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

// Com GRAAO_SOTAQUE=1, Nina já tem o WhatsApp ligado, um nível estimado e uma conversa; Rafa ainda não ligou. Os números
// usam o DDD 00, que não existe: nenhum é de alguém.
async function sotaqueDemo(db, person) {
  const learners = makeLearners({ db }), queue = makeQueue({ db, worker: 'previa' });
  const { code } = await learners.startLink(person.id);
  await learners.claim('5500900000042', code);
  await db.sql(`update public.go_sotaque_learners set level = '{"cefr":"B1","confidence":0.7,"pillars":{"grammar":58,"vocabulary":66,"comprehension":72,"naturalness":54,"pronunciation":null}}'::jsonb,
    state = '{"placement":{"step":"done","done":true}}'::jsonb, streak = 23, last_practice_day = public.go_sotaque_today(), spoken_seconds = 50400,
    settings = settings || '{"tutor":"rupert","reminder_at":"19:30"}'::jsonb where person_id = $1`, [person.id]);
  const turns = [
    ['I goed to the market yesterday and buyed some apples.', { said: 'I goed … buyed', better: 'I went … bought', rule_pt: 'go e buy são irregulares: no passado viram went e bought.', severity: 'precisão' },
      'Nice! What else did you get at the market?'],
    ['Only apples. I want to make a pie for my mother birthday.', { said: 'my mother birthday', better: "my mother's birthday", rule_pt: "Para dizer de quem é, use 's: my mother's.", severity: 'precisão' },
      "That sounds lovely. What kind of pie is your mother's favourite?"],
  ];
  for (const [index, [transcript, correction, reply]] of turns.entries()) {
    await queue.receive(`previa.${index}`, '5500900000042', { kind: 'audio', seconds: 45 });
    const [job] = await queue.claim({ limit: 1 });
    await queue.finish(job.id, { inbound_patch: { transcript, evaluation: { correction }, audio_key: `aluno/${person.id}/previa/${index}.ogg`, audio_expires_at: '2099-01-01T00:00:00Z' },
      messages: [{ text: reply }], usage: { audios: 1, seconds: 45 } });
  }
}

export async function redePreview() {
  const r2 = memoryBucket();
  const db = await createTestRedeDb(), supabase = fakeSupabase(people);
  const join = (who, code) => db.rpc('go_rede_person_create', { p_auth: who.id, p_code: code, p_open: true,
    p: { name: who.name, handle: who.handle, birth_date: '1990-05-20', terms_version: TERMS_VERSION } });
  const codeOf = async person => (await db.rpc('go_rede_invites_of', { p_person: person.id })).find(invite => !invite.used_at).code;
  const rafa = await join(people[0], await founderCode(db));
  const nina = await join(people[1], await codeOf(rafa));
  const sotaque = process.env.GRAAO_SOTAQUE === '1';
  if (sotaque) await sotaqueDemo(db, nina);
  return {
    // O jogo roda à parte, na pasta dele: npm start em a-agencia.
    env: { ...supabase.env, GRAAO_REDE: '1', GRAAO_REDE_CONVITES: '1', GRAAO_REDE_JOGO: process.env.GRAAO_REDE_JOGO ?? 'http://localhost:4180',
      ...(sotaque && { GRAAO_SOTAQUE: '1', SOTAQUE_WHATSAPP_NUMERO: '5500900000000' }) },
    options: { redeDb: db, socialAuthRequest: supabase.request, r2, ...(sotaque && { sotaqueR2: r2 }) },
    async start(base, server) {
      r2.serveFrom(server);
      console.log(`Entrada: ${base}/rede-social`);
      console.log('Qualquer senha serve. rafa@exemplo.test e nina@exemplo.test já têm perfil; laura@exemplo.test ainda não se cadastrou.');
      console.log(`Convite de Rafa: ${base}/convite/${await codeOf(rafa)}`);
    },
  };
}
