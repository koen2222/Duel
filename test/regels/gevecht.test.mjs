// Tests voor een gevecht (src/regels/gevecht.js): waar de schijven stoppen en wat
// er dan gebeurt, met verzonnen schijven en een toeval dat we zelf kiezen.
// Draaien: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gevechtUitkomst, applyPlateFx, evolutieBonus, kanEvolueren, SLOT_COUNT } from '../../src/regels/gevecht.js';

// Een schijf van 96 vakken; `vakken` herhaalt zich in gelijke blokken.
const schijf = (...vakken) => Array.from({ length: SLOT_COUNT }, (_, i) => ({ ...vakken[Math.floor(i * vakken.length / SLOT_COUNT)] }));
const KLAP = { k: 'white', v: 100, name: 'Klap' }, TIK = { k: 'white', v: 10, name: 'Tik' }, MIS = { k: 'red' }, BLOK = { k: 'blue' };
const defs = {
  figuur: { mp: 1 }, betoverd: { mp: 1, ability: 'enchant' }, stevig: { mp: 1, ability: 'sturdy' }, taai: { mp: 1, ability: 'undying' },
};
const figuur = (uid, slots, extra = {}) => ({ uid, defKey: 'figuur', owner: uid === 'a' ? 'p1' : 'p2', node: uid === 'a' ? 'L2' : 'L1', status: [], fx: {}, slots, ...extra });
const staat = { turnN: 3 };
// Toeval: geeft de getallen op volgorde (en faalt als er meer nodig zijn). 0.1 → vak 9, 0.9 → vak 86.
const toeval = (...getallen) => () => { assert.ok(getallen.length, 'meer toeval gebruikt dan verwacht'); return getallen.shift(); };

test('de schijven: eerst de aanvaller, dan de verdediger; het gevecht verandert de figuren zelf niet', () => {
  const a = figuur('a', schijf(KLAP, MIS)), d = figuur('d', schijf(KLAP, MIS));
  const kopie = structuredClone([a, d]);
  const g = gevechtUitkomst(staat, defs, a, d, toeval(0.1, 0.9));
  assert.deepEqual(g.spin, { a: 9, d: 86 });
  assert.deepEqual(g.markeer, { a: 9, d: 86 });
  assert.equal(g.respin, null);
  assert.deepEqual(g.r, { attKO: false, defKO: true, statusOnAtt: null, statusOnDef: null, attBench: false, defBench: false });
  assert.deepEqual([a, d], kopie);
});

test('herkansing (Tweede Kans / Verblinding): opnieuw draaien, na de eerste draaiingen', () => {
  const a = figuur('a', schijf(KLAP, MIS), { fx: { respinSelf: true } }), d = figuur('d', schijf(KLAP, MIS));
  const g = gevechtUitkomst(staat, defs, a, d, toeval(0.9, 0.1, 0.1));
  assert.deepEqual(g.respin, { a: 9, d: null });
  assert.equal(g.markeer.a, 9, 'de herkansing telt');
  assert.equal(g.r.attKO, false);
  const g2 = gevechtUitkomst(staat, defs, figuur('a', schijf(KLAP, MIS), { fx: { respinFoe: true } }), figuur('d', schijf(KLAP, MIS)), toeval(0.1, 0.1, 0.9));
  assert.deepEqual(g2.respin, { a: null, d: 86 }, 'Verblinding: de tegenstander draait opnieuw');
  assert.equal(g2.r.defKO, true);
});

test('Verwarring en Scherpschutter schuiven door naar de volgende aanval op de schijf', () => {
  const a = figuur('a', schijf(KLAP, MIS), { status: ['confusion'] }), d = figuur('d', schijf(MIS));
  assert.equal(gevechtUitkomst(staat, defs, a, d, toeval(0.1, 0.5)).markeer.a, 48, 'verward: van Klap door naar Miss');
  const s = figuur('a', schijf(KLAP, MIS), { fx: { xaccuracy: true } });
  const g = gevechtUitkomst(staat, defs, s, figuur('d', schijf(MIS)), toeval(0.9, 0.5));
  assert.equal(g.markeer.a, 0, 'Scherpschutter: een Miss schuift door (rond) naar Klap');
  assert.equal(g.r.defKO, true);
});

test('Vuurwervel: blijf draaien zolang je op dezelfde aanval stopt; schade × aantal, hooguit 6 keer extra', () => {
  const VUUR = { k: 'white', v: 30, name: 'Vuurwervel', effect: 'multiply' };
  const g = gevechtUitkomst(staat, defs, figuur('a', schijf(VUUR, MIS)), figuur('d', schijf(MIS)), toeval(0.1, 0.5, 0.2, 0.3, 0.9));
  assert.deepEqual(g.vuurwervel, { a: [19, 28, 86], d: [] });
  assert.equal(g.aSlot.v, 90);
  assert.equal(g.aSlot.name, 'Vuurwervel ×3');
  assert.equal(g.markeer.a, 9, 'het gemarkeerde vak is dat van de eerste draai');
  const max = gevechtUitkomst(staat, defs, figuur('a', schijf(VUUR, MIS)), figuur('d', schijf(MIS)), toeval(0.1, 0.5, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1));
  assert.equal(max.vuurwervel.a.length, 6);
  assert.equal(max.aSlot.v, 210);
});

