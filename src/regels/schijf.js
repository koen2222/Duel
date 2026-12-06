// De schijf: vakken opbouwen uit de dex, statussen die de schijf veranderen,
// Verwarring, de uitkomst van een botsing tussen twee vakken en level-up.
// Puur: geen DOM, geen toeval. Waar staat welke regel in het spel: docs/REGELS.md.
//
// Een vak (slot) is een object { k, v?, name?, effect?, stars? } met k één van
// 'white', 'gold', 'purple', 'blue', 'red' (rood = Miss). Een schijf heeft 96 vakken.

// Slot-helpers. Sinds sessie 23 dragen aanvallen hun NAAM in het slot zelf, en
// heeft elke unit TWEE onderscheiden white-aanvallen (hoofd + snelle bijaanval,
// verschillende waarde). Duel-reden: burn/paralysis maakt alleen de KLEINSTE
// aanval Miss — met één aanvalswaarde wiste dat het hele wiel (Koens miss-loop).
// Totale white-schade per unit is ~gelijk gehouden aan de oude data (±20).
export const W=(n,v,name,effect)=>Array.from({length:n},()=>({k:'white',v,name,effect}));
export const G=(n,v,name,effect)=>Array.from({length:n},()=>({k:'gold',v,name,effect}));
export const B=(n,name)=>Array.from({length:n},()=>({k:'blue',name}));
export const R=n=>Array.from({length:n},()=>({k:'red'}));
export const P=(n,effect,stars,name)=>Array.from({length:n},()=>({k:'purple',stars,effect,name}));

export function buildSlotsFromDex(e) {
  if (e.segments && e.segments.length) {
    const out = [];
    for (const s of e.segments) {
      const n = s.n | 0;
      if (s.k === 'white') out.push(...W(n, s.v, s.name, s.effect));
      else if (s.k === 'gold') out.push(...G(n, s.v, s.name, s.effect));
      else if (s.k === 'purple') out.push(...P(n, s.effect, s.stars, s.name));
      else if (s.k === 'blue') out.push(...B(n, s.name));
      else if (s.k === 'red') out.push(...R(n));
    }
    return out;
  }
  const out = [];
  for (const w of (e.w || [])) out.push(...W(w.n, w.v, w.name, w.effect));
  for (const g of (e.g || [])) out.push(...G(g.n, g.v, g.name, g.effect));
  for (const p of (e.p || [])) out.push(...P(p.n, p.effect, p.stars, p.name));
  if (e.b) out.push(...B(e.b));
  if (e.r) out.push(...R(e.r));
  return out;
}

// Zet de platte slot-lijst in de vaste schijf-volgorde uit de dex (bv. "G3 W3 R2 W2 P3 R1 B2").
export function arrangeSlots(slots, layout) {
  if (!layout || !slots || !slots.length) return null;
  const pool = { white: [], gold: [], purple: [], blue: [], red: [] };
  for (const s of slots) { if (pool[s.k]) pool[s.k].push(s); }
  const map = { W: 'white', G: 'gold', P: 'purple', B: 'blue', R: 'red' };
  const out = [];
  for (const part of String(layout).trim().split(/\s+/)) {
    const kind = map[part[0]];
    const n = parseInt(part.slice(1), 10);
    if (!kind || !n) continue;
    out.push(...pool[kind].splice(0, n));
  }
  for (const k of ['gold', 'white', 'red', 'purple', 'blue']) out.push(...pool[k]);
  return out.length === slots.length ? out : null;
}

