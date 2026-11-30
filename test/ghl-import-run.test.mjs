// Importar do GHL: quanto cada passo lê e grava. Uma subconta grande (dezenas de páginas, centenas de imagens) precisa
// caber no tempo de cada chamada, então os passos não podem reler a extração inteira nem regravar o resultado todo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { runStep } from '../ghl-import-run.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/ghl-location.json', import.meta.url), 'utf8'));
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');

/** A mesma extração com `count` páginas no primeiro funil. */
function bigSource(count) {
  const dump = structuredClone(fixture.dump);
  const [first] = dump.funnels[0].pages;
  dump.funnels[0].pages = Array.from({ length: count }, (_, i) => ({ ...structuredClone(first), _id: `Pg${String(i).padStart(18, '0')}`, name: `Página ${i}` }));
  return { dump, triggers: fixture.triggers, surveys: fixture.surveys };
}

/** Um io em memória que conta o que cada passo pede (`filler`: caracteres de texto a mais em cada página). */
function memoryIo(source, imagesPerPage, { filler = 0 } = {}) {
  const temp = new Map();
  const log = { parts: 0, reads: [], writes: [], inflight: 0, maxInflight: 0, writing: 0, maxWriting: 0, step: '', biggest: '', biggestSize: 0, sites: null };
  const measure = (key, value) => {
    const size = JSON.stringify(value ?? null).length;
    if (size > log.biggestSize) { log.biggestSize = size; log.biggest = `${log.step}:${key}`; }
  };
  const page = id => `<!doctype html><html><body><h1>${id}</h1>${filler ? `<p>${'x'.repeat(filler)}</p>` : ''}${Array.from({ length: imagesPerPage }, (_, i) => `<img src="https://assets.cdn.filesafe.space/${id}/${i}.png">`).join('')}</body></html>`;
  const io = {
    origin: 'https://graao.com',
    resolve: async () => [{ address: '93.184.216.34' }],
    fetch: async url => {
      const id = String(url).match(/\/preview\/([^/?#]+)/)?.[1];
      if (id) return new Response(page(id), { headers: { 'Content-Type': 'text/html' } });
      return new Response(PNG, { headers: { 'Content-Type': 'image/png' } });
    },
    async readPart(name) { log.parts++; return JSON.stringify(source[name]); },
    async readTemp(key) {
      log.reads.push(`${log.step}:${key}`);
      log.maxInflight = Math.max(log.maxInflight, ++log.inflight);
      await new Promise(resolve => setImmediate(resolve));
      log.inflight--;
      const value = temp.has(key) ? structuredClone(temp.get(key)) : null;
      measure(key, value);
      return value;
    },
    async writeTemp(key, value) {
      log.writes.push(`${log.step}:${key}`);
      measure(key, value);
      log.maxWriting = Math.max(log.maxWriting, ++log.writing);
      await new Promise(resolve => setImmediate(resolve));
      log.writing--;
      temp.set(key, structuredClone(value));
    },
    async clearTemp() { temp.clear(); },
    async saveImages() {},
    async saveSites(_id, sites) { log.sites = sites; },
    async addSetup(snap) { return snap.id; },
  };
  return { io, log };
}

async function runAll(source, imagesPerPage, options) {
  const { io, log } = memoryIo(source, imagesPerPage, options);
  const job = { id: 'j1', status: 'received', notes: [], pagesDone: 0, pagesTotal: 0, imagesDone: 0, imagesTotal: 0 };
  for (let i = 0; i < 60 && !['done', 'failed'].includes(job.status); i++) {
    log.step = job.status === 'received' ? 'pages' : job.status;
    await runStep(job, io);
  }
  assert.equal(job.status, 'done', job.error);
  return { job, log };
}

test('reads the upload once for the pages, not once per step', async () => {
  const { log } = await runAll(bigSource(25), 0);
  // 3 partes no primeiro passo de páginas + 3 na conversão; os outros passos de páginas leem só a lista.
  assert.equal(log.parts, 6);
});

test('reads the downloaded pages in parallel when converting', async () => {
  const { log } = await runAll(bigSource(25), 0);
  assert.ok(log.maxInflight > 1, 'a conversão leu as páginas uma de cada vez');
});

test('image steps never read or rewrite the whole converted result', async () => {
  const { job, log } = await runAll(bigSource(3), 25);
  assert.ok(job.imagesTotal > 40, `só ${job.imagesTotal} imagens`);
  const heavy = [...log.reads, ...log.writes].filter(entry => entry === 'images:converted');
  assert.deepEqual(heavy, []);
});

test('a big location never puts more than one page in a single temporary row', async () => {
  // Uma subconta com ~70 páginas de ~500 KB fazia a conversão gravar o resultado inteiro (dezenas de MB) numa linha só:
  // o pedido ao Supabase não terminava em 12 s (e o papel anon tem 3 s por comando) e a importação parava com
  // "Could not connect to the Supabase Data API".
  const filler = 200_000, count = 20;
  const { log } = await runAll(bigSource(count), 2, { filler });
  assert.ok(log.biggestSize < filler * 1.5, `${log.biggest} tem ${log.biggestSize} caracteres numa linha só`);
  // As páginas chegam inteiras aos sites do setup.
  const pages = Object.values(log.sites).flatMap(doc => doc.pages);
  assert.equal(pages.length, count);
  assert.ok(pages.every(page => page.html.includes('x'.repeat(filler))), 'uma página perdeu o conteúdo');
});

// O banco de produção cancela o comando que passa de 3 s: uma página do GHL tem centenas de KB, e dez gravadas de uma vez
// passaram desse tempo (500 do Supabase) numa subconta grande.
test('keeps the html of the temporary rows compressed', async () => {
  const filler = 200_000;
  const { log } = await runAll(bigSource(5), 2, { filler });
  assert.ok(log.biggestSize < filler / 10, `${log.biggest} tem ${log.biggestSize} caracteres`);
  assert.ok(Object.values(log.sites).flatMap(doc => doc.pages).every(page => page.html.includes('x'.repeat(filler))), 'uma página perdeu o conteúdo');
});

test('writes at most 4 temporary rows at a time', async () => {
  const { log } = await runAll(bigSource(25), 0);
  assert.ok(log.maxWriting <= 4, `${log.maxWriting} gravações de uma vez`);
});

test('saves an import converted before the pages had rows of their own', async () => {
  const { io, log } = memoryIo(bigSource(3), 0);
  const job = { id: 'j1', status: 'received', notes: [], pagesDone: 0, pagesTotal: 0, imagesDone: 0, imagesTotal: 0 };
  for (let i = 0; i < 20 && job.status !== 'saving'; i++) await runStep(job, io);
  // O formato antigo: os sites inteiros dentro de 'converted'.
  const { assets, pages } = await io.readTemp('converted');
  const sites = {};
  const plain = ({ gz, ...page }) => ({ ...page, html: gunzipSync(Buffer.from(gz, 'base64')).toString('utf8') });
  for (const [projectId, total] of Object.entries(pages)) sites[projectId] = await Promise.all(Array.from({ length: total }, async (_, i) => plain(await io.readTemp(`site-${projectId}-${i}`))));
  await io.writeTemp('converted', { assets, sites });
  await runStep(job, io);
  assert.equal(job.status, 'done', job.error);
  assert.equal(Object.values(log.sites).flatMap(doc => doc.pages).length, 3);
});
