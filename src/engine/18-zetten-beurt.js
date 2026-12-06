// ===== Figuur-info tijdens het duel =====
// In Duel houd je een figuur vast om z'n data te zien. Hier: lang indrukken op
// een figuur op het bord, of een vijand aantikken zonder eigen selectie.
// Cruciaal is dat de schijf HIER de status meerekent — je ziet dus precies wat
// brand of verlamming van je wiel heeft overgelaten.
const STATUS_NL = { poison:'Vergiftigd', badlypoison:'Zwaar vergiftigd', burn:'Brandend', paralysis:'Verlamd', confusion:'Verward', sleep:'Slaapt', frozen:'Bevroren', curse:'Vervloekt', bulwark:'Bolwerk actief', wait:'Wacht' };
const STATUS_EN = { poison:'Poisoned', badlypoison:'Badly poisoned', burn:'Burned', paralysis:'Paralyzed', confusion:'Confused', sleep:'Asleep', frozen:'Frozen', curse:'Cursed', bulwark:'Bulwark active', wait:'Wait' };
function statusLabel(s) { return (isEn() ? STATUS_EN : STATUS_NL)[s] || s; }
function showUnitInfo(uid) {
  const u = state.units[uid]; if (!u) return;
  const def = UNIT_DEFS[u.defKey];
  document.getElementById('info-art').innerHTML = unitVisual(u.defKey, u.owner, 64);
  document.getElementById('info-name').textContent = unitName(u.defKey);
  const side = u.owner === 'p1' ? t('combat.you') : (kijkVanuitP1() ? t('combat.foe') : t('hud.p2'));
  const mp = u.node ? effMP(u) : def.mp;
  const st = u.status.map(statusLabel);
  document.getElementById('info-sub').textContent =
    `${side} · ${facName(def.fac)} · Level ${u.level} · ${mp} MP${st.length ? ' · ' + st.join(', ') : ''}`;
  const shown = applyStatus(u.slots, u.status, u);   // schijf zoals hij NÚ draait
  renderDisk('info-disk', shown, u.defKey);
  const sum = {};
  for (const s of shown) {
    const k = s.k === 'white' || s.k === 'gold' ? `${s.k}-${s.v}` : (s.k === 'purple' ? `purple-${s.effect}` : s.k);
    sum[k] = (sum[k] || 0) + 1;
  }
  const NL = { red: t('miss'), blue: t('block') };
  let pills = Object.entries(sum).map(([k, n]) => {
    const [kind, val] = k.split('-');
    const label = kind === 'white' ? `${val} dmg` : kind === 'gold' ? `★ ${val} dmg` : kind === 'purple' ? val : NL[kind];
    return `<span class="slot-pill" style="color:${TXT[kind]};background:${COLORS[kind]}">${n}× ${label}</span>`;
  }).join('');
  const ab = def.ability;
  pills += ab ? `<div class="ability-line"><span class="ability-tag">✦ ${abilityName(ab)}</span> ${abilityDesc(ab)}</div>` : '';
  if (u.status.some(s => !['wait','bulwark'].includes(s))) pills += `<div class="ability-line" style="color:#fca5a5">${t('disk.status')}</div>`;
  document.getElementById('info-slots').innerHTML = pills;
  document.getElementById('info-overlay').classList.add('active');
  sfx('select');
}

// Korte uitleg bij het selecteren van een figuur: wat kan hij nu?
function unitHint(u) {
  const mp = effMP(u), name = unitName(u.defKey);
  const bits = [`${name}: ${mp} MP`];
  if (!state.firstMoveDone) bits.push(tr('(eerste zet kost 1 MP extra)', '(first move costs 1 extra MP)'));
  const ab = abilityOf(u);
  if (ab && abilityMPBonus(u) > 0) bits.push(`· ${abilityName(ab)} ${tr('actief', 'active')}`);
  else if (ab === 'command' || ab === 'pack') bits.push(`· ${abilityName(ab)} ${tr('werkt naast een bondgenoot', 'works next to an ally')}`);
  const st = u.status.filter(s => !['wait','bulwark'].includes(s));
  if (st.length) bits.push(`· ${statusLabel(st[0])}`);
  return bits.join(' ');
}

// De zetregels (MP, inzetten, lopen, standplaats bij een aanval, omsingelen,
// lockout) staan sinds #9 in src/regels/zetten.js; dit zijn doorgeefluiken.
function entriesBlockedBy(player) { return Regels.entriesBlockedBy(state, player); }

