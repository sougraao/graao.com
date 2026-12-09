// Roteiro de prints do artigo cursos/personalidade-da-comunidade. Na Academia Pulso Forte, cria três comunidades e
// alguns membros com tópicos e respostas, troca o Clube Pulso Forte para o estilo Nostálgico no editor, mostra a página
// no portal pelos olhos de uma aluna, o depoimento que ela escreve, a aprovação na aba Moderação e os cursos da Academia
// no mesmo visual. As capas são desenhos
// da Agência Demo em roteiros/arquivos.
import { readFileSync } from 'node:fs';
import { correioSimulado } from './correio-simulado.mjs';

// Os membros entram pelo link que chega ao e-mail (o envio é simulado): só ele liga a conta única.
const correio = correioSimulado();

let comunidade = '', aluna = '';
const capa = arquivo => 'data:image/jpeg;base64,' + readFileSync(new URL(`./arquivos/${arquivo}`, import.meta.url)).toString('base64');
const subconta = page => new URL(page.url()).searchParams.get('workspace');
const origem = page => new URL(page.url()).origin;

async function chamar(base, caminho, corpo, cookie) {
  const headers = { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) };
  const resposta = await fetch(base + caminho, corpo === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(corpo) });
  return { cookie: resposta.headers.get('set-cookie'), corpo: await resposta.json() };
}

// Três comunidades, seis membros no Clube, quatro tópicos com respostas e um depoimento já aprovado.
async function semear(page) {
  const base = origem(page), ws = subconta(page), portal = `/api/client-portal/${ws}`;
  const salvar = async data => (await chamar(base, `/api/action?workspace=${ws}`, { type: 'save', key: 'communities', data })).corpo.id;
  const midia = async arquivo => (await chamar(base, `/api/action?workspace=${ws}`, { type: 'save', key: 'files', data: { name: arquivo, data: capa(arquivo) } })).corpo.id;
  const convite = async (email, name) => { await chamar(base, `${portal}/admin`, { action: 'invite', email, name, sendEmail: true }); return correio.ultimoLink(); };
  const entrar = async (email, name) => (await chamar(base, `${portal}/exchange`, { token: (await convite(email, name)).split('#access=')[1] })).cookie.split(';')[0];
  const agir = (grupo, corpo, cookie) => chamar(base, `${portal}/community/${grupo}`, corpo, cookie);
  const curso = async data => (await chamar(base, `/api/action?workspace=${ws}`, { type: 'save', key: 'courses', data: { active: true, ...data } })).corpo.id;
  const aulas = titulos => [{ title: 'Módulo 1', lessons: titulos.map(title => ({ title, kind: 'text', body: 'Conteúdo da aula.' })) }];
  const cursos = [await curso({ name: 'Primeiros 5 km', description: 'Do zero aos 5 km em oito semanas, com três treinos curtos por semana.', coverFileId: await midia('capa-corrida-de-domingo.jpg'), modules: aulas(['Como começar', 'Respiração', 'O primeiro trote']) }),
    await curso({ name: 'Alongamento pós-treino', description: 'Dez minutos para soltar o corpo depois do treino.', modules: aulas(['Pernas', 'Costas']) })];
  comunidade = await salvar({ name: 'Clube Pulso Forte', visibility: 'public', academy: { courses: cursos.map(courseId => ({ courseId })) }, coverFileId: await midia('capa-clube-pulso-forte.jpg'), description: 'Treinos, dúvidas e desafios do mês com quem treina na Pulso Forte.' });
  await salvar({ name: 'Corrida de Rua', visibility: 'public', coverFileId: await midia('capa-corrida-de-domingo.jpg'), description: 'Planilhas, provas e treinos longos de domingo.' });
  await salvar({ name: 'Receitas Fit', visibility: 'public', description: 'Pratos rápidos para antes e depois do treino.' });
  const pessoas = [['bia@exemplo.test', 'Bia Ramos'], ['caio@exemplo.test', 'Caio Lima'], ['duda@exemplo.test', 'Duda Alves'], ['edu@exemplo.test', 'Edu Prado'], ['fe@exemplo.test', 'Fê Costa']];
  const cookies = {};
  for (const [email, name] of pessoas) { cookies[name] = await entrar(email, name); await agir(comunidade, { action: 'join' }, cookies[name]); }
  const canal = (await agir(comunidade, undefined, cookies['Bia Ramos'])).corpo.community.group.channels[0].id;
  const topicos = [['Duda Alves', 'Desafio de dezembro: 20 treinos no mês', 'Quem topa? Marquem aqui cada treino feito.'], ['Caio Lima', 'Melhor horário para treinar perna?', 'Manhã ou fim de tarde, o que funciona para vocês?'],
    ['Edu Prado', 'Dúvida sobre creatina', 'Tomo antes ou depois do treino?'], ['Bia Ramos', 'Apresente-se aqui!', 'Conte seu nome, há quanto tempo treina e qual é a sua meta.']];
  const ids = {};
  for (const [name, title, body] of topicos) ids[title] = (await agir(comunidade, { action: 'post', channelId: canal, title, body }, cookies[name])).corpo.community.posts.find(row => row.title === title)?.id;
  await agir(comunidade, { action: 'comment', postId: ids['Apresente-se aqui!'], body: 'Fê aqui! Treino há dois anos, meta: primeira meia maratona.' }, cookies['Fê Costa']);
  await agir(comunidade, { action: 'comment', postId: ids['Apresente-se aqui!'], body: 'Sou o Caio, voltei a treinar este mês.' }, cookies['Caio Lima']);
  await agir(comunidade, { action: 'comment', postId: ids['Melhor horário para treinar perna?'], body: 'Fim de tarde, rendo muito mais.' }, cookies['Bia Ramos']);
  await agir(comunidade, { action: 'testimonial', body: 'Entrei sem saber nada de musculação e hoje treino com confiança. A turma ajuda muito.' }, cookies['Caio Lima']);
  const equipe = `${portal}/community-admin/${comunidade}`;
  for (const row of (await chamar(base, equipe)).corpo.testimonials || []) await chamar(base, equipe, { action: 'testimonial-approve', testimonialId: row.id });
  aluna = `${base}${await convite('marina@exemplo.test', 'Marina Alves')}&comunidade=${comunidade}`;
}

