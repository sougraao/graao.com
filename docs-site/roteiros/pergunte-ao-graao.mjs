// Roteiro de prints do artigo ia/pergunte-ao-graao. Cada captura parte da Agência Demo recém-semeada.
// A demo não tem chave da OpenAI: o roteiro liga ao app uma OpenAI simulada, sem rede, que pede a ferramenta
// criar_demanda e depois responde com as menções que o servidor devolveu. A equipe (Bia e Caio) é inventada.
import { criarEquipe } from './producao.mjs';

const CHAVE = 'sk-roteiro-pergunte-ao-graao-demo';
const DIAS = 10;

// Prazo do pedido, 10 dias depois de hoje no fuso da demo, como o modelo converteria "em 10 dias".
const prazo = () => new Date(Date.now() + DIAS * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const diaMes = iso => iso.split('-').reverse().slice(0, 2).join('/');

const sse = eventos => new Response(eventos.map(e => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`).join(''),
  { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

// OpenAI simulada: confere a chave, dá título à conversa, pede a ferramenta e responde com o resultado dela.
async function openAIRequest(url, init = {}) {
  if ((init.method || 'GET') === 'GET') return Response.json(/\/models\/./.test(url) ? { id: 'gpt-4.1-mini' } : { data: [] });
  const pedido = JSON.parse(init.body || '{}');
  if (!pedido.stream) return Response.json({ choices: [{ message: { content: 'Carrossel dos mitos do clareamento' } }] });
  const ferramenta = [...pedido.messages].reverse().find(m => m.role === 'tool');
  if (!ferramenta) {
    const args = JSON.stringify({ cliente: 'Clínica Sorriso Leve', titulo: 'Carrossel: 5 mitos do clareamento', responsavel: 'Bia Lima',
      prazo: prazo(), briefing: 'Carrossel com 5 lâminas, um mito do clareamento por lâmina, e a última com o convite para a avaliação.' });
    return sse([
      { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_demo', type: 'function', function: { name: 'criar_demanda', arguments: args } }] } }] },
      { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
      '[DONE]'
    ]);
  }
  const { demanda } = JSON.parse(ferramenta.content);
  const m = demanda.mencoes;
  const texto = `Pronto! Criei a ${m.demanda} na ${m.cliente}, no fluxo ${demanda.fluxo}. A vez agora é de ${m.vez}, com prazo em ${diaMes(prazo())} às 18:00, e o aviso já foi para o celular.\n\nPara acompanhar tudo o que está na vez de alguém, abra #minhas-demandas.`;
  const pedacos = texto.match(/.{1,24}/gs) || [texto];
  return sse([...pedacos.map(v => ({ choices: [{ delta: { content: v } }] })), { choices: [{ delta: {}, finish_reason: 'stop' }] }, '[DONE]']);
}

// A chave da OpenAI é guardada por sessão, e o app local não tem sessão: o roteiro entra como o dono da Agência Demo.
const dono = { id: 'dono-da-agencia-demo', email: 'ana@agenciademo.exemplo.test' };
const auth = { user: async () => dono, hasSession: () => true, session: async () => dono };

const campo = '[data-sc="prompt"]';
const digitar = (page, seletor, texto) => page.locator(seletor).pressSequentially(texto, { delay: 25 });

export default {
  grupo: 'ia',
  artigo: 'pergunte-ao-graao',
  subconta: 'Clínica Sorriso Leve',
  rota: '#agency/ask',
  servidor: { auth, agencyOwnerId: dono.id, allowLocalAccess: false, openAIRequest, openAISecret: 'roteiro-pergunte-ao-graao-segredo-32c' },
  passos: [
    { nome: 'mencionar', acao: async page => {
      const base = new URL(page.url()).origin;
      await criarEquipe(base);
      const r = await fetch(`${base}/api/openai`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'connect', apiKey: CHAVE }) });
      if (!r.ok) throw new Error(`Não foi possível ligar a OpenAI simulada (${r.status}).`);
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator(campo).click();
      await digitar(page, campo, 'A @clin');
      await page.locator('.mention-list').waitFor();
    }, destacar: '.mention-list', espera: 600 },
    { nome: 'demanda-criada', acao: async page => {
      await page.keyboard.press('Enter');
      await digitar(page, campo, 'quer um carrossel com 5 mitos do clareamento. @bi');
      await page.keyboard.press('Enter');
      await digitar(page, campo, `faz, prazo em ${DIAS} dias. Crie e distribua.`);
      await page.keyboard.press('Enter');
      await page.locator('.sc-created .mention-action').waitFor({ timeout: 15000 });
      await page.locator('.sc-markdown .mention-demanda').first().waitFor();
    }, destacar: '.sc-created', espera: 1500 },
    { nome: 'cartao-da-demanda', acao: async page => {
      await page.locator('.sc-markdown .mention-demanda').first().hover();
      await page.locator('.mention-pop .mention-card').waitFor();
    }, destacar: '.mention-pop', espera: 1200 },
    { nome: 'abrir-na-producao', acao: async page => {
      await page.mouse.move(10, 10);
      await page.keyboard.press('Escape');
      await page.locator('.sc-created .mention-action a').first().click();
      await page.locator('.pd-panel').waitFor();
    }, destacar: '.pd-panel', espera: 1500 },
    { nome: 'mencionar-no-comentario', acao: async page => {
      await page.locator('#pd-comment-text').scrollIntoViewIfNeeded();
      await page.locator('#pd-comment-text').click();
      await digitar(page, '#pd-comment-text', '@ca');
      await page.locator('.mention-list').waitFor();
    }, destacar: '.mention-list', espera: 600 },
    { nome: 'comentario-com-mencao', acao: async page => {
      await page.keyboard.press('Enter');
      await digitar(page, '#pd-comment-text', 'pode separar 3 fotos de antes e depois para a lâmina 4?');
      await page.locator('[data-pd-comment] button').click();
      await page.locator('.pd-comments li .mention-pessoa').waitFor();
      await page.locator('.pd-comments').scrollIntoViewIfNeeded();
    }, destacar: '.pd-comments ul', espera: 1200 },
  ],
};
