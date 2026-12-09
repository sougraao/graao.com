// Roteiro de prints do artigo marketing/producao. A equipe (Bia e Caio) e os títulos são inventados.
const EQUIPE = [['Bia', 'Lima', 'Redação'], ['Caio', 'Reis', 'Design']];

/** Dá nome ao dono da Agência Demo e cria as duas pessoas da equipe (usuários de agência, com a Produção por herança). */
export async function criarEquipe(base) {
  const { agency } = await (await fetch(`${base}/api/agency`)).json();
  if (agency.profile?.name !== 'Ana Souza') {
    await fetch(`${base}/api/agency/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'profile', data: { first: 'Ana', last: 'Souza', email: 'ana@agenciademo.exemplo.test', phone: '' } }) });
  }
  for (const [first, last] of EQUIPE) {
    if (agency.users.some(u => u.first === first && u.last === last)) continue;
    const r = await fetch(`${base}/api/agency/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'save', key: 'users', data: { first, last, email: `${first.toLowerCase()}@agenciademo.exemplo.test`, phone: '', role: 'Agency User', accounts: [], permissions: [], permissionMode: 'inherit' } }) });
    if (!r.ok) throw new Error(`Não foi possível criar ${first} ${last} (${r.status}).`);
  }
}

/** Move uma demanda de etapa pela API, como o arrastar do quadro. */
async function mover(page, id, from, to) {
  const ok = await page.evaluate(async ({ id, from, to }) => {
    const workspace = new URLSearchParams(location.search).get('workspace');
    const r = await fetch(`/api/action?workspace=${workspace}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'demand-move', id, data: { from, to } }) });
    return r.ok;
  }, { id, from, to });
  if (!ok) throw new Error(`Não foi possível mover a demanda ${id}.`);
}

const irPara = async (page, hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(800); };

export default {
  grupo: 'marketing',
  artigo: 'producao',
  subconta: 'Clínica Sorriso Leve',
  rota: '#production/team',
  passos: [
    { nome: 'equipe', acao: async page => {
      await criarEquipe(new URL(page.url()).origin);
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('[data-pd-team]').waitFor();
      await page.locator('select[name="flow-post:post-redacao"]').selectOption({ label: 'Bia Lima' });
      await page.locator('select[name="flow-post:post-design"]').selectOption({ label: 'Caio Reis' });
      await page.locator('[data-pd-team] button.primary').click();
      await page.waitForTimeout(800);
    }, destacar: '.pd-team-flow' },
    { nome: 'nova-demanda', acao: async page => {
      await irPara(page, '#production/board');
      await page.locator('[data-pd-act="new"]').first().click();
      await page.locator('dialog[open] [name="title"]').fill('Carrossel: 5 mitos do clareamento');
      await page.locator('dialog[open] [name="briefing"]').fill('Um mito por cartão, com a resposta da dentista. Tom leve e confiável.\nFechar com o convite para agendar a avaliação.');
    }, destacar: 'dialog[open] form' },
    { nome: 'planejar-o-mes', acao: async page => {
      await page.locator('dialog[open] button.primary').click();
      await page.locator('dialog[open]').waitFor({ state: 'hidden' }).catch(() => {});
      await page.keyboard.press('Escape');
      await irPara(page, '#production/plan');
      for (const dia of ['2', '4']) await page.locator(`[data-pd-plan] input[name="weekday"][value="${dia}"]`).check({ force: true });
      await page.waitForTimeout(600);
      await page.locator('.pd-preview').scrollIntoViewIfNeeded();
    }, destacar: '.pd-preview', espera: 800 },
    { nome: 'quadro', acao: async page => {
      await page.locator('[data-pd-act="plan-create"]').click();
      await page.waitForTimeout(1200);
      await irPara(page, '#production/board');
      const ids = await page.locator('[data-pd-drag]').evaluateAll(cards => cards.map(c => c.dataset.pdDrag));
      await mover(page, ids[0], 'post-pauta', 'post-redacao');
      await mover(page, ids[1], 'post-pauta', 'post-redacao');
      await mover(page, ids[2], 'post-pauta', 'post-redacao');
      await mover(page, ids[2], 'post-redacao', 'post-design');
      await mover(page, ids[3], 'post-pauta', 'post-redacao');
      await mover(page, ids[3], 'post-redacao', 'post-design');
      await mover(page, ids[3], 'post-design', 'post-revisao');
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('[data-pd-col]').first().waitFor();
    }, espera: 1000 },
    { nome: 'painel-da-demanda', acao: async page => {
      await page.locator('[data-pd-col="post-redacao"] [data-pd-open]').first().click();
      await page.locator('.pd-panel').waitFor();
    }, destacar: '.pd-panel .pd-actionbar', espera: 800 },
    { nome: 'checklist', acao: async page => {
      for (const item of ['Separar as 5 fotos do consultório', 'Revisar os mitos com a dentista', 'Conferir as cores da marca']) {
        await page.locator('#pd-check-text').fill(item);
        await page.keyboard.press('Enter');
        await page.locator('.pd-check-item', { hasText: item }).waitFor();
      }
      await page.locator('.pd-check-item input').first().check();
      await page.locator('.pd-check-count', { hasText: '1/3' }).waitFor();
      await page.locator('.pd-panel .pd-checklist').scrollIntoViewIfNeeded();
    }, destacar: '.pd-panel .pd-checklist', espera: 800 },
  ],
};
