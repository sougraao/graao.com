import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { researchTopics, writePosts } from '../content-studio-ai.mjs';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const WEBP = `data:image/webp;base64,${Buffer.from('fake-webp').toString('base64')}`;
const topic = (title, heat) => ({ title, what: `${title} saiu ontem`, why: 'Afeta o público', signals: '3 veículos',
  sources: [{ title: 'Veículo', url: `https://news.example.com/${title.toLowerCase()}`, date: '06/12/2026' }],
  score: { novelty: 25, signal: heat - 60, audience: 25, conversation: 10 }, angle: 'Relato', formula: 'relato', hook: `${title} agora`, format: 'carrossel', word: '', care: 'nenhum' });
const post = (candidate, title) => ({ candidate, title, format: 'carrossel', goal: 'alcance', thesis: 'Este post mostra que muda', hook: title, hooks: ['B', 'C'], word: '',
  caption: `${title}\nO que você acha?`, slides: [{ title, text: 'Capa', art: 'Mesa' }, { title: 'Contexto', text: 'Por que importa', art: '' }, { title: 'Fecho', text: 'Me chama no direct', art: '' }],
  sources: [{ title: 'Veículo', url: 'https://news.example.com/x', date: '06/12/2026' }] });

test('Conteúdo ponta a ponta: receitas, pesquisa, copy, aprovação, arte e ajuste', async t => {
  const seen = [];
  const contentStudio = {
    research: async (connection, request) => { seen.push(['research', request.topics]); return { radar: { topics: [topic('Quente', 90), topic('Morno', 65)], skipped: [], notes: '' } }; },
    write: async (connection, request) => { seen.push(['write', request.count, request.candidates.map(row => row.title)]); return { posts: request.candidates.slice(0, request.count).map(row => post(row.id, row.title)) }; },
    rewrite: async (connection, request) => { seen.push(['rewrite', request.note]); return { post: { ...request.post, caption: `${request.post.caption}\nAjustado.` } }; },
    artPlan: async (connection, request) => { seen.push(['art', request.slides]); return { prompts: request.slides.map(slide => ({ slide, prompt: 'A desk, soft window light' })) }; }
  };
  const mediaAI = { image: async (connection, item) => { seen.push(['image', item.size, item.quality]); return WEBP; } };
  const documentMail = { linkOf: item => item.path ? `https://app.graao.test${item.path}` : '', email: async () => ({ id: 'x' }) };
  const { server, host } = makeServer({ store: createSqliteStore(':memory:'), auth: null, allowLocalAccess: true, port: 0, socialScheduler: false, agentModel: 'gpt-4.1-mini', contentStudio, mediaAI, documentMail });
  await new Promise(resolve => server.listen(0, host, resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://${host}:${server.address().port}`;
  const call = async (path, body) => (await fetch(base + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) })).json();
  const act = body => call('/api/action?workspace=demo', body);
  const state = async () => (await call('/api/state?workspace=demo')).state;
  const until = async check => { for (let i = 0; i < 150; i++) { const s = await state(); if (check(s)) return s; await new Promise(resolve => setTimeout(resolve, 20)); } assert.fail('timed out'); };
  const demandOf = (s, title) => s.demands.find(row => row.content && row.title === title);
  const runOf = (s, name) => s.runs.find(row => row.name === name);

  assert.match((await act({ type: 'content-run', data: { step: 'research' } })).error, /Marketing → Marca/);
  await act({ type: 'content-settings', data: { profile: { about: 'Agência de marketing', audience: 'Freelancers', handle: 'agencia' } } });
  assert.match((await act({ type: 'content-run', data: { step: 'research' } })).error, /Crie a automação Conteúdo · Pesquisa do dia/);
  // O perfil não guarda mais o que é de cada automação.
  assert.match((await act({ type: 'content-settings', data: { profile: { postsPerDay: 2 } } })).error, /Copy do dia/);
  await act({ type: 'content-setup', data: { time: '07:00' } });
  await act({ type: 'content-automation-options', data: { images: 'cover', quality: 'low' } });
  assert.match((await act({ type: 'content-apply', data: { action: 'research', radar: { topics: [] } } })).error, /Unknown operation/);
  await act({ type: 'content-run', data: { step: 'research', topics: 6 } });

  // A pesquisa abre a pauta quente em Pauta; a receita da copy roda quando a pesquisa fica pronta e escreve a demanda
  // e a pauta morna (que vira demanda), deixando as duas na Redação.
  let s = await until(s => ['Quente', 'Morno'].every(title => demandOf(s, title)?.stepId === 'post-redacao') && runOf(s, 'Conteúdo · Copy do dia')?.status === 'Completed');
  assert.deepEqual(seen[0], ['research', 6]);
  assert.deepEqual(seen[1], ['write', 2, ['Quente', 'Morno']], 'a demanda da pauta quente primeiro, depois a pauta morna da pesquisa');
  assert.equal(s.contentRadars.length, 1);
  assert.equal(s.contentStudio.runs.research.status, 'ok');
  const hot = demandOf(s, 'Quente'), warm = demandOf(s, 'Morno');
  assert.equal(hot.content.heat, 90);
  assert.equal(s.socialPosts.find(row => row.id === hot.postId).summary, 'Quente\nO que você acha?', 'a legenda vai para o post ligado');
  assert.match(runOf(s, 'Conteúdo · Copy do dia').vars.demandas_escritas, /^D-\d{4}, D-\d{4}$/);
  assert.ok(s.teamMessages.some(row => /Posts para revisar em Produção → Post para redes: D-\d{4}, D-\d{4}/.test(row.body || '')), 'a equipe fica sabendo no chat interno');
  assert.ok(s.ai.ledger.some(row => row.kind === 'content'));

  // Aprovar o texto é mover a demanda para Design: a receita da arte monta o carrossel e a demanda segue para Revisão.
  await act({ type: 'demand-move', id: hot.id, data: { from: 'post-redacao', to: 'post-design' } });
  s = await until(s => demandOf(s, 'Quente').stepId === 'post-revisao' && runOf(s, 'Conteúdo · Arte')?.status === 'Completed');
  const approved = demandOf(s, 'Quente');
  assert.ok(approved.content.pranchetaId);
  assert.equal(runOf(s, 'Conteúdo · Arte').vars.arte_link, `https://app.graao.test/app?workspace=demo#prancheta/editor/${approved.content.pranchetaId}`);
  assert.deepEqual(seen.find(row => row[0] === 'art'), ['art', [0]], 'só a capa ganha imagem com IA');
  assert.deepEqual(seen.find(row => row[0] === 'image'), ['image', '1024x1536', 'low']);
  const file = s.pranchetaFiles.find(row => row.id === approved.content.pranchetaId);
  const imageFile = s.files.find(row => row.source === 'content');
  assert.equal(imageFile.public, true);
  assert.deepEqual(Object.values(file.document.images), [`/m/demo/${imageFile.id}`]);
  assert.equal((await fetch(`${base}/m/demo/${imageFile.id}`)).headers.get('content-type'), 'image/webp');

  // O ajuste na outra: a IA reescreve e a demanda continua na Redação.
  await act({ type: 'content-adjust', id: warm.id, data: { note: 'Troque a pergunta final por uma chamada para o direct' } });
  s = await until(s => demandOf(s, 'Morno').content.adjustments.every(item => item.done));
  assert.match(s.socialPosts.find(row => row.id === warm.postId).summary, /Ajustado\.$/);
  assert.equal(demandOf(s, 'Morno').stepId, 'post-redacao');
  assert.deepEqual(seen.find(row => row[0] === 'rewrite'), ['rewrite', 'Troque a pergunta final por uma chamada para o direct']);

  // A capa com a foto real da pessoa não passa pela IA: a foto vai como está, e nenhuma imagem é gerada.
  await act({ type: 'content-settings', data: { art: { person: 'sometimes' } } });
  const photo = (await act({ type: 'content-photo', data: { name: 'eu.png', data: PNG } })).id;
  await act({ type: 'content-post', id: warm.id, data: { personCover: true } });
  const images = seen.filter(row => row[0] === 'image').length;
  await act({ type: 'content-run', id: warm.id, data: { step: 'art', demandId: warm.id } });
  s = await until(s => demandOf(s, 'Morno').content.pranchetaId && s.contentStudio.runs.art.status === 'ok');
  const cover = s.pranchetaFiles.find(row => row.id === demandOf(s, 'Morno').content.pranchetaId);
  assert.ok(Object.values(cover.document.images).includes(`/m/demo/${photo}`));
  assert.equal(seen.filter(row => row[0] === 'image').length, images, 'nenhuma imagem paga para a capa com a foto');

  // Pedir a copy de novo no mesmo dia respeita a meta: nada é escrito duas vezes.
  await act({ type: 'content-run', data: { step: 'write' } });
  s = await until(s => s.contentStudio.runs.write.status === 'ok' && /nada a escrever/.test(s.contentStudio.runs.write.message));
  assert.equal(seen.filter(row => row[0] === 'write').length, 1);
});

