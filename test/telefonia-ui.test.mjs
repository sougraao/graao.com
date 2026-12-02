import test from 'node:test';
import assert from 'node:assert/strict';
import '../ui/screens.js';
import { crmTabs } from '../ui/crm.js';
import { conversationSections } from '../ui/conversations.js';
import { callReportView } from '../ui/call-report.js';
import { builderCanvas } from '../ui/workflow-builder.js';
import { blank } from '../model.mjs';

// A telefonia saiu do graao: as telas não mostram mais Telefonia, Discador nem o número do graao.
const shell = ({ title, desc, content }) => `<h1>${title}</h1><p>${desc}</p>${content}`;

test('Configurações não tem a aba Telefonia e o link antigo #<subconta>/settings/phone cai na aba padrão', () => {
  const keys = crmTabs.settings.map(([key]) => key);
  assert.equal(keys.includes('phone'), false);
  assert.equal(crmTabs.settings.some(([, label]) => label === 'Telefonia'), false);
});

test('Conversas não tem a aba Discador e o link antigo #<subconta>/conversations/dialer cai em Conversas', () => {
  assert.equal(conversationSections.includes('dialer'), false);
});

test('Relatórios → Ligações abre sem a coluna do número do graao, e a gravação antiga avisa que não está mais disponível', () => {
  const s = blank();
  s.contacts.push({ id: 'k1', name: 'Ana Lima', phone: '+5581999990000' });
  s.phone = { numbers: [{ id: 'n1', number: '+551140001000', name: 'Recepção' }] };
  s.calls.push({ id: 'c1', contactId: 'k1', direction: 'inbound', status: 'voicemail', duration: 30, numberId: 'n1', recordingUrl: 'https://api.twilio.com/x.mp3', created: '2026-11-01T12:00:00.000Z' },
    { id: 'c2', contactId: 'k1', direction: 'outbound', status: 'answered', duration: 120, source: 'external', created: '2026-11-02T12:00:00.000Z' });
  const html = callReportView({ s, workspace: 'demo', lang: 'pt' }, { pageShell: shell, tabs: null });
  assert.doesNotMatch(html, />Número</);
  assert.doesNotMatch(html, /Recepção|\/api\/phone\//);
  assert.match(html, /Gravação não está mais disponível/);
  assert.match(html, /Ana Lima/);
});

test('o editor mostra a etapa e o gatilho de telefonia de um fluxo antigo com o selo Removida', () => {
  const s = blank();
  const editor = { row: { name: 'antigo', triggers: [{ id: 't1', type: 'call_details', config: {} }], steps: [{ id: 's1', type: 'call', config: { numberId: 'n1' } }, { id: 's2', type: 'add_tag', config: { tag: 'x' } }] }, node: '' };
  const html = builderCanvas({ s, features: {} }, editor, '');
  assert.equal((html.match(/wfb-removed/g) || []).length, 2);
  assert.match(html, /Removida/);
  assert.match(html, /Ligar para o contato/);
  assert.match(html, /Ligação terminou/);
  const panel = builderCanvas({ s, features: {} }, { ...editor, node: 's1' }, '');
  assert.match(panel, /As ligações saíram do graao/);
  const trigger = builderCanvas({ s, features: {} }, { ...editor, node: 't:t1' }, '');
  assert.match(trigger, /As ligações saíram do graao/);
});

test('Conversas mostra a ligação antiga sem o player da gravação e sem o botão Ligar pelo número do graao', async () => {
  const { inboxPage } = await import('../ui/inbox.js');
  const s = blank();
  s.contacts.push({ id: 'k1', name: 'Ana Lima', phone: '+5581999990000', tags: [], custom: {} });
  s.phone = { numbers: [{ id: 'n1', number: '+551140001000' }] };
  s.calls.push({ id: 'c1', contactId: 'k1', direction: 'inbound', status: 'answered', duration: 60, recordingUrl: 'https://api.twilio.com/x.mp3', created: '2026-11-01T12:00:00.000Z' });
  s.messages.push({ id: 'm1', contactId: 'k1', channel: 'Call', direction: 'Inbound', body: 'Ligação recebida', callId: 'c1', recordingUrl: 'https://api.twilio.com/x.mp3', created: '2026-11-01T12:00:00.000Z' });
  const html = inboxPage({ s, thread: 'k1', tab: 'all', workspace: 'demo', access: { name: 'Ana Lima' }, features: {}, query: '' });
  assert.match(html, /Ligação recebida/);
  assert.doesNotMatch(html, /\/api\/phone\/|data-act="phone-call"/);
  assert.match(html, /Gravação não está mais disponível/);
});
