// A agência nasce com nome em português, e as que ainda tinham o antigo "My Agency" passam para ele.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blankAgency, defaultAgencyName, hydrateAgency } from '../agency-model.mjs';
import { desktopDefaults } from '../agency-desktop.mjs';

test('uma agência nova se chama "Minha agência", também no app desktop', () => {
  assert.equal(defaultAgencyName, 'Minha agência');
  assert.equal(blankAgency().company.name, 'Minha agência');
  assert.equal(desktopDefaults().appName, 'Minha agência');
});

test('a agência que nunca trocou o "My Agency" passa para "Minha agência"; um nome escolhido fica', () => {
  const antiga = blankAgency();
  antiga.company.name = 'My Agency';
  antiga.desktopApp = { ...antiga.desktopApp, appName: 'My Agency', status: 'draft' };
  hydrateAgency(antiga);
  assert.equal(antiga.company.name, 'Minha agência');
  assert.equal(antiga.desktopApp.appName, 'Minha agência');

  const publicado = blankAgency();
  publicado.desktopApp = { ...publicado.desktopApp, appName: 'My Agency', status: 'published' };
  hydrateAgency(publicado);
  assert.equal(publicado.desktopApp.appName, 'My Agency', 'o app já publicado não muda de nome sozinho');

  const escolhida = blankAgency();
  escolhida.company.name = 'Agência Aurora';
  hydrateAgency(escolhida);
  assert.equal(escolhida.company.name, 'Agência Aurora');
});
