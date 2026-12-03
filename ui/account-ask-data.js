// Pergunte ao <subconta>: o nome do chat com IA da subconta e os textos da tela dele. Serve ao navegador (app.js) e ao
// servidor (account-ask.mjs), para o título ser o mesmo nos dois lados.

export const askTitle = name => `Pergunte ao ${String(name ?? '').trim() || 'assistente'}`;

// Sugestões da tela inicial, só dos módulos que a pessoa abre (modules null = todos).
const PROMPTS = [
  ['contacts', 'Quantos contatos entraram neste mês?'],
  ['opportunities', 'Quais oportunidades abertas valem mais?'],
  ['calendars', 'O que tenho na agenda nos próximos 7 dias?'],
  ['payments', 'Quanto recebemos neste mês e o que está vencido?'],
  ['conversations', 'Quais mensagens ainda não foram lidas?'],
  ['reputation', 'Como estão as avaliações?']
];
export const SUMMARY_PROMPT = 'Faça um resumo desta subconta.';

export function askPrompts(modules) {
  const prompts = PROMPTS.filter(([module]) => modules == null || modules.includes(module)).map(([, text]) => text).slice(0, 4);
  return prompts.length < 4 ? [...prompts, SUMMARY_PROMPT] : prompts;
}

/** Os textos do componente de chat (ui/graao-chat.js) para uma subconta. */
export function askLabels({ name, modules }) {
  const clean = String(name ?? '').trim() || 'Subconta';
  return {
    name: clean,
    ask: askTitle(clean),
    placeholder: 'Pergunte sobre os dados desta subconta…',
    prompts: askPrompts(modules),
    empty: 'Suas conversas aparecem aqui. Só você as vê.',
    thread: 'Conversa com a IA',
    disclaimer: 'A IA pode cometer erros. Confira informações importantes nos módulos da subconta.',
    hint: 'Como a IA deve responder ou o que deve considerar sobre esta subconta?',
    local: 'Usando o Assistente local com os dados desta subconta. Para respostas da OpenAI, o dono da agência precisa conectar a chave dele.',
    deleteAll: 'Isso vai remover todas as suas conversas salvas nesta subconta.',
    loadError: 'Não foi possível carregar o chat com IA.',
    skills: 'Habilidades permitem que a IA execute tarefas avançadas sob demanda com prompts especializados ou arquivos',
    example: 'Ex.: Responda de forma objetiva e destaque o que precisa de atenção hoje.',
    exportName: 'conversas.json'
  };
}
