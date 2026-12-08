// Os links que a subconta manda aos clientes (assinatura, fatura, oferta, formulário, widgets, agendamento, avaliação...)
// saíam com o endereço do painel (www.graao.com), mesmo com o domínio White Label da agência no ar (7/12/2026). Agora
// eles usam o domínio da agência (Configurações › Dados da empresa); sem domínio, o endereço de sempre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { agencyForWorkspace, blankAgency } from '../agency-model.mjs';
import { documentMailer } from '../document-mail.mjs';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { clientOrigin } from '../ui/app-link.js';
import { checkoutPanel } from '../ui/course-builder-extra.js';
import { trackingScreen } from '../ui/tracking.js';

const withDomain = domain => ({ ...blankAgency(), company: { ...blankAgency().company, domain } });

test('painel: os links dos clientes usam o domínio da agência; sem ele, o endereço aberto', () => {
  assert.equal(clientOrigin({ agency: { domain: 'soci.app.br' } }, 'https://www.graao.com'), 'https://soci.app.br');
  assert.equal(clientOrigin({ agency: { domain: '' } }, 'https://www.graao.com'), 'https://www.graao.com');
  assert.equal(clientOrigin({}, 'http://localhost:4317/'), 'http://localhost:4317');
  // A subconta recebe o domínio junto com a marca da agência (/api/state).
  assert.equal(agencyForWorkspace(withDomain('soci.app.br'), 'w').domain, 'soci.app.br');
  assert.equal(agencyForWorkspace(blankAgency(), 'w').domain, '');

  const offer = { id: 'o1', title: 'Curso', type: 'paid', price: 100, active: true, courseIds: ['c1'] };
  const c = domain => ({ workspace: 'demo', agency: { domain }, s: { offers: [offer], courses: [], tracking: {}, contacts: [], forms: [], profile: { name: 'Loja' } }, m: {} });
  assert.match(checkoutPanel(c('soci.app.br'), { offerId: 'o1' }, 'c1'), /https:\/\/soci\.app\.br\/oferta\/demo\/o1/, 'a página de venda do curso');
  assert.match(trackingScreen(c('soci.app.br'), ''), /https:\/\/soci\.app\.br\/t\/demo\.js/, 'o script de rastreamento do site');

  // Sem domínio, as telas voltam ao endereço aberto (clientOrigin, acima): nada do domínio de outra agência.
  for (const html of [checkoutPanel(c(''), { offerId: 'o1' }, 'c1'), trackingScreen(c(''), '')]) {
    assert.match(html, /\/oferta\/demo\/o1|\/t\/demo\.js/);
    assert.doesNotMatch(html, /soci\.app\.br/);
  }
});

async function start(t, domain) {
  const store = createSqliteStore(':memory:'), sent = [];
  const documentMail = documentMailer({ key: 're_test', from: 'Graao <no-reply@graao.com>', publicOrigin: 'https://www.graao.example',
    request: async (url, options) => { sent.push(JSON.parse(options.body)); return Response.json({ id: `email_${sent.length}` }); } });
  process.env.PORTAL_EMAIL_FROM = 'Graao <no-reply@graao.com>';
  const { server, host, ready } = makeServer({ allowLocalAccess: true, auth: null, store, port: 0, socialScheduler: false, documentMail });
  await ready;
  if (domain) await store.change('agency', state => { state.company = { ...state.company, domain }; });
  await new Promise((resolve, reject) => { server.on('error', reject); server.listen(0, host, resolve); });
  t.after(() => { delete process.env.PORTAL_EMAIL_FROM; return new Promise(resolve => server.close(resolve)); });
  const base = `http://${host}:${server.address().port}`;
  const post = async (path, body) => (await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const action = command => post('/api/action?workspace=demo', command);
  const mails = async count => { for (let k = 0; k < 100 && sent.length < count; k++) await new Promise(resolve => setTimeout(resolve, 20)); return sent; };
  return { store, base, action, mails };
}

async function sendInvoice(action) {
  const contactId = (await action({ type: 'save', key: 'contacts', data: { name: 'Ana Souza', email: 'ana@exemplo.com.br' } })).id;
  const templateId = (await action({ type: 'save', key: 'invoiceTemplates', data: { name: 'Mensal', title: 'Gestão', dueDays: 5, items: [{ name: 'Gestão', qty: 1, price: 900 }] } })).id;
  const invoiceId = (await action({ type: 'invoice-from-template', id: templateId, data: { contactId } })).id.id;
  // O navegador não manda mais o endereço: quem decide é o servidor.
  await action({ type: 'invoice-send', id: invoiceId, data: { origin: 'https://www.graao.example' } });
}

test('servidor: a fatura, o script do site e os envios das automações saem com o domínio da agência', async t => {
  const { store, base, action, mails } = await start(t, 'soci.app.br');
  const state = await (await fetch(`${base}/api/state?workspace=demo`)).json();
  assert.equal(state.agency.domain, 'soci.app.br', 'o painel da subconta conhece o domínio');

  await sendInvoice(action);
  const [invoice] = await mails(1);
  assert.match(invoice.text, /https:\/\/soci\.app\.br\/fatura\/demo#/, 'o link da fatura por e-mail');
  assert.doesNotMatch(invoice.text, /graao\.example/);

  const script = await (await fetch(`${base}/t/demo.js`)).text();
  assert.match(script, /"endpoint":"https:\/\/soci\.app\.br\/t\/demo\/e"/, 'o script de rastreamento envia para o domínio');

  // Um pedido de avaliação feito por automação, com o endereço salvo antes do domínio existir.
  await store.change('demo', current => { current.workflowOutbox.push({ kind: 'review-email', requestId: 'r1', email: 'ana@exemplo.com.br', subject: 'Avalie',
    body: 'Conte como foi: https://www.graao.example/avaliar/demo?t=abc', path: '/avaliar/demo?t=abc', origin: 'https://www.graao.example' }); });
  await action({ type: 'save', key: 'contacts', data: { name: 'Bia', email: 'bia@exemplo.com.br' } });
  const review = (await mails(2))[1];
  assert.equal(review.text, 'Conte como foi: https://soci.app.br/avaliar/demo?t=abc');
});

test('servidor sem domínio White Label: os links continuam com o endereço de sempre', async t => {
  const { base, action, mails } = await start(t, '');
  const state = await (await fetch(`${base}/api/state?workspace=demo`)).json();
  assert.equal(state.agency.domain, '');
  await sendInvoice(action);
  const [invoice] = await mails(1);
  assert.ok(invoice.text.includes(`${base}/fatura/demo#`), invoice.text);
  const script = await (await fetch(`${base}/t/demo.js`)).text();
  assert.ok(script.includes(`"endpoint":"${base}/t/demo/e"`));
});
