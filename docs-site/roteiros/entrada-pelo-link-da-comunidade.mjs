// Roteiro de prints do artigo cursos/entrada-pelo-link-da-comunidade. Cria uma comunidade pública na Academia Pulso
// Forte, abre o link dela sem sessão no portal (o visitante), pede o link por e-mail (um envio simulado) e abre esse link.
const entregas = [];
let comunidade = '';
const subconta = page => new URL(page.url()).searchParams.get('workspace');

export default {
  grupo: 'cursos',
  artigo: 'entrada-pelo-link-da-comunidade',
  subconta: 'Academia Pulso Forte',
  rota: '#memberships',
  servidor: { portalOptions: { publicOrigin: 'https://app.agenciademo.com.br', from: 'portal@agenciademo.com.br', mailKey: 'demo',
    async request(url, options) { entregas.push(JSON.parse(options.body)); return Response.json({ id: 'demo' }); } } },
  passos: [
    { nome: 'ver-no-portal', acao: async page => {
      const workspace = subconta(page);
      comunidade = await page.evaluate(async ws => (await (await fetch(`/api/action?workspace=${ws}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'save', key: 'communities', data: { name: 'Clube Pulso Forte', visibility: 'public',
          description: 'Treinos, dúvidas e desafios do mês com quem treina na Pulso Forte.' } }) })).json()).id, workspace);
      await page.goto(`${new URL(page.url()).origin}/app?workspace=${workspace}#memberships/community/${comunidade}`, { waitUntil: 'networkidle' });
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('link', { name: 'Ver no portal' }).waitFor();
    }, destacar: 'role=link[name="Ver no portal"]' },
    { nome: 'visitante', acao: async page => {
      await page.goto(`${new URL(page.url()).origin}/portal/${subconta(page)}#comunidade=${comunidade}`, { waitUntil: 'networkidle' });
      await page.getByLabel('Seu nome').fill('Marina Alves');
      await page.getByLabel('Seu e-mail').fill('marina@exemplo.com');
    }, destacar: '.cp-cm-visit-card' },
    { nome: 'confira-o-email', acao: async page => {
      await page.getByRole('button', { name: 'Entrar na comunidade' }).click();
      await page.locator('.cp-cm-visit-sent').waitFor();
    }, destacar: '.cp-cm-visit-card' },
    { nome: 'dentro-da-comunidade', acao: async page => {
      const link = new URL(entregas.at(-1).text.match(/https:\/\/\S+/)[0]);
      await page.goto(`${new URL(page.url()).origin}${link.pathname}?entrada=email${link.hash}`, { waitUntil: 'networkidle' });
      await page.locator('.cp-cm-leave').waitFor();
    } },
  ],
};
