// Tests voor de toevalsbron van de regels (src/regels/toeval.js). Draaien: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maakRng } from '../../src/regels/toeval.js';

test('zelfde zaad geeft dezelfde reeks, ander zaad een andere', () => {
  const a = maakRng(12345), b = maakRng(12345), c = maakRng(12346);
  const ra = Array.from({ length: 50 }, a), rb = Array.from({ length: 50 }, b), rc = Array.from({ length: 50 }, c);
  assert.deepEqual(ra, rb);
  assert.notDeepEqual(ra, rc);
});

test('getallen tussen 0 en 1, en over 96 vakken netjes verdeeld', () => {
  const rng = maakRng(2026), tel = new Array(96).fill(0);
  for (let i = 0; i < 96000; i++) { const x = rng(); assert.ok(x >= 0 && x < 1); tel[Math.floor(x * 96)]++; }
  for (const n of tel) assert.ok(n > 850 && n < 1150, `vak ${n}× (verwacht ~1000)`);
});

test('vaste uitkomst (online moeten beide spelers precies dit trekken)', () => {
  const rng = maakRng(1);
  assert.deepEqual(Array.from({ length: 3 }, () => Math.floor(rng() * 96)), [60, 0, 50]);   // zelfde als de oude maakRng uit de engine
});
