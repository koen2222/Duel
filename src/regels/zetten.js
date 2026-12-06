// Zetten: waar kan een figuur heen, waar kan hij inzetten, hoeveel MP heeft hij,
// en wanneer is een figuur omsingeld. Puur: de staat (`state`) en de figuurdata
// (`defs` = UNIT_DEFS uit laadDex) komen binnen als parameter; niets hier
// verandert de staat. Lijsten van punten zijn een Set.
import { NODES, ADJ } from './bord.js';

export function abilityOf(defs, u) { return u && defs[u.defKey] ? defs[u.defKey].ability : null; }
// Sluipen/Vleugelslag (of de kaart Sluiermantel): dwars door bezette punten.
export function canPhase(defs, u) { const a = abilityOf(defs, u); return a === 'stalk' || a === 'fly' || !!(u && u.fx && u.fx.phase); }
// Contact-status: welke status krijgt de tegenstander die met deze ability vecht?
export function contactStatusOf(ability) { return { enchant:'confusion', emberrune:'burn', rot:'poison', infernal:'burn' }[ability] || null; }

export function unitAt(state, k) { return Object.values(state.units).find(u => u.node === k); }

// Zijn ALLE startpunten van deze speler door de tegenstander bezet? Dan kan hij
// niets meer inzetten — in Duel een erkende (en met kaarten gecounterde) situatie.
export function entriesBlockedBy(state, player) {
  const mine = Object.entries(NODES).filter(([, n]) => n.type === 'entry' && n.owner === player);
  if (!mine.length) return false;
  return mine.every(([k]) => { const o = unitAt(state, k); return o && o.owner !== player; });
}

// Ability-MP: +1 als deze unit 'pack' heeft en naast een bondgenoot staat,
// of naast een bondgenoot met 'command' (Aanvoerder) staat.
export function abilityMPBonus(state, defs, u) {
  if (!u.node) return 0;
  const neighbours = [...ADJ[u.node]].map(k => unitAt(state, k)).filter(o => o && o.owner === u.owner);
  let bonus = 0;
  if (abilityOf(defs, u) === 'pack' && neighbours.length) bonus += 1;
  if (abilityOf(defs, u) === 'swiftswim' && neighbours.some(o => defs[o.defKey] && defs[o.defKey].fac === 'Water')) bonus += 1;
  if (neighbours.some(o => abilityOf(defs, o) === 'command')) bonus += 1;
  return bonus;
}

export function effMP(state, defs, u) {
  // Tegenaanval: extra bewegingsruimte zolang je aanvoer geblokkeerd is
  const counter = (state.counterAttack && state.counterAttack[u.owner] && entriesBlockedBy(state, u.owner)) ? 1 : 0;
  let mp = Math.min(3, defs[u.defKey].mp + (state.mpBonus[u.uid] || 0) + (state.warcry[u.owner] ? 1 : 0) + abilityMPBonus(state, defs, u) + counter);
  if (!state.firstMoveDone) mp = Math.max(1, mp - 1); // Duel: allereerste zet van het potje MP-1
  return mp;
}

// Duel: deployen via entry kost 1 MP; resterende MP mag direct doorbewegen (alleen naar lege punten)
export function deployTargets(state, defs, u) {
  const budget = effMP(state, defs, u) - 1;
  const out = new Set();
  for (const [k, n] of Object.entries(NODES)) {
    if (n.type !== 'entry' || n.owner !== u.owner || unitAt(state, k)) continue;
    out.add(k);
    const seen = new Map([[k, 0]]), q = [[k, 0]];
    while (q.length) { const [nd, d] = q.shift(); if (d >= budget) continue; for (const nx of ADJ[nd]) { if (unitAt(state, nx)) continue; if (seen.has(nx) && seen.get(nx) <= d + 1) continue; seen.set(nx, d + 1); out.add(nx); q.push([nx, d + 1]); } }
  }
  return out;
}

// `budget` (optioneel): rekenen met minder MP dan effMP — na een stap is dat
// wat er nog over is (zie aanvalsDoelen).
export function legalMoves(state, defs, u, budget) {
  if (u.status.includes('wait') || u.status.includes('sleep')) return new Set();
  const frozen = u.status.includes('frozen');
  const phase = canPhase(defs, u);   // Sluipen/Vleugelslag: dwars door bezette punten
  const mp = budget ?? effMP(state, defs, u);
  const out = new Set(), seen = new Map([[u.node, 0]]), q = [[u.node, 0]];
  while (q.length) {
    const [n, d] = q.shift(); if (d >= mp) continue;
    for (const nx of ADJ[n]) {
      const occ = unitAt(state, nx);
      if (occ && occ.owner !== u.owner) {
        // aanvallen op de vijand — alleen vanaf een punt waar je kunt staan; wie
        // over een figuur heen vliegt/sluipt, kan niet vanaf diens plek vechten
        if (!frozen && (n === u.node || !unitAt(state, n))) out.add(nx);
        if (phase && (!seen.has(nx) || seen.get(nx) > d+1)) { seen.set(nx, d+1); q.push([nx, d+1]); } // eroverheen
        continue;
      }
      if (occ) {                                              // eigen unit: nooit landen
        if (phase && (!seen.has(nx) || seen.get(nx) > d+1)) { seen.set(nx, d+1); q.push([nx, d+1]); }
        continue;
      }
      if (seen.has(nx) && seen.get(nx) <= d+1) continue;
      seen.set(nx, d+1); out.add(nx); q.push([nx, d+1]);
    }
  }
  return out;
}

