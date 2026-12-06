// Acties: wat een speler doet en wat daaruit volgt, als een lijst gebeurtenissen
// (events). Puur: geen DOM, geen toeval. (#9 stap 3)
//
//   beslis(staat, defs, actie) → events        de staat zelf blijft ongemoeid
//   pasToe(staat, defs, event)                  past één gebeurtenis toe (in place)
//   applyAction(staat, defs, actie) → events    beslis + alles toepassen
//
// Het scherm speelt de events één voor één af (met animaties) en past ze dan
// met pasToe toe; een server of test past ze meteen allemaal toe. Zo is er één
// set regels voor solo, hotseat, AI en online.
//
// Acties (dezelfde vorm als de online-berichten):
//   { t: 'inzet', uid, punt }   figuur van de zijlijn inzetten (en meteen doorlopen)
//   { t: 'zet', uid, punt }     lopen naar een leeg punt of het vijandelijke doel. Heb je
//                               daarna nog MP over en een vijand binnen bereik, dan
//                               mag je nog aanvallen (state.naZet); met meteenKlaar:
//                               true (de computer) is de zet meteen af
//   { t: 'klaar', uid }         na zo'n stap toch niet aanvallen: de zet is af
//   { t: 'einde' }              beurt beëindigen
// Aanvallen en kaarten volgen in een volgende stap van #9.
//
// Events:
//   { e: 'inzet', uid, entry }          figuur komt op een startpunt
//   { e: 'loop', uid, pad, naar }       figuur loopt naar `naar` (pad: voor de animatie; kan null zijn)
//   { e: 'naZet', uid, mp }             na de stap mag deze figuur met nog `mp` MP aanvallen
//   { e: 'naZetKlaar' }                 die keuze is voorbij
//   { e: 'aura', uid, soort, geraakt }  ability bij inzet ('blessing', 'raise'); geraakt = uids die er iets aan hadden
//   { e: 'status', uid, status }        nieuwe statuslijst van een figuur
//   { e: 'actieGedaan' }                de zet van deze beurt is gedaan
//   { e: 'ko', uid, vanaf, reden }      KO ('omsingeld', 'gif')
//   { e: 'beurtWissel' }                de beurt gaat naar de ander (Slaap, Wacht, P.C. → zijlijn, …)
//   { e: 'einde', winnaar, soort }      potje voorbij ('goal', 'lockout', …)
import { NODES, ADJ } from './bord.js';
import { abilityOf, canPhase, unitAt, bfs, effMP, deployTargets, legalMoves, aanvalsDoelen, isOmsingeld, hasAnyAction } from './zetten.js';

const ander = (p) => (p === 'p1' ? 'p2' : 'p1');

// Wacht: het figuur slaat zijn volgende beurt over (gaat eraf ná die beurt).
export function markWait(staat, u) {
  if (!u.status.includes('wait')) u.status.push('wait');
  u.waitTurn = (staat && staat.turnN) || 0;
}

