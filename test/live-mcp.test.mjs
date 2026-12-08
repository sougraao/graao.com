// Lives no servidor MCP: ler lives e SuperChats e controlar a live pelos mesmos comandos do estúdio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { mcpTools } from '../mcp-tools.mjs';
import { apiScopes } from '../ui/agency-data.js';

async function start(t) {
  const store = createSqliteStore(':memory:');
  const { server, host, ready } = makeServer({ store, auth: null, allowLocalAccess: true, socialScheduler: false, port: 0 });
  await ready;
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const post = async (path, body) => (await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) })).json();
  const tool = async (name, args = {}) => {
    const { result, error } = await post('/api/mcp/demo', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
    assert.equal(error, undefined, JSON.stringify(error));
    const text = result.content[0].text;
    return result.isError ? { failed: text } : JSON.parse(text);
  };
  const action = body => post('/api/action?workspace=demo', body);
  const { id: liveId } = await action({ type: 'save', key: 'liveSessions', data: { title: 'Live do lançamento', youtubeUrl: 'dQw4w9WgXcQ', status: 'draft', active: true, goal: { enabled: true, target: 100 } } });
  for (const [authorName, amount, test] of [['Ana', 30, false], ['Bia', 50, false], ['Teste', 10, true]]) {
    await action({ type: 'live-superchat-create', id: liveId, data: { liveId, authorName, amount, message: `Oi de ${authorName}`, test } });
  }
  return { tool, post, liveId, state: () => store.load('demo') };
}

test('As ferramentas das lives estão no catálogo, no módulo Lives e com escopos que a integração privada oferece', () => {
  const lives = mcpTools.filter(tool => tool.module === 'lives');
  assert.deepEqual(lives.map(tool => tool.name), ['list_lives', 'get_live', 'list_live_superchats', 'set_live_status', 'show_live_alert', 'save_live_poll', 'draw_live_raffle', 'control_live_overlay']);
  const known = new Set(apiScopes.map(([key]) => key));
  for (const tool of lives) {
    assert.ok(known.has(tool.scope), tool.scope);
    if (tool.access !== 'read') assert.equal(typeof tool.describe, 'function', `${tool.name} sem frase de cartão`);
  }
  assert.equal(lives.find(tool => tool.name === 'show_live_alert').access, 'send', 'quem assiste vê o alerta');
});

test('MCP lê as lives, a arrecadação sem os testes e os SuperChats', async t => {
  const { tool, liveId } = await start(t);
  const list = await tool('list_lives');
  assert.equal(list.total, 1);
  assert.deepEqual({ superchats: list.lives[0].superchats, raised: list.lives[0].raised }, { superchats: 2, raised: 80 });
  const live = await tool('get_live', { liveId });
  assert.equal(live.goal.current, 80);
  assert.deepEqual(live.topSupporters.map(row => row.name), ['Bia', 'Ana']);
  const superchats = await tool('list_live_superchats', { liveId, limit: 2 });
  assert.equal(superchats.total, 3);
  assert.equal(superchats.nextOffset, 2);
  const all = await tool('list_live_superchats', { liveId });
  assert.equal(all.superchats.find(row => row.authorName === 'Teste').test, true);
  assert.match((await tool('get_live', { liveId: 'nao-existe' })).failed, /Live não encontrad/);
});

test('MCP controla a live pelos comandos do estúdio', async t => {
  const { tool, liveId, state } = await start(t);
  assert.equal((await tool('set_live_status', { liveId, status: 'live' })).status, 'live');
  assert.equal((await state()).liveSessions[0].status, 'live');

  const alert = await tool('show_live_alert', { liveId, message: 'Cupom LIVE10 liberado!', name: 'Oferta', pin: true });
  const row = (await state()).liveSuperchats.find(item => item.id === alert.superchatId);
  assert.equal(row.source, 'workflow');
  assert.equal(row.amount, 0);
  assert.equal((await state()).liveSessions[0].pinnedMessageId, row.id);
  assert.equal((await tool('get_live', { liveId })).raised, 80, 'o alerta não entra na arrecadação');

  await tool('save_live_poll', { liveId, question: 'Próximo tema?', options: ['Tráfego', 'Copy'], status: 'open' });
  const poll = (await tool('get_live', { liveId })).poll;
  assert.equal(poll.question, 'Próximo tema?');
  assert.deepEqual(poll.options.map(o => [o.label, o.votes]), [['Tráfego', 0], ['Copy', 0]]);
  await tool('save_live_poll', { liveId, status: 'closed' });
  assert.equal((await tool('get_live', { liveId })).poll.status, 'closed');

  const { winner } = await tool('draw_live_raffle', { liveId });
  assert.ok(['Ana', 'Bia'].includes(winner.name), 'o teste não entra no sorteio');

  await tool('control_live_overlay', { liveId, action: 'pause' });
  assert.equal((await tool('get_live', { liveId })).paused, true);

  await tool('set_live_status', { liveId, status: 'ended' });
  assert.match((await tool('show_live_alert', { liveId, message: 'Oi' })).failed, /encerrada/);
});
