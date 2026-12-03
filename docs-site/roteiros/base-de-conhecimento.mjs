// Roteiro de prints do artigo ia/base-de-conhecimento. Cada captura parte da Agência Demo recém-semeada.
//
// A demo não tem chave da OpenAI. Para mostrar a busca por significado, o roteiro liga ao app um embedding falso e
// determinístico (cada eixo é um assunto; sinônimos caem no mesmo eixo, como no teste da busca) e uma resposta falsa
// do agente. `embedding.falhar` faz a indexação falhar com a mesma mensagem que o app mostra quando falta a OpenAI
// de quem salvou a base, para o print de "Busca por palavras".
import { readFileSync } from 'node:fs';
import { indexMessages } from '../../knowledge-index.mjs';
import { embeddingModel } from '../../openai.mjs';

const TEXTO = `A avaliação completa custa R$ 150 e dura 60 minutos.
O clareamento é feito em duas sessões de 50 minutos, com intervalo de 7 dias.
Atendemos de segunda a sexta, das 9h às 18h, e aos sábados, das 9h às 13h.
Aceitamos Pix e cartão de crédito em até 6 vezes.`;

// A base maior (mais de 3.000 caracteres, para o agente buscar trechos em vez de receber tudo): a mesma do conjunto
// de 20 perguntas dos testes, com o nome da clínica da demo.
const avaliacao = JSON.parse(readFileSync(new URL('../../test/fixtures/knowledge-eval.json', import.meta.url), 'utf8'));
const TRATAMENTOS = avaliacao.base.sources.map(({ id, ...fonte }) => JSON.parse(JSON.stringify(fonte).replaceAll('Clínica Lúmen', 'Clínica Sorriso Leve')));
const PERGUNTA = 'Qual o valor para branquear os dentes?';

const assuntos = [
  ['preco', 'valor', 'custa', 'custo', 'quanto', 'cobr', 'tabela'],
  ['clare', 'branc', 'branq'],
  ['horar', 'hora', 'abre', 'aberto', 'funcion', 'fecha', 'expedien', 'sabado', 'domingo', 'feriad'],
  ['ender', 'avenid', 'bairro', 'localiz', 'chegar', 'metro', 'perto', 'proxim', 'predio'],
  ['conven', 'plano', 'planos', 'carteir', 'cobertur', 'unimed', 'amil', 'operadora'],
  ['pagam', 'pagar', 'pago', 'paga', 'parcel', 'divid', 'cartao', 'pix', 'boleto', 'dinheir', 'juros', 'credit', 'debit'],
  ['agend', 'marca', 'reserv', 'vaga', 'livre'],
  ['cancel', 'desmarc', 'remarc', 'ausen', 'falt', 'adiar', 'multa', 'taxa']
];
const vetor = texto => {
  const v = assuntos.map(() => 0);
  const palavras = String(texto).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().match(/[a-z0-9]+/g) || [];
  for (const palavra of palavras) assuntos.forEach((radicais, eixo) => { if (radicais.some(r => palavra.startsWith(r))) v[eixo] += 1; });
  return v;
};
const embedding = { falhar: false };
async function embedTexts(textos) {
  if (embedding.falhar) throw new Error(indexMessages.key);
  return { vectors: textos.map(vetor), model: embeddingModel };
}
// O "modelo" da demo responde com a primeira frase do trecho recebido mais parecido com a pergunta.
const parecido = (a, b) => a.reduce((soma, x, i) => soma + x * b[i], 0);
function responder({ retrieved = [], messages = [] }) {
  const pergunta = vetor(messages.at(-1)?.content || '');
  const melhor = retrieved.reduce((atual, item) => (!atual || parecido(pergunta, vetor(item.text)) > parecido(pergunta, vetor(atual.text)) ? item : atual), null);
  return `${(melhor?.text || 'Vou confirmar com a equipe e já te respondo.').split(/(?<=\.)\s/)[0]} Quer agendar uma avaliação?`;
}

