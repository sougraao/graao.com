// Roteiro de prints do artigo marketing/conteudo-automatico. A IA é simulada (servidor.contentStudio e mediaAI): a
// pesquisa, a copy e a imagem da capa saem daqui, sem OpenAI, com assuntos e fontes inventados (domínio exemplo.test).
import sharp from 'sharp';

const fonte = (caminho, titulo) => ({ title: titulo, url: `https://exemplo.test/noticias/${caminho}`, date: '06/12/2026' });
const pauta = (title, nota, extra) => ({ title, signals: 'três veículos e dois perfis grandes falando do assunto', format: 'carrossel', word: '', ...extra,
  score: { novelty: Math.min(25, nota[0]), signal: Math.min(30, nota[1]), audience: Math.min(25, nota[2]), conversation: Math.min(20, nota[3]) } });

const PAUTAS = [
  pauta('Clareamento com carvão ativado volta a viralizar', [24, 26, 22, 16], {
    what: 'Vídeos ensinando a clarear os dentes com carvão ativado somam milhões de visualizações nesta semana.', why: 'Muita gente da cidade pergunta se funciona e se estraga o esmalte.',
    angle: 'O que o carvão faz com o esmalte e o que clareia de verdade', formula: 'mito x verdade', hook: 'O carvão ativado não clareia: ele lixa.',
    sources: [fonte('carvao-ativado-viraliza', 'Portal de Saúde Bucal'), fonte('conselho-alerta-carvao', 'Conselho de Odontologia')], care: 'Não citar marcas nem perfis pelo nome.' }),
  pauta('Escova elétrica ou manual: revisão de estudos sai nesta semana', [20, 22, 20, 14], {
    what: 'Uma revisão de estudos comparou a escova elétrica e a manual na remoção de placa.', why: 'É a dúvida mais comum na recepção da clínica.',
    angle: 'Quando a elétrica vale o preço e quando a manual basta', formula: 'comparação', hook: 'A escova certa é a que você usa direito.',
    sources: [fonte('revisao-escovas', 'Revista de Odontologia')] }),
  pauta('Aparelho invisível cresce entre adultos acima de 30', [18, 20, 22, 11], {
    what: 'Pesquisa do setor mostra mais adultos começando tratamento ortodôntico.', why: 'Conversa direto com a oferta de aparelho invisível da clínica.',
    angle: 'Nunca é tarde para alinhar os dentes', formula: 'história', hook: 'Aos 34, ela decidiu arrumar o sorriso.', format: 'reels',
    sources: [fonte('ortodontia-adultos', 'Jornal da Saúde')] }),
  pauta('Sensibilidade nos dentes aumenta no verão', [14, 18, 20, 10], {
    what: 'Com o calor, cresce a procura por atendimento por sensibilidade a gelado.', why: 'Assunto sazonal e de utilidade.', angle: 'Três causas e o que fazer em casa',
    formula: 'lista', hook: 'Sorvete doeu? Pode ser isso.', sources: [fonte('sensibilidade-verao', 'Portal de Saúde Bucal')] }),
  pauta('Fio dental antes ou depois da escovação?', [10, 14, 18, 12], {
    what: 'Um vídeo de dentista sobre a ordem certa gerou debate nos comentários.', why: 'Dúvida simples e salvável.', angle: 'A ordem importa menos que o hábito',
    formula: 'pergunta', hook: 'Fio antes ou depois? Responde aí.', sources: [fonte('fio-dental-ordem', 'Blog de Odontologia')] })
];

