import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeLearners } from '../sotaque/learners.mjs';
import { makeQueue } from '../sotaque/queue.mjs';
import { renderProfile } from '../rede-social/app/perfil.js';
import { appPage } from '../rede/page.mjs';
import { ana, bia, redeApp } from './helpers/rede-app.mjs';

const NUMBER = '5599900000000', phoneA = '5599900001234';
const on = { GRAAO_SOTAQUE: '1', SOTAQUE_WHATSAPP_NUMERO: NUMBER };
const bucket = () => ({ downloadUrl: (key, options) => `https://audio.example/${key}?expira=${options?.expires}` });

/** Liga o WhatsApp de quem já é membro, como o bot faria, e dá a ele um nível e uma conversa. */
async function linked(db, person, { privacy = 'network' } = {}) {
  const learners = makeLearners({ db });
  const { code } = await learners.startLink(person.id);
  const learner = await learners.claim(phoneA, code);
  await db.sql(`update public.go_sotaque_learners set level = '{"cefr":"B1","confidence":0.7,"pillars":{"grammar":60,"vocabulary":62,"comprehension":70,"naturalness":55,"pronunciation":null}}'::jsonb,
    streak = 23, last_practice_day = public.go_sotaque_today(), spoken_seconds = 50400 where id = $1`, [learner.id]);
  await db.sql(`update public.go_rede_people set privacy = privacy || jsonb_build_object('profissional', $1::text) where id = $2`, [privacy, person.id]);
  const queue = makeQueue({ db, worker: 'teste' });
  await queue.receive('wamid.1', phoneA, { kind: 'audio', seconds: 8 });
  const [job] = await queue.claim({ limit: 1 });
  await queue.finish(job.id, {
    inbound_patch: { transcript: 'I goed to the market', evaluation: { correction: { said: 'I goed', better: 'I went', rule_pt: 'go é irregular.', severity: 'precisão' } },
      audio_key: `aluno/${person.id}/2026/12/a.ogg`, audio_expires_at: '2027-03-01T00:00:00Z' },
    messages: [{ text: 'Nice! What did you buy?' }], usage: { audios: 1, seconds: 8 },
  });
  const [message] = await db.sql("select id from public.go_sotaque_messages where role = 'learner'");
  return { learner, messageId: message.id };
}

test('sotaque: página só para membro', async t => {
  const { get, join } = await redeApp(t, { env: on });
  const closed = await get('/sotaque');
  assert.deepEqual([closed.status, closed.headers.get('location')], [303, '/rede-social']);
  const { cookie } = await join(ana, 'ana.souza');
  const page = await get('/sotaque', cookie);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('x-robots-tag'), 'noindex');
  const html = await page.text();
  assert.match(html, /<h1>Sotaque<\/h1>/);
  assert.match(html, /Ligar meu WhatsApp/);
  assert.match(html, /href="\/sotaque"/, 'o destino aparece no menu');
});

test('ligar: exige consentimento e devolve o link do WhatsApp com o código', async t => {
  const logs = [];
  const original = console.log;
  console.log = (...args) => { logs.push(args.join(' ')); };
  t.after(() => { console.log = original; });
  const { db, post, join } = await redeApp(t, { env: on });
  const { cookie } = await join(ana, 'ana.souza');
  const refused = await post('/api/rede/sotaque/ligar', {}, cookie);
  assert.equal(refused.status, 400);
  assert.equal((await refused.json()).code, 'consent');
  const answer = await post('/api/rede/sotaque/ligar', { consent: true }, cookie);
  assert.equal(answer.status, 200);
  const { code, expiresAt, whatsappUrl } = await answer.json();
  assert.match(code, /^SOTAQUE-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/);
  assert.ok(Date.parse(expiresAt) > Date.now());
  assert.ok(whatsappUrl.startsWith(`https://wa.me/${NUMBER}?text=`));
  assert.ok(decodeURIComponent(whatsappUrl).includes(code));
  const dump = JSON.stringify(await db.sql('select * from public.go_sotaque_link_codes')) + JSON.stringify(await db.sql('select * from public.go_sotaque_learners'));
  assert.ok(!dump.includes(code), 'o código não fica no banco');
  assert.ok(!logs.some(line => line.includes(code)), 'o código não vai para o log');
  const bia2 = await join(bia, 'bia');
  await linked(db, bia2.person);
  const again = await post('/api/rede/sotaque/ligar', { consent: true }, bia2.cookie);
  assert.deepEqual([again.status, (await again.json()).code], [409, 'already_linked']);
});