// Chamadas à API do app local de dentro da página (mesma origem, sem login na demo).
const api = (page, caminho, corpo) => page.evaluate(async ([caminho, corpo]) => {
  const workspace = new URLSearchParams(location.search).get('workspace');
  const resposta = await fetch(`${caminho}?workspace=${encodeURIComponent(workspace)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo)
  });
  return resposta.json();
}, [caminho, corpo]);
const abrir = async (page, rota) => {
  await page.evaluate(rota => { location.hash = rota; }, rota);
  await page.reload({ waitUntil: 'networkidle' });
};
const cartao = nome => `main .kb-card:has(b:text-is("${nome}"))`;

export default {
  grupo: 'ia',
  artigo: 'base-de-conhecimento',
  subconta: 'Clínica Sorriso Leve',
  rota: '#ai-agents/knowledge',
  servidor: { embedTexts, generateAgentReply: responder },
  passos: [
    { nome: 'bases', destacar: 'main >> text="Nova base" >> nth=0' },
    { nome: 'nome-da-base', acao: async page => {
      await page.locator('main').getByText('Nova base', { exact: true }).first().click();
      await page.locator('main input[name="name"]').fill('Atendimento da clínica');
      await page.locator('main textarea[name="description"]').fill('Preços, horários e formas de pagamento da Clínica Sorriso Leve.');
    }, destacar: 'main input[name="name"]' },
    { nome: 'adicionar-fonte', acao: async page => {
      await page.locator('main').getByText('Adicionar fonte', { exact: true }).click();
      await page.locator('main input[name="title"]').fill('Preços, horários e pagamento');
      await page.locator('main textarea[name="text"]').fill(TEXTO);
    }, destacar: 'main textarea[name="text"]' },
    { nome: 'testar-a-busca', acao: async page => {
      await page.locator('main').getByText('Salvar base', { exact: true }).click();
      await page.waitForTimeout(800);
      await page.locator('main input[name="q"]').fill('Quanto custa a avaliação?');
      await page.locator('main').getByText('Buscar', { exact: true }).click();
      await page.waitForTimeout(800);
      // A tela rola dentro do main, não na janela: leva a busca para o topo para mostrar os trechos.
      await page.locator('main input[name="q"]').evaluate(no => no.scrollIntoView({ block: 'start' }));
    }, espera: 1200, destacar: 'main input[name="q"]' },
    // Lista com as bases indexadas: busca por significado.
    { nome: 'base-indexada', acao: async page => {
      await api(page, '/api/ai/kb-create', { name: 'Tratamentos e convênios', description: 'Preços dos tratamentos, horários, endereço, convênios e políticas da clínica.', sources: TRATAMENTOS });
      await abrir(page, '#ai-agents/knowledge');
      await page.locator(`${cartao('Tratamentos e convênios')} >> text=busca por significado`).waitFor();
    }, destacar: `${cartao('Tratamentos e convênios')} .kb-index` },
    // Uma base que não foi indexada: busca por palavras, com o motivo e o botão Indexar de novo.
    { nome: 'busca-por-palavras', acao: async page => {
      embedding.falhar = true;
      await api(page, '/api/ai/kb-create', { name: 'Políticas de atendimento', description: 'Cancelamentos, atrasos e reembolsos.', sources: [
        { kind: 'text', title: 'Atrasos e faltas', text: 'Atrasos de até 15 minutos são tolerados. Depois disso, a consulta pode ser remarcada para outro dia, sem custo na primeira vez.' }
      ] });
      await abrir(page, '#ai-agents/knowledge');
      await page.locator(`${cartao('Políticas de atendimento')} >> text=Indexar de novo`).waitFor();
      embedding.falhar = false;
    }, destacar: `${cartao('Políticas de atendimento')} .kb-index` },
    // Na aba Atividade do agente, a execução diz que usou a busca por significado. A demo não tem OpenAI conectada,
    // então o chat de teste mostra o aviso "Conecte uma chave da OpenAI…" embaixo: o print guarda só a parte de cima
    // da tela, que tem a Atividade, e o contorno fica por dentro do cartão (o painel corta o que passa da borda).
    { nome: 'atividade', acao: async page => {
      const { state } = await page.evaluate(async () => (await fetch(`/api/state?workspace=${new URLSearchParams(location.search).get('workspace')}`)).json());
      const bases = state.knowledgeBases.filter(base => base.name !== 'Políticas de atendimento').map(base => base.id);
      const { agent } = await api(page, '/api/agents/create', { name: 'Recepção da clínica' });
      const { agent: salvo } = await api(page, '/api/agents/save', { ...agent, bases });
      await api(page, '/api/agents/test', { id: salvo.id, revision: salvo.revision, version: 'draft', messages: [PERGUNTA] });
      await abrir(page, `#ai-agents/agent/${encodeURIComponent(salvo.id)}`);
      await page.locator('main .bui-task-head').first().click();
      await page.addStyleTag({ content: 'main .bui-task.is-open { outline-offset: -3px !important; }' });
    }, espera: 1200, destacar: 'main .bui-task.is-open', recorte: { x: 0, y: 0, width: 1440, height: 560 } },
  ],
};