test('Bevroren draait altijd Miss; Bolwerk maakt van een Miss Ontwijken (en is dan op)', () => {
  const g = gevechtUitkomst(staat, defs, figuur('a', schijf(KLAP), { status: ['frozen'] }), figuur('d', schijf(MIS), { status: ['bulwark'] }), toeval(0.5, 0.5));
  assert.deepEqual(g.aSlot, { k: 'red' });
  assert.deepEqual(g.dSlot, { k: 'blue' });
  assert.deepEqual(g.bolwerk, { a: false, d: true });
});

test('kaarten in het gevecht: Krachtstoot, Voorrang, Vervloeking; Schildwacht en Laatste Adem houden je overeind', () => {
  assert.deepEqual(applyPlateFx({ fx: { xattack: true } }, KLAP), { ...KLAP, v: 130 });
  assert.deepEqual(applyPlateFx({ fx: { xspeed: true } }, KLAP), { k: 'gold', v: 100, name: 'Klap +' });
  assert.equal(applyPlateFx({ fx: { xspatk: true } }, { k: 'purple', stars: 1, effect: 'poison' }).stars, 3);
  assert.deepEqual(applyPlateFx({}, KLAP), KLAP);
  const schild = gevechtUitkomst(staat, defs, figuur('a', schijf(KLAP)), figuur('d', schijf(TIK), { fx: { xdefend: true } }), toeval(0.5, 0.5));
  assert.equal(schild.r.defKO, false);
  assert.deepEqual(schild.gered, ['d']);
  const adem = gevechtUitkomst(staat, defs, figuur('a', schijf(TIK), { fx: { focus: true } }), figuur('d', schijf(KLAP)), toeval(0.5, 0.5));
  assert.equal(adem.r.attKO, false);
  assert.deepEqual(adem.gered, ['a']);
});

test('Stevig: niet verslagen zolang het figuur geen status heeft; Onverwoestbaar: één keer terugtrekken i.p.v. KO', () => {
  const stevig = gevechtUitkomst(staat, defs, figuur('a', schijf(KLAP)), figuur('d', schijf(TIK), { defKey: 'stevig' }), toeval(0.5, 0.5));
  assert.equal(stevig.r.defKO, false);
  assert.deepEqual(stevig.gered, ['d']);
  const ziek = gevechtUitkomst(staat, defs, figuur('a', schijf(KLAP)), figuur('d', schijf(TIK), { defKey: 'stevig', status: ['poison'] }), toeval(0.5, 0.5));
  assert.equal(ziek.r.defKO, true, 'met een status helpt Stevig niet');
  const taai = gevechtUitkomst(staat, defs, figuur('a', schijf(KLAP)), figuur('d', schijf(TIK), { defKey: 'taai' }), toeval(0.5, 0.5));
  assert.equal(taai.r.defKO, false);
  assert.equal(taai.defRetreat, true);
  const op = gevechtUitkomst(staat, defs, figuur('a', schijf(KLAP)), figuur('d', schijf(TIK), { defKey: 'taai', undyingUsed: true }), toeval(0.5, 0.5));
  assert.equal(op.r.defKO, true, 'de tweede keer niet meer');
});

test('contact-abilities: de status voor de overlevende tegenstander staat in de melding (niet als hij die al heeft of KO gaat)', () => {
  const blok = gevechtUitkomst(staat, defs, figuur('a', schijf(BLOK), { defKey: 'betoverd' }), figuur('d', schijf(BLOK)), toeval(0.5, 0.5));
  assert.deepEqual(blok.contact, [{ van: 'a', naar: 'd', st: 'confusion' }]);
  assert.deepEqual(gevechtUitkomst(staat, defs, figuur('a', schijf(BLOK), { defKey: 'betoverd' }), figuur('d', schijf(BLOK), { status: ['confusion'] }), toeval(0.5, 0.5)).contact, []);
  assert.deepEqual(gevechtUitkomst(staat, defs, figuur('a', schijf(KLAP), { defKey: 'betoverd' }), figuur('d', schijf(TIK)), toeval(0.5, 0.5)).contact, [], 'de tegenstander is KO');
});

test('evolueren: alleen als de evolutie eronder hangt; de bonus is +10 schade en +1 ster', () => {
  assert.equal(kanEvolueren(defs, { evoKey: 'stevig' }), true);
  assert.equal(kanEvolueren(defs, { evoKey: null }), false);
  assert.equal(kanEvolueren(defs, { evoKey: 'bestaatniet' }), false);
  assert.deepEqual(evolutieBonus([KLAP, { k: 'gold', v: 50 }, { k: 'purple', effect: 'sleep' }, MIS, BLOK]),
    [{ ...KLAP, v: 110 }, { k: 'gold', v: 60 }, { k: 'purple', effect: 'sleep', stars: 2 }, MIS, BLOK]);
});