const TEXTOS = {
  'Clareamento com carvão ativado volta a viralizar': {
    hook: 'O carvão ativado não clareia: ele lixa.', goal: 'comentario', word: 'GUIA',
    slides: [
      ['O carvão ativado não clareia: ele lixa', 'Antes de testar a receita do vídeo, veja o que acontece com o seu esmalte.'],
      ['Por que parece funcionar', 'O carvão é abrasivo. Ele tira manchas de fora, mas gasta a camada que protege o dente.'],
      ['O que fica depois', 'Com menos esmalte, o dente mostra mais da camada amarelada de dentro. O efeito é o contrário do que você queria.'],
      ['E a sensibilidade', 'Esmalte gasto não volta. Gelado e doce passam a doer.'],
      ['O que clareia de verdade', 'Gel clareador com acompanhamento, na clínica ou em casa com moldeira feita para você.'],
      ['Quanto tempo dura', 'Com cuidado e retorno a cada seis meses, o resultado se mantém por anos.'],
      ['Quer o guia?', 'Comenta GUIA que a gente manda o guia de cuidados depois do clareamento.']
    ],
    caption: 'Viu o vídeo do carvão ativado e ficou tentado? Antes, entenda o que ele faz com o seu esmalte.\n\nComenta GUIA que a gente manda o guia de cuidados depois do clareamento.\n\nClínica Sorriso Leve · avaliação com hora marcada.'
  },
  'Escova elétrica ou manual: revisão de estudos sai nesta semana': {
    hook: 'A escova certa é a que você usa direito.', goal: 'alcance', word: '',
    slides: [
      ['Elétrica ou manual?', 'Uma revisão de estudos comparou as duas. O resultado surpreende menos do que parece.'],
      ['O que a elétrica faz melhor', 'Tira um pouco mais de placa, principalmente para quem escova rápido.'],
      ['Quando a manual basta', 'Com dois minutos de escovação e a técnica certa, a manual resolve.'],
      ['O que pesa mais', 'Tempo, frequência e fio dental contam mais do que o tipo de escova.'],
      ['Na dúvida', 'Traga a sua escova na próxima consulta: a gente mostra a técnica.']
    ],
    caption: 'A pergunta que mais ouvimos na recepção: vale trocar pela elétrica?\n\nSalve para lembrar na hora de comprar a próxima escova.'
  }
};

function post(candidate) {
  const texto = TEXTOS[candidate.title] || {
    hook: candidate.hook || candidate.title, goal: 'alcance', word: '',
    slides: [[candidate.title, candidate.angle || 'O que muda para você.'], ['O que dizem os estudos', 'Resumo em linguagem simples.'], ['Na prática', 'Três cuidados para começar hoje.'], ['Ficou com dúvida?', 'Manda no direct que a equipe responde.']],
    caption: `${candidate.title}\n\nManda a sua dúvida no direct.`
  };
  return {
    candidate: candidate.id, title: candidate.title, format: candidate.format === 'reels' ? 'reels' : 'carrossel', goal: texto.goal, thesis: candidate.angle || '', hook: texto.hook, hooks: [texto.hook],
    word: texto.word, caption: texto.caption, slides: texto.slides.map(([title, text], index) => ({ title, text, art: index === 0 ? 'Sorriso em luz natural' : '' })),
    sources: candidate.sources?.length ? candidate.sources : PAUTAS.find(row => row.title === candidate.title)?.sources || []
  };
}