export function pasToe(staat, defs, ev) {
  const u = ev.uid ? staat.units[ev.uid] : null;
  switch (ev.e) {
    case 'inzet':
      u.node = ev.entry;
      staat.bench[u.owner] = staat.bench[u.owner].filter(x => x !== u.uid);
      break;
    case 'loop':
      u.node = ev.naar;
      break;
    case 'naZet':
      staat.naZet = { uid: ev.uid, mp: ev.mp };
      break;
    case 'naZetKlaar':
      staat.naZet = null;
      break;
    case 'aura':
      break;   // alleen voor het scherm; de gevolgen staan in de 'status'-events
    case 'status':
      u.status = [...ev.status];
      break;
    case 'actieGedaan':
      staat.actionsLeft--;
      staat.firstMoveDone = true;
      break;
    case 'ko':
      u.node = null; u.status = [];
      // Bergvast: sla het P.C. over, direct terug naar de bank met Wacht
      if (abilityOf(defs, u) === 'mountain') { markWait(staat, u); staat.bench[u.owner].push(u.uid); }
      else staat.hc[u.owner].push(u.uid);
      break;
    case 'beurtWissel': {
      // Slaap geneest via een aangrenzende bondgenoot
      for (const f of Object.values(staat.units)) {
        if (!f.node || !f.status.includes('sleep')) continue;
        if ([...ADJ[f.node]].some(n => { const o = unitAt(staat, n); return o && o.owner === f.owner; })) f.status = f.status.filter(s => s !== 'sleep');
      }
      // Wacht gaat eraf ná de beurt die het figuur moest overslaan (niet meteen bij toekennen).
      const ending = staat.turn, turnN = staat.turnN || 0;
      for (const f of Object.values(staat.units)) {
        if (f.owner === ending && f.status.includes('wait') && (f.waitTurn ?? -1) < turnN) f.status = f.status.filter(s => s !== 'wait');
      }
      staat.turn = ander(ending);
      staat.turnN = turnN + 1;
      staat.actionsLeft = 1; staat.naZet = null;
      staat.plateUsed = false; staat.pendingPlate = null; staat.mpBonus = {}; staat.warcry = { p1: false, p2: false };
      for (const f of Object.values(staat.units)) f.fx = {};   // kaart-effecten gelden 'deze beurt'
      // Afschudden: wis statussen aan het begin van jouw beurt
      for (const f of Object.values(staat.units)) {
        if (f.owner === staat.turn && abilityOf(defs, f) === 'shed') f.status = f.status.filter(s => s === 'wait' || s === 'bulwark');
      }
      // P.C. → zijlijn aan het begin van je beurt (Duel 1:1) — vóór de gif-KO's,
      // zodat wie deze beurt door gif KO gaat niet meteen weer op de zijlijn staat.
      while (staat.hc[staat.turn].length) staat.bench[staat.turn].push(staat.hc[staat.turn].shift());
      break;
    }
    case 'einde':
      staat.over = true; staat.winnaar = ev.winnaar; staat.eindeSoort = ev.soort;
      break;
    default:
      throw new Error(`onbekend event: ${ev.e}`);
  }
}

// --- Beslissen ---------------------------------------------------------------
// Werkt op een kopie van de staat, zodat elke volgende stap de gevolgen van de
// vorige ziet (een KO na een zet, een lockout na een KO).
const SCHERMVELDEN = ['legalTargets', 'pendingFX', 'portals', 'craters', 'selected', 'pendingDeploy', 'locked', 'animating', 'aiThinking'];
function verslag(staat, defs) {
  const kopie = {};
  for (const [k, v] of Object.entries(staat)) if (!SCHERMVELDEN.includes(k)) kopie[k] = v;
  const w = structuredClone(kopie), events = [];
  return { w, events, doe(ev) { pasToe(w, defs, ev); events.push(ev); } };
}
function fout(tekst) { throw new Error(`ongeldige zet: ${tekst}`); }

// Na inzetten of lopen: de zet is gedaan, omsingelde figuren gaan KO, en wie
// daarna niets meer kan, verliest (lockout).
function naActie(v, defs) {
  v.doe({ e: 'actieGedaan' });
  for (const u of Object.values(v.w.units)) {
    if (isOmsingeld(v.w, u)) v.doe({ e: 'ko', uid: u.uid, vanaf: u.node, reden: 'omsingeld' });
  }
  if (v.w.actionsLeft <= 0 && !hasAnyAction(v.w, defs, v.w.turn)) v.doe({ e: 'einde', winnaar: ander(v.w.turn), soort: 'lockout' });
}

function inzet(v, defs, { uid, punt }) {
  const w = v.w, u = w.units[uid];
  if (w.naZet) fout(`inzet ${uid}: eerst aanvallen of stoppen na de stap`);
  if (!u || u.owner !== w.turn || !w.bench[u.owner].includes(uid) || u.status.includes('wait') || w.actionsLeft <= 0) fout(`inzet ${uid}`);
  if (!deployTargets(w, defs, u).has(punt)) fout(`inzet ${uid} → ${punt}`);
  // Het startpunt: het gekozen punt zelf, of het vrije startpunt met het kortste pad erheen.
  let entry = null, best = Infinity;
  for (const [k, n] of Object.entries(NODES)) {
    if (n.type !== 'entry' || n.owner !== u.owner || unitAt(w, k)) continue;
    if (k === punt) { entry = k; best = 0; break; }
    const p = bfs(w, k, punt); if (p && p.length - 1 < best) { best = p.length - 1; entry = k; }
  }
  v.doe({ e: 'inzet', uid, entry });
  if (entry && punt !== entry) v.doe({ e: 'loop', uid, pad: bfs(w, entry, punt, canPhase(defs, u)), naar: punt });
  // Abilities bij inzet
  const ab = abilityOf(defs, u);
  if (ab === 'blessing' && u.node) {
    // Zegenende Aura: wis de status van aangrenzende bondgenoten (Wacht en Bolwerk blijven)
    const geraakt = [];
    const nieuw = [];
    for (const n of ADJ[u.node]) {
      const o = unitAt(w, n);
      if (!o || o.owner !== u.owner) continue;
      if (o.status.some(s => s !== 'wait' && s !== 'bulwark')) geraakt.push(o.uid);
      nieuw.push({ e: 'status', uid: o.uid, status: o.status.filter(s => s === 'wait' || s === 'bulwark') });
    }
    v.doe({ e: 'aura', uid, soort: 'blessing', geraakt });
    for (const ev of nieuw) v.doe(ev);
  } else if (ab === 'raise') {
    // Zielenoproep: wis Wacht van je eigen zijlijn (sneller herinzetten)
    const geraakt = w.bench[u.owner].filter(id => w.units[id].status.includes('wait'));
    const nieuw = w.bench[u.owner].map(id => ({ e: 'status', uid: id, status: w.units[id].status.filter(s => s !== 'wait') }));
    v.doe({ e: 'aura', uid, soort: 'raise', geraakt });
    for (const ev of nieuw) v.doe(ev);
  }
  naActie(v, defs);
}