test('página: nível estimado, radar com a pronúncia sem nota e uso de hoje', async t => {
  const { db, get, join } = await redeApp(t, { env: on });
  const { cookie, person } = await join(ana, 'ana.souza');
  await linked(db, person);
  const html = await (await get('/sotaque', cookie)).text();
  assert.match(html, /Nível B1 <span class="soft">\(estimado\)<\/span>/);
  assert.match(html, /<svg class="radar"[^>]*aria-label="Pilares: Gramática 60, Vocabulário 62, Compreensão 70, Naturalidade 55\. Pronúncia ainda sem nota\."/);
  assert.match(html, /ainda sem nota/);
  assert.match(html, /1 de 20 áudios · 0 de 10 min · 0 de 100 mensagens/);
  assert.match(html, /23 dias/);
  assert.doesNotMatch(html, /Ligar meu WhatsApp/, 'ligado: sem o formulário de ligação');
  assert.doesNotMatch(html, /certificad|percentil/i);
});

test('menu: com o jogo e o Sotaque, a barra do celular fica com 5 destinos', () => {
  const person = { name: 'Ana', handle: 'ana', photo: '' };
  const bottom = html => html.slice(html.indexOf('<nav class="bottom"'));
  const both = appPage({ title: 'x', person, current: '', main: '', game: true, sotaque: true });
  assert.match(both, /<nav class="tabs"[^]*?href="\/sotaque"[^]*?<\/nav>/);
  assert.equal((bottom(both).match(/<a /g) || []).length, 5);
  assert.doesNotMatch(bottom(both), /\/sotaque/);
  assert.match(bottom(appPage({ title: 'x', person, current: '', main: '', sotaque: true })), /href="\/sotaque"/);
  // Fora da barra, o acesso no celular fica no próprio perfil.
  const own = { mine: true, handle: 'ana', name: 'Ana', about: {} };
  assert.match(renderProfile(own, null, { sotaqueLink: true }), /<a class="button" href="\/sotaque">Sotaque<\/a>/);
  assert.doesNotMatch(renderProfile(own), /href="\/sotaque"/);
  assert.doesNotMatch(renderProfile({ ...own, mine: false }, null, { sotaqueLink: true }), /href="\/sotaque"/);
});

test('preferências: valores fora da lista são recusados', async t => {
  const { db, post, get, join } = await redeApp(t, { env: on });
  const { cookie, person } = await join(ana, 'ana.souza');
  await linked(db, person);
  for (const bad of [{ tutor: 'pessoa-famosa' }, { format: 'video' }, { reminder_at: '25:00' }, { fluency: 'sim' }, { topic: 'x'.repeat(81) }]) {
    const answer = await post('/api/rede/sotaque/preferencias', bad, cookie);
    assert.equal(answer.status, 400, JSON.stringify(bad));
  }
  const saved = await post('/api/rede/sotaque/preferencias', { format: 'text', reminder_at: '19:30', show_on_profile: false, fluency: true, tutor: '' }, cookie);
  assert.equal(saved.status, 200);
  const [{ settings }] = await db.sql('select settings from public.go_sotaque_learners where person_id = $1', [person.id]);
  assert.deepEqual([settings.format, settings.reminder_at, settings.show_on_profile, settings.fluency], ['text', '19:30', false, true]);
  const page = await (await get('/sotaque', cookie)).text();
  assert.match(page, /value="19:30"/);
});

test('perfil: linha do Sotaque aparece para os outros só com a aba profissional aberta', async t => {
  const { db, get, post, join } = await redeApp(t, { env: on });
  const mine = await join(ana, 'ana.souza'), hers = await join(bia, 'bia');
  await linked(db, mine.person);
  const line = 'Sotaque · Inglês · nível B1 (estimado) · 23 dias seguidos · 14 h de conversa';
  assert.ok((await (await get('/perfil/ana.souza', hers.cookie)).text()).includes(line));
  await db.sql(`update public.go_rede_people set privacy = privacy || '{"profissional":"me"}'::jsonb where id = $1`, [mine.person.id]);
  assert.ok(!(await (await get('/perfil/ana.souza', hers.cookie)).text()).includes('Sotaque ·'));
  assert.ok((await (await get('/perfil/ana.souza', mine.cookie)).text()).includes(line));
  await db.sql(`update public.go_rede_people set privacy = privacy || '{"profissional":"network"}'::jsonb where id = $1`, [mine.person.id]);
  assert.equal((await post('/api/rede/sotaque/preferencias', { show_on_profile: false }, mine.cookie)).status, 200);
  assert.ok(!(await (await get('/perfil/ana.souza', hers.cookie)).text()).includes('Sotaque ·'), 'o dono escondeu o resumo');
  assert.match(renderProfile({ mine: false, handle: 'a', name: 'A', about: {} }, { language: 'en', cefr: 'A2', estimated: true, streak: 1, hours: 0.4 }),
    /Sotaque · Inglês · nível A2 \(estimado\) · 1 dia seguido · menos de 1 h de conversa/);
});