const configuracoes = async page => {
  await page.goto(`${origem(page)}/app?workspace=${subconta(page)}#memberships/community/${comunidade}`, { waitUntil: 'networkidle' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('[data-cm="tab"][data-id="settings"]').click();
  await page.locator('#ca-look').waitFor();
};

export default {
  grupo: 'cursos',
  artigo: 'personalidade-da-comunidade',
  subconta: 'Academia Pulso Forte',
  rota: '#memberships',
  servidor: { portalOptions: correio.opcoes },
  passos: [
    { nome: 'estilo-e-tema', acao: async page => {
      await semear(page);
      await configuracoes(page);
      await page.locator('.ca-style', { hasText: 'Nostálgico' }).click();
      await page.locator('.ca-preset', { hasText: 'Céu' }).click();
      await page.locator('.ca-pattern', { hasText: 'Bolinhas' }).click();
      await page.locator('#ca-look').evaluate(no => no.scrollIntoView({ block: 'start' }));
    }, destacar: '.ca-styles' },
    { nome: 'personalidade', acao: async page => {
      await page.locator('[name="category"]').selectOption('Esportes');
      for (const nome of ['Corrida de Rua', 'Receitas Fit']) await page.locator('#ca-personality .cp-checkbox', { hasText: nome }).click();
      await page.locator('#ca-personality').evaluate(no => no.scrollIntoView({ block: 'start' }));
    }, destacar: '#ca-personality' },
    { nome: 'forum', acao: async page => {
      await page.locator('#ca-layout').evaluate(no => no.scrollIntoView({ block: 'start' }));
    }, destacar: '#ca-layout fieldset.co-kinds' },
    { nome: 'comunidade-no-portal', acao: async page => {
      await Promise.all([page.waitForResponse(resposta => resposta.request().method() === 'POST'), page.getByRole('button', { name: 'Salvar configurações' }).click()]);
      await page.waitForTimeout(500);
      await page.goto(aluna, { waitUntil: 'networkidle' });
      await page.locator('.cp-cm-band').waitFor();
      await page.locator('[data-cm-public-form="join"] button, [data-cm-public="join"]').first().click().catch(() => {});
      await page.locator('.cp-forum').waitFor();
    } },
    { nome: 'escrever-depoimento', acao: async page => {
      await page.locator('.cp-cm-nav [data-cm-public="tab"][data-value="testimonials"]').click();
      await page.locator('[data-cm-public-form="testimonial"] textarea').fill('Os desafios do mês me fizeram treinar com constância pela primeira vez.');
    }, destacar: '[data-cm-public-form="testimonial"]' },
    { nome: 'aprovar-depoimento', acao: async page => {
      await page.locator('[data-cm-public-form="testimonial"] button[type="submit"]').click();
      await page.waitForTimeout(800);
      await page.goto(`${origem(page)}/app?workspace=${new URL(aluna).pathname.split('/')[2]}#memberships/community/${comunidade}`, { waitUntil: 'networkidle' });
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('[data-cm="tab"][data-id="moderation"]').click();
      await page.locator('[data-cm="mod-testimonial"]').first().waitFor();
    }, destacar: '[data-cm="mod-testimonial"][data-act="approve"]' },
    { nome: 'academia-no-portal', acao: async page => {
      await page.goto(aluna.replace(/#access=[^&]*&/, '#'), { waitUntil: 'networkidle' });
      await page.locator('.cp-cm-nav [data-cm-public="tab"][data-value="academy"]').click();
      await page.locator('.cp-cm-courses').waitFor();
    } },
  ],
};
