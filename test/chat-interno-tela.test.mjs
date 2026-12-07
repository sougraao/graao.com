// Tela de Conversas com o Chat interno separado (03/12): quem tem só o Chat interno abre a página direto no chat, sem
// abas nem caixas de clientes; quem tem só as conversas com clientes não vê o Chat interno. Spec:
// docs/superpowers/specs/2026-12-03-chat-interno-separado-design.md
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blank, execute } from '../model.mjs';
import { chatScope, conversationPage } from '../ui/conversations.js';
import { inboxPage } from '../ui/inbox.js';
import { barSplit, quickActions, tabsView } from '../ui/mobile-app-view.js';
import { homeData } from '../ui/mobile-home-data.js';
import es from '../ui/locales/es.js';

/** A subconta com um lead que escreveu e uma mensagem da equipe; `modules` null é acesso total. */
function cWith(modules, extra = {}) {
  const s = blank('Estúdio');
  const lead = execute(s, { type: 'save', key: 'contacts', data: { name: 'Lead Pago', phone: '+5531911112222' } });
  execute(s, { type: 'message', data: { contactId: lead, channel: 'WhatsApp', direction: 'Inbound', body: 'Quero comprar' } });
  execute(s, { type: 'team-message', actor: 'Ana', data: { body: 'Bom dia, equipe' } });
  return { s, m: {}, workspace: 'demo', thread: '', tab: '', query: '', agency: {}, features: {}, access: { name: 'Ana', modules }, ...extra };
}

test('chatScope: acesso total tem os dois; cada módulo libera a sua parte', () => {
  assert.deepEqual(chatScope(null), { clients: true, team: true });
  assert.deepEqual(chatScope(undefined), { clients: true, team: true });
  assert.deepEqual(chatScope(['team-chat']), { clients: false, team: true });
  assert.deepEqual(chatScope(['conversations']), { clients: true, team: false });
  assert.deepEqual(chatScope(['contacts']), { clients: false, team: false });
});

test('Só Chat interno: a página é o chat, sem abas, sem caixas e sem conversas', () => {
  const html = conversationPage(cWith(['team-chat']), inboxPage);
  assert.match(html, /<h1>Chat interno<\/h1>/);
  assert.match(html, /Os clientes não veem estas mensagens\./);
  assert.match(html, /data-form="team-message"/);
  assert.match(html, /Bom dia, equipe/);
  assert.match(html, /class="conversation-page"/, 'a atualização ao vivo encontra a página');
  for (const part of ['class="inbox-nav"', 'class="thread-items"', '#conversations/tickets', 'data-inbox-nav', 'Lead Pago', 'Quero comprar']) assert.ok(!html.includes(part), part);
});

test('Só Chat interno com um link antigo de aba: a página continua sendo só o chat', () => {
  const html = conversationPage(cWith(['team-chat'], { tab: 'tickets' }), inboxPage);
  assert.match(html, /<h1>Chat interno<\/h1>/);
  assert.ok(!html.includes('Tickets'), 'nenhuma aba desenhada');
});

test('Só Conversas com clientes: some a caixa Chat interno e a opção de falar com a equipe', () => {
  const c = cWith(['conversations']);
  c.inbox = { box: 'internal', nav: true, sort: 'latest', sortOpen: false, rules: [], match: 'and', picked: [], panel: 'contact' }; // caixa lembrada de antes
  const html = inboxPage(c);
  assert.ok(!html.includes('data-inbox-box="internal"'));
  assert.ok(!html.includes('data-form="team-message"'));
  assert.equal(c.inbox.box, 'team', 'cai na Caixa da equipe');
  assert.match(html, /Caixa da equipe/);
  assert.match(html, /Lead Pago/);
});

test('Com as duas, a página fica como hoje', () => {
  const html = conversationPage(cWith(null), inboxPage);
  assert.match(html, /<h1>Conversas<\/h1>/);
  assert.ok(html.includes('data-inbox-box="internal"'));
  assert.ok(html.includes('#conversations/tickets'));
  const both = conversationPage(cWith(['conversations', 'team-chat']), inboxPage);
  assert.ok(both.includes('data-inbox-box="internal"'));
});

test('No celular, "Precisa de resposta" e "Nova conversa" seguem só as conversas com clientes', () => {
  // Como o allowedView do app.js responde: a página de Conversas abre, as conversas com clientes não.
  const teamOnly = id => id === 'conversations' || id === 'team-chat';
  const { s } = cWith(['team-chat']);
  assert.ok(!quickActions(teamOnly).some(row => row.act === 'new-thread'));
  const home = homeData(s, { allowed: teamOnly });
  assert.ok(!home.blocks.includes('replies'));
  assert.deepEqual(home.replies, [], 'nem o lead que espera resposta aparece');
  const clients = id => ['conversations', 'client-chats'].includes(id);
  assert.ok(quickActions(clients).some(row => row.act === 'new-thread'));
  assert.ok(homeData(s, { allowed: clients }).blocks.includes('replies'));
});

test('No celular, a aba de Conversas de quem tem só o Chat interno se chama Chat interno', () => {
  const modules = ['conversations', 'contacts'].map(key => ({ key, route: key, label: key === 'conversations' ? 'Conversas' : 'Contatos', icon: 'chat' }));
  const teamOnly = id => id === 'conversations' || id === 'team-chat';
  const { tabs } = barSplit({ modules }, teamOnly);
  assert.deepEqual(tabs.map(tab => tab.key), ['home', 'conversations']);
  assert.match(tabsView({ name: 'App', tabs, current: 'conversations' }), /<b>Chat interno<\/b>/);
  const all = barSplit({ modules }).tabs;
  assert.match(tabsView({ name: 'App', tabs: all, current: 'conversations' }), /<b>Conversas<\/b>/);
});

test('app.js: o menu, a rota e os atalhos entendem os dois módulos', () => {
  const app = readFileSync(new URL('../ui/app.js', import.meta.url), 'utf8');
  assert.match(app, /id === 'client-chats' \? scope\.clients/, 'allowedView sabe o que é só das conversas com clientes');
  assert.match(app, /id === 'team-chat' \? scope\.team/);
  assert.match(app, /id === 'conversations' \? scope\.clients \|\| scope\.team/);
  assert.match(app, /location\.replace\('#conversations'\)/, 'link antigo de aba volta para o chat');
  assert.match(app, /key === 'link' && allowedView\('client-chats'\)/);
  assert.match(app, /id==='conversations'&&!allowedView\('client-chats'\)\?'Chat interno'/, 'o item do menu vira Chat interno');
  assert.match(app, /const navItem=n=>\(\{href:`#\$\{n\[0\]\}`,label:tr\(navLabel\(n\)\)/);
});

test('Textos novos têm tradução em espanhol', () => {
  for (const text of ['Chat interno', 'Conversas com clientes', 'Converse com a equipe desta subconta. Os clientes não veem estas mensagens.', 'Converse com um ou mais contatos.']) {
    assert.ok(Object.hasOwn(es, text), text);
  }
});
