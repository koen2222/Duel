// Tests voor de schijfregels (src/regels/schijf.js). Draaien: npm test
// De regels zelf staan uitgelegd in docs/REGELS.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { W, G, B, R, P, laadDex, resolve, applyStatus, nextAttackIndex, levelSlotBoost } from '../../src/regels/schijf.js';

const dex = JSON.parse(fs.readFileSync(new URL('../../src/dex.json', import.meta.url), 'utf8'));
const wit = (v, effect) => ({ k: 'white', v, effect });
const goud = (v, effect) => ({ k: 'gold', v, effect });
const paars = (stars, effect) => ({ k: 'purple', stars, effect });
const blauw = { k: 'blue' }, miss = { k: 'red' };
const niets = { attKO: false, defKO: false, statusOnAtt: null, statusOnDef: null, attBench: false, defBench: false };
const uitkomst = (o) => ({ ...niets, ...o });

test('de dex geeft 151 figuren, elk met een schijf van 96 vakken', () => {
  const d = laadDex(dex);
  assert.equal(Object.keys(d.UNIT_DEFS).length, 151);
  for (const [id, def] of Object.entries(d.UNIT_DEFS)) assert.equal(def.slots.length, 96, id);
  assert.deepEqual(d.waarschuwingen, []);
  assert.equal(laadDex([]), null);
  assert.equal(laadDex(undefined), null);
});

test('Miss en Ontwijken tegen elkaar: er gebeurt niets', () => {
  for (const [a, d] of [[miss, miss], [blauw, blauw], [miss, blauw], [blauw, miss]]) assert.deepEqual(resolve(a, d), niets);
});

test('wit/goud tegen wit/goud: de hoogste schade wint, gelijk = niets', () => {
  assert.deepEqual(resolve(wit(50), wit(30)), uitkomst({ defKO: true }));
  assert.deepEqual(resolve(wit(30), goud(50)), uitkomst({ attKO: true }));
  assert.deepEqual(resolve(goud(40), wit(40)), niets);
});

test('goud wint van paars; paars wint (met zijn effect) van wit', () => {
  assert.deepEqual(resolve(goud(10), paars(3, 'knockout')), uitkomst({ defKO: true }));
  assert.deepEqual(resolve(paars(1, 'poison'), goud(10)), uitkomst({ attKO: true }));
  assert.deepEqual(resolve(paars(1, 'poison'), wit(200)), uitkomst({ statusOnDef: 'poison' }));
  assert.deepEqual(resolve(wit(200), paars(1, 'sleep')), uitkomst({ statusOnAtt: 'sleep' }));
});

test('blauw ontwijkt wit en paars, maar verliest van goud', () => {
  assert.deepEqual(resolve(blauw, wit(90)), niets);
  assert.deepEqual(resolve(paars(2, 'burn'), blauw), niets);
  assert.deepEqual(resolve(blauw, goud(10)), uitkomst({ attKO: true }));
  assert.deepEqual(resolve(goud(10), blauw), uitkomst({ defKO: true }));
});

test('paars tegen paars: de meeste sterren wint, gelijk = niets', () => {
  assert.deepEqual(resolve(paars(2, 'paralysis'), paars(1, 'sleep')), uitkomst({ statusOnDef: 'paralysis' }));
  assert.deepEqual(resolve(paars(1, 'sleep'), paars(3, 'knockout')), uitkomst({ attKO: true }));
  assert.deepEqual(resolve(paars(2, 'poison'), paars(2, 'burn')), niets);
});

test('paarse effecten: KO, naar de zijlijn, zijlijn met Wacht, of een status', () => {
  assert.deepEqual(resolve(paars(1, 'knockout'), miss), uitkomst({ defKO: true }));
  assert.deepEqual(resolve(paars(1, 'bench'), miss), uitkomst({ defBench: true }));
  assert.deepEqual(resolve(paars(1, 'benchwait'), miss), uitkomst({ defBench: true, statusOnDef: 'wait' }));
  assert.deepEqual(resolve(paars(1), miss), uitkomst({ statusOnDef: 'confusion' }));
});

