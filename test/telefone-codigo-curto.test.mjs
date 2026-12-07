// O código do país do telefone aparece curto no botão fechado (bandeira e +55), para o número caber em campos
// estreitos como o da janela Criar nova subconta; a lista aberta continua com o nome de cada país.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const ler = arquivo => readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8');

test('opção do país leva o texto curto, e a lista mantém o nome do país', () => {
  const telefone = ler('ui/phone-input.js');
  assert.match(telefone, /data-short="\$\{c\.flag\} \$\{c\.dial\}"/, 'o texto curto é a bandeira e o código');
  assert.match(telefone, /\$\{c\.flag\} \$\{c\.dial\} \(\$\{tr\(c\.name\)\}\)<\/option>/, 'a opção continua com o nome do país');
  assert.equal(ler('public/phone-input.js'), telefone, 'public/ espelha ui/');
});

test('seletor fechado mostra o texto curto da opção quando ela tem um', () => {
  const graao = ler('ui/graao.js');
  assert.match(graao, /valSpan\.textContent = opt\?\.dataset\.short \|\| text \|\|/);
  assert.match(graao, /trigger\.title = text;/, 'o título do botão continua com o texto inteiro');
  assert.equal(ler('public/graao.js'), graao, 'public/ espelha ui/');
});
