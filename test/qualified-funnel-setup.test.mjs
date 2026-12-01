// Funil de reuniões qualificadas: blocos do editor, campo de destino, lembretes da reunião e recarga de setup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, execute } from '../model.mjs';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { sanitizeHtml } from '../studio-site.mjs';
import { destinationField, readDestination } from '../ui/destination-field.js';
import { blockHtml, cleanVideo } from '../ui/studio-blocks.js';

const save = (s, key, data, id) => execute(s, { type: 'save', key, id, data });

async function start(t) {
  const { server, host } = makeServer({ store: createSqliteStore(':memory:'), auth: null, allowLocalAccess: true, port: 0, socialScheduler: false });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body) => (await fetch(base + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const post = (path, body) => fetch(base + path, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: base }, body: new URLSearchParams(body) });
  return { call, post, get: path => fetch(base + path, { redirect: 'manual' }) };
}

test('The editor offers video, form and calendar blocks, and checks the video address', () => {
  for (const [id, kind] of [['video', 'video'], ['graao-form', 'form'], ['booking', 'booking']]) {
    const html = blockHtml(id);
    assert.match(html, new RegExp(`^<div data-graao-embed="${kind}"`), id);
    assert.equal(sanitizeHtml(html).includes(html), true, `${id} survives the sanitizer`);
  }
  assert.equal(cleanVideo(' https://youtu.be/UV19exMToaY '), 'https://youtu.be/UV19exMToaY');
  for (const bad of ['', 'youtu.be/x', 'javascript:alert(1)', 'https://exemplo.com/pagina', 'https://youtube.com.evil.com/watch?v=UV19exMToaY']) assert.equal(cleanVideo(bad), '', bad);
});

test('The destination field lists pages and services and reads back what was chosen', () => {
  const s = blank();
  const service = save(s, 'services', { name: 'Reunião', duration: 60 });
  s.studioProjects.push({ id: 'p1', name: 'Funil <1>', kind: 'funnel', pages: [{ id: 'a', name: 'Início', slug: 'index' }, { id: 'b', name: 'Agenda', slug: 'agenda' }] });
  const html = destinationField({ s }, { action: 'page', siteId: 'p1', page: 'agenda' }, { attrs: key => `name="after.${key}"`, actions: ['message', 'redirect', 'page', 'booking'] });
  assert.match(html, /<option value="p1\|agenda" selected>/);
  assert.match(html, /Funil &lt;1&gt;/);
  assert.match(html, new RegExp(`<option value="${service}"`));
  const form = { 'after.action': 'page', 'after.target': 'p1|agenda', 'after.url': '', 'after.message': 'oi', 'after.serviceId': '' };
  assert.deepEqual(readDestination(key => form[`after.${key}`]), { action: 'page', message: 'oi', url: '', siteId: 'p1', page: 'agenda', serviceId: '' });
  assert.match(destinationField({ s }, { action: 'page', siteId: 'sumiu', page: 'x' }, { attrs: () => '' }), /Página excluída/);
});

test('A workflow started by a booking counts its waits from the appointment', () => {
  const s = blank();
  s.profile.timezone = 'America/Sao_Paulo';
  const service = save(s, 'services', { name: 'Reunião', duration: 60 });
  const contactId = save(s, 'contacts', { name: 'Ana', email: 'ana@exemplo.com' });
  const flow = save(s, 'workflows', { name: 'Lembrete', active: true, triggers: [{ type: 'service_booked', config: { serviceId: service } }],
    steps: [{ type: 'wait', config: { mode: 'event_date', offset: 24, offsetUnit: 'hours', direction: 'before' } }, { type: 'add_note', config: { body: '{{vars.evento_dia}} às {{vars.evento_hora}}' } }] });
  const when = '2031-05-14T17:00:00.000Z';
  save(s, 'appointments', { title: 'Reunião', contactId, start: when, end: '2031-05-14T18:00:00.000Z', serviceId: service });
  const run = s.runs.find(row => row.workflowId === flow);
  assert.equal(run.eventDate, when);
  assert.equal(run.wakeAt, '2031-05-13T17:00:00.000Z');
  assert.deepEqual([run.vars.evento_dia, run.vars.evento_hora], ['quarta-feira, 14/05', '14:00']);
});

test('Loading a setup again does not overwrite a site the account already edited', async t => {
  const { call } = await start(t);
  await call('/api/studio?workspace=demo', { mode: 'blank', kind: 'funnel', name: 'Funil' });
  const snap = (await call('/api/agency/snapshot-create', { workspace: 'demo', name: 'Base', include: ['studioProjects'] })).agency.snapshots[0];
  const account = (await call('/api/agency/accounts', { name: 'Cliente', email: 'c@exemplo.com', snapshotId: snap.id })).result;
  const copy = (await call(`/api/state?workspace=${account}`)).state.studioProjects[0].id;
  const { doc } = await call(`/api/studio/doc?workspace=${account}&id=${copy}`);
  await call(`/api/studio/save?workspace=${account}`, { id: copy, pageId: doc.pages[0].id, html: '<!doctype html><html><body><h1>Editado pelo cliente</h1></body></html>' });
  await call('/api/agency/snapshot-load', { id: snap.id, workspaces: [account], mode: 'skip' });
  assert.match((await call(`/api/studio/doc?workspace=${account}&id=${copy}`)).doc.pages[0].html, /Editado pelo cliente/);
});