function abilityMPBonus(u) { return Regels.abilityMPBonus(state, UNIT_DEFS, u); }

function effMP(u) { return Regels.effMP(state, UNIT_DEFS, u); }

function deployTargets(u) { return Regels.deployTargets(state, UNIT_DEFS, u); }

// ===== Zetten uitvoeren (#9): de regels beslissen, het scherm speelt af =====
// Eén pad voor speler, AI en online: src/regels/acties.js bepaalt wat een zet
// tot gevolg heeft (een lijst gebeurtenissen). Hier spelen we die één voor één
// af, met dezelfde animaties als vroeger, en passen we ze toe op de staat.
// Waar de schijven in een gevecht stoppen, trekken de regels uit de
// toevalsbron van het potje (Spel.rng, zie 09-staat.js).
function voerUit(actie) {
  let events;
  try { events = Regels.beslis(state, UNIT_DEFS, actie, Spel.rng); }
  catch (e) {
    console.error(e);
    state.locked = false; renderAll();
    if (state.mode === 'solo' && state.turn === 'p2') setTimeout(endTurn, 300);
    return Promise.resolve();
  }
  return speelAf(events).then(() => {
    if (state.over) return;
    // Gevecht gewonnen en de evolutie hangt eronder: eerst kiezen (zie kiesEvolutie)
    const vraag = events.find(ev => ev.e === 'evoVraag');
    if (vraag) {
      const u = state.units[vraag.uid];
      return kiesEvolutie(u).then(ja => voerUit({ t: 'evo', uid: u.uid, ja, level: evoLevel(u) }));
    }
    const naZet = events.find(ev => ev.e === 'naZet');
    if (naZet) {
      // Nog niet klaar: met de rest van je MP mag je nog aanvallen (zie AANVALLEN NA EEN STAP)
      const doelen = aanvalsDoelen(state.units[naZet.uid], naZet.mp);
      state.legalTargets = doelen; state.locked = false;
      if (!Online.afspelen) {
        sfx('select');
        toast(doelen.size === 1
          ? tr(`Nog ${naZet.mp} MP: val de vijand met het rode vizier aan — of tik op je figuur om te stoppen`, `${naZet.mp} MP left: attack the foe with the red sight — or tap your figure to stop`)
          : tr(`Nog ${naZet.mp} MP: kies een vijand met een rood vizier — of tik op je figuur om te stoppen`, `${naZet.mp} MP left: pick a foe with a red sight — or tap your figure to stop`));
      }
      renderAll();
      return;
    }
    if (actie.t === 'zet' || actie.t === 'klaar' || actie.t === 'evo') { state.selected = null; state.legalTargets = new Set(); }
    state.locked = false;
    maybeAutoEndTurn();
    renderAll();
    if (state.mode === 'solo' && state.turn === 'p2' && state.actionsLeft <= 0) setTimeout(endTurn, 600);
  });
}

function speelAf(events) {
  let keten = Promise.resolve();
  for (const ev of events) keten = keten.then(() => speelEvent(ev));
  return keten;
}

function speelEvent(ev) {
  const u = ev.uid ? state.units[ev.uid] : null;
  const pas = () => Regels.pasToe(state, UNIT_DEFS, ev);
  switch (ev.e) {
    case 'inzet':
      pas();
      sfx('deploy');
      // De poort scheurt open op het startpunt en het figuur klimt eruit
      addPortal(ev.entry, u.owner);
      return riseUnit(u);
    case 'loop':
      return moveUnit(u, ev.naar).then(pas);
    case 'aura':
      if (ev.soort === 'blessing') {
        // Zegenende Aura: er golft een ring van de bron naar elke bondgenoot die er
        // iets aan heeft, zodat je ZIET wie er geraakt wordt.
        queueFX(NODES[u.node].x, NODES[u.node].y, 'aura:blessing');
        for (const id of ev.geraakt) { const o = state.units[id]; queueFX(NODES[o.node].x, NODES[o.node].y, 'aura:blessing'); }
        toast(`${unitName(u.defKey)}: ${abilityName('blessing')}`);
      } else if (ev.soort === 'raise') {
        // Zielenoproep: Wacht van je eigen zijlijn is weg (sneller herinzetten)
        const n = ev.geraakt.length;
        if (u.node) queueFX(NODES[u.node].x, NODES[u.node].y, 'aura:raise');
        toast(`${unitName(u.defKey)}: ${abilityName('raise')}${n ? tr(` — ${n} figuur${n === 1 ? '' : 'en'} weer inzetbaar`, ` — ${n} figure${n === 1 ? '' : 's'} ready again`) : ''}`);
      }
      return;
    case 'ko':
      toonKO(ev);
      return;
    case 'gevecht':
      return speelGevecht(ev);   // 19-gevecht.js: schijven, aanvallen, daarna de gevolgen
    case 'evolutie': {
      const van = unitName(u.defKey);
      pas();
      sfx('evolve');
      if (u.node && NODES[u.node]) queueFX(NODES[u.node].x, NODES[u.node].y, 'evolutie:' + u.owner);
      toast(tr(`${van} evolueert tot ${unitName(ev.naar)}!`, `${van} evolves into ${unitName(ev.naar)}!`));
      return;
    }
    case 'levelUp':
      pas();
      sfx('levelup');
      if (u.node && NODES[u.node]) queueFX(NODES[u.node].x, NODES[u.node].y, 'level:' + u.level);
      toast(`${unitName(u.defKey)} → Level ${u.level}!`);
      return;
    case 'einde':
      endMatch(ev.winnaar, ev.soort);
      return;
    default:
      pas();   // status, actieGedaan, naZet, naZetKlaar, aanval, evoVraag, evoAntwoord, gevechtKlaar, beurtWissel
  }
}

