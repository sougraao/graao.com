import test from 'node:test';
import assert from 'node:assert/strict';
import { PROPOSAL_TEXTS, proposalCardHtml, proposalHref, proposalShown } from '../ui/proposal-card.js';

// O cartão "Confirmar ações" do chat da subconta: as linhas vêm do servidor, os botões só enquanto espera a pessoa.
const NOW = Date.parse('2026-12-03T15:00:00.000Z');
const proposal = (extra = {}) => ({
  id: 'p-1', status: 'pending', createdAt: '2026-12-03T14:00:00.000Z', decidedAt: '', results: [],
  items: [
    { tool: 'criar_demanda', args: {}, line: 'Criar demanda "Banner <b>" no fluxo Demanda avulsa', creates: 'demand' },
    { tool: 'send_social_message', args: {}, line: 'Enviar WhatsApp para Ana Souza: "Oi"', send: true },
    { tool: 'create_contact', args: {}, line: 'Criar contato Maria Lima', creates: 'contact' }
  ],
  ...extra
});
const count = (html, needle) => html.split(needle).length - 1;

test('pendente: uma linha por item, a marca de envio e os dois botões', () => {
  const html = proposalCardHtml(proposal(), { now: NOW });
  assert.match(html, /class="sc-proposal is-pending"/);
  assert.match(html, /data-proposal="p-1"/);
  assert.match(html, />Confirmar ações</);
  assert.equal(count(html, 'class="sc-proposal-item'), 3);
  assert.match(html, /Criar demanda &quot;Banner &lt;b&gt;&quot; no fluxo Demanda avulsa/, 'a linha é escapada');
  assert.equal(count(html, PROPOSAL_TEXTS.send), 1, 'só o item que envia leva a marca');
  assert.match(html, /data-sc-action="proposal-cancel"[^>]*>Cancelar</);
  assert.match(html, /data-sc-action="proposal-confirm"[^>]*>Confirmar</);
});

test('em execução os botões somem e aparece "Executando…"', () => {
  const html = proposalCardHtml(proposal({ status: 'running' }), { now: NOW });
  assert.doesNotMatch(html, /proposal-confirm|proposal-cancel/);
  assert.match(html, /Executando…/);
});

test('depois de confirmar: ✓ e cartão da demanda, ✗ com o motivo, pulado e o link Abrir', () => {
  const action = { type: 'demand', code: 'D-0007', title: 'Banner', url: '/app?workspace=w1#production/d7', facts: [] };
  const html = proposalCardHtml(proposal({
    status: 'partial',
    results: [{ ok: true, id: 'd7', kind: 'demand', action }, { ok: false, error: 'O contato pediu para não receber mensagens.' }, { ok: false, skipped: true }]
  }), { now: NOW });
  assert.doesNotMatch(html, /proposal-confirm|proposal-cancel/);
  assert.match(html, />Parte deu certo</);
  assert.match(html, /sc-proposal-item is-ok/);
  assert.match(html, /D-0007/);
  assert.match(html, /#production\/d7/);
  assert.match(html, /sc-proposal-item is-failed[\s\S]*O contato pediu para não receber mensagens\./);
  assert.match(html, /sc-proposal-item is-skipped[\s\S]*Pulado: depende de um item que falhou/);
  const done = proposalCardHtml(proposal({ status: 'done', results: [{ ok: true, id: 'd8', kind: 'demand' }, { ok: true, id: '', kind: '' }, { ok: true, id: 'c1', kind: 'contact' }] }), { now: NOW });
  assert.match(done, />Feito</);
  assert.match(done, /href="#production\/d8"[^>]*>Abrir</, 'demanda sem cartão abre o painel dela');
  assert.match(done, /href="#contacts"[^>]*>Abrir</);
  assert.equal(count(done, '>Abrir<'), 2, 'sem tipo, sem link');
  assert.match(proposalCardHtml(proposal({ status: 'failed', results: [{ ok: false, error: 'x' }, { ok: false, skipped: true }, { ok: false, error: 'y' }] }), { now: NOW }), />Nada deu certo</);
});

test('cancelada e expirada ficam esmaecidas, sem botões', () => {
  const canceled = proposalCardHtml(proposal({ status: 'canceled' }), { now: NOW });
  assert.match(canceled, /class="sc-proposal is-canceled is-faded"/);
  assert.match(canceled, />Cancelado</);
  assert.doesNotMatch(canceled, /proposal-confirm/);
  const expired = proposalCardHtml(proposal({ status: 'expired' }), { now: NOW });
  assert.match(expired, /is-expired is-faded/);
  assert.match(expired, />Expirou</);
});

test('pendente há mais de 24 horas aparece como expirada', () => {
  const old = proposal({ createdAt: '2026-12-02T14:59:00.000Z' });
  assert.equal(proposalShown(old, NOW).status, 'expired');
  assert.match(proposalCardHtml(old, { now: NOW }), />Expirou</);
  assert.equal(proposalShown(proposal(), NOW).status, 'pending');
});

test('o link Abrir leva à tela de cada tipo de registro', () => {
  assert.equal(proposalHref('contact', 'c1'), '#contacts');
  assert.equal(proposalHref('task', 't1'), '#contacts/tasks');
  assert.equal(proposalHref('opportunity', 'o1'), '#opportunities');
  assert.equal(proposalHref('appointment', 'a1'), '#calendars/appointments');
  assert.equal(proposalHref('post', 'p1'), '#marketing/social');
  assert.equal(proposalHref('workflow', 'w 1'), '#automation/builder/w%201');
  assert.equal(proposalHref('demand', 'd1'), '#production/d1');
  assert.equal(proposalHref('', 'x'), '');
  assert.equal(proposalHref('unknown', 'x'), '');
});

test('proposta sem itens não vira cartão', () => {
  assert.equal(proposalCardHtml({ id: 'p', status: 'pending', items: [] }), '');
  assert.equal(proposalCardHtml(null), '');
});
