// Speelt opgenomen potjes uit de echte engine na met src/regels/acties.js
// (opnames maken: test/opnemen.mjs). Het hele potje, met hetzelfde toeval als in
// de browser (regelZaad): elke inzet, zet, aanval (met evolueren of niet) en
// einde-beurt moet vanuit de opgenomen staat ervóór exact de opgenomen staat
// erna geven. Draaien: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { laadDex, levelSlotBoost } from '../../src/regels/schijf.js';
import { applyAction, beslis } from '../../src/regels/acties.js';
import { maakRng } from '../../src/regels/toeval.js';

const HIER = path.dirname(new URL(import.meta.url).pathname);
const { UNIT_DEFS: defs } = laadDex(JSON.parse(fs.readFileSync(path.join(HIER, '../../src/dex.json'), 'utf8')));
// Een andere map naspelen (bijv. verse opnames): OPNAMES=/pad/naar/map npm test
const MAP = process.env.OPNAMES || path.join(HIER, 'opnames');
const opnames = fs.readdirSync(MAP).filter((f) => f.endsWith('.json')).sort();

// De opname bewaart van elke schijf alleen een hash (zelfde hash als test/opnemen.mjs).
const hash = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(16); };
// De schijven bij de start bouwen we op zoals startGame() in de engine: uit de dex, op het level van het figuur.
function beginSchijven(staat) {
  const schijven = {};
  for (const [uid, u] of Object.entries(staat.units)) {
    const slots = structuredClone(defs[u.defKey].slots);
    for (let i = 1; i < u.level; i++) levelSlotBoost(slots);
    schijven[uid] = slots;
  }
  return schijven;
}
// Opgenomen staat → staat voor de regels (met de schijven erbij), en terug.
function metSchijven(opname, schijven) {
  const staat = structuredClone(opname);
  for (const [uid, u] of Object.entries(staat.units)) { delete u.slotsHash; u.slots = structuredClone(schijven[uid]); }
  return staat;
}
function alsOpname(staat) {
  // winnaar, eindeSoort en evoVraag kent de opname niet (die neemt alleen de velden van vroeger op)
  const { winnaar, eindeSoort, evoVraag, ...rest } = staat;
  const units = {};
  for (const [uid, { slots, ...u }] of Object.entries(rest.units)) units[uid] = { ...u, slotsHash: hash(JSON.stringify(slots)) };
  return JSON.parse(JSON.stringify({ ...rest, units }));
}

test('er zijn opnames', () => assert.ok(opnames.length > 0));

const geteld = {};
const tel = (events) => { for (const ev of events) { const k = ev.e + (ev.reden ? ':' + ev.reden : '') + (ev.soort ? ':' + ev.soort : ''); geteld[k] = (geteld[k] || 0) + 1; } };
for (const bestand of opnames) {
  const { regelZaad, staten, acties } = JSON.parse(fs.readFileSync(path.join(MAP, bestand), 'utf8'));
  test(`opname ${bestand}: het hele potje via de regels geeft exact dezelfde staten`, () => {
    const rng = maakRng(regelZaad);
    let schijven = beginSchijven(staten[0]);
    assert.deepEqual(alsOpname(metSchijven(staten[0], schijven)), staten[0], 'de schijven bij de start');
    acties.forEach((opgenomen, i) => {
      const { aanval, evo, ...actie } = opgenomen;   // aanval en evo: aantekeningen van de opnemer
      const keuzes = [...(evo || [])];
      const staat = metSchijven(staten[i], schijven);
      tel(applyAction(staat, defs, actie, rng));
      // Na een gewonnen gevecht: evolueren of niet, zoals de speler koos. Het
      // level van de evolutie komt uit de collectie (het scherm, zie evoLevel in
      // de engine); dat lezen we af aan de staat erna.
      while (staat.evoVraag) {
        assert.ok(keuzes.length, `zet ${i}: de evolutiekeuze ontbreekt in de opname`);
        const ja = keuzes.shift(), uid = staat.evoVraag.uid;
        tel(applyAction(staat, defs, { t: 'evo', uid, ja, level: staten[i + 1].units[uid].level }, rng));
      }
      assert.equal(keuzes.length, 0, `zet ${i}: niet alle evolutiekeuzes gebruikt`);
      assert.deepEqual(alsOpname(staat), staten[i + 1], `zet ${i} (${JSON.stringify(opgenomen)})`);
      schijven = Object.fromEntries(Object.entries(staat.units).map(([uid, u]) => [uid, u.slots]));
    });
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
  assert.throws(() => beslis(s, defs, { t: 'evo', uid: eigen, ja: true }), /ongeldige zet/, 'evolueren zonder gewonnen gevecht');
});

test('overzicht van de nagespeelde gebeurtenissen', () => {
  console.log('  nagespeeld:', JSON.stringify(geteld));
  assert.ok(geteld.beurtWissel > 0 && geteld.inzet > 0 && geteld.loop > 0);
  assert.ok(geteld.gevecht > 0 && geteld.levelUp > 0, 'de opnames bevatten gevechten');
});
