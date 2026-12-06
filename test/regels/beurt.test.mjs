// Tests voor inzetten, lopen en de beurtwissel (src/regels/acties.js), met
// opgezette standen voor gevallen die in opgenomen potjes zelden voorkomen.
// Draaien: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, beslis } from '../../src/regels/acties.js';

const defs = {
  een: { mp: 1 }, twee: { mp: 2 },
  berg: { mp: 1, ability: 'mountain' }, schudder: { mp: 1, ability: 'shed' }, zegen: { mp: 2, ability: 'blessing' },
};
// stand({ u1: ['twee', 'p1', 'B2', ['sleep']] }) — zonder punt staat een figuur op de zijlijn.
function stand(figuren, extra = {}) {
  const units = {}, bench = { p1: [], p2: [] };
  for (const [uid, [defKey, owner, node, status = []]] of Object.entries(figuren)) {
    units[uid] = { uid, defKey, owner, node: node || null, status: [...status], fx: {}, level: 1 };
    if (!node) bench[owner].push(uid);
  }
  return {
    turn: 'p1', turnN: 4, actionsLeft: 1, firstMoveDone: true, over: false, units, bench, hc: { p1: [], p2: [] },
    plates: { p1: [], p2: [] }, usedPlates: { p1: [], p2: [] }, plateUsed: false, pendingPlate: null,
    mpBonus: {}, warcry: { p1: false, p2: false }, counterAttack: { p1: false, p2: false }, ...extra,
  };
}
const soorten = (events) => events.map((e) => e.e + (e.reden ? ':' + e.reden : '') + (e.soort ? ':' + e.soort : ''));

test('inzetten: vanaf het dichtstbijzijnde startpunt, en de zet telt', () => {
  const s = stand({ u1: ['twee', 'p1'], u7: ['een', 'p2', 'T1'] });
  const events = applyAction(s, defs, { t: 'inzet', uid: 'u1', punt: 'IB1' });
  assert.deepEqual(events.slice(0, 2), [{ e: 'inzet', uid: 'u1', entry: 'E1_BL' }, { e: 'loop', uid: 'u1', pad: ['E1_BL', 'IB1'], naar: 'IB1' }]);
  assert.equal(s.units.u1.node, 'IB1');
  assert.deepEqual(s.bench.p1, []);
  assert.equal(s.actionsLeft, 0);
});

test('lopen naar het vijandelijke doel wint meteen', () => {
  const s = stand({ u1: ['een', 'p1', 'T2'], u7: ['een', 'p2', 'L1'] });
  assert.deepEqual(soorten(applyAction(s, defs, { t: 'zet', uid: 'u1', punt: 'G2' })), ['loop', 'einde:goal']);
  assert.equal(s.over, true);
  assert.equal(s.winnaar, 'p1');
});

test('wie een vijand insluit, maakt hem KO (naar het P.C.)', () => {
  const s = stand({ u1: ['een', 'p1', 'B2'], u2: ['een', 'p1', 'B4'], u7: ['een', 'p2', 'G1'], u8: ['een', 'p2', 'L1'] });
  const events = applyAction(s, defs, { t: 'zet', uid: 'u2', punt: 'B3' });
  assert.deepEqual(soorten(events), ['loop', 'actieGedaan', 'ko:omsingeld']);
  assert.equal(s.units.u7.node, null);
  assert.deepEqual(s.hc.p2, ['u7']);
});

test('Bergvast: KO gaat niet naar het P.C. maar meteen naar de zijlijn, met Wacht', () => {
  const s = stand({ u1: ['een', 'p1', 'B2'], u2: ['een', 'p1', 'B4'], u7: ['berg', 'p2', 'G1'], u8: ['een', 'p2', 'L1'] });
  applyAction(s, defs, { t: 'zet', uid: 'u2', punt: 'B3' });
  assert.deepEqual(s.hc.p2, []);
  assert.ok(s.bench.p2.includes('u7'));
  assert.deepEqual(s.units.u7.status, ['wait']);
  assert.equal(s.units.u7.waitTurn, 4);
});

test('Zegenende Aura: bij inzet verdwijnen de statussen van aangrenzende bondgenoten (Wacht blijft)', () => {
  const s = stand({ u1: ['zegen', 'p1'], u2: ['een', 'p1', 'L3', ['poison', 'wait']], u7: ['een', 'p2', 'T1'] });
  const events = applyAction(s, defs, { t: 'inzet', uid: 'u1', punt: 'E1_BL' });
  assert.deepEqual(soorten(events), ['inzet', 'aura:blessing', 'status', 'actieGedaan']);
  assert.deepEqual(events[1].geraakt, ['u2']);
  assert.deepEqual(s.units.u2.status, ['wait']);
});

