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

function doDeploy(u, target) {
  let entry = null, best = Infinity;
  for (const [k, n] of Object.entries(NODES)) {
    if (n.type !== 'entry' || n.owner !== u.owner || unitAt(k)) continue;
    if (k === target) { entry = k; best = 0; break; }
    const p = bfs(k, target); if (p && p.length - 1 < best) { best = p.length - 1; entry = k; }
  }
  u.node = entry;
  state.bench[u.owner] = state.bench[u.owner].filter(x => x !== u.uid);
  sfx('deploy');
  // De poort scheurt open op het startpunt en het figuur klimt eruit
  addPortal(entry, u.owner);
  const verder = () => {
    if (target === entry || !entry) { onDeployComplete(u); renderAll(); return Promise.resolve(); }
    return moveUnit(u, target).then(() => onDeployComplete(u));
  };
  return riseUnit(u).then(verder);
}

// Inzet-abilities (triggeren zodra de unit op het veld staat)
function onDeployComplete(u) {
  const ab = abilityOf(u);
  if (ab === 'blessing' && u.node) {
    // Zegenende Aura: wis status van aangrenzende bondgenoten. Je zag alleen een
    // regeltje tekst; nu golft er een ring van de bron naar elke bondgenoot die
    // er iets aan heeft, zodat je ZIET wie er geraakt wordt.
    queueFX(NODES[u.node].x, NODES[u.node].y, 'aura:blessing');
    for (const n of ADJ[u.node]) {
      const o = unitAt(n);
      if (o && o.owner === u.owner) {
        const had = o.status.some(s => s !== 'wait' && s !== 'bulwark');
        o.status = o.status.filter(s => s === 'wait' || s === 'bulwark');
        if (had) queueFX(NODES[n].x, NODES[n].y, 'aura:blessing');
      }
    }
    toast(`${unitName(u.defKey)}: ${abilityName('blessing')}`);
  } else if (ab === 'raise') {
    // Zielenoproep: wis Wacht-status van je eigen bank (sneller herinzetten)
    let geraakt = 0;
    for (const uid of state.bench[u.owner]) {
      const o = state.units[uid];
      if (o.status.includes('wait')) geraakt++;
      o.status = o.status.filter(s => s !== 'wait');
    }
    if (u.node) queueFX(NODES[u.node].x, NODES[u.node].y, 'aura:raise');
    toast(`${unitName(u.defKey)}: ${abilityName('raise')}${geraakt ? tr(` — ${geraakt} figuur${geraakt === 1 ? '' : 'en'} weer inzetbaar`, ` — ${geraakt} figure${geraakt === 1 ? '' : 's'} ready again`) : ''}`);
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
  meldZet({ t: 'klaar', uid: state.naZet.uid });
  state.naZet = null; state.selected = null; state.legalTargets = new Set();
  state.actionsLeft--;
  afterAction();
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
    if (!Regels.isOmsingeld(state, u)) continue;
    const vanaf = u.node;
    queueFX(NODES[vanaf].x, NODES[vanaf].y, 'omsingeld');
    koUnit(u);
    zielNaarHC(u, vanaf);
    toast(tr(`${unitName(u.defKey)} omsingeld — KO!`, `${unitName(u.defKey)} surrounded — KO!`));
  }
}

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
  // Sleep geneest via een aangrenzende bondgenoot; frozen geneest sinds sessie 22 ná een gevecht (Duel-regel)
  for (const u of Object.values(state.units)) { if (!u.node) continue; if (u.status.includes('sleep')) { const hasAdj = [...ADJ[u.node]].some(n => { const o = unitAt(n); return o && o.owner === u.owner; }); if (hasAdj) u.status = u.status.filter(s => s!=='sleep'); } }
  // Wacht gaat eraf ná de beurt die het figuur moest overslaan (niet meteen bij toekennen).
  const ending = state.turn;
  const turnN = state.turnN || 0;
  for (const u of Object.values(state.units)) {
    if (u.owner === ending && u.status.includes('wait') && (u.waitTurn ?? -1) < turnN) {
      u.status = u.status.filter(s => s !== 'wait');
    }
  }
  state.turn = ending==='p1'?'p2':'p1';
  state.turnN = turnN + 1;
  state.actionsLeft = 1; state.selected = null; state.pendingDeploy = null; state.legalTargets = new Set(); state.naZet = null;
  state.plateUsed = false; state.pendingPlate = null; state.mpBonus = {}; state.warcry = { p1:false, p2:false };
  for (const u of Object.values(state.units)) u.fx = {};   // plate-effecten gelden 'deze beurt'
  // Shed Skin: wis special conditions aan het begin van jouw beurt
  for (const u of Object.values(state.units)) {
    if (u.owner === state.turn && abilityOf(u) === 'shed') {
      u.status = u.status.filter(s => s === 'wait' || s === 'bulwark');
    }
  }
  // P.C. → zijlijn aan het begin van je beurt (Duel 1:1) — EERST, zodat
  // wie dit beurt door gif KO gaat niet meteen weer op de zijlijn staat.
  while (state.hc[state.turn].length) {
    const uid = state.hc[state.turn].shift();
    state.bench[state.turn].push(uid);
  }
  // Duel: vergiftigd/zwaar vergiftigd op het veld is KO aan het begin van jouw beurt
  for (const u of Object.values(state.units)) {
    if (u.owner !== state.turn || !u.node) continue;
    if (u.status.includes('poison') || u.status.includes('badlypoison')) {
      const vanaf = u.node;
      toast(tr(`${unitName(u.defKey)} bezwijkt aan gif`, `${unitName(u.defKey)} succumbs to poison`));
      koUnit(u);
      zielNaarHC(u, vanaf);
      queueFX(NODES[vanaf].x, NODES[vanaf].y, 'burst');
    }
  }
  sfx('turn');
  renderAll();
  beweegKlasse(document.getElementById('turn-banner'), 'wissel', 700);
  showTurnSplash();
  if (!hasAnyAction(state.turn)) { endMatch(state.turn==='p1'?'p2':'p1', 'lockout'); return; }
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