// Het dichtstbijzijnde punt (binnen MP, met dezelfde loopregels als
// legalMoves) naast `doel` waar u kan staan om aan te vallen; null als dat niet kan.
export function standplaatsVoor(state, defs, u, doel, budget) {
  const phase = canPhase(defs, u), mp = budget ?? effMP(state, defs, u);
  const seen = new Set([u.node]), q = [[u.node, 0]];
  while (q.length) {
    const [n, d] = q.shift();
    if (ADJ[n].has(doel) && (n === u.node || !unitAt(state, n))) return n;
    if (d >= mp - 1) continue;
    for (const nx of ADJ[n]) {
      if (seen.has(nx)) continue;
      const occ = unitAt(state, nx);
      if (occ && !phase) continue;
      seen.add(nx); q.push([nx, d + 1]);
    }
  }
  return null;
}

// Aanvallen na een stap: welke vijanden haalt u nog met `budget` MP? Een
// aanval kost één stap (je loopt de vijand in), dus met 1 MP over alleen een
// vijand die al naast je staat. Zelfde loopregels als legalMoves.
export function aanvalsDoelen(state, defs, u, budget) {
  const out = new Set();
  for (const k of legalMoves(state, defs, u, budget)) { const o = unitAt(state, k); if (o && o.owner !== u.owner) out.add(k); }
  return out;
}

// Kortste pad van start naar end (lijst van punten), om bezette punten heen
// tenzij `phase`; null als er geen pad is.
export function bfs(state, start, end, phase) {
  const q = [[start]], seen = new Set([start]);
  while (q.length) { const p = q.shift(); const last = p[p.length-1]; if (last === end) return p; for (const n of ADJ[last]) { if (seen.has(n)) continue; if (n !== end && unitAt(state, n) && !phase) continue; seen.add(n); q.push([...p, n]); } } return null;
}

export function occupantAfterMove(state, node, mover, dest) {
  if (node === dest) return mover;
  if (mover && mover.node && node === mover.node) return null;
  return unitAt(state, node);
}

// Welke vijanden zouden omsingeld raken als `mover` naar `dest` loopt?
export function wouldSurround(state, mover, dest) {
  if (!mover || !dest || !state) return [];
  const victims = [];
  for (const u of Object.values(state.units)) {
    if (!u.node || u.owner === mover.owner || u.uid === mover.uid) continue;
    if (u.node === dest) continue;
    const adj = ADJ[u.node];
    if (!adj || !adj.size) continue;   // ADJ is een Set: .size, niet .length
    let allEnemy = true;
    for (const n of adj) {
      const occ = occupantAfterMove(state, n, mover, dest);
      if (!(occ && occ.owner === mover.owner)) { allEnemy = false; break; }
    }
    if (allEnemy) victims.push(u);
  }
  return victims;
}

// Duel-regel, letterlijk: "A Pokémon will be knocked out if the OPPONENT'S
// Pokémon are occupying all the points a Pokémon could possibly move to" — en
// "this requires ALL adjacent spaces to be filled with your Pokémon". Ingesloten
// raken door je eigen figuren mag dus wel (dan kun je alleen niet bewegen).
export function isOmsingeld(state, u) {
  if (!u.node) return false;
  return [...ADJ[u.node]].every(n => { const o = unitAt(state, n); return o && o.owner !== u.owner; });
}

// Kan deze speler nog iets doen (inzetten of een figuur bewegen)? Zo niet, dan
// verliest hij (lockout).
export function hasAnyAction(state, defs, player) {
  const deployable = state.bench[player].some(uid => !state.units[uid].status.includes('wait'));
  if (deployable) { for (const [k,n] of Object.entries(NODES)) if (n.type==='entry' && n.owner===player && !unitAt(state, k)) return true; }
  for (const u of Object.values(state.units)) {
    if (u.owner !== player || !u.node) continue;
    if (u.status.includes('sleep') || u.status.includes('wait')) continue;
    if (legalMoves(state, defs, u).size > 0) return true;
  }
  return false;
}
