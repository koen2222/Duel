// ==========================================
// KAART BEKIJKEN (#hotseat-kaarten)
// Koen: "als je de kaarten selecteert, dat die zich openvouwen, zodat je in
// ieder geval kan zien wat de kaart doet." Een tik op een kaart speelde hem
// meteen, terwijl je op de kleine kaartjes alleen een icoon zag — en bij een
// volle hand overlappen ze zo dat je vaak de buurkaart raakte.
// Nu: tik = de kaart vouwt open tot een grote speelkaart (eigen ontwerp in de
// kleuren van het spel: soortbalk, kosten, naam, afbeelding, effecttekst). Daar
// bekijk je de hele hand en kies je pas "Speel kaart" of "Terug".
// Alleen weergave: spelen gaat daarna gewoon via onPlateTap(), zodat de
// spelregels en het online-verkeer niet veranderen.
// ==========================================
const KAART_SOORT = {
  herstel:   { nl: 'Herstel',   en: 'Recovery', kleur: '#38bdf8' },
  draai:     { nl: 'Draaien',   en: 'Spin',     kleur: '#a78bfa' },
  gevecht:   { nl: 'Gevecht',   en: 'Battle',   kleur: '#f97316' },
  beweging:  { nl: 'Beweging',  en: 'Movement', kleur: '#22c55e' },
  bijzonder: { nl: 'Bijzonder', en: 'Special',  kleur: '#eab308' },
};
const KAART_DOEL = {
  'ally':            ['Kies een eigen figuur op het veld', 'Pick one of your figures on the field'],
  'none':            ['Werkt meteen, zonder doelwit', 'Works at once, no target needed'],
  'wait':            ['Kies een eigen figuur met Wacht', 'Pick one of your figures with Wait'],
  'ally-then-ally':  ['Kies twee eigen figuren op het veld', 'Pick two of your figures on the field'],
  'ally-then-node':  ['Kies een eigen figuur en daarna waar hij landt', 'Pick one of your figures, then where it lands'],
  'bench-then-node': ['Kies een figuur op je zijlijn en een vrij punt naast je startpunt', 'Pick a benched figure and a free point next to your entry'],
  'ally-then-bench': ['Kies een veldfiguur en daarna een figuur op je zijlijn', 'Pick a field figure, then one on your bench'],
  'enemy':           ['Kies een figuur van de tegenstander', 'Pick an opposing figure'],
};
function kaartSoort(key) { const p = PLATES[key]; return KAART_SOORT[p && p.cat] || KAART_SOORT.bijzonder; }
function kaartKleur(key) { return (PLATE_ICONS[key] || ['#f59e0b'])[0]; }

// De grote kaart. "Beurt voorbij" staat als label onderaan, dus niet ook nog
// in de effecttekst.
function kaartHTML(key, gebruikt) {
  const p = PLATES[key]; if (!p) return '';
  const soort = kaartSoort(key);
  const alle = Object.keys(PLATES), nr = alle.indexOf(key) + 1;
  const doel = KAART_DOEL[p.target] || KAART_DOEL.ally;
  let effect = plateDesc(key);
  if (p.endsTurn) effect = effect.replace(/\s*(Beurt voorbij|Ends the turn)\.?\s*$/i, '');
  return `<div class="tk${gebruikt ? ' gebruikt' : ''}" style="--soort:${soort.kleur};--ico:${kaartKleur(key)}">` +
    `<div class="tk-kop"><span class="tk-soort">${tr('KAART', 'PLATE')} · ${(isEn() ? soort.en : soort.nl).toUpperCase()}</span>` +
      `<span class="tk-kosten" title="${tr('Kosten', 'Cost')}">${p.cost}</span></div>` +
    `<div class="tk-naam">${plateName(key)}</div>` +
    `<div class="tk-beeld"><div class="tk-ringen"></div><div class="tk-ico">${plateIcon(key, 96)}</div></div>` +
    `<div class="tk-tekst"><p class="tk-effect">${effect}</p><p class="tk-doel">◎ ${tr(doel[0], doel[1])}</p></div>` +
    `<div class="tk-regel">${p.endsTurn ? `<b>${tr('Beurt voorbij', 'Ends turn')}</b>` : ''}<span>${tr('Eén kaart per beurt, vóór je zet', 'One plate per turn, before your move')}</span></div>` +
    `<div class="tk-voet"><span>SCHIJFDUEL</span><span>${String(nr).padStart(2, '0')}/${alle.length}</span></div>` +
    (gebruikt ? `<div class="tk-stempel">${tr('GEBRUIKT', 'USED')}</div>` : '') +
  `</div>`;
}

