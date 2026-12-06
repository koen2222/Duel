// Tests voor het bord (src/regels/bord.js). Draaien: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NODES, ROUTES, ADJ } from '../../src/regels/bord.js';

const punten = Object.keys(NODES);
const vanType = (type, owner) => punten.filter((k) => NODES[k].type === type && (!owner || NODES[k].owner === owner));
function afstanden(van) {
  const d = { [van]: 0 }, q = [van];
  while (q.length) { const n = q.shift(); for (const m of ADJ[n]) if (!(m in d)) { d[m] = d[n] + 1; q.push(m); } }
  return d;
}

test('28 punten: 22 gewone, per speler 2 startpunten en 1 doel', () => {
  assert.equal(punten.length, 28);
  assert.equal(vanType('regular').length, 22);
  for (const p of ['p1', 'p2']) {
    assert.equal(vanType('entry', p).length, 2);
    assert.equal(vanType('goal', p).length, 1);
  }
});

test('34 lijnen, alleen tussen bestaande punten, zonder dubbele', () => {
  assert.equal(ROUTES.length, 34);
  const gezien = new Set();
  for (const [a, b] of ROUTES) {
    assert.ok(NODES[a] && NODES[b], `${a}-${b}`);
    assert.notEqual(a, b);
    const sleutel = [a, b].sort().join('-');
    assert.ok(!gezien.has(sleutel), `dubbel: ${sleutel}`);
    gezien.add(sleutel);
  }
});

test('buren gaan twee kanten op en elk punt heeft 2 of 3 buren', () => {
  for (const k of punten) {
    assert.ok(ADJ[k].size === 2 || ADJ[k].size === 3, `${k} heeft ${ADJ[k].size} buren`);
    for (const m of ADJ[k]) assert.ok(ADJ[m].has(k), `${k}-${m}`);
  }
});

test('elk doel heeft precies 2 toegangen', () => {
  assert.deepEqual([...ADJ.G1].sort(), ['B2', 'B3']);
  assert.deepEqual([...ADJ.G2].sort(), ['T2', 'T3']);
});

test('van een eigen startpunt naar het vijandelijke doel: 6 stappen, naar het eigen doel 3', () => {
  for (const s of vanType('entry', 'p1')) { const d = afstanden(s); assert.equal(d.G2, 6); assert.equal(d.G1, 3); }
  for (const s of vanType('entry', 'p2')) { const d = afstanden(s); assert.equal(d.G1, 6); assert.equal(d.G2, 3); }
});

test('het bord is 180° symmetrisch (online spiegelt zo de zetten)', () => {
  const xs = punten.map((k) => NODES[k].x), ys = punten.map((k) => NODES[k].y);
  const sx = Math.min(...xs) + Math.max(...xs), sy = Math.min(...ys) + Math.max(...ys);
  const spiegel = {};
  for (const k of punten) {
    const m = punten.find((j) => NODES[j].x === sx - NODES[k].x && NODES[j].y === sy - NODES[k].y);
    assert.ok(m, `geen spiegelpunt voor ${k}`);
    spiegel[k] = m;
    assert.equal(NODES[m].type, NODES[k].type);
    if (NODES[k].owner) assert.equal(NODES[m].owner, NODES[k].owner === 'p1' ? 'p2' : 'p1');
  }
  for (const [a, b] of ROUTES) assert.ok(ADJ[spiegel[a]].has(spiegel[b]), `gespiegelde lijn ${a}-${b}`);
});
