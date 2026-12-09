// Roteiro de prints do artigo marketing/conteudo-automatico. A IA é simulada: a pesquisa, a copy, o ajuste e a imagem da
// capa saem de servidor.contentStudio e mediaAI, e o chat da subconta conversa com uma OpenAI de mentira (a chave é falsa e
// nenhuma chamada sai da máquina). Assuntos, fontes (domínio exemplo.test) e números são inventados.
//
// O chat ao vivo pede uma sessão de dono (conectar a chave pede sessão), como no roteiro de ia/pergunte-a-subconta. O post
// "publicado" do passo dos números é marcado direto no estado da demo: publicar de verdade pediria uma rede social conectada.
import sharp from 'sharp';
import { demandMarks, reconcileDemands } from '../../production-model.mjs';
import { createSqliteStore } from '../../storage.mjs';

const fonte = (caminho, titulo) => ({ title: titulo, url: `https://exemplo.test/noticias/${caminho}`, date: '06/12/2026' });
const pauta = (title, nota, extra) => ({ title, signals: 'três veículos e dois perfis grandes falando do assunto', format: 'carrossel', word: '', ...extra,
  score: { novelty: Math.min(25, nota[0]), signal: Math.min(30, nota[1]), audience: Math.min(25, nota[2]), conversation: Math.min(20, nota[3]) } });

const PAUTAS = [
  pauta('Clareamento com carvão ativado volta a viralizar', [24, 26, 22, 16], {
    what: 'Vídeos ensinando a clarear os dentes com carvão ativado somam milhões de visualizações nesta semana.', why: 'Muita gente da cidade pergunta se funciona e se estraga o esmalte.',
    angle: 'O que o carvão faz com o esmalte e o que clareia de verdade', formula: 'mito x verdade', hook: 'O carvão ativado não clareia: ele lixa.',
    sources: [fonte('carvao-ativado-viraliza', 'Portal de Saúde Bucal'), fonte('conselho-alerta-carvao', 'Conselho de Odontologia')], care: 'Não citar marcas nem perfis pelo nome.' }),
  pauta('Escova elétrica ou manual: revisão de estudos sai nesta semana', [20, 22, 20, 14], {
    what: 'Uma revisão de estudos comparou a escova elétrica e a manual na remoção de placa.', why: 'É a dúvida mais comum na recepção da clínica.',
    angle: 'Quando a elétrica vale o preço e quando a manual basta', formula: 'comparação', hook: 'A escova certa é a que você usa direito.',
    sources: [fonte('revisao-escovas', 'Revista de Odontologia')] }),
  pauta('Aparelho invisível cresce entre adultos acima de 30', [18, 20, 22, 11], {
    what: 'Pesquisa do setor mostra mais adultos começando tratamento ortodôntico.', why: 'Conversa direto com a oferta de aparelho invisível da clínica.',
    angle: 'Nunca é tarde para alinhar os dentes', formula: 'história', hook: 'Aos 34, ela decidiu arrumar o sorriso.', format: 'reels',
    sources: [fonte('ortodontia-adultos', 'Jornal da Saúde')] }),
  pauta('Sensibilidade nos dentes aumenta no verão', [14, 18, 20, 10], {
    what: 'Com o calor, cresce a procura por atendimento por sensibilidade a gelado.', why: 'Assunto sazonal e de utilidade.', angle: 'Três causas e o que fazer em casa',
    formula: 'lista', hook: 'Sorvete doeu? Pode ser isso.', sources: [fonte('sensibilidade-verao', 'Portal de Saúde Bucal')] }),
  pauta('Fio dental antes ou depois da escovação?', [10, 14, 18, 12], {
    what: 'Um vídeo de dentista sobre a ordem certa gerou debate nos comentários.', why: 'Dúvida simples e salvável.', angle: 'A ordem importa menos que o hábito',
    formula: 'pergunta', hook: 'Fio antes ou depois? Responde aí.', sources: [fonte('fio-dental-ordem', 'Blog de Odontologia')] })
];