// Leest de dex (src/dex.json) in. Geeft de tabellen die de engine gebruikt, of
// null als de dex ontbreekt of te klein is. `waarschuwingen` bevat [id, aantal]
// voor elke schijf die geen 96 vakken heeft.
export function laadDex(dex) {
  const UNIT_DEFS = {}, DISK_LAYOUT = {}, UNIT_ART = {}, UNIT_ABILITY = {}, RARITY = {}, EVOLUTIE = {};
  const waarschuwingen = [];
  if (!Array.isArray(dex) || dex.length < 18) return null;
  for (const e of dex) {
    const id = e.id;
    UNIT_DEFS[id] = { name:e.name, nameEn:e.nameEn || e.name, fac:e.fac, mp:e.mp, num:e.num, legend:!!e.legend, slots: buildSlotsFromDex(e), fromSegments: !!(e.segments && e.segments.length) };
    RARITY[id] = e.rar || 'C';
    if (e.evo) EVOLUTIE[id] = e.evo;
    if (e.art) UNIT_ART[id] = e.art;
    if (e.ability) UNIT_ABILITY[id] = e.ability;
    if (e.layout) DISK_LAYOUT[id] = e.layout;
  }
  for (const [k, def] of Object.entries(UNIT_DEFS)) {
    if (!def.fromSegments) {
      const a = DISK_LAYOUT[k] && arrangeSlots(def.slots, DISK_LAYOUT[k]);
      if (a) def.slots = a;
    }
    if (def.slots.length === 16) {
      const exp = [];
      for (const s of def.slots) for (let i = 0; i < 6; i++) exp.push({ ...s });
      def.slots = exp;
    }
    if (def.slots.length !== 96) waarschuwingen.push([k, def.slots.length]);
  }
  for (const [k, ab] of Object.entries(UNIT_ABILITY)) UNIT_DEFS[k].ability = ab;
  return { UNIT_DEFS, DISK_LAYOUT, UNIT_ART, UNIT_ABILITY, RARITY, EVOLUTIE, waarschuwingen };
}

// De schijf zoals hij met deze statussen draait. `ability` is de ability van
// het figuur (alleen 'guts' doet hier iets). Geeft een nieuwe lijst; de
// oorspronkelijke vakken blijven ongemoeid.
export function applyStatus(slots, st, ability) {
  let r = slots.map(s => ({...s}));
  const SPECIAL = ['poison','badlypoison','burn','paralysis','confusion','sleep','frozen','curse'];
  // Verlamming: de KLEINSTE aanval (minste vakken, niet-rood) wordt Miss.
  if (st.includes('paralysis')) {
    const groups = [];
    let i = 0;
    while (i < r.length) {
      const s = r[i];
      if (s.k === 'red') { i++; continue; }
      let j = i + 1;
      while (j < r.length && r[j].k === s.k && r[j].name === s.name && r[j].v === s.v && r[j].effect === s.effect) j++;
      groups.push({ i, n: j - i });
      i = j;
    }
    if (groups.length) {
      const g = groups.reduce((a, b) => b.n < a.n ? b : a);
      for (let k = g.i; k < g.i + g.n; k++) r[k] = { k: 'red' };
    }
  }
  // Brand: witte/gouden aanvallen van 10 of minder worden Miss, en -10 schade
  if (st.includes('burn')) {
    for (let i = 0; i < r.length; i++) {
      if ((r[i].k === 'white' || r[i].k === 'gold') && (r[i].v || 0) <= 10) r[i] = { k: 'red' };
    }
  }
  let mod = 0;
  if (st.includes('poison')) mod -= 20;
  if (st.includes('badlypoison')) mod -= 40;
  if (st.includes('burn')) mod -= 10;
  if (ability === 'guts' && st.some(s => SPECIAL.includes(s))) mod += 50;
  if (mod) for (let s of r) if (s.k === 'white' || s.k === 'gold') s.v = Math.max(0, (s.v || 0) + mod);
  return r;
}

// Verwarring (en X-Accuracy op een Miss): het eerstvolgende vak dat níet bij
// dezelfde aanval hoort als het vak waarop de wijzer stopte.
export function nextAttackIndex(slots, idx) {
  const n = slots.length;
  if (!n) return 0;
  const cur = slots[idx];
  const same = (s) => s && cur && s.k === cur.k && s.name === cur.name && s.v === cur.v && s.effect === cur.effect;
  let i = idx;
  let guard = 0;
  while (same(slots[i % n]) && guard < n) { i++; guard++; }
  return i % n;
}

