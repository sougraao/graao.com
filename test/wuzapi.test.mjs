import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { createWhatsAppHandler } from '../whatsapp.mjs';
import { ADMIN_TOKEN, QR, fakeWuzapi, tokenFor, wuzMessage } from './helpers/fake-wuzapi.mjs';

async function boot(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'graao-wuzapi-'));
  const store = createSqliteStore(join(dir, 'go.sqlite'));
  const { server } = makeServer({
    store, auth: null, allowLocalAccess: true, port: 0,
    openAISecret: 'wuzapi-test-seal-secret-32-chars!!',
    socialScheduler: false,
    ...options
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  });
  async function call(path, body) {
    const init = body === undefined
      ? { method: 'GET' }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    const res = await fetch(`${base}${path}`, init);
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  return { call, store };
}

const MANAGED = { wuzapiBaseUrl: 'https://wuz.graao.test/', wuzapiAdminToken: ADMIN_TOKEN };
const PN = '5511977776666@s.whatsapp.net';

test('WuzAPI gerenciado: QR, status ao vivo, webhooks de entrada e envio pelas Conversas', async t => {
  const wuz = fakeWuzapi();
  const local = await boot(t, { whatsappRequest: wuz.request, ...MANAGED });

  const agency = await local.call('/api/whatsapp/agency/status');
  assert.equal(agency.status, 200);
  assert.equal(agency.body.provider, 'wuzapi');
  assert.equal(agency.body.managed, true);
  assert.equal(JSON.stringify(agency.body).includes(ADMIN_TOKEN), false);

  const conn = await local.call('/api/whatsapp/workspace/connect?workspace=demo', {});
  assert.equal(conn.status, 200, conn.body?.error);
  assert.equal(conn.body.provider, 'wuzapi');
  assert.equal(conn.body.status, 'connecting');
  assert.equal(conn.body.qrcode, QR);
  assert.ok(wuz.instances.has('graao_demo'), 'cria a instância graao_<subconta>');
  const create = wuz.calls.find(c => c.path === '/admin/users' && c.method === 'POST');
  assert.equal(create.headers.authorization, ADMIN_TOKEN);
  assert.equal(create.body.token, tokenFor('graao_demo'), 'token da instância derivado da chave de administrador');
  assert.match(create.body.events, /Message/);
  const connect = wuz.calls.find(c => c.path === '/session/connect');
  assert.equal(connect.headers.token, tokenFor('graao_demo'));
  assert.equal(JSON.stringify(conn.body).includes(tokenFor('graao_demo')), false);
  const raw = local.store.load('whatsapp-agency');
  assert.equal(raw.profile.name, 'WhatsApp');
  assert.equal(raw.subaccounts.demo.provider, 'wuzapi');
  assert.equal(JSON.stringify(raw).includes(tokenFor('graao_demo')), false, 'token da instância fica selado');

  // Enquanto aguarda a leitura, o status continua trazendo o QR (sem criar outra instância).
  const polling = await local.call('/api/whatsapp/workspace/status?workspace=demo');
  assert.equal(polling.body.status, 'connecting');
  assert.equal(polling.body.qrcode, QR);
  assert.equal(wuz.calls.filter(c => c.path === '/admin/users' && c.method === 'POST').length, 1);

  wuz.markOpen('graao_demo', '5531988887777');
  const live = await local.call('/api/whatsapp/workspace/status?workspace=demo');
  assert.equal(live.body.status, 'connected');
  assert.equal(live.body.phone, '5531988887777');
  const hookPath = new URL(live.body.webhookUrl).pathname;

  assert.equal((await local.call(`/api/whatsapp/webhook/agency/demo/${'0'.repeat(48)}`, wuzMessage('1@s.whatsapp.net', { conversation: 'x' }))).status, 403);

  const inbound = await local.call(hookPath, wuzMessage(PN, { conversation: 'Oi! Quero agendar.' }, { pushName: 'Carlos Mendes' }));
  assert.equal(inbound.body.stored, true);
  // Contato identificado por LID: o número real vem em SenderAlt.
  await local.call(hookPath, wuzMessage('123456789012345@lid', { extendedTextMessage: { text: 'Mensagem via LID' } }, { pushName: 'Bia', alt: '5521955554444@s.whatsapp.net' }));
  await local.call(hookPath, wuzMessage('5521955554444@s.whatsapp.net', { imageMessage: { mimetype: 'image/jpeg' } }, { pushName: 'Bia' }));
  for (const ignored of [
    wuzMessage('5511999990000@s.whatsapp.net', { conversation: 'grupo' }, { chat: '120363000000000000@g.us' }),
    wuzMessage('5511999990000@s.whatsapp.net', { conversation: 'status' }, { chat: 'status@broadcast' }),
    wuzMessage(PN, { conversation: 'eco' }, { fromMe: true }),
    { type: 'ReadReceipt', event: { MessageIDs: ['x'] } }
  ]) {
    assert.equal((await local.call(hookPath, ignored)).body.ignored, true);
  }
  // LID sem número: a mensagem entra num contato sem telefone, em vez de se perder; o número completa o contato depois.
  assert.equal((await local.call(hookPath, wuzMessage('999888777666@lid', { conversation: 'lid sem número' }, { pushName: 'Duda' }))).body.stored, true);
  let duda = (await local.call('/api/state?workspace=demo')).body.state.contacts.filter(c => c.waLid === '999888777666');
  assert.equal(duda.length, 1);
  assert.equal(duda[0].phone || '', '');
  await local.call(hookPath, wuzMessage('999888777666@lid', { conversation: 'agora com número' }, { pushName: 'Duda', alt: '5571944443333@s.whatsapp.net' }));
  duda = (await local.call('/api/state?workspace=demo')).body.state.contacts.filter(c => c.waLid === '999888777666');
  assert.equal(duda.length, 1, 'o mesmo contato');
  assert.equal(duda[0].phone, '+5571944443333');
  const state = (await local.call('/api/state?workspace=demo')).body.state;
  const carlos = state.contacts.find(c => c.name === 'Carlos Mendes');
  assert.equal(carlos.phone, '+5511977776666');
  const bia = state.contacts.filter(c => c.phone === '+5521955554444');
  assert.equal(bia.length, 1, 'LID e número real caem no mesmo contato');
  const biaMsgs = state.messages.filter(m => m.contactId === bia[0].id).map(m => m.body);
  assert.deepEqual(biaMsgs.sort(), ['Mensagem via LID', '[Imagem]'].sort());
  assert.equal(state.messages.some(m => /grupo|status|eco/.test(m.body)), false);

  const reply = await local.call('/api/action?workspace=demo', {
    type: 'message', data: { contactId: carlos.id, channel: 'WhatsApp', direction: 'Outbound', body: 'Claro, qual horário?' }
  });
  assert.equal(reply.body.delivery?.sent, true);
  const sent = wuz.calls.find(c => c.path === '/chat/send/text');
  assert.deepEqual(sent.body, { Phone: '5511977776666', Body: 'Claro, qual horário?' });
  assert.equal(sent.headers.token, tokenFor('graao_demo'));

  // Queda: LoggedOut chega pelo webhook e derruba o status salvo.
  const close = await local.call(hookPath, { type: 'LoggedOut', event: { OnConnect: false, Reason: 401 } });
  assert.equal(close.body.status, 'disconnected');
  assert.equal(local.store.load('whatsapp-agency').subaccounts.demo.status, 'disconnected');
  // O servidor se reconectou sozinho mas o webhook de "Connected" se perdeu: o envio confere ao vivo e segue.
  const again = await local.call('/api/action?workspace=demo', {
    type: 'message', data: { contactId: carlos.id, channel: 'WhatsApp', direction: 'Outbound', body: 'Voltei' }
  });
  assert.equal(again.body.delivery?.sent, true);
  assert.equal(local.store.load('whatsapp-agency').subaccounts.demo.status, 'connected');
  // Connected pelo webhook confirma a volta.
  assert.equal((await local.call(hookPath, { type: 'Connected', event: {} })).body.status, 'connected');

  const disc = await local.call('/api/whatsapp/workspace/disconnect?workspace=demo', {});
  assert.equal(disc.body.status, 'disconnected');
  assert.ok(wuz.calls.some(c => c.path === '/session/logout' && c.method === 'POST'));
});

