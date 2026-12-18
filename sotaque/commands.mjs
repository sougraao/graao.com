// Comandos, frases de controle e escolhas de menu do Sotaque. Tudo aqui é lido antes de qualquer chamada à IA, em
// qualquer estado: "manda por texto" nunca vira fala avaliada, e um menu funciona mesmo sem lista interativa.

/** Sem acento, minúsculo, espaços simples, sem pontuação nas pontas. */
export const plain = text => String(text ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim()
  .replace(/^[\s.,;:!?¡¿"'()*_-]+|[\s.,;:!?¡¿"'()*_-]+$/g, '');

const COMMANDS = {
  menu: ['menu'],
  traduz: ['traduz', 'traduzir', 'traducao', 'traduza'],
  corrige: ['corrige', 'corrigir', 'corrija', 'correcao'],
  devagar: ['devagar', 'mais devagar'],
  texto: ['texto'],
  audio: ['audio'],
  evolucao: ['minha evolucao', 'evolucao'],
  pausar: ['pausar', 'pausa'],
  voltar: ['voltar', 'volta'],
  sair: ['sair'],
  ajuda: ['ajuda', 'help'],
};
const BY_WORD = new Map(Object.entries(COMMANDS).flatMap(([command, words]) => words.map(word => [word, command])));

/** O comando da mensagem inteira, ou null. `tema <assunto>` traz o assunto em `arg`, como foi escrito. */
export function readCommand(text) {
  const said = plain(text);
  if (!said || said.length > 80) return null;
  const topic = /^tema\b[\s:]*/.exec(said);
  if (topic) {
    const original = String(text).trim().replace(/^tema\b[\s:]*/i, '').trim().replace(/[\s.!?]+$/, '');
    return { command: 'tema', arg: original.slice(0, 80) };
  }
  const command = BY_WORD.get(said);
  return command ? { command, arg: '' } : null;
}

// Frases de controle em português. Cada uma pede um verbo de pedido (ou uma negação) junto da palavra-chave, para
// que frases em inglês com "text", "audio" ou "menu" sigam como prática.
const ASK = '(manda|mande|mandar|envia|envie|enviar|responde|responda|responder|fala|fale|prefiro|quero|pode|podia|poderia)';
const INTENTS = [
  ['stop', [
    /\b(para|pare|parar|chega) de (me )?(mandar|enviar|mandando|enviando)\b/,
    /\bnao (quero|me mande|me manda|mande|manda) mais\b(?!\s+(audio|audios|voz)\b)/,
    /\b(cancela|cancelar|cancele) (as |os )?(mensagens|lembretes)\b/,
    /\bme (tira|tire|remove|remova) (daqui|da lista)\b/,
  ]],
  ['format_text', [
    /\b(sem|nada de) audio\b/,
    /^(so|apenas) (por )?(texto|escrito)$/,
    /\bnao (manda|mande|quero|precisa( de)?) (mais )?audio\b/,
    new RegExp(`\\b${ASK}\\b.{0,20}\\b(texto|escrito|por escrito)\\b`),
  ]],
  ['format_audio', [
    new RegExp(`\\b${ASK}\\b.{0,20}\\b(audio|audios|voz)\\b`),
    /^(so|apenas) (por )?(audio|voz)$/,
  ]],
  ['menu', [
    /\b(quero|mostra|mostre|abre|abra|abrir|ver|manda|mande|cade|volta|voltar)\b.{0,12}\bmenu\b/,
  ]],
];

/** 'format_text' | 'format_audio' | 'menu' | 'stop' | null */
export function readIntent(text) {
  const said = plain(text);
  if (!said || said.length > 120) return null;
  for (const [intent, patterns] of INTENTS) {
    if (patterns.some(pattern => pattern.test(said))) return intent;
  }
  return null;
}

const NUMBERS = ['um|uma|primeiro|primeira', 'dois|duas|segundo|segunda', 'tres|terceiro|terceira', 'quatro|quarto|quarta',
  'cinco|quinto|quinta', 'seis|sexto|sexta', 'sete|setimo|setima', 'oito|oitavo|oitava', 'nove|nono|nona', 'dez|decimo|decima'];

/** A opção escolhida (1, 2, …) pelo número, pelo número escrito, pelo ordinal ou pelo texto da opção; senão null. */
export function readChoice(text, options) {
  const said = plain(text).replace(/^(opcao|numero)\s*/, '').replace(/^(n|o|a)\s+(?=\d)/, '');
  if (!said) return null;
  let choice = null;
  const digits = /^(\d{1,2})[.)º°]?$/.exec(said);
  if (digits) choice = Number(digits[1]);
  else {
    const index = NUMBERS.findIndex(words => words.split('|').includes(said));
    if (index >= 0) choice = index + 1;
    else {
      const found = options.findIndex(option => plain(option) === said);
      if (found >= 0) choice = found + 1;
    }
  }
  return choice >= 1 && choice <= options.length ? choice : null;
}

/** Todo menu do bot é texto numerado; a lista interativa, quando existir, é só um extra. */
export const menuText = (title, options) => `${title}\n${options.map((option, index) => `${index + 1}. ${option}`).join('\n')}\nResponda com o número.`;
