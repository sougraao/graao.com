// Roteiro de prints do artigo cursos/recados-depoimentos-e-fas. Cria na Academia Pulso Forte a comunidade Corrida de
// Domingo (estilo Nostálgico) e a Bazar (com a palavra "golpe" na moderação), membros que deixam recados, um
// depoimento esperando e fãs no perfil da Marina. A aluna Marina entra pelo link que chega ao e-mail (o envio é
// simulado), vê Recados com o número do que chegou, aceita o depoimento, responde a Bia, vira fã dela e deixa um
// depoimento. Por fim, a equipe abre o painel Perfis com o recado que a moderação reteve.
import { correioSimulado } from './correio-simulado.mjs';

const correio = correioSimulado();

let aluna = '', base = '', academia = '', corrida = '';
const subconta = page => new URL(page.url()).searchParams.get('workspace');
const origem = page => new URL(page.url()).origin;

async function chamar(caminho, corpo, cookie) {
  const headers = { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) };
  const resposta = await fetch(base + caminho, corpo === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(corpo) });
  const dados = await resposta.json();
  if (!resposta.ok) throw new Error(`${caminho}: ${resposta.status} ${dados.error || ''}`);
  return { cookie: resposta.headers.get('set-cookie'), corpo: dados };
}

async function semear(page) {
  base = origem(page); academia = subconta(page);
  const portal = `/api/client-portal/${academia}`;
  const salvar = async data => (await chamar(`/api/action?workspace=${academia}`, { type: 'save', key: 'communities', data })).corpo.id;
  const convite = async (email, name) => { await chamar(`${portal}/admin`, { action: 'invite', email, name, sendEmail: true }); return correio.ultimoLink(); };
  const entrar = async (email, name) => (await chamar(`${portal}/exchange`, { token: (await convite(email, name)).split('#access=')[1] })).cookie.split(';')[0];
  corrida = await salvar({ name: 'Corrida de Domingo', visibility: 'public', style: 'nostalgic', theme: { preset: 'ceu' }, pattern: 'dots', category: 'Esportes',
    description: 'O grupo que sai às 7h do parque, faça chuva ou faça sol.' });
  await salvar({ name: 'Bazar da Academia', visibility: 'public', description: 'Compra e venda entre alunos.', moderation: { keywords: 'golpe' } });
  const pessoas = {};
  for (const [nome, email] of [['Marina Alves', 'marina.alves@exemplo.test'], ['Bia Rocha', 'bia.rocha@exemplo.test'], ['Caio Lima', 'caio.lima@exemplo.test'], ['Duda Reis', 'duda.reis@exemplo.test']]) {
    const cookie = await entrar(email, nome);
    await chamar(`${portal}/community/${corrida}`, { action: 'join', answers: [] }, cookie);
    pessoas[nome.split(' ')[0]] = { cookie, id: (await chamar(`${portal}/profile`, undefined, cookie)).corpo.memberId };
  }
  const { Marina, Bia, Caio, Duda } = pessoas;
  const mural = (dono, corpo, cookie) => chamar(`${portal}/wall/${dono}`, corpo, cookie);
  await chamar(`${portal}/profile`, { action: 'save', name: 'Bia Rocha', headline: 'Corredora de rua e fã de treino funcional', city: 'Recife', occupation: 'Nutricionista',
    interests: ['Corrida', 'Funcional'], link: '', wallOpen: true }, Bia.cookie);
  await mural(Bia.id, { action: 'scrap', body: 'Bia, que treino bom ontem! Domingo tem mais.' }, Caio.cookie);
  await mural(Marina.id, { action: 'scrap', body: 'Valeu pela dica do tênis, ficou perfeito!' }, Caio.cookie);
  await mural(Marina.id, { action: 'scrap', body: 'Marina, bora correr domingo? Saio às 7h do portão 2.' }, Bia.cookie);
  await mural(Marina.id, { action: 'testimonial', body: 'A Marina anima qualquer treino. Pontual, parceira e sempre com uma palavra boa.' }, Duda.cookie);
  await mural(Marina.id, { action: 'fan' }, Caio.cookie);
  await mural(Bia.id, { action: 'scrap', body: 'Vendo tênis seminovo, não é golpe, chama no privado.' }, Duda.cookie);
  aluna = `${base}${await convite('marina.alves@exemplo.test', 'Marina Alves')}&comunidade=${corrida}`;
}

