// Cada ação devolvia a subconta inteira, com o conteúdo dos arquivos que não estão no R2 (8/12/2026). Com as impressões
// do que a tela tem, a resposta leva só as partes que mudaram, e o estado juntado é o mesmo de uma leitura nova.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hashText, markOf, mergeState, readMarks, stateChanges, stateMarks } from '../ui/state-diff.js';
import { startBilling } from './helpers/abacate.mjs';

test('A impressão é a mesma para o mesmo JSON e muda com qualquer diferença', () => {
  assert.equal(hashText('abc'), hashText('abc'));
  assert.notEqual(hashText('abc'), hashText('abd'));
  assert.equal(markOf([{ a: 1, b: 'x' }]), markOf(JSON.parse(JSON.stringify([{ a: 1, b: 'x' }]))));
  assert.notEqual(markOf([{ a: 1 }]), markOf([{ a: 2 }]));
  assert.notEqual(markOf({ a: 1, b: 2 }), markOf({ b: 2, a: 1 }), 'a ordem das chaves conta: o JSON viaja na ordem do servidor');
  assert.match(hashText(''), /^[0-9a-z]+$/);
});

test('Só as partes diferentes vão; as que a tela tem e o servidor não manda mais saem', () => {
  const before = { contacts: [{ id: 'c1' }], files: [{ id: 'f1', data: 'data:image/png;base64,AAAA' }], velho: 1 };
  const after = { contacts: [{ id: 'c1' }, { id: 'c2' }], files: before.files, novo: true };
  const { changes, drop } = stateChanges(after, stateMarks(before));
  assert.deepEqual(Object.keys(changes).sort(), ['contacts', 'novo']);
  assert.deepEqual(drop, ['velho']);
  assert.deepEqual(mergeState(before, changes, drop), after);
});

test('Impressões inválidas não valem: a resposta volta a ser o estado inteiro', () => {
  assert.equal(readMarks(undefined), null);
  assert.equal(readMarks([]), null);
  assert.equal(readMarks({ contacts: 12 }), null);
  assert.equal(readMarks(Object.fromEntries(Array.from({ length: 1001 }, (_, n) => [`k${n}`, 'x']))), null);
  assert.deepEqual(readMarks({ contacts: 'abc' }), { contacts: 'abc' });
});

test('/api/action com as impressões devolve só o que mudou, e o resultado é igual a ler a subconta de novo', async t => {
  const b = await startBilling(t);
  // Um arquivo com conteúdo na subconta: é o que pesava em toda resposta.
  await b.store.change('demo', s => { s.files.push({ id: 'pesado', name: 'foto.png', created: '2026-12-08T00:00:00.000Z', data: `data:image/png;base64,${'A'.repeat(40_000)}` }); });
  const seen = await b.state();
  const saved = await b.send('/api/action?workspace=demo', { type: 'save', key: 'contacts', data: { name: 'Ana Lima', email: 'ana@example.test' }, stateMarks: stateMarks(seen) });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.state, undefined);
  assert.ok(saved.body.changes.contacts.some(row => row.name === 'Ana Lima'));
  assert.equal('files' in saved.body.changes, false, 'os arquivos não mudaram e não vão');
  assert.ok(saved.body.metrics);
  assert.ok(JSON.stringify(saved.body).length < JSON.stringify(seen).length / 4);
  const mine = mergeState(seen, saved.body.changes, saved.body.drop);
  assert.deepEqual(mine, await b.state());
  // O que outra pessoa mudou também vem, mesmo fora do que o comando mexeu.
  await b.store.change('demo', s => { s.profile.phone = '+55 11 90000-0000'; });
  const next = await b.send('/api/action?workspace=demo', { type: 'save', key: 'contacts', data: { name: 'Bruno Reis' }, stateMarks: stateMarks(mine) });
  assert.equal(next.body.changes.profile.phone, '+55 11 90000-0000');
  // Sem as impressões (outras telas, versões antigas do app), vai o estado inteiro, como antes.
  const full = await b.send('/api/action?workspace=demo', { type: 'save', key: 'contacts', data: { name: 'Carla Dias' } });
  assert.ok(full.body.state.files.some(file => file.id === 'pesado'));
  assert.equal(full.body.changes, undefined);
});
