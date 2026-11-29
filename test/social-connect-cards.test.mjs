import test from 'node:test';
import assert from 'node:assert/strict';
import { blank } from '../model.mjs';
import { connectGrid } from '../ui/social.js';

const cardFoot = (html, name) => {
  const card = html.split('data-sp-connect=').find(part => part.includes(`<b>${name}</b>`));
  return card.slice(card.indexOf('sp-net-foot'), card.indexOf('</button>'));
};

test('A network card offers to connect until it has an account, then to add another one', () => {
  const s = blank();
  const c = { s, features: { social: { facebook: true, instagram: true } } };
  const empty = connectGrid(c);
  assert.match(cardFoot(empty, 'Facebook'), /\+ Conectar/);
  assert.doesNotMatch(cardFoot(empty, 'Facebook'), /conectada/);
  assert.match(cardFoot(empty, 'LinkedIn'), /Configurar chaves/, 'a network without keys still asks for them');

  s.socialAccounts.push({ id: 'a1', provider: 'facebook', externalId: 'p1', name: 'Página', status: 'connected' });
  const facebook = cardFoot(connectGrid(c), 'Facebook');
  assert.match(facebook, /1 conectada/);
  assert.match(facebook, /sp-net-cta more">\+ Adicionar outra/);
  assert.doesNotMatch(facebook, /\+ Conectar/, 'a connected network no longer shows the connect call to action');
  assert.match(cardFoot(connectGrid(c), 'Instagram'), /\+ Conectar/, 'other networks keep their own state');
});