test('áudio: mensagem de outra pessoa dá 404', async t => {
  const { db, get, join } = await redeApp(t, { env: on, sotaqueR2: bucket() });
  const mine = await join(ana, 'ana.souza'), hers = await join(bia, 'bia');
  const { messageId } = await linked(db, mine.person);
  const own = await get(`/api/rede/sotaque/audio/${messageId}`, mine.cookie);
  assert.equal(own.status, 302);
  assert.equal(own.headers.get('location'), `https://audio.example/aluno/${mine.person.id}/2026/12/a.ogg?expira=600`);
  assert.equal((await get(`/api/rede/sotaque/audio/${messageId}`, hers.cookie)).status, 404);
  assert.equal((await get('/api/rede/sotaque/audio/nao-e-id', mine.cookie)).status, 404);
  const page = await (await get('/sotaque', mine.cookie)).text();
  assert.ok(page.includes('I goed to the market') && page.includes('I went') && page.includes(`/api/rede/sotaque/audio/${messageId}`));
  assert.ok(page.includes('final 1234') && !page.includes(phoneA), 'só o final do número');
});

test('meus dados: inclui conversas e preferências, sem telefone inteiro nem chaves do R2', async t => {
  const { db, get, join } = await redeApp(t, { env: on });
  const { cookie, person } = await join(ana, 'ana.souza');
  await linked(db, person);
  const text = await (await get('/api/rede/meus-dados', cookie)).text();
  const data = JSON.parse(text);
  assert.equal(data.sotaque.telefoneFinal, '1234');
  assert.ok(data.sotaque.mensagens.some(message => message.transcricao === 'I goed to the market'));
  assert.equal(data.sotaque.preferencias.format, 'audio');
  assert.equal(data.sotaque.conversas.length, 1);
  assert.ok(Array.isArray(data.sotaque.avaliacoes) && Array.isArray(data.sotaque.memorias));
  assert.ok(!('state' in data.sotaque) && !('estado' in data.sotaque));
  assert.ok(!text.includes(phoneA) && !text.includes('aluno/'), 'sem telefone inteiro e sem chave do R2');
});

test('apagar conta: some o Sotaque e entra o job de arquivos', async t => {
  const { db, post, join } = await redeApp(t, { env: on });
  const { cookie, person } = await join(ana, 'ana.souza');
  await linked(db, person);
  const answer = await post('/api/rede/apagar', { handle: 'ana.souza' }, cookie);
  assert.equal(answer.status, 200);
  assert.equal((await db.sql('select 1 from public.go_sotaque_learners')).length, 0);
  assert.equal((await db.sql('select 1 from public.go_sotaque_messages')).length, 0);
  const [job] = await db.sql("select payload from public.go_sotaque_jobs where kind = 'forget_files'");
  assert.deepEqual(job.payload.prefixes, [`aluno/${person.id}/`, `tutor/${person.id}/`]);
});

test('desligar: o número e as memórias saem, e a página volta a oferecer a ligação', async t => {
  const { db, get, post, join } = await redeApp(t, { env: on });
  const { cookie, person } = await join(ana, 'ana.souza');
  const { learner } = await linked(db, person);
  await db.sql("insert into public.go_sotaque_memories (learner_id, kind, text) values ($1, 'fato', 'Trabalha com marketing')", [learner.id]);
  assert.equal((await post('/api/rede/sotaque/desligar', {}, cookie)).status, 200);
  const [row] = await db.sql('select status, phone from public.go_sotaque_learners where person_id = $1', [person.id]);
  assert.deepEqual([row.status, row.phone], ['unlinked', null]);
  assert.equal((await db.sql('select 1 from public.go_sotaque_memories')).length, 0, 'as memórias saem ao desligar');
  assert.match(await (await get('/sotaque', cookie)).text(), /Ligar meu WhatsApp/);
});

test('chave desligada: baixar e apagar a conta ainda levam o Sotaque', async t => {
  const { db, get, post, join } = await redeApp(t);
  const { cookie, person } = await join(ana, 'ana.souza');
  await linked(db, person);
  const data = JSON.parse(await (await get('/api/rede/meus-dados', cookie)).text());
  assert.equal(data.sotaque.telefoneFinal, '1234');
  assert.equal((await post('/api/rede/apagar', { handle: 'ana.souza' }, cookie)).status, 200);
  assert.equal((await db.sql('select 1 from public.go_sotaque_learners')).length, 0);
  assert.equal((await db.sql("select 1 from public.go_sotaque_jobs where kind = 'forget_files'")).length, 1);
});

test('chave desligada: /sotaque é 404 e o perfil não tem a linha', async t => {
  const { db, get, post, join } = await redeApp(t);
  const { cookie, person } = await join(ana, 'ana.souza');
  await linked(db, person);
  assert.equal((await get('/sotaque', cookie)).status, 404);
  assert.equal((await post('/api/rede/sotaque/ligar', { consent: true }, cookie)).status, 404);
  const profile = await (await get('/perfil/ana.souza', cookie)).text();
  assert.ok(!profile.includes('Sotaque'));
});
