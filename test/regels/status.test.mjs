// Tests voor statussen (src/regels/status.js). Draaien: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCondition, immuneTo, markWait } from '../../src/regels/status.js';

const defs = { figuur: {}, slapeloos: { ability: 'insomnia' }, ijsmuur: { ability: 'icewall' }, geaard: { ability: 'grounding' } };
const figuur = (defKey = 'figuur', status = []) => ({ uid: 'u1', defKey, status: [...status] });

test('maar één speciale status tegelijk: een nieuwe vervangt de oude; Bolwerk en Wacht blijven staan', () => {
  const u = figuur('figuur', ['poison', 'bulwark', 'wait']);
  applyCondition({ turnN: 2 }, defs, u, 'burn');
  assert.deepEqual(u.status, ['bulwark', 'wait', 'burn']);
  applyCondition({ turnN: 2 }, defs, u, 'bulwark');
  assert.deepEqual(u.status, ['bulwark', 'wait', 'burn'], 'Bolwerk niet dubbel');
});

test('Wacht: het figuur slaat zijn volgende beurt over (onthoudt in welke beurt het Wacht kreeg)', () => {
  const u = figuur();
  applyCondition({ turnN: 7 }, defs, u, 'wait');
  assert.deepEqual(u.status, ['wait']);
  assert.equal(u.waitTurn, 7);
  markWait({ turnN: 9 }, u);
  assert.deepEqual(u.status, ['wait'], 'niet dubbel');
  assert.equal(u.waitTurn, 9);
});

test('immuun: Slapeloos voor Slaap, IJsmuur voor Slaap/Brand/Bevroren, Geaard voor Verlamming', () => {
  assert.equal(immuneTo(defs, figuur('slapeloos'), 'sleep'), true);
  for (const st of ['sleep', 'burn', 'frozen']) assert.equal(immuneTo(defs, figuur('ijsmuur'), st), true, st);
  assert.equal(immuneTo(defs, figuur('ijsmuur'), 'poison'), false);
  assert.equal(immuneTo(defs, figuur('geaard'), 'paralysis'), true);
  const u = figuur('ijsmuur', ['poison']);
  applyCondition({ turnN: 1 }, defs, u, 'burn');
  assert.deepEqual(u.status, ['poison'], 'een immuun figuur houdt zijn oude status');
});