test('WuzAPI: código de pareamento, instância apagada no servidor e servidor próprio da agência', async t => {
  const wuz = fakeWuzapi();
  const local = await boot(t, { whatsappRequest: wuz.request });

  const none = await local.call('/api/whatsapp/agency/status');
  assert.equal(none.body.configured, false);
  assert.equal(none.body.provider, 'wuzapi');

  const missingKey = await local.call('/api/whatsapp/agency/config', { baseUrl: 'https://wa.agencia.test' });
  assert.equal(missingKey.status, 400);
  assert.match(missingKey.body.error, /token de administrador/);
  const cfg = await local.call('/api/whatsapp/agency/config', { baseUrl: 'https://wa.agencia.test/', adminToken: ADMIN_TOKEN });
  assert.equal(cfg.status, 200, cfg.body?.error);
  assert.equal(cfg.body.configured, true);
  assert.equal(cfg.body.adminTokenLast4, 'cret');

  const pair = await local.call('/api/whatsapp/workspace/connect?workspace=demo', { phone: '+55 (31) 99999-1111' });
  assert.equal(pair.status, 200, pair.body?.error);
  assert.equal(pair.body.paircode, 'WZYX-1234');
  assert.deepEqual(wuz.calls.find(c => c.path === '/session/pairphone').body, { Phone: '5531999991111' });

  // Alguém apagou a instância no painel do WuzAPI: o status esquece e o próximo conectar recria.
  wuz.instances.delete('graao_demo');
  const gone = await local.call('/api/whatsapp/workspace/status?workspace=demo');
  assert.equal(gone.body.status, 'disconnected');
  assert.equal(local.store.load('whatsapp-agency').subaccounts.demo.tokenSealed, '');
  const recreated = await local.call('/api/whatsapp/workspace/connect?workspace=demo', {});
  assert.equal(recreated.status, 200, recreated.body?.error);
  assert.equal(recreated.body.qrcode, QR);
  assert.equal(wuz.calls.filter(c => c.path === '/admin/users' && c.method === 'POST').length, 2);

  // Banco do graao perdeu o vínculo mas a instância ainda existe: reaproveita em vez de criar outra.
  await local.store.change('whatsapp-agency', row => { row.subaccounts.demo.tokenSealed = ''; });
  const reused = await local.call('/api/whatsapp/workspace/connect?workspace=demo', {});
  assert.equal(reused.status, 200, reused.body?.error);
  assert.equal(reused.body.status, 'connecting');
  assert.equal(wuz.instances.size, 1);
  assert.equal(wuz.calls.filter(c => c.path === '/admin/users' && c.method === 'POST').length, 2);

  const wrongKey = await local.call('/api/whatsapp/agency/config', { baseUrl: 'https://wa.agencia.test', adminToken: 'chave-errada' });
  assert.equal(wrongKey.status, 200);
  await local.store.change('whatsapp-agency', row => { row.subaccounts.demo.tokenSealed = ''; });
  const refused = await local.call('/api/whatsapp/workspace/connect?workspace=demo', {});
  assert.equal(refused.status, 422);
  assert.match(refused.body.error, /recusou o token de administrador/);
});

