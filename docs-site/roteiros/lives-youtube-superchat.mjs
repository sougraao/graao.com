// Roteiro de prints do artigo sites/lives-youtube-superchat. Cada captura parte da Agência Demo recém-semeada.
// O player do YouTube não sai da máquina: as chamadas ao YouTube recebem uma tela escura de player, sem vídeo de terceiros.
const PLAYER = `<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#0f0f0f">
<svg width="68" height="48" viewBox="0 0 68 48"><rect width="68" height="48" rx="12" fill="#ff0000"/><path d="M27 15l18 9-18 9z" fill="#fff"/></svg></body></html>`;

const acao = (page, corpo) => page.evaluate(async corpo => {
  const resposta = await fetch(`/api/action${location.search}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const dados = await resposta.json();
  if (!resposta.ok) throw new Error(`${corpo.type}: ${resposta.status} ${dados.error || ''}`);
  return dados;
}, corpo);
const liveId = page => page.url().match(/#sites\/live\/([^/?]+)/)?.[1];
const secao = async (page, id) => {
  await page.locator(`[data-lv-section="${id}"]`).click();
  await page.locator(`[data-lv-section="${id}"].selected`).waitFor();
};

// Apoios fictícios da demo, lançados à mão (não são testes), para a meta, o ranking e a enquete terem números.
const APOIOS = [['Camila Ribeiro', 50, 'Melhor treino da semana!'], ['Diego Almeida', 20, 'Bora, equipe!'], ['Karina Mendes', 100, 'Quero o plano anual!']];

export default {
  grupo: 'sites',
  artigo: 'lives-youtube-superchat',
  subconta: 'Academia Pulso Forte',
  rota: '#sites/lives',
  passos: [
    { nome: 'lives', acao: async page => {
      await page.route(/youtube(-nocookie)?\.com|ytimg\.com/, rota => rota.fulfill({ status: 200, contentType: 'text/html', body: PLAYER }));
      await page.locator('[data-lv-new]').first().waitFor();
    }, destacar: '[data-lv-new]' },
    { nome: 'nova-live', acao: async page => {
      await page.locator('[data-lv-new]').first().click();
      const d = page.locator('dialog[open]');
      await d.locator('[name="title"]').fill('Aula ao vivo: treino de 20 minutos');
      await d.locator('[name="youtubeUrl"]').fill('https://www.youtube.com/watch?v=aulaPulso01');
      await d.locator('[name="host"]').fill('Equipe Pulso Forte');
    }, destacar: 'dialog[open]' },
    { nome: 'youtube-e-transmissao', acao: async page => {
      await page.locator('dialog[open] button.primary').click();
      await page.waitForURL(/#sites\/live\//);
      await page.locator('.lv-url-box').waitFor();
    }, espera: 1200, destacar: '.lv-url-box' },
    { nome: 'qr-code-na-tela', acao: async page => {
      await secao(page, 'qr');
    }, destacar: '[data-lv-qr-create]' },
    { nome: 'interacoes', acao: async page => {
      const id = liveId(page);
      await acao(page, { type: 'save', key: 'liveSessions', id, data: {
        status: 'live',
        goal: { enabled: true, title: 'Meta da aula', target: 300, unit: 'amount', autoIncludeSuperchats: true, position: 'top-center' },
        ranking: { enabled: true, title: 'Top apoiadores', limit: 3, position: 'top-right', showTotal: true }
      } });
      await acao(page, { type: 'live-poll-save', id, data: { liveId: id, question: 'Qual treino na próxima aula?', options: ['Funcional', 'Mobilidade', 'HIIT'], status: 'open' } });
      await acao(page, { type: 'save', key: 'liveSessions', id, data: { poll: { ...(await page.evaluate(async id => {
        const s = await (await fetch(`/api/state${location.search}`)).json();
        return (s.state || s).liveSessions.find(row => row.id === id).poll;
      }, id)), enabled: true } } });
      for (const [authorName, amount, message] of APOIOS) {
        await acao(page, { type: 'live-superchat-create', id, data: { liveId: id, authorName, amount, message, source: 'manual', test: false } });
      }
      await page.reload({ waitUntil: 'networkidle' });
      await secao(page, 'interactions');
    }, espera: 800 },
    { nome: 'overlays-obs-e-som', acao: async page => {
      await secao(page, 'overlay');
      await page.frameLocator('#lv-ov-preview-iframe').locator('body').waitFor();
      await page.waitForTimeout(1500);
      await page.locator('[data-lv-ov-test="normal"]').click();
    }, espera: 1800, destacar: '.lv-ov-preview-card' },
  ],
};
