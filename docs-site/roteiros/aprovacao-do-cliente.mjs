// Roteiro de prints do artigo marketing/aprovacao-do-cliente. A Academia Pulso Forte da demo ganha uma rede fictícia,
// quatro posts com arte na Aprovação do cliente, um em Design e uma logo esperando o cliente. Títulos, artes e o nome
// da cliente (Marina) são inventados.
import sharp from 'sharp';
import { createSqliteStore } from '../../storage.mjs';
import { criarEquipe } from './producao.mjs';

const DIA = 864e5;
// A store fica aqui para o roteiro ligar a rede fictícia direto no estado (não há API para isso sem a Meta).
const store = createSqliteStore(':memory:');

/** Arte quadrada inventada (gradiente e título), como data URL, para a Mídia da subconta. */
async function arte(titulo, de, ate) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${de}"/><stop offset="1" stop-color="${ate}"/></linearGradient></defs>
    <rect width="1080" height="1080" fill="url(#g)"/><text x="140" y="180" font-family="Arial" font-size="40" font-weight="700" fill="#fff" opacity=".8">PULSO FORTE</text>
    ${titulo.split('|').map((linha, i) => `<text x="140" y="${620 + i * 110}" font-family="Arial" font-size="96" font-weight="800" fill="#fff">${linha}</text>`).join('')}</svg>`;
  const jpg = await sharp(Buffer.from(svg)).resize(540, 540).jpeg({ quality: 78 }).toBuffer();
  return `data:image/jpeg;base64,${jpg.toString('base64')}`;
}

async function pedir(base, caminho, corpo) {
  const r = await fetch(base + caminho, corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : {});
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${caminho}: ${r.status} ${json.error || ''}`);
  return json;
}

const POSTS = [
  ['Aula experimental grátis', 'AULA|GRÁTIS', '#ff6b1a', '#c2410c', 'Venha treinar com a gente sem pagar nada na primeira aula. Agende pelo link da bio!', 2],
  ['Desafio 30 dias de verão', 'DESAFIO|30 DIAS', '#0f766e', '#1fe5f0', 'Começa segunda o Desafio 30 dias de verão. Treino, alimentação e muito incentivo. Quem topa?', 4],
  ['Corrida de domingo no parque', 'CORRIDA|DOMINGO', '#1e293b', '#ff6b1a', 'Domingo, 7h, no Parque da Cidade. 5 km leves e café da manhã no fim. Traga um amigo!', 6],
  ['Dica: hidratação no calor', 'BEBA|ÁGUA', '#0369a1', '#38bdf8', 'No calor, beba água antes, durante e depois do treino. Seu corpo agradece.', 8],
  ['Horários de fim de ano', 'FIM DE|ANO', '#7c2d12', '#f59e0b', 'Confira os horários especiais da academia entre 24/12 e 02/01.', 10],
];

/** Cria a equipe, liga a rede fictícia e deixa os conteúdos da academia prontos para o cliente aprovar. */
export async function semearAprovacao(base, banco = store) {
  await criarEquipe(base);
  const { workspaces } = await pedir(base, '/api/workspaces');
  const ws = workspaces.find(w => w.name === 'Academia Pulso Forte').id;
  await pedir(base, `/api/production/setup?workspace=${ws}`);
  const arquivos = [];
  for (const [i, [, texto, de, ate]] of POSTS.entries()) arquivos.push({ id: `f-arte-${i + 1}`, name: `arte-${i + 1}.jpg`, data: await arte(texto, de, ate), folder: '', public: true });
  banco.change(ws, s => {
    s.socialAccounts = [
      { id: 'acc-ig', provider: 'instagram', externalId: 'demo-ig', name: 'Academia Pulso Forte', handle: 'pulsoforte', status: 'connected' },
      { id: 'acc-fb', provider: 'facebook', externalId: 'demo-fb', name: 'Academia Pulso Forte', status: 'connected' }];
    s.files = [...arquivos, ...(s.files || [])];
  });
  const acao = corpo => pedir(base, `/api/action?workspace=${ws}`, corpo);
  const demandas = async () => (await pedir(base, `/api/state?workspace=${ws}`)).state.demands;
  const mover = async (id, passos) => { let de = (await demandas()).find(d => d.id === id).stepId; for (const para of passos) { await acao({ type: 'demand-move', id, data: { from: de, to: para } }); de = para; } };
  for (const [i, [title, , , , legenda, dias]] of POSTS.entries()) {
    const due = new Date(Date.now() + dias * DIA); due.setUTCHours(13, 0, 0, 0);
    const { id } = await acao({ type: 'demand-save', data: { title, flowId: 'flow-post', due: due.toISOString(), briefing: 'Tom animado, foco em quem está começando.' } });
    const postId = (await demandas()).find(d => d.id === id).postId;
    await acao({ type: 'social-post', id: postId, data: { summary: legenda, accountIds: ['acc-ig', 'acc-fb'], media: [{ fileId: `f-arte-${i + 1}`, type: 'image' }],
      needsApproval: true, scheduleDate: due.toISOString(), mode: 'draft' } });
    await mover(id, i === 4 ? ['post-redacao', 'post-design'] : ['post-revisao', 'post-aprovacao']);
  }
  const due = new Date(Date.now() + 9 * DIA); due.setUTCHours(18, 0, 0, 0);
  const { id: logo } = await acao({ type: 'demand-save', data: { title: 'Logo da campanha de verão', flowId: 'flow-general', due: due.toISOString(), briefing: 'Logo para camisetas e posts da campanha.' } });
  await mover(logo, ['gen-revisao', 'gen-aprovacao']);
  return ws;
}