export default {
  grupo: 'cursos',
  artigo: 'recados-depoimentos-e-fas',
  subconta: 'Academia Pulso Forte',
  rota: '#memberships',
  servidor: { portalOptions: correio.opcoes },
  passos: [
    { nome: 'recados-com-contador', acao: async page => {
      await semear(page);
      await page.goto(aluna, { waitUntil: 'networkidle' });
      await page.locator('.cp-cm-band [data-recados] .cp-count').waitFor();
    }, destacar: '.cp-cm-band [data-recados]' },
    { nome: 'meu-mural', acao: async page => {
      await page.locator('.cp-cm-band [data-recados]').click();
      await page.locator('[data-wall="testimonial-accept"]').waitFor();
    }, destacar: '.cp-wall-testimonials' },
    { nome: 'aceitar-depoimento', acao: async page => {
      await page.locator('[data-wall="testimonial-accept"]').click();
      await page.locator('.cp-wall-testimonials .cp-public-ok').waitFor();
      await page.evaluate(() => document.activeElement?.blur());
    }, destacar: '.cp-wall-testimonials' },
    { nome: 'responder', acao: async page => {
      await page.locator('.cp-wall-scraps .cp-wall-item', { hasText: 'Bia Rocha' }).locator('[data-wall-reply]').click();
      // Marina's own wall has no scrap box: the box appears once Bia's wall arrives.
      await page.locator('#cp-wall-scrap').waitFor();
      await page.locator('#cp-wall-scrap').fill('Bora! Te encontro no portão 2 às 7h.');
    }, destacar: '[data-wall-form="scrap"]' },
    { nome: 'recado-enviado', acao: async page => {
      await page.getByRole('button', { name: 'Enviar recado' }).click();
      await page.locator('.cp-wall-scraps .cp-public-ok').waitFor();
      await page.evaluate(() => { document.activeElement?.blur(); document.documentElement.scrollTop = 0; });
    }, destacar: '.cp-wall-scraps' },
    { nome: 'virar-fa', acao: async page => {
      await page.locator('[data-wall="fan"]').click();
      await page.locator('[data-wall="fan"][aria-pressed="true"]').waitFor();
      await page.evaluate(() => { document.activeElement?.blur(); document.documentElement.scrollTop = 0; });
    }, destacar: '.cp-wall-fans' },
    { nome: 'escrever-depoimento', acao: async page => {
      await page.locator('#cp-wall-testimonial').fill('A Bia me ensinou a gostar de correr. Paciente, animada e sempre puxando o grupo.');
      await page.getByRole('button', { name: 'Enviar depoimento' }).click();
      await page.locator('.cp-wall-testimonials .cp-public-ok').waitFor();
      await page.evaluate(() => document.activeElement?.blur());
      await page.locator('.cp-wall-testimonials').scrollIntoViewIfNeeded();
    }, destacar: '.cp-wall-testimonials' },
    { nome: 'painel-perfis', acao: async page => {
      await page.goto(`${origem(page)}/app?workspace=${academia}#memberships/communities`, { waitUntil: 'networkidle' });
      await page.locator('[data-wall-mod] .cm-profiles [data-cm="wall-mod"]').first().waitFor();
      await page.locator('[data-wall-mod]').scrollIntoViewIfNeeded();
    }, destacar: '[data-wall-mod] .cm-profiles' }
  ]
};