// Een KO laten zien (omsingeld of gif) en toepassen.
function toonKO(ev) {
  const u = state.units[ev.uid], vanaf = ev.vanaf;
  if (ev.reden === 'gif') {
    toast(tr(`${unitName(u.defKey)} bezwijkt aan gif`, `${unitName(u.defKey)} succumbs to poison`));
    Regels.pasToe(state, UNIT_DEFS, ev);
    zielNaarHC(u, vanaf);
    queueFX(NODES[vanaf].x, NODES[vanaf].y, 'burst');
  } else {
    queueFX(NODES[vanaf].x, NODES[vanaf].y, 'omsingeld');
    Regels.pasToe(state, UNIT_DEFS, ev);
    zielNaarHC(u, vanaf);
    toast(tr(`${unitName(u.defKey)} omsingeld — KO!`, `${unitName(u.defKey)} surrounded — KO!`));
  }
}

// `budget` (optioneel): rekenen met minder MP dan normaal — na een stap is dat
// wat er nog over is (zie aanvalsDoelen en state.naZet).
function legalMoves(u, budget) { return Regels.legalMoves(state, UNIT_DEFS, u, budget); }

function standplaatsVoor(u, doel, budget) { return Regels.standplaatsVoor(state, UNIT_DEFS, u, doel, budget); }

// ==========================================
// AANVALLEN NA EEN STAP
// Koen: "op het moment dat je beweegt moet je kunnen aanvallen", zolang je
// nog genoeg MP hebt. Een aanval kost hier al één stap (je loopt de vijand
// in), dus: loop je naar een leeg punt en heb je daarna nog MP over, dan blijft
// je figuur geselecteerd en krijgt elke vijand die je met de rest nog haalt een
// rood vizier. Tik er een aan om te vechten, of tik op je eigen figuur (of
// "Niet aanvallen") om te stoppen. Het bereik is precies wat je in één keer
// ook had gehaald — je kiest nu alleen zelf de route en de standplaats.
// state.naZet = { uid, mp } zolang die keuze openstaat.
// ==========================================
function aanvalsDoelen(u, budget) { return Regels.aanvalsDoelen(state, UNIT_DEFS, u, budget); }
// Wat mag deze figuur nu? Tijdens state.naZet alleen nog aanvallen met de rest.
function doelenVan(u) {
  return (state.naZet && state.naZet.uid === u.uid) ? aanvalsDoelen(u, state.naZet.mp) : legalMoves(u);
}
// Geen aanval na de stap: de zet is af.
function naZetKlaar() {
  if (!state.naZet || state.locked || state.over || !magHandelen()) return;
  const uid = state.naZet.uid;
  meldZet({ t: 'klaar', uid });
  state.locked = true; state.selected = null; state.legalTargets = new Set();
  voerUit({ t: 'klaar', uid });
}

function unitAt(k) { return Regels.unitAt(state, k); }

function occupantAfterMove(node, mover, dest) { return Regels.occupantAfterMove(state, node, mover, dest); }

function wouldSurround(mover, dest) { return Regels.wouldSurround(state, mover, dest); }

