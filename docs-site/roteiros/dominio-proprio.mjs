// Roteiro de prints do artigo agencia/dominio-proprio. Cada captura parte da Agência Demo recém-semeada.
// A hospedagem (Vercel) é simulada: nada sai da máquina. O domínio passa por três situações, uma por print:
// esperando o TXT de posse, pronto, e já usado em outro projeto ou outra conta da Vercel.
import { fileURLToPath } from 'node:url';
import { hostingDomains } from '../../white-label.mjs';

const DOMINIO = 'app.agenciademo.com.br';
const LOGO = fileURLToPath(new URL('./arquivos/logo-agencia-demo.png', import.meta.url));
const hospedagem = { situacao: 'txt' };
const resposta = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
const vercelSimulada = async (url, init = {}) => {
  const { situacao } = hospedagem;
  if (url.pathname.endsWith('/config')) return resposta({ misconfigured: situacao !== 'pronto', nameservers: ['ana.ns.exemplo.test'], cnames: situacao === 'pronto' ? ['cname.vercel-dns.com'] : [], aValues: [], recommendedCNAME: [{ rank: 1, value: 'cname.vercel-dns.com.' }] });
  if (url.pathname.endsWith('/verify')) return situacao === 'pronto' ? resposta({ name: DOMINIO, apexName: 'agenciademo.com.br', verified: true }) : resposta({}, 400);
  if (init.method === 'POST') return situacao === 'outro'
    ? resposta({ error: { code: 'domain_already_in_use', message: `The domain "${DOMINIO}" is already in use by one of your projects.` } }, 409)
    : resposta({ name: DOMINIO });
  if (init.method === 'DELETE') return resposta({});
  if (situacao === 'outro') return resposta({ error: { code: 'not_found' } }, 404);
  return resposta(situacao === 'pronto'
    ? { name: DOMINIO, apexName: 'agenciademo.com.br', verified: true }
    : { name: DOMINIO, apexName: 'agenciademo.com.br', verified: false, verification: [{ type: 'TXT', domain: '_vercel.agenciademo.com.br', value: `vc-domain-verify=${DOMINIO},0a1b2c3d4e5f`, reason: 'pending_domain_verification' }] });
};
const form = page => page.locator('main form').filter({ has: page.locator('input[name="primary"]') });
// Clica em Verificar domínio com a hospedagem na situação pedida e espera a resposta aparecer.
const verificar = async (page, situacao, pronto) => {
  hospedagem.situacao = situacao;
  const botao = page.locator('[data-ag-domain-check]');
  await botao.evaluate(no => no.scrollIntoView({ block: 'center' }));
  await botao.click();
  await page.locator('[data-ag-domain-status]').filter({ hasText: pronto }).waitFor();
  await page.locator('[data-ag-domain-status]').evaluate(no => no.scrollIntoView({ block: 'center' }));
};

export default {
  grupo: 'agencia',
  artigo: 'dominio-proprio',
  subconta: 'Clínica Sorriso Leve',
  rota: '#agency/settings/company',
  servidor: { hosting: hostingDomains({ token: 'demo', project: 'prj_demo', fetch: vercelSimulada }) },
  passos: [
    { nome: 'campo-do-dominio', acao: async page => {
      // A marca da agência entra junto, para a tela de entrada do último print sair com ela.
      const f = form(page);
      await f.locator('input[name="logoFile"]').setInputFiles(LOGO);
      await f.locator('input[name="primary"]').fill('#0f766e');
      await f.locator('input[name="primary"]').dispatchEvent('input');
      const campo = f.locator('input[name="domain"]');
      await campo.fill(DOMINIO);
      await campo.evaluate(no => no.scrollIntoView({ block: 'center' }));
    }, destacar: 'main input[name="domain"]' },
    { nome: 'verificar-dominio', acao: async page => {
      await form(page).getByRole('button', { name: 'Salvar dados da empresa' }).click();
      await page.locator('[data-ag-domain-check]').waitFor();
      await verificar(page, 'txt', 'TXT');
    }, destacar: '[data-ag-domain-status]' },
    { nome: 'dominio-pronto', acao: page => verificar(page, 'pronto', 'Pronto'), destacar: '[data-ag-domain-status]' },
    { nome: 'outro-projeto', acao: page => verificar(page, 'outro', 'outro projeto'), destacar: '[data-ag-domain-status]' },
    // A entrada como o cliente vê no domínio da agência: o servidor reconhece o endereço pelo X-Forwarded-Host.
    { nome: 'entrada-com-a-marca', acao: async page => {
      const base = new URL(page.url()).origin;
      await page.context().setExtraHTTPHeaders({ 'X-Forwarded-Host': DOMINIO });
      await page.goto(`${base}/login`, { waitUntil: 'load' });
    }, espera: 2500 },
  ],
};
