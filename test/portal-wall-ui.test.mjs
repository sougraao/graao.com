import test from 'node:test';
import assert from 'node:assert/strict';
import { recadosLink, scrapForm, wallSections } from '../ui/portal-wall.js';

const person = (id, name) => ({ id, name, photo: '', staff: false });
const scrap = (id, author, body, extra = {}) => ({ id, author, body, created: '2026-12-09T12:00:00.000Z', held: '', canDelete: false, canReport: true, reported: false, own: false, ...extra });
// Bia looks at Ana's wall: one scrap from Caio, one of her own, an approved testimonial and seven fans (six shown).
const wall = (extra = {}) => ({
  ownerId: 'ana', mine: false, open: true, canWrite: true, fan: false,
  scraps: [scrap('s1', person('caio', 'Caio'), 'Oi, Ana!'), scrap('s2', person('bia', 'Bia'), 'Saudades', { canDelete: true, canReport: false, own: true })],
  moreScraps: true,
  testimonials: [{ id: 't1', author: person('duda', 'Duda'), body: 'Pessoa incrível', created: '2026-12-08T10:00:00.000Z', canDelete: false, canReport: true, reported: false }],
  pending: [], myTestimonial: null,
  fans: { count: 7, list: ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'].map(name => person(name.toLowerCase(), name)) },
  ...extra
});

test('Wall sections: scraps with author link, time and Responder; approved testimonials; fans count and six faces', () => {
  const html = wallSections(wall());
  assert.match(html, /<h2>Recados<\/h2>/);
  assert.match(html, /href="#perfil=caio"[^>]*>[\s\S]*?Caio/);
  assert.match(html, /<time datetime="2026-12-09T12:00:00.000Z">/);
  assert.match(html, /Oi, Ana!/);
  assert.equal((html.match(/data-wall-reply/g) || []).length, 1, 'Responder on Caio, not on her own scrap');
  assert.match(html, /<a href="#perfil=caio" class="cp-public-link" data-wall-reply>Responder<\/a>/);
  assert.match(html, /data-wall="scrap-delete" data-id="s2"/);
  assert.doesNotMatch(html, /data-wall="scrap-delete" data-id="s1"/);
  assert.match(html, /data-wall="scrap-report" data-id="s1"/);
  assert.match(html, /data-wall="more"/);
  assert.match(html, /data-wall-form="scrap"/);
  assert.match(html, /<textarea[^>]*name="body"[^>]*maxlength="1000"/);
  assert.match(html, /<h2>Depoimentos<\/h2>/);
  assert.match(html, /Pessoa incrível/);
  assert.match(html, /data-wall-form="testimonial"/);
  assert.match(html, /<h2>Fãs <span class="cp-cm-n">\(7\)<\/span><\/h2>/);
  assert.equal((html.match(/class="cp-wall-fan"/g) || []).length, 6);
  assert.match(html, /data-wall="fans-all"/);
  assert.match(html, /data-wall="fan" aria-pressed="false"/);
  assert.match(html, /Virar fã/);
  const all = wallSections(wall({ fans: { count: 2, list: [person('f1', 'F1'), person('f2', 'F2')] }, fan: true, moreScraps: false }));
  assert.doesNotMatch(all, /data-wall="fans-all"/);
  assert.doesNotMatch(all, /data-wall="more"/);
  assert.match(all, /data-wall="fan" aria-pressed="true"/);
  assert.match(all, /Deixar de ser fã/);
});

test('The owner sees pending testimonials with Aceitar and Recusar; the author sees "aguardando aprovação"; others see neither', () => {
  const pending = [{ id: 't9', author: person('bia', 'Bia'), body: 'Gente boa', created: '2026-12-09T09:00:00.000Z' }];
  const owner = wallSections(wall({ mine: true, canWrite: false, pending }));
  assert.match(owner, /Gente boa/);
  assert.match(owner, /data-wall="testimonial-accept" data-id="t9"/);
  assert.match(owner, /data-wall="testimonial-refuse" data-id="t9"/);
  assert.doesNotMatch(owner, /data-wall-form/, 'the owner writes nothing on the own wall');
  assert.doesNotMatch(owner, /data-wall="fan"/);
  const author = wallSections(wall({ myTestimonial: { id: 't9', body: 'Gente boa', status: 'pending', held: '' } }));
  assert.match(author, /aguardando aprovação/);
  assert.match(author, /<textarea[^>]*name="body"[^>]*>Gente boa<\/textarea>/);
  assert.match(author, /data-wall="testimonial-delete" data-id="t9"/);
  const other = wallSections(wall());
  assert.doesNotMatch(other, /aguardando aprovação|testimonial-accept|Gente boa/);
});

test('A held scrap shows "Em análise" to its author; a closed wall shows "Este mural não recebe recados." instead of the form', () => {
  const held = wallSections(wall({ scraps: [scrap('s3', person('bia', 'Bia'), 'um golpe', { held: 'Em análise', own: true, canDelete: true, canReport: false })] }));
  assert.match(held, /Em análise/);
  const closed = wall({ open: false });
  assert.match(scrapForm(closed), /Este mural não recebe recados\./);
  assert.doesNotMatch(scrapForm(closed), /<form/);
  assert.match(wallSections(closed), /Este mural não recebe recados\./);
  assert.doesNotMatch(wallSections(closed), /data-wall-form="scrap"/);
  assert.match(wallSections(closed), /data-wall-form="testimonial"/, 'testimonials still come');
  assert.doesNotMatch(wallSections(wall({ canWrite: false })), /data-wall-form/, 'nobody writes without a community in common');
});

test('Recados link carries the unread count, and nothing when zero', () => {
  const some = recadosLink('ana', 3);
  assert.match(some, /^<a href="#perfil=ana" class="cp-public-link" data-recados>/);
  assert.match(some, /Recados <span class="cp-count" aria-label="3 não lidos">3<\/span><\/a>$/);
  assert.doesNotMatch(recadosLink('ana', 0), /cp-count/);
  assert.match(recadosLink('ana', 0), /Recados<\/a>$/);
});

test('Every author text is escaped', () => {
  const evil = '<img src=x onerror=1>';
  const html = wallSections(wall({ scraps: [scrap('s1', person('x"y', evil), evil)], testimonials: [{ id: 't1', author: person('d', evil), body: evil, created: '', canDelete: false, canReport: false, reported: false }],
    pending: [], myTestimonial: { id: 't2', body: evil, status: 'pending', held: '' }, fans: { count: 1, list: [person('f', evil)] } }));
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=1&gt;/);
  assert.doesNotMatch(html, /#perfil=x"y/);
});

test('With a testimonial waiting, the empty list says none was accepted yet', () => {
  const pending = [{ id: 't9', author: person('bia', 'Bia'), body: 'Gente boa', created: '2026-12-09T09:00:00.000Z' }];
  assert.match(wallSections(wall({ mine: true, canWrite: false, pending, testimonials: [] })), /Nenhum depoimento aceito ainda\./);
  assert.match(wallSections(wall({ testimonials: [], myTestimonial: { id: 't9', body: 'Gente boa', status: 'pending', held: '' } })), /Nenhum depoimento aceito ainda\./);
  assert.match(wallSections(wall({ testimonials: [] })), /Nenhum depoimento ainda\./);
});