const TEXTOS = {
  'Clareamento com carvão ativado volta a viralizar': {
    hook: 'O carvão ativado não clareia: ele lixa.', goal: 'comentario', word: 'GUIA',
    slides: [
      ['O carvão ativado não clareia: ele lixa', 'Antes de testar a receita do vídeo, veja o que acontece com o seu esmalte.'],
      ['Por que parece funcionar', 'O carvão é abrasivo. Ele tira manchas de fora, mas gasta a camada que protege o dente.'],
      ['O que fica depois', 'Com menos esmalte, o dente mostra mais da camada amarelada de dentro. O efeito é o contrário do que você queria.'],
      ['E a sensibilidade', 'Esmalte gasto não volta. Gelado e doce passam a doer.'],
      ['O que clareia de verdade', 'Gel clareador com acompanhamento, na clínica ou em casa com moldeira feita para você.'],
      ['Quanto tempo dura', 'Com cuidado e retorno a cada seis meses, o resultado se mantém por anos.'],
      ['Quer o guia?', 'Comenta GUIA que a gente manda o guia de cuidados depois do clareamento.']
    ],
    caption: 'Viu o vídeo do carvão ativado e ficou tentado? Antes, entenda o que ele faz com o seu esmalte.\n\nComenta GUIA que a gente manda o guia de cuidados depois do clareamento.\n\nClínica Sorriso Leve · avaliação com hora marcada.'
  },
  'Escova elétrica ou manual: revisão de estudos sai nesta semana': {
    hook: 'A escova certa é a que você usa direito.', goal: 'alcance', word: '',
    slides: [
      ['Elétrica ou manual?', 'Uma revisão de estudos comparou as duas. O resultado surpreende menos do que parece.'],
      ['O que a elétrica faz melhor', 'Tira um pouco mais de placa, principalmente para quem escova rápido.'],
      ['Quando a manual basta', 'Com dois minutos de escovação e a técnica certa, a manual resolve.'],
      ['O que pesa mais', 'Tempo, frequência e fio dental contam mais do que o tipo de escova.'],
      ['Na dúvida', 'Traga a sua escova na próxima consulta: a gente mostra a técnica.']
    ],
    caption: 'A pergunta que mais ouvimos na recepção: vale trocar pela elétrica?\n\nSalve para lembrar na hora de comprar a próxima escova.'
  }
};

function post(candidate) {
  const texto = TEXTOS[candidate.title] || {
    hook: candidate.hook || candidate.title, goal: 'alcance', word: '',
    slides: [[candidate.title, candidate.angle || 'O que muda para você.'], ['O que dizem os estudos', 'Resumo em linguagem simples.'], ['Na prática', 'Três cuidados para começar hoje.'], ['Ficou com dúvida?', 'Manda no direct que a equipe responde.']],
    caption: `${candidate.title}\n\nManda a sua dúvida no direct.`
  };
  return {
    candidate: candidate.id, title: candidate.title, format: candidate.format === 'reels' ? 'reels' : 'carrossel', goal: texto.goal, thesis: candidate.angle || '', hook: texto.hook, hooks: [texto.hook],
    word: texto.word, caption: texto.caption, slides: texto.slides.map(([title, text], index) => ({ title, text, art: index === 0 ? 'Sorriso em luz natural' : '' })),
    sources: candidate.sources?.length ? candidate.sources : PAUTAS.find(row => row.title === candidate.title)?.sources || []
  };
}

