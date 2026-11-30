import test from 'node:test';
import assert from 'node:assert/strict';
import {
  agentKnowledgeBase, fuseKnowledge, kbLimits, knowledgeChunks, lexicalCandidates, retrieveKnowledge, smallKnowledge
} from '../ui/ai-data.js';

const chunk = (id, size = 100) => ({ id, base: 'B', title: id, text: 'x'.repeat(size) });

test('Limits follow the retrieval budget', () => {
  assert.deepEqual(
    [kbLimits.retrievalChars, kbLimits.retrievalPassages, kbLimits.candidates, kbLimits.minSimilarity],
    [3000, 6, 20, 0.3]
  );
});

test('knowledgeChunks gives stable ids and the text that becomes the embedding', () => {
  const para = 'Limpeza custa cem reais. ';
  const bases = [{ id: 'b1', name: 'Clínica', sources: [
    { id: 's1', kind: 'text', title: 'Preços', text: `${para.repeat(40)}\n\n${para.repeat(40)}` },
    { id: 's2', kind: 'faq', title: 'Dúvidas', question: 'Aceitam cartão?', text: 'Sim, em até 6 vezes.' }
  ] }];
  const chunks = knowledgeChunks(bases);
  assert.deepEqual(chunks.slice(0, 2).map(c => c.id), ['b1:s1:0', 'b1:s1:1']);
  assert.ok(chunks[0].embedText.startsWith('Base: Clínica · Fonte: Preços\n'));
  const faq = chunks.find(c => c.sourceId === 's2');
  assert.equal(faq.embedText.split('\n')[1], 'Aceitam cartão?');
  assert.equal(faq.text, 'Aceitam cartão?\nSim, em até 6 vezes.');
  assert.deepEqual([faq.baseId, faq.ord, faq.base, faq.title], ['b1', 0, 'Clínica', 'Dúvidas']);
});

test('agentKnowledgeBase wraps the sources pasted in the agent', () => {
  assert.equal(agentKnowledgeBase('a1', { name: 'X', knowledge: [] }), null);
  const base = agentKnowledgeBase('a1', { name: 'Ana', knowledge: [{ title: 'Política', text: 'Prazo de 30 dias.' }] });
  assert.deepEqual(base, { id: 'agent:a1', name: 'Ana', sources: [{ id: 'k0', kind: 'text', title: 'Política', text: 'Prazo de 30 dias.' }] });
});

test('lexicalCandidates keeps only passages that share words with the question', () => {
  const chunks = knowledgeChunks([{ id: 'b', name: 'Loja', sources: [
    { id: 's', title: 'Trocas', text: 'Trocas são aceitas em até 30 dias.' },
    { id: 't', title: 'Entrega', text: 'Entregamos em 7 dias úteis.' }
  ] }]);
  assert.deepEqual(lexicalCandidates(chunks, 'prazo para trocas').map(c => c.id), ['b:s:0']);
  assert.deepEqual(lexicalCandidates(chunks, 'xyz'), []);
});

test('fuseKnowledge ranks by reciprocal rank fusion', () => {
  const [A, B, C] = ['A', 'B', 'C'].map(id => chunk(id));
  const out = fuseKnowledge({
    chunks: [A, B, C], lexical: [A, B], vector: [{ id: 'C', similarity: 0.8 }, { id: 'A', similarity: 0.5 }]
  });
  assert.deepEqual(out.map(item => item.title), ['A', 'C', 'B']);
  assert.deepEqual(Object.keys(out[0]).sort(), ['base', 'text', 'title']);
});

test('fuseKnowledge drops vector-only passages under the minimum similarity', () => {
  const C = chunk('C');
  assert.equal(fuseKnowledge({ chunks: [C], lexical: [], vector: [{ id: 'C', similarity: 0.29 }] }).length, 0);
  assert.equal(fuseKnowledge({ chunks: [C], lexical: [], vector: [{ id: 'C', similarity: 0.3 }] }).length, 1);
});

test('fuseKnowledge respects the character and passage budgets', () => {
  const big = Array.from({ length: 10 }, (_, i) => chunk(`P${i}`, 900));
  const out = fuseKnowledge({ chunks: big, lexical: big });
  assert.equal(out.length, 3);
  const small = Array.from({ length: 10 }, (_, i) => chunk(`Q${i}`, 10));
  assert.equal(fuseKnowledge({ chunks: small, lexical: small }).length, 6);
});

test('smallKnowledge is true when everything fits the budget', () => {
  assert.equal(smallKnowledge([chunk('a', 1500), chunk('b', 1400)]), true);
  assert.equal(smallKnowledge([chunk('a', 1500), chunk('b', 1600)]), false);
});

test('retrieveKnowledge sends everything for small bases and nothing without a match for big ones', () => {
  const small = [{ name: 'Loja', sources: [{ title: 'A', text: 'Entregamos rápido.' }, { title: 'B', text: 'Trocas em 30 dias.' }] }];
  assert.equal(retrieveKnowledge(small, 'xyz').length, 2);
  const big = [{ id: 'b', name: 'Loja', sources: Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, title: `T${i}`, text: 'Entregamos em todo o Brasil. '.repeat(40) })) }];
  assert.deepEqual(retrieveKnowledge(big, 'zebra girafa'), []);
  assert.ok(retrieveKnowledge(big, 'entregamos').length > 0);
});

test('bases and sources without ids still get distinct chunk ids and survive the fuse path', () => {
  const bases = [{ name: 'Loja', sources: ['Entrega', 'Trocas', 'Frete', 'Garantia'].map(title => ({ title, text: `${title} entregamos. `.repeat(40) })) }];
  const chunks = knowledgeChunks(bases);
  assert.equal(new Set(chunks.map(c => c.id)).size, chunks.length);
  assert.equal(chunks.some(c => c.id.includes('undefined')), false);
  const titles = new Set(retrieveKnowledge(bases, 'entregamos').map(item => item.title));
  assert.ok(titles.size > 1, 'passages from different sources are kept apart');
});
