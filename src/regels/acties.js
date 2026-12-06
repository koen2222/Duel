// Acties: wat een speler doet en wat daaruit volgt, als een lijst gebeurtenissen
// (events). Puur: geen DOM; toeval alleen via de meegegeven rng (#9 stap 3–4).
//
//   beslis(staat, defs, actie, rng) → events        de staat zelf blijft ongemoeid
//   pasToe(staat, defs, event)                       past één gebeurtenis toe (in place)
//   applyAction(staat, defs, actie, rng) → events    beslis + alles toepassen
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
//                               Staat er een vijand op `punt`, dan is het een aanval:
//                               lopen naar de standplaats en vechten (gevecht.js)
//   { t: 'klaar', uid }         na zo'n stap toch niet aanvallen: de zet is af
//   { t: 'evo', uid, ja, level } na een gewonnen gevecht: wel of niet evolueren
//                               (level = het level van de evolutie in de collectie)
//   { t: 'einde' }              beurt beëindigen
// Kaarten volgen in een volgende stap van #9.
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
//   { e: 'aanval', uid, doel }          de aanval begint (de zet van deze beurt telt)
//   { e: 'gevecht', att, def, … }       het gevecht: draaiingen en uitkomst (zie gevechtUitkomst)
//   { e: 'evoVraag', uid, … }           de winnaar mag kiezen: evolueren of niet (wacht op 'evo')
//   { e: 'evoAntwoord' }                die keuze is gemaakt
//   { e: 'evolutie', uid, naar, level } het figuur evolueert
//   { e: 'levelUp', uid }               het figuur gaat een level omhoog
//   { e: 'gevechtKlaar' }               na het gevecht: de eerste zet van het potje is gedaan
//   { e: 'einde', winnaar, soort }      potje voorbij ('goal', 'lockout', …)
import { NODES, ADJ } from './bord.js';
import { abilityOf, canPhase, contactStatusOf, unitAt, bfs, effMP, deployTargets, legalMoves, standplaatsVoor, aanvalsDoelen, isOmsingeld, hasAnyAction } from './zetten.js';
import { levelSlotBoost } from './schijf.js';
import { markWait, applyCondition } from './status.js';
import { gevechtUitkomst, evolutieBonus, kanEvolueren } from './gevecht.js';

const ander = (p) => (p === 'p1' ? 'p2' : 'p1');

// KO: naar het P.C. (Bergvast: meteen naar de zijlijn, met Wacht)
function ko(staat, defs, u) {
  u.node = null; u.status = [];
  if (abilityOf(defs, u) === 'mountain') { markWait(staat, u); staat.bench[u.owner].push(u.uid); }
  else staat.hc[u.owner].push(u.uid);
}