/** Imagem da capa: um degradê suave nas cores da clínica, sem texto (como a IA de imagem faria). */
async function imagem() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><defs><radialGradient id="a" cx="30%" cy="25%" r="80%"><stop offset="0" stop-color="#ffe7d6"/><stop offset=".55" stop-color="#f4a77c"/><stop offset="1" stop-color="#7a3518"/></radialGradient></defs>
    <rect width="1024" height="1536" fill="url(#a)"/><circle cx="760" cy="420" r="260" fill="#fff" opacity=".18"/><circle cx="300" cy="1100" r="380" fill="#fff" opacity=".08"/></svg>`;
  const webp = await sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer();
  return `data:image/webp;base64,${webp.toString('base64')}`;
}

// ---- A OpenAI de mentira do chat da subconta: a revisão da semana lê os números e propõe as decisões -----------------
const DONO = { id: 'dono-da-agencia-demo', email: 'dono@agenciademo.exemplo.test', name: 'Dono da Agência Demo' };
const sse = eventos => new Response(eventos.map(e => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`).join(''),
  { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
const chamar = chamadas => sse([{ choices: [{ delta: { tool_calls: chamadas.map(([name, args], index) =>
  ({ index, id: `chamada_${index}`, type: 'function', function: { name, arguments: JSON.stringify(args) } })) }, finish_reason: 'tool_calls' }] }, '[DONE]']);
const dizer = texto => sse([{ choices: [{ delta: { content: texto }, finish_reason: 'stop' }] }, '[DONE]']);

async function openAIRequest(url, init = {}) {
  if (url.includes('/models')) return Response.json({ id: 'gpt-5.4-mini', data: [{ id: 'gpt-5.4-mini' }] });
  const corpo = JSON.parse(init.body);
  if (!corpo.stream) return Response.json({ choices: [{ message: { content: 'Revisão da semana' } }], usage: { prompt_tokens: 40, completion_tokens: 6 } });
  const ultima = corpo.messages.at(-1);
  if (ultima?.role === 'user') return chamar([['get_content_review', {}]]);
  if (ultima?.role === 'tool') return chamar([['save_content_review', { decisions: ['Mais carrossel de mito x verdade', 'Testar postar às 19h'], notes: 'O carrossel do carvão puxou os comentários da semana.' }]]);
  return dizer('Pronto.');
}

const loja = createSqliteStore(':memory:');

export const servidorConteudo = {
  store: loja,
  allowLocalAccess: false,
  auth: { user: async () => DONO, session: async () => DONO, hasSession: () => true },
  agencyOwnerId: DONO.id,
  openAIRequest,
  openAISecret: 'chave-de-selo-so-da-demo-de-prints-32',
  agentModel: 'gpt-5.4-mini',
  contentStudio: {
    research: async (_conexao, pedido) => ({ radar: { topics: PAUTAS.slice(0, pedido.topics || 5), skipped: [{ title: 'Promoção de clareamento de outra clínica', reason: 'Fala de concorrente.' }],
      notes: 'Semana puxada por vídeos de clareamento caseiro.',
      sources_report: { read: 5, total: 6, failed: [{ source: 'reddit.com/r/odontologia', reason: 'a página não abriu nas duas tentativas' }] } } }),
    write: async (_conexao, pedido) => ({ posts: pedido.candidates.slice(0, pedido.count).map(post) }),
    rewrite: async (_conexao, pedido) => ({ post: { ...pedido.post, caption: `${pedido.post.caption.split('\n\n')[0]}\n\nAgende pelo direct.` } }),
    artPlan: async (_conexao, pedido) => ({ prompts: pedido.slides.map(slide => ({ slide, prompt: 'Soft natural light on a bright smile, warm tones, no text' })) })
  },
  mediaAI: { image: imagem }
};

// ---- Ajudantes: comandos e estado pela API da subconta aberta, como as telas fazem ----------------------------------
const acao = (page, comando) => page.evaluate(async comando => {
  const workspace = new URLSearchParams(location.search).get('workspace');
  const r = await fetch(`/api/action?workspace=${workspace}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(comando) });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok || corpo.error) throw new Error(`${comando.type}: ${corpo.error || r.status}`);
  return corpo;
}, comando);
const estado = page => page.evaluate(async () => (await (await fetch(`/api/state${location.search}`)).json()).state);
const ate = async (page, teste) => {
  for (let i = 0; i < 80; i++) { const s = await estado(page); if (teste(s)) return s; await page.waitForTimeout(400); }
  throw new Error('A demo não chegou ao estado esperado.');
};
const irPara = async (page, hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(900); };
// Depois de um comando feito pela API, a tela recarrega para ver o estado novo.
const recarregar = async (page, hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(600); };
const fechar = async page => { await page.keyboard.press('Escape'); await page.locator('dialog[open]').waitFor({ state: 'hidden' }).catch(() => {}); };
const CARVAO = 'Clareamento com carvão ativado volta a viralizar';
const demandaDe = (s, titulo) => s.demands.find(row => row.content && row.title === titulo);

export default {
  grupo: 'marketing',
  artigo: 'conteudo-automatico',
  subconta: 'Clínica Sorriso Leve',
  rota: '#automation/workflows',
  servidor: servidorConteudo,
  passos: [
    { nome: 'receitas', acao: async page => {
      await page.locator('[data-wf="recipe-picker"]').first().click();
      await page.locator('[data-wf="apply-recipe"][data-wf-id="conteudo_pesquisa"]').scrollIntoViewIfNeeded();
    }, destacar: 'dialog[open] .wf-recipe-grid' },
    { nome: 'pesquisa-do-dia', acao: async page => {
      await page.locator('[data-wf="apply-recipe"][data-wf-id="conteudo_pesquisa"]').click();
      await page.locator('[data-wf="node"]', { hasText: 'Pesquisar pautas' }).first().click();
      await page.locator('.wf-inspector').waitFor();
      await page.locator('.wf-inspector').getByLabel('Termos para pesquisar (um por linha)').fill(['clareamento dental', 'escova de dente', 'aparelho invisível'].join('\n'));
      // O construtor é mais alto que a janela: a configuração da etapa fica no meio dele.
      await page.locator('.wfb-modal-frame').evaluate(el => el.scrollIntoView({ block: 'center' }));
    }, destacar: '.wf-inspector', espera: 800 },
    { nome: 'marca-conteudo', acao: async page => {
      // A chave falsa do dono liga a IA (simulada); a marca padrão nasce com quem é a clínica e o público.
      const conectou = await page.evaluate(async () => (await fetch('/api/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'connect', apiKey: 'sk-chave-falsa-da-demo-de-prints' }) })).status);
      if (conectou !== 200) throw new Error(`A chave falsa não conectou (${conectou}).`);
      await acao(page, { type: 'content-settings', data: { profile: { about: 'Clínica odontológica de bairro, com avaliação completa e clareamento acompanhado.',
        audience: 'Adultos de 25 a 45 anos que moram ou trabalham perto da clínica.', handle: '@sorrisoleve' } } });
      const marca = (await estado(page)).brandBoards.find(row => row.isDefault);
      await recarregar(page, `#marketing/brand/${marca.id}`);
      const form = page.locator('form[data-cb-form="settings"]');
      await form.locator('textarea[name="aim"]').fill('Que a pessoa marque a avaliação pelo WhatsApp.');
      await form.locator('textarea[name="offer"]').fill('Avaliação completa, clareamento acompanhado e aparelho invisível.');
      await form.locator('input[name="tone"]').fill('próximo, claro, sem termo técnico');
      await form.locator('textarea[name="freebies"]').fill('GUIA: guia de cuidados depois do clareamento');
      // A margem deixa o título da seção abaixo da barra fixa das abas.
      await form.locator('section').first().evaluate(el => { el.style.scrollMarginTop = '130px'; el.scrollIntoView({ block: 'start' }); });
    }, destacar: 'form[data-cb-form="settings"] > section >> nth=0', espera: 800 },
    { nome: 'entrevista', acao: async page => {
      await page.locator('form[data-cb-form="settings"] .rp-save button.primary').click();
      await page.waitForTimeout(900);
      await page.locator('[data-cb="interview"]').first().click();
      await page.locator('dialog[open] form').waitFor();
    }, destacar: 'dialog[open] form' },
    { nome: 'pesquisa-na-producao', acao: async page => {
      await fechar(page);
      // As receitas ligadas de uma vez (o mesmo que criar cada uma em Automações → Criar fluxo de trabalho).
      await acao(page, { type: 'content-setup', data: { time: '07:00' } });
      await acao(page, { type: 'content-automation-options', data: { sources: { terms: 'clareamento dental\nescova de dente\naparelho invisível' }, images: 'cover', quality: 'low' } });
      await acao(page, { type: 'content-run', data: { step: 'research' } });
      // A copy roda sozinha quando a pesquisa fica pronta: espera as duas demandas chegarem à Redação.
      await ate(page, s => s.demands.filter(row => row.content && row.stepId === 'post-redacao').length >= 2);
      await recarregar(page, '#production/board');
      await page.locator('[data-pd-flow]').selectOption('flow-post').catch(() => {});
      await page.locator('.cp-strip').waitFor();
    }, destacar: '.cp-strip', espera: 800 },
    { nome: 'virar-demanda', acao: async page => {
      await page.locator('.cp-strip [data-cp="research"]').click();
      const pauta = page.locator('.ct-topic:has([data-cp="adopt"])').first();
      await pauta.waitFor();
      await pauta.evaluate(el => el.scrollIntoView({ block: 'center' }));
    }, destacar: '.ct-topic:has([data-cp="adopt"]) >> nth=0', espera: 800 },
    { nome: 'texto-do-post', acao: async page => {
      await fechar(page);
      const demanda = demandaDe(await estado(page), CARVAO);
      await irPara(page, `#production/${demanda.id}`);
      await page.locator('.cp-section').waitFor();
      await page.locator('.cp-section').evaluate(el => el.scrollIntoView({ block: 'start' }));
    }, destacar: '.cp-section', espera: 800 },
    { nome: 'pedir-ajuste', acao: async page => {
      await page.locator('[data-cp="adjust"]').first().click();
      const form = page.locator('form[data-cp-form="adjust"]');
      await form.locator('textarea[name="note"]').fill('Gancho mais curto e sem a palavra lixa');
      await form.locator('input[name="scope"][value="forever"]').check();
      await form.locator('input[name="rule"]').fill('Nunca usar a palavra "lixa" no gancho');
    }, destacar: 'form[data-cp-form="adjust"]' },
    { nome: 'arte-pronta', acao: async page => {
      await page.locator('form[data-cp-form="adjust"] button.primary').click();
      await ate(page, s => (demandaDe(s, CARVAO).content.adjustments || []).every(item => item.done));
      const demanda = demandaDe(await estado(page), CARVAO);
      // Aprovar o texto é levar a demanda para Design: a receita da arte monta o carrossel e ela segue para Revisão.
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('[data-cp="approve"]').first().click();
      await ate(page, s => demandaDe(s, CARVAO).stepId === 'post-revisao' && demandaDe(s, CARVAO).content.pranchetaId);
      await recarregar(page, `#production/${demanda.id}`);
      await page.locator('.cp-section a[href^="#prancheta/editor/"]').waitFor();
      await page.locator('.cp-section').evaluate(el => el.scrollIntoView({ block: 'start' }));
    }, destacar: '.cp-section', espera: 800 },
    { nome: 'criar-post-com-a-arte', acao: async page => {
      // O "Abrir arte" da demanda abre o editor da Prancheta; o "Criar post" leva a imagem para o post da demanda.
      await page.locator('.cp-section a[href^="#prancheta/editor/"]').first().click();
      const botao = page.frameLocator('.pr-editor-frame').getByRole('button', { name: 'Criar post' });
      await botao.waitFor({ timeout: 60_000 });
      await page.waitForTimeout(2500);
      // O destaque fica dentro do editor (o capturar só alcança a página de fora).
      await botao.evaluate(el => { el.style.outline = '3px solid #ff6b1a'; el.style.outlineOffset = '3px'; });
    }, espera: 800 },
    { nome: 'anotar-numeros', acao: async page => {
      await irPara(page, '#production/board');
      const s = await estado(page);
      const demanda = demandaDe(s, CARVAO);
      const workspace = new URL(page.url()).searchParams.get('workspace');
      // Marca o post como publicado no estado da demo, pelo mesmo caminho que a publicação usa para mover a demanda.
      await loja.change(workspace, atual => {
        const marcas = demandMarks(atual);
        const ligado = atual.socialPosts.find(row => row.id === demanda.postId);
        ligado.status = 'published';
        reconcileDemands(atual, marcas, { actor: 'Planejador', workspace });
      });
      await recarregar(page, `#production/${demanda.id}`);
      await page.locator('[data-cp="results"]').first().click();
      const form = page.locator('form[data-cp-form="results"]');
      await form.locator('input[name="likes"]').fill('84');
      await form.locator('input[name="comments"]').fill('12');
    }, destacar: 'form[data-cp-form="results"]' },
    { nome: 'revisao-no-chat', acao: async page => {
      await page.locator('form[data-cp-form="results"] button.primary').click();
      await page.waitForTimeout(900);
      await fechar(page);
      await irPara(page, '#ask');
      await page.reload({ waitUntil: 'networkidle' });
      const modo = await page.evaluate(async () => (await (await fetch(`/api/account-ask/state${location.search}`)).json()).config?.mode);
      if (modo !== 'live') throw new Error(`O chat da subconta não ficou ao vivo (${modo}).`);
      await page.locator('[data-sc="prompt"]').fill('Vamos fazer a revisão da semana do conteúdo.');
      await page.locator('[data-sc="send-btn"]').click();
      await page.locator('.sc-proposal.is-pending').waitFor();
    }, destacar: '.sc-proposal', espera: 800 }
  ]
};