let kaartView = null;   // { player, lijst: [{ key, idx, gebruikt }], pos }

// Wie kijkt er? Solo en online altijd p1, hotseat wie er aan zet is.
function kaartKijker() { return kijkVanuitP1() ? 'p1' : state.turn; }

// Tik op een kaart op tafel. Ligt die kaart al klaar (je koos al een doelwit),
// dan leg je hem terug, zoals voorheen.
function kaartGetikt(player, idx, bron) {
  if (!state || state.over) return;
  if (player === state.turn && state.pendingPlate && state.pendingPlate.idx === idx) { onPlateTap(idx); return; }
  openKaartViewer(player, idx, bron);
}

function openKaartViewer(player, idx, bron) {
  const hand = (state.plates[player] || []).map((key, i) => ({ key, idx: i, gebruikt: false }));
  const weg = (state.usedPlates[player] || []).map(key => ({ key, idx: null, gebruikt: true }));
  const lijst = [...hand, ...weg];
  if (!lijst.length) return;
  const pos = Math.max(0, Math.min(lijst.length - 1, idx == null ? 0 : idx));
  kaartView = { player, lijst, pos };
  const ov = document.getElementById('kaart-overlay');
  ov.classList.add('active'); ov.setAttribute('aria-hidden', 'false');
  tekenKaartViewer();
  sfx('select');
  vouwKaartOpen(bron ? bron.getBoundingClientRect() : null);
}

function sluitKaartViewer() {
  const ov = document.getElementById('kaart-overlay');
  ov.classList.remove('active'); ov.setAttribute('aria-hidden', 'true');
  kaartView = null;
}

// Waarom kun je deze kaart nu niet spelen? null = je kunt hem spelen.
function kaartNietSpeelbaar(player, e) {
  if (e.gebruikt) return tr('Deze kaart is al gebruikt', 'This plate has already been used');
  if (state.over) return tr('Het potje is voorbij', 'The match is over');
  if (player !== state.turn || !magHandelen()) {
    return player === kaartKijker()
      ? tr('Je bent nu niet aan de beurt', 'It is not your turn')
      : tr('Kaart van de tegenstander — alleen bekijken', 'Opponent’s plate — view only');
  }
  if (state.naZet) return tr('Je hebt al bewogen — een kaart speel je vóór je zet', 'You already moved — plates are played before your move');
  if (state.plateUsed) return tr('Je hebt deze beurt al een kaart gespeeld', 'You already played a plate this turn');
  if (state.locked) return tr('Even wachten…', 'One moment…');
  return null;
}

function kaartViewerTitel(player) {
  if (player === kaartKijker()) return state.mode === 'hotseat' ? tf2('Kaarten van speler', 'Plates of player', player) : tr('Jouw kaarten', 'Your plates');
  return state.mode === 'hotseat' ? tf2('Kaarten van speler', 'Plates of player', player) : tr('Kaarten van de tegenstander', 'Opponent’s plates');
}
function tf2(nl, en, player) { return `${tr(nl, en)} ${player === 'p1' ? 1 : 2}`; }