// Wat een gevecht verandert, in dezelfde volgorde als vroeger in runCombat.
function gevolgenVanGevecht(staat, defs, ev) {
  const att = staat.units[ev.att], def = staat.units[ev.def], r = ev.r;
  const defBegin = def.node;
  const attBevroren = att.status.includes('frozen'), defBevroren = def.status.includes('frozen');
  if (ev.bolwerk.a) att.status = att.status.filter(s => s !== 'bulwark');
  if (ev.bolwerk.d) def.status = def.status.filter(s => s !== 'bulwark');
  att.fx = {}; def.fx = {};   // kaart-effecten zijn verbruikt
  if (ev.attRetreat) att.undyingUsed = true;
  if (ev.defRetreat) def.undyingUsed = true;
  let attNaar = att.node, defNaar = def.node;
  if (r.attKO || r.attBench || ev.attRetreat) attNaar = null;
  if (r.defKO || r.defBench || ev.defRetreat) defNaar = null;
  if (r.defKO && !r.attKO) attNaar = defBegin;   // de winnaar neemt de plek van de verliezer in
  if (r.statusOnAtt) applyCondition(staat, defs, att, r.statusOnAtt);
  if (r.statusOnDef) applyCondition(staat, defs, def, r.statusOnDef);
  // Contact-abilities: status op de overlevende tegenstander (en op zichzelf bij Helse Jacht)
  const contact = (src, tgt, srcLeeft, tgtLeeft) => {
    const st = contactStatusOf(abilityOf(defs, src)); if (!st) return;
    if (tgtLeeft && !tgt.status.includes(st)) applyCondition(staat, defs, tgt, st);
    if (abilityOf(defs, src) === 'infernal' && srcLeeft && !src.status.includes('burn')) applyCondition(staat, defs, src, 'burn');
  };
  contact(att, def, !r.attKO, !r.defKO);
  contact(def, att, !r.defKO, !r.attKO);
  att.node = attNaar; def.node = defNaar;
  if (r.attKO) ko(staat, defs, att);
  if (r.defKO) ko(staat, defs, def);
  if (r.attBench) { att.node = null; if (r.statusOnAtt === 'wait') markWait(staat, att); staat.bench[att.owner].push(att.uid); }
  if (r.defBench) { def.node = null; if (r.statusOnDef === 'wait') markWait(staat, def); staat.bench[def.owner].push(def.uid); }
  // Onverwoestbaar-terugtocht: statussen behouden (geen P.C.-genezing), wél Wacht
  if (ev.attRetreat) { markWait(staat, att); staat.bench[att.owner].push(att.uid); }
  if (ev.defRetreat) { markWait(staat, def); staat.bench[def.owner].push(def.uid); }
  // Duel-regel (Serebii): Bevroren wordt na een gevecht gewist, ongeacht de uitkomst
  if (attBevroren) att.status = att.status.filter(s => s !== 'frozen');
  if (defBevroren) def.status = def.status.filter(s => s !== 'frozen');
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
      ko(staat, defs, u);
      break;
    case 'aanval':
      staat.actionsLeft--;
      break;
    case 'gevecht':
      gevolgenVanGevecht(staat, defs, ev);
      break;
    case 'evoVraag':
      staat.evoVraag = { uid: ev.uid, aanvaller: ev.aanvaller, doelCheck: ev.doelCheck };
      break;
    case 'evoAntwoord':
      staat.evoVraag = null;
      break;
    case 'evolutie': {
      // De schijf van de evolutie op het level uit de collectie, plus de bonus.
      const tmp = JSON.parse(JSON.stringify(defs[ev.naar].slots));
      for (let i = 1; i < ev.level; i++) levelSlotBoost(tmp);
      u.defKey = ev.naar;
      u.level = ev.level;
      u.slots = evolutieBonus(tmp);
      // Een keten van drie: hangt de volgende stap er ook onder, dan kan hij in
      // hetzelfde potje nóg een keer evolueren (na een volgend gewonnen gevecht).
      u.evoKey = (u.evoMap && u.evoMap[ev.naar]) || null;
      u.evolved = !u.evoKey;
      u.undyingUsed = false;
      break;
    }
    case 'levelUp':
      if (u.level >= 4) break;
      u.level++;
      levelSlotBoost(u.slots);
      break;
    case 'gevechtKlaar':
      staat.firstMoveDone = true;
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
function naActie(v, defs, telActie = true) {
  v.doe(telActie ? { e: 'actieGedaan' } : { e: 'gevechtKlaar' });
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

function zet(v, defs, actie, rng) {
  const { uid, punt, meteenKlaar } = actie, w = v.w, u = w.units[uid];
  if (!u || u.owner !== w.turn || !u.node || w.actionsLeft <= 0) fout(`zet ${uid}`);
  const o = unitAt(w, punt);
  if (o && o.owner !== u.owner) { aanval(v, defs, actie, rng); return; }
  if (w.naZet) fout(`zet ${uid}: na een stap kan alleen nog een aanval of 'klaar'`);
  if (!legalMoves(w, defs, u).has(punt)) fout(`zet ${uid} → ${punt}`);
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

// Aanvallen: lopen naar de standplaats naast de vijand en vechten. Na een stap
// (naZet) met de MP die er nog over is.
function aanval(v, defs, { uid, punt }, rng) {
  const w = v.w, u = w.units[uid], doel = unitAt(w, punt);
  if (!rng) fout('een aanval heeft toeval nodig (rng)');
  if (w.naZet && w.naZet.uid !== uid) fout(`aanval ${uid}: na een stap mag alleen ${w.naZet.uid} nog aanvallen`);
  const rest = w.naZet ? w.naZet.mp : undefined;
  if (!(rest === undefined ? legalMoves(w, defs, u) : aanvalsDoelen(w, defs, u, rest)).has(punt)) fout(`aanval ${uid} → ${punt}`);
  const stand = standplaatsVoor(w, defs, u, punt, rest);
  if (!stand) fout(`aanval ${uid} → ${punt}: geen standplaats`);
  if (w.naZet) v.doe({ e: 'naZetKlaar' });
  if (stand !== u.node) v.doe({ e: 'loop', uid, pad: bfs(w, u.node, stand, canPhase(defs, u)), naar: stand });
  v.doe({ e: 'aanval', uid, doel: doel.uid });
  const g = gevechtUitkomst(w, defs, u, doel, rng);
  v.doe({ e: 'gevecht', att: uid, def: doel.uid, ...g });
  // EVOLUTIE OF LEVEL-UP. Wie wint (verslaan óf verdringen met Onverwoestbaar)
  // en z'n evolutie eronder heeft hangen, mag kiezen; anders een level erbij.
  const r = g.r;
  const attWon = (r.defKO || g.defRetreat) && !r.attKO && !g.attRetreat;
  const defWon = (r.attKO || g.attRetreat) && !r.defKO && !g.defRetreat;
  const winnaar = attWon ? w.units[uid] : defWon ? w.units[doel.uid] : null;
  const doelCheck = r.defKO && !r.attKO;
  if (winnaar && kanEvolueren(defs, winnaar)) { v.doe({ e: 'evoVraag', uid: winnaar.uid, aanvaller: uid, doelCheck }); return; }
  if (winnaar && winnaar.level < 4) v.doe({ e: 'levelUp', uid: winnaar.uid });
  naGevecht(v, defs, uid, doelCheck);
}

// Na het gevecht (en een eventuele evolutie): wie de verdediger versloeg en op
// het vijandelijke doel staat, wint; anders de gewone gevolgen van een zet.
function naGevecht(v, defs, aanvaller, doelCheck) {
  const a = v.w.units[aanvaller];
  if (doelCheck && a.node && NODES[a.node].type === 'goal' && NODES[a.node].owner !== a.owner) { v.doe({ e: 'einde', winnaar: a.owner, soort: 'goal' }); return; }
  naActie(v, defs, false);
}

// De winnaar van een gevecht kiest: evolueren of een level erbij.
function evo(v, defs, { uid, ja, level }) {
  const vraag = v.w.evoVraag;
  if (!vraag || vraag.uid !== uid) fout(`evo ${uid}: er valt niets te kiezen`);
  v.doe({ e: 'evoAntwoord' });
  const u = v.w.units[uid];
  if (ja) v.doe({ e: 'evolutie', uid, naar: u.evoKey, level: level || 1 });
  else if (u.level < 4) v.doe({ e: 'levelUp', uid });
  naGevecht(v, defs, vraag.aanvaller, vraag.doelCheck);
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

export function beslis(staat, defs, actie, rng) {
  const v = verslag(staat, defs);
  if (v.w.over && actie.t !== 'einde') fout('het potje is voorbij');
  if (v.w.evoVraag && actie.t !== 'evo') fout('eerst kiezen: evolueren of niet');
  if (actie.t === 'inzet') inzet(v, defs, actie);
  else if (actie.t === 'zet') zet(v, defs, actie, rng);
  else if (actie.t === 'evo') evo(v, defs, actie);
  else if (actie.t === 'klaar') klaar(v, defs, actie);
  else if (actie.t === 'einde') einde(v, defs);
  else fout(`onbekende actie ${actie.t}`);
  return v.events;
}

export function applyAction(staat, defs, actie, rng) {
  const events = beslis(staat, defs, actie, rng);
  for (const ev of events) pasToe(staat, defs, ev);
  return events;
}
