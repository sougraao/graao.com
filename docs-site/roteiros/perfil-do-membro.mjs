// Roteiro de prints do artigo cursos/perfil-do-membro. Cria comunidades na Academia Pulso Forte e na Clínica Sorriso
// Leve, membros com publicações e o perfil da Bia; a aluna Marina entra pelo link, edita "Meu perfil", abre o perfil da
// Bia pelo nome, abre "Minhas comunidades" e passa para a comunidade da outra subconta sem pedir o link de novo.
// O R2 é simulado só para o botão "Trocar foto" aparecer (nenhuma foto é enviada). As capas das comunidades são
// desenhos da Agência Demo em roteiros/arquivos. Os membros entram pelo link que chega ao e-mail (o envio é simulado):
// só ele liga a conta única.
import { readFileSync } from 'node:fs';
import { correioSimulado } from './correio-simulado.mjs';

const correio = correioSimulado();

let clube = '', aluna = '', base = '', academia = '', corrida = '';
const capa = arquivo => 'data:image/jpeg;base64,' + readFileSync(new URL(`./arquivos/${arquivo}`, import.meta.url)).toString('base64');
const subconta = page => new URL(page.url()).searchParams.get('workspace');
const origem = page => new URL(page.url()).origin;

async function chamar(base, caminho, corpo, cookie) {
  const headers = { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) };
  const resposta = await fetch(base + caminho, corpo === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(corpo) });
  return { cookie: resposta.headers.get('set-cookie'), corpo: await resposta.json() };
}

async function semear(page) {
  base = origem(page); academia = subconta(page);
  const clinica = (await chamar(base, '/api/workspaces')).corpo.workspaces.find(w => w.name === 'Clínica Sorriso Leve').id;
  const portal = ws => `/api/client-portal/${ws}`;
  const salvar = async (ws, data) => (await chamar(base, `/api/action?workspace=${ws}`, { type: 'save', key: 'communities', data })).corpo.id;
  const midia = async (ws, arquivo) => (await chamar(base, `/api/action?workspace=${ws}`, { type: 'save', key: 'files', data: { name: arquivo, data: capa(arquivo) } })).corpo.id;
  const convite = async (ws, email, name) => { await chamar(base, `${portal(ws)}/admin`, { action: 'invite', email, name, sendEmail: true }); return correio.ultimoLink(); };
  const entrar = async (ws, email, name) => (await chamar(base, `${portal(ws)}/exchange`, { token: (await convite(ws, email, name)).split('#access=')[1] })).cookie.split(';')[0];
  const agir = (ws, grupo, corpo, cookie) => chamar(base, `${portal(ws)}/community/${grupo}`, corpo, cookie);
  clube = await salvar(academia, { name: 'Clube Pulso Forte', visibility: 'public', coverFileId: await midia(academia, 'capa-clube-pulso-forte.jpg'), description: 'Treinos, dúvidas e desafios do mês com quem treina na Pulso Forte.' });
  corrida = await salvar(academia, { name: 'Corrida de Domingo', visibility: 'public', coverFileId: await midia(academia, 'capa-corrida-de-domingo.jpg'), style: 'nostalgic', theme: { preset: 'ceu' }, pattern: 'dots', category: 'Esportes',
    luck: { enabled: true, phrases: [] }, related: [clube], description: 'O grupo que sai às 7h do parque, faça chuva ou faça sol.' });
  const sorriso = await salvar(clinica, { name: 'Sorriso em Dia', visibility: 'public', description: 'Dicas de cuidado e as novidades da clínica.' });
  const bia = await entrar(academia, 'bia.rocha@exemplo.test', 'Bia Rocha');
  const caio = await entrar(academia, 'caio.lima@exemplo.test', 'Caio Lima');
  const marina = await entrar(academia, 'marina.alves@exemplo.test', 'Marina Alves');
  const marinaNaClinica = await entrar(clinica, 'marina.alves@exemplo.test', 'Marina Alves');
  for (const [ws, grupo, cookie] of [[academia, clube, bia], [academia, clube, caio], [academia, clube, marina], [academia, corrida, bia], [academia, corrida, marina], [clinica, sorriso, marinaNaClinica]])
    await agir(ws, grupo, { action: 'join', answers: [] }, cookie);
  await chamar(base, `${portal(academia)}/profile`, { action: 'save', name: 'Bia Rocha', headline: 'Corredora de rua e fã de treino funcional', city: 'Recife', occupation: 'Nutricionista',
    interests: ['Corrida', 'Funcional', 'Alimentação'], link: 'https://biarocha.exemplo.test', wallOpen: true }, bia);
  const canal = (await agir(academia, clube, undefined, bia)).corpo.community.group.channels[0].id;
  const publicacao = (await agir(academia, clube, { action: 'post', channelId: canal, title: '', body: 'Quem topa o desafio de 30 dias de prancha? Começo segunda!', link: '', poll: [] }, bia)).corpo.community.posts[0].id;
  await agir(academia, clube, { action: 'comment', postId: publicacao, body: 'Tô dentro! Vou registrar aqui todo dia.' }, caio);
  aluna = `${base}${await convite(academia, 'marina.alves@exemplo.test', 'Marina Alves')}&comunidade=${clube}`;
}