// Uitkomst van een botsing. a = vak van de aanvaller, d = vak van de verdediger.
// Geeft { attKO, defKO, statusOnAtt, statusOnDef, attBench, defBench }.
export function purpleOutcome(effect, onDef) {
  const o = { attKO:false, defKO:false, statusOnAtt:null, statusOnDef:null, attBench:false, defBench:false };
  const hitKO = () => { if (onDef) o.defKO = true; else o.attKO = true; };
  const hitBench = () => { if (onDef) o.defBench = true; else o.attBench = true; };
  const hitSt = (st) => { if (onDef) o.statusOnDef = st; else o.statusOnAtt = st; };
  if (effect === 'knockout') hitKO();
  else if (effect === 'bench' || effect === 'benchwait') { hitBench(); if (effect === 'benchwait') hitSt('wait'); }
  else hitSt(effect || 'confusion');
  return o;
}

export function whiteWinEffect(slot, onDef, o) {
  if (slot.effect === 'bench' || slot.effect === 'benchwait') {
    if (onDef) o.defBench = true; else o.attBench = true;
    if (slot.effect === 'benchwait') { if (onDef) o.statusOnDef = 'wait'; else o.statusOnAtt = 'wait'; }
    return;
  }
  if (onDef) o.defKO = true; else o.attKO = true;
}

export function resolve(a, d) {
  const o = { attKO:false, defKO:false, statusOnAtt:null, statusOnDef:null, attBench:false, defBench:false }; const A = a.k, D = d.k;
  if (A==='red' && D==='red') return o; if (A==='blue' && D==='blue') return o; if (A==='red' && D==='blue') return o; if (D==='red' && A==='blue') return o;
  // Splash / 0-schade: vs Miss gebeurt er niets
  if (A==='red' && (D==='white' || D==='gold')) {
    if ((d.v || 0) <= 0 && !d.effect) return o;
    whiteWinEffect(d, false, o); return o;
  }
  if (D==='red' && (A==='white' || A==='gold')) {
    if ((a.v || 0) <= 0 && !a.effect) return o;
    whiteWinEffect(a, true, o); return o;
  }
  if (A==='red' && D==='purple') return purpleOutcome(d.effect, false);
  if (D==='red' && A==='purple') return purpleOutcome(a.effect, true);
  if (A==='blue' && (D==='white' || D==='purple')) return o; if (D==='blue' && (A==='white' || A==='purple')) return o;
  if (A==='blue' && D==='gold') { o.attKO = true; return o; } if (D==='blue' && A==='gold') { o.defKO = true; return o; }
  if (A==='gold' && D==='purple') { o.defKO = true; return o; } if (D==='gold' && A==='purple') { o.attKO = true; return o; }
  if (A==='purple' && D==='white') return purpleOutcome(a.effect, true);
  if (D==='purple' && A==='white') return purpleOutcome(d.effect, false);
  if (A==='purple' && D==='purple') {
    const aS = a.stars||1, dS = d.stars||1;
    if (aS > dS) return purpleOutcome(a.effect, true);
    if (dS > aS) return purpleOutcome(d.effect, false);
    return o;
  }
  if ((A==='white'||A==='gold') && (D==='white'||D==='gold')) {
    const aV = a.v||0, dV = d.v||0;
    if (aV > dV) whiteWinEffect(a, true, o);
    else if (dV > aV) whiteWinEffect(d, false, o);
  }
  return o;
}

// Level-up: n Miss-vakken worden een kopie van de sterkste witte/gouden aanval.
// Past de vakken van de schijf zelf aan (in place).
export function levelSlotBoost(slots, n = 8) {
  for (let k = 0; k < n; k++) {
    const ri = slots.findIndex(s => s.k === 'red'); if (ri < 0) return;
    let bestIdx = -1, bestV = -1;
    for (let i = 0; i < slots.length; i++) { const s = slots[i]; if ((s.k==='white' || s.k==='gold') && s.v > bestV) { bestV = s.v; bestIdx = i; } }
    if (bestIdx < 0) return;
    const copy = {...slots[bestIdx]};
    slots.splice(ri, 1);
    const insertAt = slots.findIndex(s => s.k === copy.k && s.v === copy.v && s.name === copy.name);
    slots.splice(insertAt >= 0 ? insertAt : 0, 0, copy);
  }
}
