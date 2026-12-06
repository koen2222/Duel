// Tests voor de zetregels (src/regels/zetten.js). Draaien: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effMP, deployTargets, legalMoves, standplaatsVoor, isOmsingeld, wouldSurround, hasAnyAction, entriesBlockedBy, canPhase, aanvalsDoelen, bfs } from '../../src/regels/zetten.js';
import { NODES } from '../../src/regels/bord.js';

// Kleine, verzonnen figurentabel zodat de tests niet van de dex afhangen.
const defs = {
  een: { mp: 1 }, twee: { mp: 2 }, drie: { mp: 3 },
  roedel: { mp: 1, ability: 'pack' }, aanvoerder: { mp: 1, ability: 'command' },
  sluiper: { mp: 2, ability: 'stalk' }, zwemmer: { mp: 1, ability: 'swiftswim' }, water: { mp: 1, fac: 'Water' },
};
// stand({ u1: ['twee', 'p1', 'B2'], u7: [...] }) — figuren zonder punt staan op de zijlijn.
function stand(figuren, extra = {}) {
  const units = {}, bench = { p1: [], p2: [] };
  for (const [uid, [defKey, owner, node, status = []]] of Object.entries(figuren)) {
    units[uid] = { uid, defKey, owner, node: node || null, status, fx: {} };
    if (!node) bench[owner].push(uid);
  }
  return { units, bench, mpBonus: {}, warcry: { p1: false, p2: false }, firstMoveDone: true, ...extra };
}
const set = (s) => [...s].sort();

test('MP: uit de figuurdata, nooit meer dan 3; de allereerste zet van het potje kost 1 extra (minimaal 1)', () => {
  const s = stand({ u1: ['twee', 'p1', 'B2'], u2: ['drie', 'p1', 'L2'], u3: ['een', 'p1', 'R2'] });
  assert.equal(effMP(s, defs, s.units.u1), 2);
  s.warcry.p1 = true; s.mpBonus.u2 = 1;
  assert.equal(effMP(s, defs, s.units.u2), 3, 'max 3');
  s.warcry.p1 = false; s.mpBonus = {}; s.firstMoveDone = false;
  assert.equal(effMP(s, defs, s.units.u1), 1);
  assert.equal(effMP(s, defs, s.units.u3), 1, 'minimaal 1');
});

test('MP-abilities: Roedel naast een bondgenoot, Aanvoerder voor zijn buren, Stroomversnelling naast Water', () => {
  const s = stand({ u1: ['roedel', 'p1', 'B1'], u2: ['een', 'p1', 'B2'], u3: ['aanvoerder', 'p1', 'R1'], u4: ['een', 'p1', 'R2'], u5: ['zwemmer', 'p1', 'L1'], u6: ['water', 'p1', 'L2'] });
  assert.equal(effMP(s, defs, s.units.u1), 2, 'Roedel naast bondgenoot');
  assert.equal(effMP(s, defs, s.units.u4), 2, 'naast de Aanvoerder');
  assert.equal(effMP(s, defs, s.units.u5), 2, 'Stroomversnelling naast Water');
  assert.equal(effMP(s, defs, s.units.u2), 1, 'naast een Roedel-figuur krijg je zelf niets');
});

test('inzetten: op een vrij eigen startpunt en met MP − 1 meteen door naar lege punten', () => {
  const s = stand({ u1: ['twee', 'p1'], u7: ['een', 'p2', 'B1'] });
  assert.deepEqual(set(deployTargets(s, defs, s.units.u1)), ['B4', 'E1_BL', 'E1_BR', 'IB1', 'IB3', 'L3', 'R3']);
  s.units.u7.node = 'E1_BL';
  assert.deepEqual(set(deployTargets(s, defs, s.units.u1)), ['B4', 'E1_BR', 'IB3', 'R3'], 'bezet startpunt telt niet');
});

test('alle startpunten bezet door de vijand: niemand kan meer inzetten', () => {
  const s = stand({ u1: ['een', 'p1'], u7: ['een', 'p2', 'E1_BL'], u8: ['een', 'p2', 'E1_BR'] });
  assert.equal(entriesBlockedBy(s, 'p1'), true);
  assert.equal(deployTargets(s, defs, s.units.u1).size, 0);
  assert.equal(hasAnyAction(s, defs, 'p1'), false, 'geen figuur op het bord en niets in te zetten = lockout');
});

test('lopen: niet op of over figuren, en een vijand binnen bereik kun je aanvallen', () => {
  const s = stand({ u1: ['twee', 'p1', 'B2'], u2: ['een', 'p1', 'B1'], u7: ['een', 'p2', 'G1'] });
  assert.deepEqual(set(legalMoves(s, defs, s.units.u1)), ['G1']);
  s.units.u7.node = 'B3';
  assert.deepEqual(set(legalMoves(s, defs, s.units.u1)), ['B3', 'G1'], 'aanval op B3 vanaf G1');
});