test('The research call: web search, strict JSON, links the search did not show are flagged', async () => {
  const calls = [];
  const radar = { topics: [topic('Visto', 90), { ...topic('Inventado', 85), sources: [{ title: 'X', url: 'https://made.up/page', date: '06/12/2026' }] }], skipped: [], notes: '' };
  const request = async (url, init) => {
    calls.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ status: 'completed', model: 'gpt-4.1-mini', usage: { input_tokens: 10, output_tokens: 20 }, output: [
      { type: 'web_search_call', action: { type: 'search', sources: [{ url: 'https://news.example.com/visto?utm_source=openai' }] } },
      { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(radar), annotations: [] }] }
    ] }));
  };
  const profile = { name: 'Agência', handle: 'agencia', about: 'x', audience: 'y', lessons: [], freebies: [], avoid: [] };
  const out = await researchTopics({ apiKey: 'sk-test', model: 'gpt-4.1-mini', request }, { today: '2026-12-07', weekday: 'segunda-feira', zone: 'America/Sao_Paulo', topics: 7, profile, sources: { terms: ['freela'] }, voice: '', recentTopics: [], recentCards: [] });
  assert.equal(calls[0].tools[0].type, 'web_search');
  assert.equal(calls[0].text.format.type, 'json_schema');
  assert.equal(calls[0].text.format.strict, true);
  assert.match(calls[0].input, /<fontes>/);
  assert.equal(out.radar.topics[0].care, 'nenhum');
  assert.match(out.radar.topics[1].care, /Conferir a fonte/);

  // Posts with an AI tell get one correction call; dashes are fixed without a call.
  const replies = [{ posts: [{ ...post('card:1', 'Título'), caption: 'Nos dias de hoje — tudo muda' }] }, { post: { ...post('', 'Título'), caption: 'Tudo muda, e rápido' } }];
  const bodies = [];
  const writer = async (url, init) => { bodies.push(JSON.parse(init.body)); return new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(replies.shift()) }] }] })); };
  const written = await writePosts({ apiKey: 'k', model: 'm', request: writer }, { today: '2026-12-07', weekday: 'segunda', count: 1, candidates: [{ id: 'card:1', title: 'Título' }], profile, voice: '', recent: [] });
  assert.equal(bodies.length, 2);
  assert.match(bodies[1].input, /marca de IA: "nos dias de hoje"/);
  assert.equal(written.posts[0].caption, 'Tudo muda, e rápido');
  assert.equal(written.posts[0].candidate, 'card:1');
});