export default {
  grupo: 'cursos',
  artigo: 'perfil-do-membro',
  subconta: 'Academia Pulso Forte',
  rota: '#memberships',
  servidor: { r2: { put: async () => {}, remove: async () => {}, downloadUrl: key => `https://r2.exemplo.test/${key}` }, portalOptions: correio.opcoes },
  passos: [
    { nome: 'entrar-no-perfil', acao: async page => {
      await semear(page);
      await page.goto(aluna, { waitUntil: 'networkidle' });
      await page.locator('.cp-cm-side .cp-cm-me').waitFor();
    }, destacar: '.cp-cm-side .cp-cm-me' },
    { nome: 'meu-perfil', acao: async page => {
      await page.locator('.cp-cm-side a[href="#perfil=eu"]').click();
      await page.locator('[data-profile-form]').waitFor();
      await page.getByLabel('Frase curta').fill('Aprendendo a correr aos 40');
      await page.getByLabel('Cidade').fill('Olinda');
      await page.getByLabel('O que você faz').fill('Arquiteta');
      await page.getByLabel('Interesses').fill('Corrida, Yoga');
      await page.getByRole('button', { name: 'Salvar perfil' }).click();
      await page.locator('.cp-public-ok').waitFor();
      await page.evaluate(() => { document.activeElement?.blur(); document.documentElement.scrollTop = 0; });
    }, destacar: '.cp-profile-photo' },
    { nome: 'perfil-de-outro-membro', acao: async page => {
      await page.locator('[data-portal-public="profile-back"]').click();
      await page.locator('.cp-post-who a.cp-person', { hasText: 'Bia Rocha' }).click();
      await page.locator('.cp-profile-head').waitFor();
    }, destacar: '.cp-profile-groups' },
    { nome: 'minhas-comunidades', acao: async page => {
      await page.locator('[data-portal-public="profile-back"]').click();
      await page.locator('.cp-cm-side [data-switcher] summary').click();
      await page.locator('.cp-cm-side [data-portal-public="switch"]').waitFor();
    }, destacar: '.cp-cm-side .cp-switcher' },
    { nome: 'trocar-de-comunidade', acao: async page => {
      await page.locator('.cp-cm-side [data-portal-public="switch"]', { hasText: 'Sorriso em Dia' }).click();
      await page.waitForURL(/#comunidade=/);
      await page.locator('.cp-cm-composer').waitFor();
    } },
    { nome: 'perfil-no-nostalgico', acao: async page => {
      await page.goto(`${base}/portal/${academia}#comunidade=${corrida}`, { waitUntil: 'networkidle' });
      await page.locator('.cp-cm[data-style="nostalgic"] .cp-cm-grid').waitFor();
      await page.locator('.cp-cm-grid a.cp-person', { hasText: 'Bia' }).click();
      await page.locator('.cp-profile-cols').waitFor();
    } },
  ],
};