const irPara = async (page, hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(800); };
const celular = { width: 420, height: 900 };
// A folha do post abre com animação; o print sai com ela já parada, ocupando a tela do celular.
const semAnimacao = page => page.locator('.ca-viewer[open]').evaluate(v => v.getAnimations({ subtree: true }).forEach(a => a.finish()));
let linkDoMes = '';

export default {
  grupo: 'marketing',
  artigo: 'aprovacao-do-cliente',
  subconta: 'Academia Pulso Forte',
  rota: '#production/client',
  servidor: { store },
  passos: [
    { nome: 'aba-cliente', acao: async page => {
      await semearAprovacao(new URL(page.url()).origin);
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('[data-pd-client-new]').waitFor();
    }, destacar: '[data-pd-client-new]' },
    { nome: 'link-gerado', acao: async page => {
      await page.locator('[data-pd-client-new] button.primary').click();
      await page.locator('.pd-client-made').waitFor();
      linkDoMes = await page.locator('.pd-client-made [data-pd-select]').inputValue();
    }, destacar: '.pd-client-made', espera: 800 },
    { nome: 'como-o-cliente-aprova', acao: async page => {
      await page.locator('[data-pd-client-settings]').scrollIntoViewIfNeeded();
    }, destacar: '[data-pd-client-settings]' },
    { nome: 'link-de-um-conteudo', acao: async page => {
      await irPara(page, '#production/board');
      await page.locator('[data-pd-col="post-aprovacao"] [data-pd-open]').nth(2).click();
      await page.locator('.pd-client-box').waitFor();
      await page.locator('[data-pd-act="client-item"]').click();
      await page.locator('.pd-client-box .pd-client-made').waitFor();
      await page.locator('.pd-client-box').scrollIntoViewIfNeeded();
    }, destacar: '.pd-client-box', espera: 800 },
    { nome: 'pagina-do-cliente', acao: async page => {
      await page.setViewportSize(celular);
      await page.goto(linkDoMes, { waitUntil: 'networkidle' });
      await page.locator('.ca-who input').fill('Marina');
      await page.locator('.ca-who input').press('Tab');
    }, espera: 800 },
    { nome: 'conteudo-aberto', acao: async page => {
      await page.locator('.ca-tile').first().click();
      await page.locator('.ca-viewer[open] .ca-decide').waitFor();
      await semAnimacao(page);
    }, destacar: '.ca-viewer[open] .ca-decide > .ca-decide-row', espera: 800 },
    { nome: 'pedir-ajuste', acao: async page => {
      await page.locator('.ca-viewer[open] .ca-decide > .ca-decide-row button.primary').click();
      await page.locator('.ca-viewer[open] .ca-done').waitFor();
      await page.locator('.ca-viewer[open] .ca-nav button').last().click();
      await page.locator('.ca-viewer[open] .ca-decide > .ca-decide-row button').first().click();
      await page.locator('.ca-viewer[open] .ca-kinds button').nth(2).click();
      await page.locator('.ca-viewer[open] textarea').fill('Troquem o verde por laranja, que é a cor da campanha.');
      await semAnimacao(page);
    }, destacar: '.ca-viewer[open] .ca-decide', espera: 800 },
    { nome: 'quadro-depois', acao: async page => {
      await page.locator('.ca-viewer[open] .ca-decide-row:visible button.primary').click();
      await page.locator('.ca-viewer[open] .ca-done').waitFor();
      await page.setViewportSize({ width: 1440, height: 900 });
      const ws = new URL(linkDoMes).pathname.split('/')[2];
      await page.goto(`${new URL(linkDoMes).origin}/app?workspace=${ws}#production/board`, { waitUntil: 'networkidle' });
      await page.locator('[data-pd-col]').first().waitFor();
      await page.locator('[data-pd-col="post-agendado"]').scrollIntoViewIfNeeded();
    }, destacar: '[data-pd-col="post-agendado"]', espera: 1000 },
  ],
};