test('Vínculo salvo antes do WuzAPI (Evolution): servidor, instância e status antigos são descartados', async t => {
  const wuz = fakeWuzapi();
  const local = await boot(t, { whatsappRequest: wuz.request, ...MANAGED });
  await local.store.insert('whatsapp-agency', {
    profile: { name: 'WhatsApp (Evolution API)' }, provider: 'evolution', baseUrl: 'https://servidor-antigo.test', adminTokenSealed: 'x.y.z', adminTokenLast4: 'oldk',
    subaccounts: { demo: { provider: 'evolution', instanceName: 'graao_demo', enabled: true, rebill: true, tokenSealed: 'a.b.c', tokenLast4: 'oldt', status: 'connected', phone: '5511911112222', webhookSecret: 'f'.repeat(48) } }
  });
  const view = await local.call('/api/whatsapp/agency/status');
  assert.equal(view.body.provider, 'wuzapi');
  assert.equal(view.body.managed, true, 'a URL antiga não vale mais: usa o WuzAPI da plataforma');
  assert.equal(view.body.hasCustomServer, false);
  assert.equal(view.body.baseUrl, '');
  assert.equal(view.body.subaccounts.demo.status, 'disconnected');
  assert.equal(view.body.subaccounts.demo.hasInstance, false);
  assert.equal(view.body.subaccounts.demo.rebill, true, 'o que a agência decidiu continua');

  const sent = await local.call('/api/whatsapp/workspace/test?workspace=demo', { phone: '5511977776666', text: 'oi' });
  assert.equal(sent.status, 409);

  // Um webhook atrasado da Evolution não pode marcar a subconta como conectada.
  const late = await local.call(`/api/whatsapp/webhook/agency/demo/${'f'.repeat(48)}`, { event: 'connection.update', data: { state: 'open' } });
  assert.equal(late.body.ignored, true);
  assert.equal(wuz.calls.some(c => c.path.includes('antigo')), false);

  const conn = await local.call('/api/whatsapp/workspace/connect?workspace=demo', {});
  assert.equal(conn.status, 200, conn.body?.error);
  assert.equal(conn.body.qrcode, QR);
  const saved = local.store.load('whatsapp-agency');
  assert.equal(saved.provider, 'wuzapi');
  assert.equal(saved.adminTokenSealed, '');
  assert.equal(saved.subaccounts.demo.webhookSecret, 'f'.repeat(48), 'mantém a URL do webhook');
});

