// Demonstração local do portal do graao. Execute com node scripts/rede-social-demo.mjs.
// Com --rede, a rede social inteira (login de mentira que aceita qualquer senha, banco em memória) na porta 4179 (ou na de PORT).
import { once } from 'node:events';
import { makeServer } from '../server.mjs';
import { createSqliteStore } from '../storage.mjs';
import { themePresets } from '../ui/community-data.js';

const workspace = 'demo';
const portal = '/api/client-portal/' + workspace;
const loginPreview = process.argv.includes('--login'), redePreview = process.argv.includes('--rede');
const port = redePreview ? Number(process.env.PORT || 4179) : loginPreview ? 4178 : 0;
const rede = redePreview ? await (await import('./rede-previa.mjs')).redePreview() : null;
const platformEnv = rede ? rede.env : loginPreview ? {
  GRAAO_SOCIAL_SUPABASE_URL: process.env.GRAAO_SOCIAL_SUPABASE_URL,
  GRAAO_SOCIAL_SUPABASE_PUBLISHABLE_KEY: process.env.GRAAO_SOCIAL_SUPABASE_PUBLISHABLE_KEY,
} : {};
const deliveries = new Map();
const store = createSqliteStore(':memory:');
const { server } = makeServer({
  store,
  port,
  auth: null,
  allowLocalAccess: true,
  socialScheduler: false,
  pushEnv: {},
  platformEnv,
  r2: null,
  ...rede?.options,
  portalOptions: {
    mailKey: 'local-demo',
    from: 'portal@graao.example',
    publicOrigin: 'https://graao.example',
    async request(_url, options) {
      const { to, text } = JSON.parse(options.body);
      const token = text.match(/#access=([\w-]{43})/)?.[1];
      if (token) deliveries.set(String(to), token);
      return Response.json({ id: 'demo-local' });
    },
  },
});

server.listen(port, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;

async function post(path, body, cookie) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(path + ' (' + response.status + '): ' + (result.error || 'Não foi possível completar a ação.'));
  return { result, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

async function group(name, category, description, preset, related = []) {
  const { tokens } = themePresets.find((theme) => theme.id === preset);
  const { result } = await post('/api/action', { type: 'save', key: 'communities', data: {
    name, category, description, visibility: 'public', memberPosts: true,
    style: 'nostalgic', discussionLayout: 'forum', pattern: 'dots',
    theme: { preset, tokens }, luck: { enabled: true }, related,
  } });
  return result.id;
}

async function invite(email, name) {
  await post(portal + '/admin', { action: 'invite', email, name, sendEmail: true });
  const token = deliveries.get(email);
  if (!token) throw new Error('O convite local não foi gerado.');
  return token;
}

async function member(email, name, city, headline, groups) {
  const token = await invite(email, name);
  const { cookie } = await post(portal + '/exchange', { token });
  if (!cookie) throw new Error('A sessão local não foi iniciada.');
  await post(portal + '/profile', { action: 'save', name, city, headline }, cookie);
  for (const id of groups) await post(portal + '/community/' + id, { action: 'join' }, cookie);
  const { members } = await store.load('portal-' + workspace);
  return { id: members.find((person) => person.email === email).id, cookie };
}

try {
  const vinyl = await group('Clube do Vinil', 'Música', 'Achados em sebos, discos favoritos e recomendações para a vitrola.', 'lavanda');
  const photo = await group('Foto Analógica', 'Arte e design', 'Câmeras, filmes e fotos que valem a espera.', 'menta');
  const social = await group('Clube da Vizinhança', 'Hobbies', 'Um lugar para encontrar gente, trocar ideias num fórum e deixar um recado no perfil de quem você conheceu por aqui.', 'ceu', [vinyl, photo]);
  const laura = await member('laura@exemplo.test', 'Laura Mendes', 'São Paulo, SP', 'Discos, cafés e boas conversas.', [social, vinyl]);
  const rafa = await member('rafa@exemplo.test', 'Rafa Lima', 'São Paulo, SP', 'Coleciono discos e endereços de sebos.', [social, vinyl]);
  const bia = await member('bia@exemplo.test', 'Bia Souza', 'Salvador, BA', 'Fotografia, plantas e passeios a pé.', [social, photo]);
  const mila = await member('mila@exemplo.test', 'Mila Rocha', 'Belo Horizonte, MG', 'Desenho lugares que quero revisitar.', [social]);
  const topic = portal + '/community/' + social;
  const wall = portal + '/wall/' + laura.id;
  const { result } = await post(topic, { action: 'post', title: 'Apresente-se aqui!', body: 'De onde você é e qual comunidade quer encontrar por aqui?' }, laura.cookie);
  const thread = result.community.posts.find((item) => item.title === 'Apresente-se aqui!');
  await post(topic, { action: 'comment', postId: thread.id, body: 'Oi, vizinhança! Quero trocar indicações de sebos em São Paulo.' }, rafa.cookie);
  await post(topic, { action: 'post', title: 'Memórias da internet de antigamente', body: 'O que você sente falta de fazer nas redes sociais?' }, bia.cookie);
  await post(topic, { action: 'post', title: 'O que você ouviu no fim de semana?', body: 'Deixe uma indicação para a próxima roda de música.' }, mila.cookie);
  await post(wall, { action: 'scrap', body: 'Laura, adorei a indicação do sebo. Vamos garimpar no sábado?' }, rafa.cookie);
  await post(wall, { action: 'testimonial', body: 'A Laura sempre lembra dos livros que a gente comentou meses atrás.' }, bia.cookie);
  await post(wall, { action: 'fan' }, mila.cookie);
  platformEnv.GRAAO_SOCIAL_WORKSPACE = workspace;
  platformEnv.GRAAO_SOCIAL_COMMUNITY = social;
  if (rede) await rede.start(base, server);
  else if (loginPreview) {
    console.log('Abra a página de entrada da rede social: ' + base + '/rede-social');
  } else {
    const token = await invite('laura@exemplo.test', 'Laura Mendes');
    console.log('Abra no navegador para entrar como Laura:');
    console.log(base + '/portal/' + workspace + '#access=' + token + '&comunidade=' + social);
  }
  console.log('A demonstração guarda os dados em memória enquanto este processo estiver aberto.');
} catch (error) {
  server.close();
  throw error;
}
