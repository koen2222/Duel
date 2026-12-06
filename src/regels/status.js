// Statussen van een figuur: Wacht, en de speciale statussen (gif, brand,
// verlamming, …) met de abilities die ertegen beschermen. Puur: de staat en de
// figuurdata (defs) komen binnen als parameter; deze functies passen het figuur
// zelf aan (in place).
import { abilityOf } from './zetten.js';

export const SPECIAL = ['poison','badlypoison','burn','paralysis','confusion','sleep','frozen','curse'];

// Wacht: het figuur slaat zijn volgende beurt over (gaat eraf ná die beurt).
export function markWait(staat, u) {
  if (!u.status.includes('wait')) u.status.push('wait');
  u.waitTurn = (staat && staat.turnN) || 0;
}

export function immuneTo(defs, u, st) {
  const ab = abilityOf(defs, u);
  if (st === 'sleep' && (ab === 'insomnia' || ab === 'icewall')) return true;
  if ((st === 'burn' || st === 'frozen') && ab === 'icewall') return true;
  if (st === 'paralysis' && ab === 'grounding') return true;
  return false;
}

// Een status geven. Een figuur heeft hooguit één speciale status: een nieuwe
// vervangt de oude. Andere statussen (Bolwerk) komen erbij; Wacht via markWait.
export function applyCondition(staat, defs, u, st) {
  if (st === 'wait') { markWait(staat, u); return; }
  if (immuneTo(defs, u, st)) return;
  if (!SPECIAL.includes(st)) { if (!u.status.includes(st)) u.status.push(st); return; }
  u.status = u.status.filter(s => !SPECIAL.includes(s));
  u.status.push(st);
}