/** Imagem da capa: um degradê suave nas cores da clínica, sem texto (como a IA de imagem faria). */
async function imagem() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536"><defs><radialGradient id="a" cx="30%" cy="25%" r="80%"><stop offset="0" stop-color="#ffe7d6"/><stop offset=".55" stop-color="#f4a77c"/><stop offset="1" stop-color="#7a3518"/></radialGradient></defs>
    <rect width="1024" height="1536" fill="url(#a)"/><circle cx="760" cy="420" r="260" fill="#fff" opacity=".18"/><circle cx="300" cy="1100" r="380" fill="#fff" opacity=".08"/></svg>`;
  const webp = await sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer();
  return `data:image/webp;base64,${webp.toString('base64')}`;
}

/** A "foto" da pessoa para a capa: uma ilustração de silhueta, nunca o rosto de alguém de verdade. */
async function retrato() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6d3bb"/><stop offset="1" stop-color="#b9694a"/></linearGradient></defs>
    <rect width="800" height="1000" fill="url(#f)"/><circle cx="400" cy="380" r="150" fill="#fbe6d8"/><path d="M130 1000 C150 720 270 600 400 600 C530 600 650 720 670 1000 Z" fill="#fbe6d8"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** Uma arte de referência da marca (inventada): fundo quente, título grande embaixo, como um post que a clínica já fez. */
async function referencia(cor, titulo) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="${cor}"/><circle cx="540" cy="520" r="300" fill="#fff" opacity=".22"/>
    <text x="80" y="1120" font-family="Arial" font-weight="800" font-size="88" fill="#fff">${titulo}</text><text x="80" y="1250" font-family="Arial" font-size="30" fill="#fff" opacity=".8">@sorrisoleve</text></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export const servidorConteudo = {
  contentStudio: {
    research: async (_conexao, pedido) => ({ radar: { topics: PAUTAS.slice(0, pedido.topics || 5), skipped: [{ title: 'Promoção de clareamento de outra clínica', reason: 'Fala de concorrente.' }],
      notes: 'Semana puxada por vídeos de clareamento caseiro.',
      sources_report: { read: 5, total: 6, failed: [{ source: 'reddit.com/r/odontologia', reason: 'a página não abriu nas duas tentativas' }] } } }),
    write: async (_conexao, pedido) => ({ posts: pedido.candidates.slice(0, pedido.count).map(post) }),
    rewrite: async (_conexao, pedido) => ({ post: { ...pedido.card, caption: `${pedido.card.caption.split('\n\n')[0]}\n\nAgende pelo direct.` } }),
    artPlan: async (_conexao, pedido) => ({ prompts: pedido.slides.map(slide => ({ slide, prompt: 'Soft natural light on a bright smile, warm tones, no text' })) })
  },
  mediaAI: { image: imagem }
};

const preencherPerfil = async page => {
  await page.locator('main [data-ct="section"][data-id="profile"]').first().click();
  const form = page.locator('form[data-ct-form="settings"]');
  await form.locator('textarea[name="about"]').fill('Clínica odontológica de bairro, com avaliação completa e clareamento acompanhado.');
  await form.locator('textarea[name="audience"]').fill('Adultos de 25 a 45 anos que moram ou trabalham perto da clínica.');
  await form.locator('input[name="handle"]').fill('@sorrisoleve');
  await form.locator('input[name="tone"]').fill('próximo, claro, sem termo técnico');
  await form.locator('textarea[name="avoid"]').fill('milagre\ngarantido');
  await form.locator('textarea[name="freebies"]').fill('GUIA: guia de cuidados depois do clareamento');
  await form.locator('textarea[name="terms"]').fill('clareamento dental\nescova de dente\naparelho invisível');
};
const esperar = async (page, seletor, vezes = 20) => {
  for (let i = 0; i < vezes; i++) {
    if (await page.locator(seletor).count()) return;
    await page.waitForTimeout(700);
    await page.reload({ waitUntil: 'networkidle' });
  }
};

export default {
  grupo: 'marketing',
  artigo: 'conteudo-automatico',
  subconta: 'Clínica Sorriso Leve',
  rota: '#marketing/content',
  servidor: servidorConteudo,
  passos: [
    { nome: 'entrevista', acao: async page => {
      await page.locator('main [data-ct="interview"]').first().click();
      await page.locator('dialog[open] input[name="answer"]').fill('@sorrisoleve');
    }, destacar: 'dialog[open] form' },
    { nome: 'estilo-da-arte', acao: async page => {
      await page.locator('dialog[open] .dialog-close, dialog[open] [data-act="close"]').first().click().catch(() => page.keyboard.press('Escape'));
      await page.locator('dialog[open]').waitFor({ state: 'hidden' }).catch(() => {});
      await preencherPerfil(page);
      const form = page.locator('form[data-ct-form="settings"]');
      await form.locator('textarea[name="artStyle"]').fill('Foto editorial em luz natural, tons quentes, muito respiro.');
      await form.locator('textarea[name="artCover"]').fill('Close de um sorriso, título grande no terço de baixo.');
      await form.locator('textarea[name="artNever"]').fill('banco de imagem com gente sorrindo para a câmera\ndente branco demais');
      await form.locator('label.switch-row:has(input[name="paidAuto"])').scrollIntoViewIfNeeded();
    }, destacar: 'form[data-ct-form="settings"] label.switch-row:has(input[name="paidAuto"])' },
    { nome: 'foto-na-capa', acao: async page => {
      await page.locator('form[data-ct-form="settings"] select[name="artPerson"]').selectOption('yes');
      await page.locator('form[data-ct-form="settings"] button.primary').click();
      await page.waitForTimeout(800);
      await page.locator('[data-ct-photo="photos"]').setInputFiles({ name: 'retrato.png', mimeType: 'image/png', buffer: await retrato() });
      await page.locator('.ct-photo').first().waitFor();
      await page.locator('.ct-photos').scrollIntoViewIfNeeded();
    }, destacar: 'form[data-ct-form="settings"] .field-grid:has(.ct-photos)', espera: 800 },
    { nome: 'teste-de-estilo', acao: async page => {
      await page.locator('[data-ct-photo="references"]').setInputFiles({ name: 'referencia-1.png', mimeType: 'image/png', buffer: await referencia('#C2410C', 'Fio dental todo dia') });
      await page.locator('.ct-ref').first().waitFor();
      await page.locator('[data-ct-photo="references"]').setInputFiles({ name: 'referencia-2.png', mimeType: 'image/png', buffer: await referencia('#9A3412', 'Sorriso sem mito') });
      await page.locator('.ct-ref').nth(1).waitFor();
      await page.locator('[data-ct="style-test"]').click();
      await page.locator('.ct-style-actions a[href^="#prancheta"]').waitFor();
      await page.locator('.ct-style-test').scrollIntoViewIfNeeded();
    }, destacar: '.ct-style-test', espera: 800 },
    { nome: 'ligar-automacao', acao: async page => {
      await page.locator('main [data-ct="automation"]').click();
      await page.locator('dialog[open] [data-ct="kit-times"]').click();
      await page.locator('dialog[open] input[name="review"]').check();
    }, destacar: 'dialog[open] form' },
    { nome: 'pesquisa-do-dia', acao: async page => {
      await page.locator('dialog[open] button.primary').click();
      await page.locator('dialog[open]').waitFor({ state: 'hidden' }).catch(() => {});
      await page.locator('main [data-ct="run"][data-step="research"]').first().click();
      await page.waitForTimeout(1500);
      await page.locator('main [data-ct="section"][data-id="research"]').first().click();
      await esperar(page, '.ct-topic');
      await page.locator('main [data-ct="section"][data-id="research"]').first().click();
    }, destacar: '.ct-radar-warn', espera: 800 },
    { nome: 'quadro', acao: async page => {
      // Com os horários do kit, a copy roda às 9h30: aqui ela é pedida na hora, pelo Escrever agora.
      await page.locator('main [data-ct="section"][data-id="board"]').first().click();
      await page.locator('main [data-ct="run"][data-step="write"]').first().click();
      await page.waitForTimeout(1500);
      await esperar(page, '.ct-col:nth-child(2) .ct-card');
      await page.locator('main [data-ct="section"][data-id="board"]').first().click();
    }, destacar: '.ct-col >> nth=1' },
    { nome: 'card-para-aprovar', acao: async page => {
      await page.locator('.ct-col').nth(1).locator('.ct-card').first().click();
    }, destacar: 'dialog[open] .ct-actions' },
    { nome: 'pedir-ajuste', acao: async page => {
      await page.locator('dialog[open] [data-ct="adjust"]').click();
      await page.locator('dialog[open] textarea[name="note"]').fill('Gancho mais curto e sem a palavra lixa');
      await page.locator('dialog[open] .ct-scope input[value="forever"]').check();
      await page.locator('dialog[open] input[name="rule"]').fill('Nunca usar a palavra "lixa" no gancho');
    }, destacar: 'dialog[open] form' },
    { nome: 'arte-pronta', acao: async page => {
      await page.locator('dialog[open] [data-act="close"]').first().click();
      await page.locator('.ct-col').nth(1).locator('.ct-card').first().click();
      await page.locator('dialog[open] [data-ct="move"][data-to="approved"]').click();
      await page.waitForTimeout(1200);
      await page.locator('dialog[open] [data-act="close"]').first().click().catch(() => {});
      await esperar(page, '.ct-col:nth-child(4) .ct-card');
      await page.locator('main [data-ct="section"][data-id="board"]').first().click();
      await page.locator('.ct-col').nth(3).locator('.ct-card').first().click();
      await page.locator('dialog[open] .ct-art-ok').evaluate(el => el.scrollIntoView({ block: 'center' }));
    }, destacar: 'dialog[open] .ct-art-ok', espera: 800 },
    { nome: 'postar', acao: async page => {
      await page.locator('dialog[open] .ct-actions').evaluate(el => el.scrollIntoView({ block: 'end' }));
    }, destacar: 'dialog[open] .ct-actions', espera: 600 },
    { nome: 'anotar-numeros', acao: async page => {
      await page.locator('dialog[open] [data-ct="posted"]').click();
      await page.locator('dialog[open] input[name="link"]').fill('https://www.instagram.com/p/exemplo/');
      await page.locator('dialog[open] details.ct-results-later summary').click();
      await page.locator('dialog[open] input[name="likes"]').fill('84');
      await page.locator('dialog[open] input[name="comments"]').fill('12');
    }, destacar: 'dialog[open] form' },
    { nome: 'revisao-da-semana', acao: async page => {
      await page.locator('dialog[open] form button.primary').click();
      await page.waitForTimeout(800);
      await page.locator('dialog[open] [data-act="close"]').first().click().catch(() => page.keyboard.press('Escape'));
      await page.locator('main [data-ct="section"][data-id="review"]').first().click();
      await page.locator('form[data-ct-form="review"] textarea[name="decisions"]').fill('Mais carrossel de mito x verdade\nTestar postar às 19h');
      await page.locator('.ct-review > section').first().evaluate(el => el.scrollIntoView({ block: 'center' }));
    }, destacar: '.ct-review > section >> nth=0', espera: 600 }
  ]
};