test('wit/goud tegen Miss wint; 0 schade zonder effect doet niets', () => {
  assert.deepEqual(resolve(wit(10), miss), uitkomst({ defKO: true }));
  assert.deepEqual(resolve(miss, goud(10)), uitkomst({ attKO: true }));
  assert.deepEqual(resolve(wit(0), miss), niets);
  assert.deepEqual(resolve(wit(0, 'bench'), miss), uitkomst({ defBench: true }));
  assert.deepEqual(resolve(wit(60, 'benchwait'), wit(20)), uitkomst({ defBench: true, statusOnDef: 'wait' }));
});

test('verlamming: de kleinste aanval (minste vakken) wordt Miss', () => {
  const schijf = [...W(10, 50, 'Groot'), ...W(4, 20, 'Klein'), ...R(2)];
  const r = applyStatus(schijf, ['paralysis'], null);
  assert.equal(r.filter((s) => s.k === 'red').length, 6);
  assert.equal(r.filter((s) => s.name === 'Klein').length, 0);
  assert.equal(r.filter((s) => s.name === 'Groot').length, 10);
  assert.equal(schijf.filter((s) => s.k === 'red').length, 2, 'de oorspronkelijke schijf blijft ongemoeid');
});

test('brand: aanvallen van 10 of minder worden Miss, de rest -10', () => {
  const r = applyStatus([...W(2, 10, 'Tik'), ...G(2, 60, 'Klap')], ['burn'], null);
  assert.deepEqual(r.map((s) => s.k), ['red', 'red', 'gold', 'gold']);
  assert.equal(r[2].v, 50);
});

test('gif -20, zwaar gif -40, nooit onder 0; Durf geeft +50 bij een status', () => {
  const schijf = [...W(1, 30, 'A'), ...G(1, 100, 'B')];
  assert.deepEqual(applyStatus(schijf, ['poison'], null).map((s) => s.v), [10, 80]);
  assert.deepEqual(applyStatus(schijf, ['badlypoison'], null).map((s) => s.v), [0, 60]);
  assert.deepEqual(applyStatus(schijf, ['poison'], 'guts').map((s) => s.v), [60, 130]);
  assert.deepEqual(applyStatus(schijf, ['wait'], 'guts').map((s) => s.v), [30, 100], 'Wacht telt niet als status voor Durf');
});

test('Verwarring: door naar het eerste vak van een andere aanval', () => {
  const schijf = [...W(3, 40, 'A'), ...W(2, 20, 'B'), ...B(1, 'Ontwijk')];
  assert.equal(nextAttackIndex(schijf, 1), 3);
  assert.equal(nextAttackIndex(schijf, 4), 5);
  assert.equal(nextAttackIndex(schijf, 5), 0, 'loopt rond');
  assert.equal(nextAttackIndex(W(4, 10, 'X'), 2), 2, 'alles dezelfde aanval: blijft staan');
});

test('level-up: 8 Miss-vakken worden een kopie van de sterkste aanval', () => {
  const schijf = [...W(20, 40, 'Zwak'), ...G(10, 90, 'Sterk'), ...P(6, 'sleep', 1, 'Slaap'), ...R(60)];
  levelSlotBoost(schijf);
  assert.equal(schijf.length, 96);
  assert.equal(schijf.filter((s) => s.k === 'red').length, 52);
  assert.equal(schijf.filter((s) => s.name === 'Sterk').length, 18);
  const eerste = schijf.findIndex((s) => s.name === 'Sterk');
  assert.ok(schijf.slice(eerste, eerste + 18).every((s) => s.name === 'Sterk'), 'kopieën staan bij de aanval zelf');
  const geenMiss = [...W(4, 10, 'A')];
  levelSlotBoost(geenMiss);
  assert.equal(geenMiss.length, 4, 'zonder Miss verandert er niets');
});