test('Teste do servidor: versão e números, chave recusada, endereço errado e servidor fora do ar', async t => {
  const wuz = fakeWuzapi();
  let answer = null;
  const request = (url, init) => answer ? answer(url, init) : wuz.request(url, init);
  const local = await boot(t, { whatsappRequest: request });
  assert.deepEqual((await local.call('/api/whatsapp/agency/server')).body, { ok: false, error: 'Nenhum servidor de WhatsApp configurado.' });

  await local.call('/api/whatsapp/agency/config', { baseUrl: 'https://wa.agencia.test', adminToken: ADMIN_TOKEN });
  await local.call('/api/whatsapp/workspace/connect?workspace=demo', {});
  wuz.instances.set('graao_de_outra_agencia', { id: '99', token: 'outra', state: 'open', jid: '', webhook: null, events: [], pairing: '', groups: [] });
  let check = (await local.call('/api/whatsapp/agency/server')).body;
  assert.equal(check.ok, true);
  assert.equal(check.version, '1.1.1');
  assert.deepEqual([check.instances, check.connected], [1, 0], 'só conta as instâncias desta agência');
  wuz.markOpen('graao_demo', '5531988887777');
  check = (await local.call('/api/whatsapp/agency/server')).body;
  assert.equal(check.connected, 1);

  answer = () => new Response('<html>outro site</html>', { status: 200 });
  assert.match((await local.call('/api/whatsapp/agency/server')).body.error, /não é um servidor de WhatsApp compatível/);
  answer = () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); };
  const down = await local.call('/api/whatsapp/agency/server');
  assert.equal(down.status, 200);
  assert.equal(down.body.ok, false);
  assert.match(down.body.error, /alcançar o servidor de WhatsApp/);
  answer = null;
  await local.call('/api/whatsapp/agency/config', { baseUrl: 'https://wa.agencia.test', adminToken: 'chave-errada' });
  const refused = (await local.call('/api/whatsapp/agency/server')).body;
  assert.equal(refused.ok, false);
  assert.match(refused.error, /recusou o token de administrador/);
});

test('Excluir instância: sai do aparelho, apaga no servidor e o próximo conectar cria outra', async t => {
  const wuz = fakeWuzapi();
  const local = await boot(t, { whatsappRequest: wuz.request, ...MANAGED });
  await local.call('/api/whatsapp/workspace/connect?workspace=demo', {});
  wuz.markOpen('graao_demo', '5531988887777');
  await local.call('/api/whatsapp/workspace/status?workspace=demo');

  assert.equal((await local.call('/api/whatsapp/agency/remove-instance', { workspace: 'nao-existe' })).status, 400);
  const removed = await local.call('/api/whatsapp/agency/remove-instance', { workspace: 'demo' });
  assert.equal(removed.status, 200, removed.body?.error);
  assert.equal(removed.body.subaccounts.demo.hasInstance, false);
  assert.equal(removed.body.subaccounts.demo.status, 'disconnected');
  assert.equal(wuz.instances.size, 0);
  const order = wuz.calls.filter(c => ['/session/logout', '/admin/users/1/full'].includes(c.path)).map(c => `${c.method} ${c.path}`);
  assert.deepEqual(order, ['POST /session/logout', 'DELETE /admin/users/1/full']);

  // Já não existe no servidor: continua dando certo.
  assert.equal((await local.call('/api/whatsapp/agency/remove-instance', { workspace: 'demo' })).status, 200);
  assert.equal((await local.call('/api/whatsapp/workspace/connect?workspace=demo', {})).body.qrcode, QR);
  assert.equal(wuz.instances.size, 1);
});

