// Roteiro de prints do artigo marketing/publicar-no-tiktok. O TikTok é simulado: as chaves são de mentira e as
// chamadas a open.tiktokapis.com respondem daqui, com uma conta de exemplo. Nada sai para o TikTok de verdade.
import { useFetch } from '../../social-providers.mjs';

const CONTA = { creator_nickname: 'Sorriso Leve', creator_username: 'sorrisoleve.exemplo', creator_avatar_url: '',
  privacy_level_options: ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'],
  comment_disabled: false, duet_disabled: false, stitch_disabled: true, max_video_post_duration_sec: 600 };
const VIDEO = 'https://cdn.exemplo.test/sorriso-leve/clareamento.mp4';

/** Liga o TikTok simulado neste processo (chaves de mentira e respostas da API). */
export function tiktokSimulado() {
  Object.assign(process.env, { TIKTOK_CLIENT_KEY: 'chave-demo', TIKTOK_CLIENT_SECRET: 'segredo-demo' });
  const json = body => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  useFetch((url, init) => {
    const u = new URL(url);
    if (u.host !== 'open.tiktokapis.com') return fetch(url, init);
    if (u.pathname === '/v2/oauth/token/') return json({ access_token: 'token-demo', refresh_token: 'refresh-demo', open_id: 'demo-tiktok', expires_in: 86400 });
    if (u.pathname === '/v2/user/info/') return json({ data: { user: { display_name: 'Sorriso Leve' } } });
    if (u.pathname === '/v2/post/publish/creator_info/query/') return json({ data: CONTA, error: { code: 'ok' } });
    return json({ data: { publish_id: 'demo' }, error: { code: 'ok' } });
  });
}

/** Conecta a conta simulada na subconta, pelo mesmo caminho do login (início, retorno e escolha da conta). */
export async function conectarTiktok(base, workspace) {
  const q = path => `${base}${path}?workspace=${workspace}`;
  const inicio = await fetch(q('/api/social/connect/tiktok'), { redirect: 'manual' });
  const state = new URL(inicio.headers.get('location')).searchParams.get('state');
  const retorno = await (await fetch(`${base}/api/social/callback/tiktok?code=demo&state=${state}`)).text();
  const requestId = retorno.match(/"requestId":"([^"]+)"/)?.[1];
  const r = await fetch(q('/api/social/attach'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId, picks: [0] }) });
  if (!r.ok) throw new Error(`Não foi possível conectar o TikTok simulado (${r.status}).`);
}

const dialogo = page => page.locator('dialog[open]');

export default {
  grupo: 'marketing',
  artigo: 'publicar-no-tiktok',
  subconta: 'Clínica Sorriso Leve',
  rota: '#marketing',
  passos: [
    { nome: 'conta-conectada', acao: async page => {
      tiktokSimulado();
      const atual = new URL(page.url());
      await conectarTiktok(atual.origin, atual.searchParams.get('workspace'));
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('main [data-sp-view="accounts"]').first().click();
    }, destacar: 'main .sp-net:has-text("TikTok")', espera: 1000 },
    { nome: 'novo-post', acao: async page => {
      await page.locator('main button:has-text("Novo post")').first().click();
      const d = dialogo(page);
      await d.locator('label.sp-pick:has-text("Sorriso Leve") input').check({ force: true });
      await d.locator('textarea[name="summary"]').fill('Clareamento sem sensibilidade: veja como funciona em 30 segundos. Agende sua avaliação pelo link da bio. #sorriso #clareamento');
      await d.locator('input[name="mediaUrl"]').fill(VIDEO);
      await d.locator('button[data-sp-add-url]').click();
      await d.locator('#sp-tiktok select[name="ttPrivacy"]:not([disabled])').waitFor();
      await d.locator('#sp-tiktok').scrollIntoViewIfNeeded();
    }, destacar: 'dialog[open] #sp-tiktok' },
    { nome: 'privacidade-e-interacoes', acao: async page => {
      const d = dialogo(page);
      await d.locator('select[name="ttPrivacy"]').selectOption('PUBLIC_TO_EVERYONE');
      await d.locator('input[name="ttComments"]').check({ force: true });
      await d.locator('input[name="ttDuet"]').check({ force: true });
    }, destacar: 'dialog[open] #sp-tiktok' },
    { nome: 'conteudo-comercial', acao: async page => {
      const d = dialogo(page);
      await d.locator('input[name="ttCommercial"]').check({ force: true });
      await d.locator('input[name="ttYourBrand"]').check({ force: true });
      await d.locator('.sp-tt-brand').scrollIntoViewIfNeeded();
    }, destacar: 'dialog[open] .sp-tt-brand' },
  ],
};