function zet(v, defs, { uid, punt, meteenKlaar }) {
  const w = v.w, u = w.units[uid];
  if (!u || u.owner !== w.turn || !u.node || w.actionsLeft <= 0) fout(`zet ${uid}`);
  if (w.naZet) fout(`zet ${uid}: na een stap kan alleen nog een aanval (volgt in een volgende stap) of 'klaar'`);
  if (!legalMoves(w, defs, u).has(punt)) fout(`zet ${uid} → ${punt}`);
  const o = unitAt(w, punt);
  if (o && o.owner !== u.owner) fout(`aanval ${uid} → ${punt} (aanvallen volgt in een volgende stap)`);
  // Wat kost de stap, en wat blijft er over? (MP van vóór de stap)
  const budget = effMP(w, defs, u);
  const pad = bfs(w, u.node, punt, canPhase(defs, u));
  const stappen = pad ? pad.length - 1 : budget;
  v.doe({ e: 'loop', uid, pad, naar: punt });
  const n = NODES[punt];
  if (n.type === 'goal' && n.owner !== u.owner) { v.doe({ e: 'einde', winnaar: u.owner, soort: 'goal' }); return; }
  // Aanvallen na een stap: met de rest van je MP mag je nog een vijand aanvallen.
  // Het bereik is precies wat je in één keer ook had gehaald (zie aanvalsDoelen).
  const over = budget - stappen;
  if (!meteenKlaar && over > 0 && aanvalsDoelen(w, defs, u, over).size) { v.doe({ e: 'naZet', uid, mp: over }); return; }
  naActie(v, defs);
}

// Na een stap toch niet aanvallen: de zet is af.
function klaar(v, defs, { uid }) {
  if (!v.w.naZet || v.w.naZet.uid !== uid) fout(`klaar ${uid}: geen stap om af te maken`);
  v.doe({ e: 'naZetKlaar' });
  naActie(v, defs);
}

function einde(v, defs) {
  const w = v.w;
  if (w.over) return;
  v.doe({ e: 'beurtWissel' });
  // Duel: vergiftigd/zwaar vergiftigd op het veld is KO aan het begin van jouw beurt
  for (const u of Object.values(w.units)) {
    if (u.owner !== w.turn || !u.node) continue;
    if (u.status.includes('poison') || u.status.includes('badlypoison')) v.doe({ e: 'ko', uid: u.uid, vanaf: u.node, reden: 'gif' });
  }
  if (!hasAnyAction(w, defs, w.turn)) v.doe({ e: 'einde', winnaar: ander(w.turn), soort: 'lockout' });
}

export function beslis(staat, defs, actie) {
  const v = verslag(staat, defs);
  if (v.w.over && actie.t !== 'einde') fout('het potje is voorbij');
  if (actie.t === 'inzet') inzet(v, defs, actie);
  else if (actie.t === 'zet') zet(v, defs, actie);
  else if (actie.t === 'klaar') klaar(v, defs, actie);
  else if (actie.t === 'einde') einde(v, defs);
  else fout(`onbekende actie ${actie.t}`);
  return v.events;
}

export function applyAction(staat, defs, actie) {
  const events = beslis(staat, defs, actie);
  for (const ev of events) pasToe(staat, defs, ev);
  return events;
}