test('Webhook repetido pelo WuzAPI não duplica a mensagem', async t => {
  const wuz = fakeWuzapi();
  const local = await boot(t, { whatsappRequest: wuz.request, ...MANAGED });
  const conn = await local.call('/api/whatsapp/workspace/connect?workspace=demo', {});
  const hook = new URL(conn.body.webhookUrl).pathname;
  const message = wuzMessage(PN, { conversation: 'Uma vez só' }, { id: 'REPETIDA' });
  assert.equal((await local.call(hook, message)).body.stored, true);
  const again = await local.call(hook, message);
  assert.equal(again.status, 200);
  assert.equal(again.body.reason, 'DUPLICATE');
  // Outra mensagem com o mesmo texto é outra mensagem.
  assert.equal((await local.call(hook, wuzMessage(PN, { conversation: 'Uma vez só' }, { id: 'OUTRA' }))).body.stored, true);
  const state = (await local.call('/api/state?workspace=demo')).body.state;
  assert.equal(state.messages.filter(m => m.body === 'Uma vez só').length, 2);
});

test('Ligações e mensagens especiais do WhatsMeow: visualização única, voto ilegível e ligação perdida', async t => {
  const wuz = fakeWuzapi();
  const local = await boot(t, { whatsappRequest: wuz.request, ...MANAGED });
  const conn = await local.call('/api/whatsapp/workspace/connect?workspace=demo', {});
  const hook = new URL(conn.body.webhookUrl).pathname;
  const once = await local.call(hook, wuzMessage(PN, { imageMessage: { mimetype: 'image/jpeg', URL: 'https://mmg.test/x', mediaKey: 'AQID', directPath: '/x' } }, { viewOnce: true }));
  assert.equal(once.body.stored, true);
  assert.equal((await local.call(hook, wuzMessage(PN, { pollUpdateMessage: { vote: { encPayload: 'x' } } }))).body.ignored, true, 'voto que não deu para ler não vira mensagem vazia');
  assert.equal((await local.call(hook, { type: 'CallOffer', event: { CallID: 'C1', From: PN, CallCreator: PN } })).body.stored, true);
  assert.equal((await local.call(hook, { type: 'CallTerminate', event: { CallID: 'C1', From: PN, Reason: 'timeout' } })).body.stored, true);
  const state = (await local.call('/api/state?workspace=demo')).body.state;
  assert.ok(state.messages.some(m => m.body === '[Imagem de visualização única]' && !m.media && !m.waMedia), 'visualização única não fica guardada');
  assert.ok(state.messages.some(m => m.body === 'Ligação de voz do WhatsApp · não atendida'));
});

