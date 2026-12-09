// Gera as páginas Gatilhos e Ações da documentação a partir do catálogo do editor de workflows
// (ui/workflow-data.js), para que a doc mostre exatamente os nomes que aparecem na tela.
// Uso: node docs-site/scripts/catalogo-automacoes.mjs   (rodar de novo sempre que o catálogo mudar)
// O trecho entre os marcadores TRECHO_INICIO e TRECHO_FIM (passo a passo e prints) é escrito à mão e passa
// intacto de uma geração para a outra; o envio de prints troca os hashes dentro dele.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// MDX lê { } como código e < como tag: variáveis {{...}} viram código em linha; o resto é escapado.
export const textoMdx = valor => String(valor ?? '')
  .replace(/\s+/g, ' ').trim()
  .split(/(\{\{[^}]*\}\})/)
  .map(parte => parte.startsWith('{{') ? `\`${parte}\`` : parte.replace(/[{}<>]/g, ch => `\\${ch}`).replace(/\|/g, '\\|'))
  .join('');

export const TRECHO_INICIO = '{/* Início do trecho escrito à mão: o gerador mantém tudo até o fim do trecho. */}';
export const TRECHO_FIM = '{/* Fim do trecho escrito à mão. */}';

// O trecho escrito à mão de uma página já gerada, com os marcadores; vazio quando não há.
export function trechoManual(texto = '') {
  const inicio = texto.indexOf(TRECHO_INICIO), fim = texto.indexOf(TRECHO_FIM);
  return inicio >= 0 && fim > inicio ? texto.slice(inicio, fim + TRECHO_FIM.length) : '';
}

export function paginaCatalogo({ titulo, descricao, intro, coluna, grupos, manual = '' }) {
  const imports = [
    /<Steps>/.test(manual) && "import { Steps } from '@astrojs/starlight/components';",
    /<Print /.test(manual) && "import Print from '../../../components/Print.astro';",
  ].filter(Boolean);
  const linhas = [
    '---', `title: ${JSON.stringify(titulo)}`, `description: ${JSON.stringify(descricao)}`, 'sidebar:', `  order: ${titulo === 'Gatilhos' ? 2 : 3}`, '---', '',
    ...(imports.length ? [...imports, ''] : []),
    '{/* Gerado por docs-site/scripts/catalogo-automacoes.mjs a partir de ui/workflow-data.js. Não edite à mão fora do trecho marcado. */}', '',
    intro, '',
    ...(manual ? [manual, ''] : []),
  ];
  for (const grupo of grupos) {
    if (!grupo.items.length) continue;
    linhas.push(`## ${textoMdx(grupo.group)}`, '', `| ${coluna} | Para que serve |`, '| --- | --- |');
    for (const item of grupo.items) {
      // Um nó substituído sai do menu de adicionar, mas segue funcionando nos fluxos que já o usam.
      const novo = item.replacedBy && grupos.flatMap(g => g.items).find(outro => outro.type === item.replacedBy);
      const aviso = novo ? ` Substituída por **${textoMdx(novo.label)}**: não aparece mais em Adicionar ação e continua funcionando nos fluxos que já a usam.` : '';
      linhas.push(`| **${textoMdx(item.label)}** | ${textoMdx(item.description || item.help || '')}${aviso} |`);
    }
    linhas.push('');
  }
  return linhas.join('\n');
}

async function gerar() {
  const { triggerCatalog, actionCatalog } = await import('../../ui/workflow-data.js');
  const docs = new URL('../src/content/docs/automacoes/', import.meta.url);
  const manual = async arquivo => trechoManual(await readFile(new URL(arquivo, docs), 'utf8').catch(() => ''));
  await writeFile(new URL('gatilhos.mdx', docs), paginaCatalogo({
    manual: await manual('gatilhos.mdx'),
    titulo: 'Gatilhos', coluna: 'Gatilho',
    descricao: 'Todos os eventos que podem iniciar um workflow no graao, agrupados como no editor.',
    intro: 'O gatilho é o evento que inicia o workflow. A lista abaixo segue os grupos do editor de workflows. Os grupos que começam com "Apps" vêm dos conectores e só aparecem depois que o app é conectado.',
    grupos: triggerCatalog,
  }));
  await writeFile(new URL('acoes.mdx', docs), paginaCatalogo({
    manual: await manual('acoes.mdx'),
    titulo: 'Ações', coluna: 'Ação',
    descricao: 'Todas as ações que um workflow do graao pode executar, agrupadas como no editor.',
    intro: 'A ação é o que o workflow faz depois do gatilho: enviar uma mensagem, mudar um contato, chamar a IA, esperar. A lista abaixo segue os grupos do editor de workflows.',
    grupos: actionCatalog,
  }));
  console.log(`Catálogo gerado: ${triggerCatalog.reduce((n, g) => n + g.items.length, 0)} gatilhos e ${actionCatalog.reduce((n, g) => n + g.items.length, 0)} ações.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await gerar();