function checkSurround() {
  // Duel-regel, letterlijk: "A Pokémon will be knocked out if the OPPONENT'S
  // Pokémon are occupying all the points a Pokémon could possibly move to" —
  // en "this requires ALL adjacent spaces to be filled with your Pokémon".
  // Wij keken alleen of er géén vrij buurpunt was plus mínstens één vijand
  // ernaast. Daardoor kon je je eigen figuur doodmaken door hem met je eigen
  // poppetjes in te sluiten. Nu moet ELK buurpunt door de VIJAND bezet zijn.
  // (Ingesloten raken door je eigen figuren mag dus wel — dan kun je alleen
  // niet meer bewegen, en dat is een tactisch probleem, geen KO.)
  for (const u of Object.values(state.units)) {
    if (Regels.isOmsingeld(state, u)) toonKO({ e: 'ko', uid: u.uid, vanaf: u.node, reden: 'omsingeld' });
  }
}

// Na een kaart die de beurt beëindigt (kaarten lopen nog via de oude weg; #9
// stap 4c). Zetten en gevechten gaan via voerUit(), waar src/regels/acties.js
// hetzelfde doet.
function afterAction() {
  state.firstMoveDone = true;
  checkSurround();
  maybeAutoEndTurn();
  if (state.actionsLeft<=0 && !hasAnyAction(state.turn)) { endMatch(state.turn==='p1'?'p2':'p1', 'lockout'); return; }
  renderAll(); if (state.mode === 'solo' && state.turn === 'p2' && state.actionsLeft <= 0 && !state.over) { setTimeout(endTurn, 600); }
}

// In Duel is er geen End Turn-knop: zodra je je zet hebt gedaan, gaat de beurt
// door. Je kaart speel je dus VOOR je zet. Uit te zetten bij Instellingen.
function maybeAutoEndTurn() {
  if (!S('autoEndTurn')) return;
  if (state.over || state.actionsLeft > 0 || state.pendingPlate) return;
  if ((state.mode === 'solo' || isOnline()) && state.turn !== 'p1') return;   // AI / tegenstander regelt z'n eigen beurt
  setTimeout(() => {
    if (state.over || state.locked || state.actionsLeft > 0 || state.pendingPlate) return;
    endTurn();
  }, Math.max(300, 900 * (animScale() || 0.4)));
}

function hasAnyAction(player) { return Regels.hasAnyAction(state, UNIT_DEFS, player); }

function endTurn() {
  if (state.over || state.locked) return;
  if (isOnline() && !Online.afspelen) {
    if (state.turn !== 'p1') return;   // de beurt van de tegenstander eindigt alleen via diens bericht
    onlineZend({ t: 'einde' });
  }
  // Wat er bij de beurtwissel gebeurt (Slaap, Wacht, P.C. → zijlijn, gif-KO's,
  // lockout) bepalen de regels (src/regels/acties.js).
  const events = Regels.beslis(state, UNIT_DEFS, { t: 'einde' });
  state.selected = null; state.pendingDeploy = null; state.legalTargets = new Set();
  let einde = null;
  for (const ev of events) {
    if (ev.e === 'einde') einde = ev;
    else if (ev.e === 'ko') toonKO(ev);
    else Regels.pasToe(state, UNIT_DEFS, ev);
  }
  sfx('turn');
  renderAll();
  beweegKlasse(document.getElementById('turn-banner'), 'wissel', 700);
  showTurnSplash();
  if (einde) { endMatch(einde.winnaar, einde.soort); return; }
  // Waarschuwing zodra je aanvoer is afgesneden: dan kun je niets meer inzetten
  // en moet je elke beurt met wat er staat blijven schuiven. In Duel is dit een
  // erkende situatie (er bestaan kaarten die er speciaal tegen zijn).
  if ((!kijkVanuitP1() || state.turn === 'p1') && entriesBlockedBy(state.turn)) {
    const own = Object.values(state.units).filter(u => u.owner === state.turn && u.node).length;
    toast(own <= 1
      ? tr('Al je startpunten zijn bezet én je hebt nog één figuur — je moet wel bewegen!', 'All your entries are occupied and you have one figure left — you have to move!')
      : tr('Al je startpunten zijn bezet: je kunt niemand inzetten. Maak er eerst één vrij.', 'All your entries are occupied: you cannot send anyone in. Free one first.'));
  }
  if (state.mode === 'solo' && state.turn === 'p2') { setTimeout(aiTurn, Math.max(150, 400 * (animScale() || 0.4))); }
}