test('WuzAPI nos fluxos: "digitando…", arquivo por https público e endereço interno bloqueado', async t => {
  const wuz = fakeWuzapi();
  const local = await boot(t, { whatsappRequest: wuz.request, ...MANAGED });
  await local.call('/api/whatsapp/workspace/connect?workspace=demo', {});
  wuz.markOpen('graao_demo', '5531988887777');
  await local.call('/api/whatsapp/workspace/status?workspace=demo');
  const saved = await local.call('/api/action?workspace=demo', { type: 'save', key: 'workflows', data: { name: 'Catálogo', active: true, triggers: [{ type: 'contact_created' }], steps: [
    { type: 'whatsapp_typing', config: { seconds: 1 } },
    { type: 'whatsapp_media', config: { mediaType: 'document', url: 'https://93.184.216.34/{{contact.first_name}}.pdf', caption: 'Olá, {{contact.first_name}}!', fileName: 'catalogo.pdf' } },
    { type: 'whatsapp_media', config: { mediaType: 'image', url: 'https://10.0.0.5/interno.png' } }
  ] } });
  assert.equal(saved.status, 200, saved.body?.error);
  await local.call('/api/action?workspace=demo', { type: 'save', key: 'contacts', data: { name: 'Carla Souza', phone: '+55 11 97777-6666', tags: [], custom: {} } });
  let run;
  for (let i = 0; i < 150 && !(run?.results || []).some(line => /arquivo não enviado/.test(line)); i++) {
    await new Promise(resolve => setTimeout(resolve, 20));
    run = (await local.call('/api/state?workspace=demo')).body.state.runs.find(row => row.name === 'Catálogo');
  }
  const presence = wuz.calls.filter(c => c.path === '/chat/presence').map(c => c.body);
  assert.deepEqual(presence, [{ Phone: '5511977776666', State: 'composing', Media: '' }, { Phone: '5511977776666', State: 'paused', Media: '' }]);
  const media = wuz.calls.filter(c => c.path.startsWith('/chat/send/') && c.path !== '/chat/send/text');
  assert.equal(media.length, 1, 'the internal address never reaches the provider');
  assert.equal(media[0].path, '/chat/send/document');
  assert.deepEqual(media[0].body, { Phone: '5511977776666', Document: 'https://93.184.216.34/Carla.pdf', Caption: 'Olá, Carla!', FileName: 'catalogo.pdf' });
  assert.ok(wuz.calls.findIndex(c => c.path === '/chat/presence') < wuz.calls.indexOf(media[0]), 'typing comes before the file');
  assert.ok(run.results.some(line => /"digitando…" por 1 s/.test(line)));
  assert.ok(run.results.some(line => /arquivo enviado/.test(line)));
  assert.ok(run.results.some(line => /arquivo não enviado: endereço de rede interna bloqueado/.test(line)));
  const state = (await local.call('/api/state?workspace=demo')).body.state;
  const blocked = state.messages.find(m => m.body.includes('interno.png'));
  assert.equal(blocked.failed, 'provider_error', 'the blocked file shows as not delivered');
  assert.ok(state.messages.some(m => m.body === '[Documento: catalogo.pdf] https://93.184.216.34/Carla.pdf\nOlá, Carla!'));
});