function tekenKaartViewer() {
  if (!kaartView) return;
  const { player, lijst, pos } = kaartView;
  const e = lijst[pos];
  document.getElementById('kaart-titel').textContent = kaartViewerTitel(player);
  document.getElementById('kaart-groot').innerHTML = kaartHTML(e.key, e.gebruikt);
  document.getElementById('kaart-vorige').disabled = pos <= 0;
  document.getElementById('kaart-volgende').disabled = pos >= lijst.length - 1;
  // De hele hand als kleine kaartjes; gebruikte kaarten erachter, grijs
  const hand = document.getElementById('kaart-hand');
  hand.innerHTML = '';
  lijst.forEach((k, j) => {
    if (k.gebruikt && (j === 0 || !lijst[j - 1].gebruikt)) {
      const sch = document.createElement('div'); sch.className = 'kh-scheiding'; sch.textContent = tr('gebruikt', 'used');
      hand.appendChild(sch);
    }
    const m = document.createElement('button');
    m.type = 'button';
    m.className = 'kh-kaart' + (j === pos ? ' aan' : '') + (k.gebruikt ? ' gebruikt' : '');
    m.style.setProperty('--soort', kaartSoort(k.key).kleur);
    m.innerHTML = `<i class="kh-kosten">${PLATES[k.key].cost}</i>${plateIcon(k.key, 22)}`;
    m.title = plateName(k.key);
    m.addEventListener('click', () => kiesKaartInViewer(j));
    hand.appendChild(m);
  });
  const aan = hand.querySelector('.aan'); if (aan && aan.scrollIntoView) aan.scrollIntoView({ block: 'nearest', inline: 'center' });
  const reden = kaartNietSpeelbaar(player, e);
  const speel = document.getElementById('btn-kaart-speel');
  const eigen = player === kaartKijker();
  speel.style.display = eigen && !e.gebruikt ? '' : 'none';
  speel.disabled = !!reden;
  speel.textContent = tr('Speel kaart', 'Play plate');
  document.getElementById('btn-kaart-terug').textContent = tr('Terug', 'Back');
  document.getElementById('kaart-reden').textContent = reden && (eigen || !e.gebruikt) ? reden : '';
}

function kiesKaartInViewer(j) {
  if (!kaartView || j === kaartView.pos || j < 0 || j >= kaartView.lijst.length) return;
  const richting = j > kaartView.pos ? 1 : -1;
  kaartView.pos = j;
  tekenKaartViewer();
  sfx('hop');
  if (animOff()) return;
  document.getElementById('kaart-draai').animate([
    { transform: `translateX(${richting * 46}px) rotateY(${-richting * 70}deg)`, opacity: 0.2 },
    { transform: 'none', opacity: 1 },
  ], { duration: 300 * (animScale() || 1), easing: 'cubic-bezier(.2,.8,.2,1)' });
}

// Het openvouwen: de kaart komt van z'n plek op tafel, met de rug naar je toe,
// en draait groot open in het midden.
function vouwKaartOpen(bron) {
  const draai = document.getElementById('kaart-draai');
  if (animOff() || !bron || !draai.animate) return;
  const doel = draai.getBoundingClientRect();
  if (!doel.width) return;
  const dx = (bron.left + bron.width / 2) - (doel.left + doel.width / 2);
  const dy = (bron.top + bron.height / 2) - (doel.top + doel.height / 2);
  const s = Math.max(0.12, Math.min(0.6, bron.width / doel.width));
  draai.animate([
    { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotateY(180deg)`, offset: 0 },
    { transform: `translate(${(dx * 0.35).toFixed(1)}px, ${(dy * 0.35).toFixed(1)}px) scale(${((s + 1) / 2).toFixed(3)}) rotateY(95deg)`, offset: 0.45 },
    { transform: 'scale(1.04) rotateY(-6deg)', offset: 0.8 },
    { transform: 'none', offset: 1 },
  ], { duration: 620 * (animScale() || 1), easing: 'cubic-bezier(.25,.8,.25,1)' });
}

function speelKaartUitViewer() {
  if (!kaartView) return;
  const { player, lijst, pos } = kaartView;
  const e = lijst[pos];
  if (kaartNietSpeelbaar(player, e)) return;
  sluitKaartViewer();
  onPlateTap(e.idx);
}

(function koppelKaartViewer() {
  const ov = document.getElementById('kaart-overlay');
  if (!ov) return;
  document.getElementById('btn-kaart-terug').addEventListener('click', sluitKaartViewer);
  document.getElementById('btn-kaart-speel').addEventListener('click', speelKaartUitViewer);
  document.getElementById('kaart-vorige').addEventListener('click', () => kaartView && kiesKaartInViewer(kaartView.pos - 1));
  document.getElementById('kaart-volgende').addEventListener('click', () => kaartView && kiesKaartInViewer(kaartView.pos + 1));
  ov.addEventListener('click', (e) => { if (e.target === ov) sluitKaartViewer(); });
  // Vegen over de grote kaart = volgende/vorige
  const podium = ov.querySelector('.kaart-podium');
  let x0 = null;
  podium.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  podium.addEventListener('pointerup', (e) => {
    if (x0 == null || !kaartView) return;
    const dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) > 45) kiesKaartInViewer(kaartView.pos + (dx < 0 ? 1 : -1));
  });
  podium.addEventListener('pointercancel', () => { x0 = null; });
})();
