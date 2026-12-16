import assert from 'node:assert/strict';
import { test } from 'node:test';
import { menuText, readChoice, readCommand, readIntent } from '../sotaque/commands.mjs';

test('comando: aceita variações', () => {
  assert.deepEqual(readCommand('MENU'), { command: 'menu', arg: '' });
  assert.deepEqual(readCommand(' menú '), { command: 'menu', arg: '' });
  assert.deepEqual(readCommand('Traduz'), { command: 'traduz', arg: '' });
  assert.deepEqual(readCommand('minha evolução'), { command: 'evolucao', arg: '' });
  assert.deepEqual(readCommand('minha evolucao'), { command: 'evolucao', arg: '' });
  assert.deepEqual(readCommand('Áudio!'), { command: 'audio', arg: '' });
  for (const [said, command] of [['corrige', 'corrige'], ['devagar', 'devagar'], ['texto', 'texto'], ['pausar', 'pausar'],
    ['voltar', 'voltar'], ['sair', 'sair'], ['ajuda', 'ajuda'], ['Traduzir', 'traduz']]) {
    assert.equal(readCommand(said)?.command, command, said);
  }
  assert.equal(readCommand('I want the menu of the restaurant'), null);
  assert.equal(readCommand('menu please'), null);
  assert.equal(readCommand(''), null);
  assert.equal(readCommand(null), null);
});

test('comando: tema com assunto', () => {
  assert.deepEqual(readCommand('tema entrevista de emprego'), { command: 'tema', arg: 'entrevista de emprego' });
  assert.deepEqual(readCommand('Tema:  Viagem '), { command: 'tema', arg: 'Viagem' });
  assert.deepEqual(readCommand('tema'), { command: 'tema', arg: '' });
});

test('intenção: frases de controle não viram prática', () => {
  const cases = [
    ['manda por texto', 'format_text'],
    ['prefiro texto, por favor', 'format_text'],
    ['sem áudio por favor', 'format_text'],
    ['pode mandar áudio', 'format_audio'],
    ['responde em áudio', 'format_audio'],
    ['quero o menu', 'menu'],
    ['para de me mandar mensagem', 'stop'],
    ['não manda mais áudio', 'format_text'],
    ['não quero mais áudio', 'format_text'],
    ['não quero mais', 'stop'],
    ['não quero mais receber mensagens', 'stop'],
  ];
  for (const [said, intent] of cases) assert.equal(readIntent(said), intent, said);
  assert.equal(readIntent('I want to text my friend'), null);
  assert.equal(readIntent('I sent an audio to my boss yesterday'), null);
  assert.equal(readIntent('My favourite menu is pasta'), null);
  assert.equal(readIntent('So I recorded an audio for you'), null);
  assert.equal(readIntent('Me and my friend wrote a text'), null);
  assert.equal(readIntent('só texto'), 'format_text');
  assert.equal(readIntent('só áudio'), 'format_audio');
  assert.equal(readIntent(''), null);
});

test('escolha: número, ordinal escrito e texto', () => {
  const options = ['Iniciante', 'Intermediário', 'Avançado'];
  for (const said of ['2', '2.', ' 2) ', 'dois', 'Dois', 'segundo', 'opção 2', 'intermediario', 'Intermediário']) {
    assert.equal(readChoice(said, options), 2, said);
  }
  assert.equal(readChoice('um', options), 1);
  assert.equal(readChoice('três', options), 3);
  assert.equal(readChoice('terceira', options), 3);
  assert.equal(readChoice('4', options), null);
  // palavras que começam com n, o ou a não perdem a primeira letra
  const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
  assert.equal(readChoice('oito', many), 8);
  assert.equal(readChoice('nove', many), 9);
  assert.equal(readChoice('nona', many), 9);
  assert.equal(readChoice('Avançado: converso com facilidade', ['Básico', 'Avançado: converso com facilidade']), 2);
  assert.equal(readChoice('opção 2', options), 2);
  assert.equal(readChoice('n 2', options), 2);
  assert.equal(readChoice('a 3', options), 3);
  assert.equal(readChoice('I think two', options), null);
  assert.equal(readChoice('', options), null);
});

test('menu: texto numerado', () => {
  assert.equal(menuText('O que você quer fazer?', ['Praticar', 'Trocar tema']), 'O que você quer fazer?\n1. Praticar\n2. Trocar tema\nResponda com o número.');
});