test('Wacht en Slaap: niet lopen; Bevroren: wel lopen, niet aanvallen', () => {
  const s = stand({ u1: ['een', 'p1', 'B2', ['wait']], u2: ['een', 'p1', 'L2', ['sleep']], u3: ['een', 'p1', 'R2', ['frozen']], u7: ['een', 'p2', 'R1'] });
  assert.equal(legalMoves(s, defs, s.units.u1).size, 0);
  assert.equal(legalMoves(s, defs, s.units.u2).size, 0);
  assert.deepEqual(set(legalMoves(s, defs, s.units.u3)), ['R3']);
});

test('Sluipen: dwars door figuren lopen, maar niet aanvallen vanaf een bezet punt', () => {
  const s = stand({ u1: ['sluiper', 'p1', 'B2'], u2: ['een', 'p1', 'B1'] });
  assert.equal(canPhase(defs, s.units.u1), true);
  assert.deepEqual(set(legalMoves(s, defs, s.units.u1)), ['B3', 'E1_BL', 'G1'], 'over de eigen figuur op B1 heen naar E1_BL');
  s.units.u7 = { uid: 'u7', defKey: 'een', owner: 'p2', node: 'E1_BL', status: [], fx: {} };
  assert.deepEqual(set(legalMoves(s, defs, s.units.u1)), ['B3', 'G1'], 'E1_BL is alleen te bereiken vanaf het bezette B1: geen aanval');
  s.units.u2.node = null;
  assert.ok(legalMoves(s, defs, s.units.u1).has('E1_BL'), 'B1 vrij: aanval vanaf B1 mag wel');
});

test('standplaats bij een aanval: het dichtstbijzijnde vrije punt naast het doelwit, binnen bereik', () => {
  const s = stand({ u1: ['twee', 'p1', 'B1'], u7: ['een', 'p2', 'G1'] });
  assert.equal(standplaatsVoor(s, defs, s.units.u1, 'G1'), 'B2');
  assert.equal(standplaatsVoor(s, defs, s.units.u1, 'IT2'), null, 'te ver');
  s.units.u7.node = 'B2';
  assert.equal(standplaatsVoor(s, defs, s.units.u1, 'B2'), 'B1', 'al ernaast: vecht vanaf de eigen plek');
});

test('omsingeld: alleen als ELK buurpunt door de vijand bezet is', () => {
  const s = stand({ u1: ['een', 'p1', 'G1'], u7: ['een', 'p2', 'B2'], u8: ['een', 'p2', 'B3'] });
  assert.equal(isOmsingeld(s, s.units.u1), true);
  s.units.u8.owner = 'p1';
  assert.equal(isOmsingeld(s, s.units.u1), false, 'een eigen figuur ernaast: niet omsingeld');
});

test('wouldSurround: wie het laatste vrije buurpunt bezet, sluit de vijand in', () => {
  const s = stand({ u7: ['een', 'p2', 'G1'], u1: ['een', 'p1', 'B2'], u2: ['een', 'p1', 'B4'] });
  assert.deepEqual(wouldSurround(s, s.units.u2, 'B3').map((u) => u.uid), ['u7']);
  assert.deepEqual(wouldSurround(s, s.units.u2, 'R3'), []);
});

test('Aanvallen na een stap: met de rest-MP haal je alleen nog vijanden binnen bereik (een aanval kost één stap)', () => {
  const s = stand({ u1: ['drie', 'p1', 'L1'], u7: ['een', 'p2', 'L3'] });
  assert.deepEqual(set(aanvalsDoelen(s, defs, s.units.u1, 2)), ['L3'], '2 MP over: één stap naar L2, dan vechten');
  assert.deepEqual(set(aanvalsDoelen(s, defs, s.units.u1, 1)), [], '1 MP over: L3 staat niet naast je');
  s.units.u7.node = 'L2';
  assert.deepEqual(set(aanvalsDoelen(s, defs, s.units.u1, 1)), ['L2'], '1 MP over: een vijand naast je haal je nog');
  assert.equal(standplaatsVoor(s, defs, s.units.u1, 'L2', 1), 'L1');
  s.units.u1.status = ['frozen'];
  assert.deepEqual(set(aanvalsDoelen(s, defs, s.units.u1, 2)), [], 'bevroren: niet aanvallen');
});

test('Aanvallen na een stap geeft nooit méér bereik dan in één keer lopen en vechten', () => {
  const punten = Object.keys(NODES);
  let gecontroleerd = 0;
  for (const A of punten) for (const C of punten) {
    if (A === C) continue;
    const s = stand({ u1: ['drie', 'p1', A], u7: ['een', 'p2', C] });
    const inEenKeer = aanvalsDoelen(s, defs, s.units.u1, 3);
    for (const t of legalMoves(s, defs, s.units.u1)) {
      if (t === C) continue;
      const stappen = bfs(s, A, t).length - 1;
      const na = stand({ u1: ['drie', 'p1', t], u7: ['een', 'p2', C] });
      for (const d of aanvalsDoelen(na, defs, na.units.u1, 3 - stappen)) { assert.ok(inEenKeer.has(d), `${A}→${t}, daarna ${d}`); gecontroleerd++; }
    }
  }
  assert.ok(gecontroleerd > 100);
});