test('WuzAPI nos fluxos: botões, lista e enquete; anúncio de clique para o WhatsApp e respostas que voltam como texto', async t => {
  const wuz = fakeWuzapi();
  const local = await boot(t, { whatsappRequest: wuz.request, ...MANAGED });
  await local.call('/api/whatsapp/workspace/connect?workspace=demo', {});
  wuz.markOpen('graao_demo', '5531988887777');
  const live = await local.call('/api/whatsapp/workspace/status?workspace=demo');
  const hookPath = new URL(live.body.webhookUrl).pathname;
  const flow = (name, trigger, steps) => local.call('/api/action?workspace=demo', { type: 'save', key: 'workflows', data: { name, active: true, triggers: [trigger], steps } });
  assert.equal((await flow('Menu', { type: 'contact_tag', config: { change: 'added', tag: 'menu' } }, [
    { type: 'whatsapp_interactive', config: { kind: 'buttons', body: 'Oi, {{contact.first_name}}!', options: 'Agendar\nPreços', footer: 'Clínica' } },
    { type: 'whatsapp_interactive', config: { kind: 'list', body: 'Escolha um serviço', options: 'Limpeza\nClareamento', buttonText: 'Serviços' } },
    { type: 'whatsapp_interactive', config: { kind: 'poll', body: 'Melhor horário?', options: 'Manhã\nTarde' } }
  ])).status, 200);
  await flow('Anúncio', { type: 'whatsapp_ad_click', config: {} }, [{ type: 'add_tag', config: { tag: 'menu' } }]);

  // The first message of a "Click to WhatsApp" ad: contact, message, ad trigger and attribution (WhatsMeow field names).
  const ad = { externalAdReply: { sourceID: '120210', sourceURL: 'https://fb.me/anuncio', title: 'Clareamento em BH', sourceType: 'ad', ctwaClid: 'CTWA-9' } };
  await local.call(hookPath, wuzMessage(PN, { extendedTextMessage: { text: 'Olá! Quero saber mais', contextInfo: ad } }, { pushName: 'Carla Souza' }));
  let state, run;
  for (let i = 0; i < 60 && (run?.results || []).filter(line => /WhatsApp: /.test(line)).length < 3; i++) {
    await new Promise(resolve => setTimeout(resolve, 20));
    state = (await local.call('/api/state?workspace=demo')).body.state;
    run = state.runs.find(row => row.name === 'Menu');
  }
  const carla = state.contacts.find(row => row.phone === '+5511977776666');
  assert.equal(carla.attribution.last.campaign, 'Clareamento em BH');
  assert.equal(state.runs.find(row => row.name === 'Anúncio').contactId, carla.id);
  const sent = path => wuz.calls.find(c => c.path === `/chat/send/${path}`)?.body;
  assert.deepEqual(sent('buttons'), { Phone: '5511977776666', Body: 'Oi, Carla!', Footer: 'Clínica',
    Buttons: [{ type: 'reply', title: 'Agendar', id: 'opcao_1' }, { type: 'reply', title: 'Preços', id: 'opcao_2' }] });
  assert.deepEqual(sent('list'), { Phone: '5511977776666', Desc: 'Escolha um serviço', ButtonText: 'Serviços', FooterText: '',
    Sections: [{ title: 'Opções', rows: [{ title: 'Limpeza', RowId: 'opcao_1' }, { title: 'Clareamento', RowId: 'opcao_2' }] }] });
  assert.deepEqual(sent('poll'), { group: '5511977776666', header: 'Melhor horário?', options: ['Manhã', 'Tarde'], selectableCount: 1 });
  assert.equal(run.results.filter(line => line === 'WhatsApp: mensagem interativa enviada').length, 3);

  // The choices come back as messages: a button, a list row and a decrypted poll vote.
  await local.call(hookPath, wuzMessage(PN, { buttonsResponseMessage: { selectedDisplayText: 'Agendar', selectedButtonID: 'opcao_1' } }, { pushName: 'Carla Souza' }));
  await local.call(hookPath, wuzMessage(PN, { listResponseMessage: { title: 'Clareamento' } }, { pushName: 'Carla Souza' }));
  await local.call(hookPath, wuzMessage(PN, { pollUpdateMessage: { vote: { encPayload: 'x' } } }, { pushName: 'Carla Souza', pollVote: ['Tarde'] }));
  state = (await local.call('/api/state?workspace=demo')).body.state;
  const inbound = state.messages.filter(row => row.contactId === carla.id && row.direction === 'Inbound').map(row => row.body);
  assert.deepEqual(inbound, ['Olá! Quero saber mais', 'Agendar', 'Clareamento', 'Escolheu: Tarde']);
});

test('Primeira conexão: o webhook registrado no WuzAPI é o que o graao aceita', async t => {
  const wuz = fakeWuzapi();
  const local = await boot(t, { whatsappRequest: wuz.request, ...MANAGED });
  // Em produção a origem é https; só assim o webhook é registrado no servidor.
  const handler = createWhatsAppHandler({ store: local.store, secret: 'wuzapi-test-seal-secret-32-chars!!', request: wuz.request, ...MANAGED });
  const view = await handler.handleWorkspaceApi({
    req: {}, url: new URL('https://graao.test/api/whatsapp/workspace/connect'), method: 'POST', agencyId: 'agency', workspaceId: 'demo',
    payload: async () => ({}), publicOrigin: 'https://graao.test', requireActiveAccount: async () => {}, json: data => data
  });
  const registered = wuz.instances.get('graao_demo').webhook;
  assert.equal(registered, view.webhookUrl);
  const created = wuz.calls.find(c => c.path === '/admin/users' && c.method === 'POST');
  assert.equal(created.body.webhook, registered);
  const inbound = await local.call(new URL(registered).pathname, wuzMessage(PN, { conversation: 'Primeira mensagem' }));
  assert.equal(inbound.status, 200, inbound.body?.error);
  assert.equal(inbound.body.stored, true);
});