test('beurtwissel: Wacht gaat eraf ná de overgeslagen beurt, niet eerder', () => {
  const s = stand({ u1: ['een', 'p1', 'B2', ['wait']], u2: ['een', 'p1', 'R2', ['wait']], u7: ['een', 'p2', 'T1'] });
  s.units.u1.waitTurn = 3;   // kreeg Wacht in een eerdere beurt: deze beurt was de overgeslagen beurt
  s.units.u2.waitTurn = 4;   // kreeg Wacht in deze beurt: moet de volgende eigen beurt nog overslaan
  applyAction(s, defs, { t: 'einde' });
  assert.deepEqual(s.units.u1.status, []);
  assert.deepEqual(s.units.u2.status, ['wait']);
  assert.equal(s.turn, 'p2');
  assert.equal(s.turnN, 5);
});

test('beurtwissel: Slaap geneest naast een bondgenoot; Afschudden wist statussen van wie aan de beurt komt', () => {
  const s = stand({ u1: ['een', 'p1', 'B2'], u7: ['een', 'p2', 'T1', ['sleep']], u8: ['een', 'p2', 'T2'], u9: ['schudder', 'p2', 'R2', ['burn', 'wait']] });
  applyAction(s, defs, { t: 'einde' });
  assert.deepEqual(s.units.u7.status, []);
  assert.deepEqual(s.units.u9.status, ['wait']);
});

test('beurtwissel: eerst P.C. → zijlijn, daarna gaat wie vergiftigd is KO (en blijft dan in het P.C.)', () => {
  const s = stand({ u1: ['een', 'p1', 'B2'], u7: ['een', 'p2', 'T1', ['poison']], u8: ['een', 'p2'], u9: ['een', 'p2', 'R1'] });
  s.bench.p2 = []; s.hc.p2 = ['u8'];
  const events = applyAction(s, defs, { t: 'einde' });
  assert.deepEqual(soorten(events), ['beurtWissel', 'ko:gif']);
  assert.deepEqual(s.bench.p2, ['u8']);
  assert.deepEqual(s.hc.p2, ['u7']);
});

test('lockout: wie aan het begin van zijn beurt niets kan, verliest', () => {
  const s = stand({ u1: ['een', 'p1', 'B2'], u7: ['een', 'p2', 'L2', ['sleep']] });
  const events = applyAction(s, defs, { t: 'einde' });
  assert.deepEqual(soorten(events), ['beurtWissel', 'einde:lockout']);
  assert.equal(s.winnaar, 'p1');
});

test('aanvallen hoort nog niet bij deze stap', () => {
  const s = stand({ u1: ['een', 'p1', 'B2'], u7: ['een', 'p2', 'G1'] });
  assert.throws(() => beslis(s, defs, { t: 'zet', uid: 'u1', punt: 'G1' }), /aanvallen volgt/);
});

test('aanvallen na een stap: MP over en een vijand binnen bereik → de zet is nog niet af', () => {
  const s = stand({ u1: ['twee', 'p1', 'B1'], u7: ['een', 'p2', 'G1'] });
  const events = applyAction(s, defs, { t: 'zet', uid: 'u1', punt: 'B2' });
  assert.deepEqual(soorten(events), ['loop', 'naZet']);
  assert.deepEqual(s.naZet, { uid: 'u1', mp: 1 });
  assert.equal(s.actionsLeft, 1, 'nog niet afgeteld');
  assert.throws(() => beslis(s, defs, { t: 'zet', uid: 'u1', punt: 'B1' }), /ongeldige zet/, 'alleen nog aanvallen of klaar');
  // Toch niet aanvallen: dan is de zet af (en volgen omsingelen en lockout zoals altijd)
  assert.deepEqual(soorten(applyAction(s, defs, { t: 'klaar', uid: 'u1' })), ['naZetKlaar', 'actieGedaan']);
  assert.equal(s.naZet, null);
  assert.equal(s.actionsLeft, 0);
});

test('aanvallen na een stap: niet als er geen MP over is, niet voor de computer (meteenKlaar)', () => {
  const s1 = stand({ u1: ['een', 'p1', 'B1'], u7: ['een', 'p2', 'G1'] });
  assert.deepEqual(soorten(applyAction(s1, defs, { t: 'zet', uid: 'u1', punt: 'B2' })), ['loop', 'actieGedaan']);
  const s2 = stand({ u1: ['twee', 'p1', 'B1'], u7: ['een', 'p2', 'G1'] });
  assert.deepEqual(soorten(applyAction(s2, defs, { t: 'zet', uid: 'u1', punt: 'B2', meteenKlaar: true })), ['loop', 'actieGedaan']);
  assert.throws(() => beslis(s2, defs, { t: 'klaar', uid: 'u1' }), /ongeldige zet/, 'klaar zonder stap');
});

test('de beurtwissel sluit een openstaande stap af', () => {
  const s = stand({ u1: ['twee', 'p1', 'B1'], u7: ['een', 'p2', 'G1'] });
  applyAction(s, defs, { t: 'zet', uid: 'u1', punt: 'B2' });
  applyAction(s, defs, { t: 'einde' });
  assert.equal(s.naZet, null);
  assert.equal(s.turn, 'p2');
});
