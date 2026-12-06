// Speelt opgenomen potjes uit de echte engine na met src/regels/acties.js
// (opnames maken: test/opnemen.mjs). Elke inzet, zet en einde-beurt moet vanuit
// de opgenomen staat ervóór exact de opgenomen staat erna geven. Draaien: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { laadDex } from '../../src/regels/schijf.js';
import { applyAction, beslis } from '../../src/regels/acties.js';

const HIER = path.dirname(new URL(import.meta.url).pathname);
const { UNIT_DEFS: defs } = laadDex(JSON.parse(fs.readFileSync(path.join(HIER, '../../src/dex.json'), 'utf8')));
const MAP = path.join(HIER, 'opnames');
const opnames = fs.readdirSync(MAP).filter((f) => f.endsWith('.json')).sort();

// Velden die de nieuwe regels erbij zetten maar de opname niet kent.
const zonderNieuw = ({ winnaar, eindeSoort, ...rest }) => rest;

test('er zijn opnames', () => assert.ok(opnames.length > 0));

const geteld = {};
for (const bestand of opnames) {
  const { staten, acties } = JSON.parse(fs.readFileSync(path.join(MAP, bestand), 'utf8'));
  test(`opname ${bestand}: inzetten, lopen, klaar en einde beurt geven exact dezelfde staat`, () => {
    let getest = 0;
    acties.forEach((actie, i) => {
      if (actie.aanval || !['inzet', 'zet', 'klaar', 'einde'].includes(actie.t)) return;   // gevechten en kaarten: volgende stap
      const staat = structuredClone(staten[i]);
      const events = applyAction(staat, defs, actie);
      for (const ev of events) geteld[ev.e + (ev.reden ? ':' + ev.reden : '') + (ev.soort ? ':' + ev.soort : '')] = (geteld[ev.e + (ev.reden ? ':' + ev.reden : '') + (ev.soort ? ':' + ev.soort : '')] || 0) + 1;
      assert.deepEqual(zonderNieuw(staat), staten[i + 1], `zet ${i} (${JSON.stringify(actie)})`);
      getest++;
    });
    assert.ok(getest > 0);
  });
}

test('beslis verandert de staat zelf niet', () => {
  const { staten, acties } = JSON.parse(fs.readFileSync(path.join(MAP, opnames[0]), 'utf8'));
  const i = acties.findIndex((a) => a.t === 'inzet');
  const staat = structuredClone(staten[i]);
  beslis(staat, defs, acties[i]);
  assert.deepEqual(staat, staten[i]);
});

test('ongeldige zetten worden geweigerd', () => {
  const { staten } = JSON.parse(fs.readFileSync(path.join(MAP, opnames[0]), 'utf8'));
  const s = staten[0], aanZet = s.turn;
  const vreemd = Object.values(s.units).find((u) => u.owner !== aanZet);
  assert.throws(() => beslis(s, defs, { t: 'inzet', uid: vreemd.uid, punt: aanZet === 'p1' ? 'E2_TL' : 'E1_BL' }), /ongeldige zet/);
  const eigen = s.bench[aanZet][0];
  assert.throws(() => beslis(s, defs, { t: 'inzet', uid: eigen, punt: 'G1' }), /ongeldige zet/);
  assert.throws(() => beslis(s, defs, { t: 'vlieg' }), /ongeldige zet/);
});

test('overzicht van de nagespeelde gebeurtenissen', () => {
  console.log('  nagespeeld:', JSON.stringify(geteld));
  assert.ok(geteld.beurtWissel > 0 && geteld.inzet > 0 && geteld.loop > 0);
});
