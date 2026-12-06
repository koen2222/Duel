// Een gevecht: beide schijven draaien en de uitkomst. Puur: de staat, de
// figuurdata (defs) en het toeval (rng, zie toeval.js) komen binnen als parameter.
// gevechtUitkomst() verandert niets; de gevolgen past pasToe() toe (acties.js).
// De volgorde van het toeval is vast (aanvaller, verdediger, herkansingen,
// Vuurwervel), zodat online beide spelers exact hetzelfde trekken.
import { applyStatus, nextAttackIndex, resolve } from './schijf.js';
import { abilityOf, contactStatusOf } from './zetten.js';
import { SPECIAL, applyCondition } from './status.js';

export const SLOT_COUNT = 96;

// Kaarten die het gedraaide vak aanpassen (Krachtstoot, Voorrang, Vervloeking).
export function applyPlateFx(u, slot) {
  const fx = u.fx || {};
  let s = { ...slot };
  if (fx.xaccuracy && s.k === 'red') s = { ...s, __shift: true };   // afgehandeld bij het draaien
  if (fx.xspeed && s.k === 'white') s = { ...s, k: 'gold', name: (s.name || 'Aanval') + ' +' };
  if (fx.xattack && (s.k === 'white' || s.k === 'gold')) s = { ...s, v: (s.v || 0) + 30 };
  if (fx.xspatk && s.k === 'purple') s = { ...s, stars: (s.stars || 1) + 2 };
  return s;
}

// Evolueren: de schijf van de evolutie krijgt +10 schade en +1 ster.
export function evolutieBonus(slots) {
  return slots.map(s => {
    if (s.k === 'white' || s.k === 'gold') return { ...s, v: (s.v || 0) + 10 };
    if (s.k === 'purple') return { ...s, stars: (s.stars || 1) + 1 };
    return { ...s };
  });
}

// Kan dit figuur evolueren? Alleen als zijn evolutie eronder hangt.
export function kanEvolueren(defs, u) { return !!(u && u.evoKey && defs[u.evoKey]); }

// Het hele gevecht van `att` tegen `def`. Geeft alles terug wat het scherm nodig
// heeft om het af te spelen en wat pasToe nodig heeft om de gevolgen toe te passen:
//   spin {a, d}         waar de schijven stoppen (vakindex 0–95)
//   respin {a, d}|null  herkansingen (null = die kant draait niet opnieuw)
//   markeer {a, d}      het vak dat telt (na Verwarring/Scherpschutter)
//   vuurwervel {a, d}   de extra draaiingen van Vuurwervel (lijst vakindexen)
//   aSlot, dSlot        de vakken waarmee gevochten wordt (na Bolwerk en kaarten)
//   r                   de uitkomst (resolve, na Schildwacht/Laatste Adem/Onverwoestbaar/Stevig)
//   gered               uids die dankzij een kaart of Stevig blijven staan
//   attRetreat, defRetreat  Onverwoestbaar: terug naar de zijlijn i.p.v. KO
//   bolwerk {a, d}      wie zijn Bolwerk hierbij verbruikt
//   contact             contact-statussen die het scherm meldt ({van, naar, st})
// De schijven zelf (met statussen) rekent het scherm uit de staat (applyStatus).
export function gevechtUitkomst(staat, defs, att, def, rng) {
  const draai = () => Math.floor(rng() * SLOT_COUNT);
  const aSlots = applyStatus(att.slots, att.status, abilityOf(defs, att));
  const dSlots = applyStatus(def.slots, def.status, abilityOf(defs, def));
  const spin = { a: draai(), d: draai() };
  let finalAIdx = spin.a, finalDIdx = spin.d;

  // HERKANSINGEN (Duel: Double Chance / Bright Powder). Tweede Kans laat je
  // eigen figuur opnieuw draaien, Verblinding dwingt de tegenstander ertoe.
  const aFx = att.fx || {}, dFx = def.fx || {};
  const respinAtt = aFx.respinSelf || dFx.respinFoe;
  const respinDef = dFx.respinSelf || aFx.respinFoe;
  let respin = null;
  if (respinAtt || respinDef) {
    respin = { a: respinAtt ? draai() : null, d: respinDef ? draai() : null };
    if (respinAtt) finalAIdx = respin.a;
    if (respinDef) finalDIdx = respin.d;
  }

  if (att.status.includes('confusion')) finalAIdx = nextAttackIndex(aSlots, finalAIdx);
  if (def.status.includes('confusion')) finalDIdx = nextAttackIndex(dSlots, finalDIdx);
  // Scherpschutter (X Accuracy): een Miss schuift door naar het vak ernaast
  if (aFx.xaccuracy && aSlots[finalAIdx].k === 'red') finalAIdx = nextAttackIndex(aSlots, finalAIdx);
  if (dFx.xaccuracy && dSlots[finalDIdx].k === 'red') finalDIdx = nextAttackIndex(dSlots, finalDIdx);
  const markeer = { a: finalAIdx, d: finalDIdx };   // het vak dat het scherm aanwijst

  let aSlot = att.status.includes('frozen') ? { k: 'red' } : aSlots[finalAIdx];
  let dSlot = def.status.includes('frozen') ? { k: 'red' } : dSlots[finalDIdx];

  // Vuurwervel / Fire Spin: blijf draaien tot je iets anders raakt; schade × aantal
  const vuurwervel = (slots, slot, idx) => {
    if (!slot || slot.effect !== 'multiply') return { slot, idx, spins: [] };
    let times = 1;
    const spins = [];
    for (let n = 0; n < 6; n++) {
      const next = draai(); spins.push(next);
      const s = slots[next];
      if (s && s.k === slot.k && s.name === slot.name) { times++; idx = next; }
      else return { slot: { ...slot, v: (slot.v || 0) * times, name: `${slot.name} ×${times}` }, idx, spins };
    }
    return { slot: { ...slot, v: (slot.v || 0) * times, name: `${slot.name} ×${times}` }, idx, spins };
  };
  const am = vuurwervel(aSlots, aSlot, finalAIdx); aSlot = am.slot; finalAIdx = am.idx;
  const dm = vuurwervel(dSlots, dSlot, finalDIdx); dSlot = dm.slot; finalDIdx = dm.idx;

  // Bolwerk: gaat na dit gevecht weg; een Miss wordt Ontwijken
  const bolwerk = { a: att.status.includes('bulwark'), d: def.status.includes('bulwark') };
  if (bolwerk.a && aSlot.k === 'red') aSlot = { k: 'blue' };
  if (bolwerk.d && dSlot.k === 'red') dSlot = { k: 'blue' };

  // Krachtstoot / Voorrang / Vervloeking passen het gedraaide vak aan
  aSlot = applyPlateFx(att, aSlot);
  dSlot = applyPlateFx(def, dSlot);

  const r = resolve(aSlot, dSlot);
  // Schildwacht (X Defend): overleeft een klap van 10 t/m 100.
  // Laatste Adem (Focus Band): kan deze beurt helemaal niet verslagen worden.
  const gered = [];
  if (r.attKO && (aFx.focus || (aFx.xdefend && (dSlot.v || 0) >= 10 && (dSlot.v || 0) <= 100))) { r.attKO = false; gered.push(att.uid); }
  if (r.defKO && (dFx.focus || (dFx.xdefend && (aSlot.v || 0) >= 10 && (aSlot.v || 0) <= 100))) { r.defKO = false; gered.push(def.uid); }

  // Onverwoestbaar (Ruinous Helix): eerste KO wordt geen KO — de unit trekt
  // terug naar de bank en de tegenstander levelt NIET. Eenmalig per potje.
  let attRetreat = false, defRetreat = false;
  if (r.attKO && abilityOf(defs, att) === 'undying' && !att.undyingUsed) { r.attKO = false; attRetreat = true; }
  if (r.defKO && abilityOf(defs, def) === 'undying' && !def.undyingUsed) { r.defKO = false; defRetreat = true; }
  const hasSpecial = (u) => u.status.some(s => SPECIAL.includes(s));
  if (r.attKO && abilityOf(defs, att) === 'sturdy' && !hasSpecial(att)) { r.attKO = false; gered.push(att.uid); }
  if (r.defKO && abilityOf(defs, def) === 'sturdy' && !hasSpecial(def)) { r.defKO = false; gered.push(def.uid); }

  // Welke contact-statussen het scherm meldt: dezelfde stappen als pasToe, op
  // een kopie, want of de melding komt hangt af van de status ná het gevecht.
  const kopie = (u) => ({ ...u, status: u.status.filter(s => s !== 'bulwark' || !bolwerk[u === att ? 'a' : 'd']) });
  const sa = kopie(att), sd = kopie(def), proef = { turnN: staat.turnN };
  if (r.statusOnAtt) applyCondition(proef, defs, sa, r.statusOnAtt);
  if (r.statusOnDef) applyCondition(proef, defs, sd, r.statusOnDef);
  const contact = [];
  const proefContact = (src, tgt, srcLeeft, tgtLeeft) => {
    const st = contactStatusOf(abilityOf(defs, src)); if (!st) return;
    if (tgtLeeft && !tgt.status.includes(st)) { contact.push({ van: src.uid, naar: tgt.uid, st }); applyCondition(proef, defs, tgt, st); }
    if (abilityOf(defs, src) === 'infernal' && srcLeeft && !src.status.includes('burn')) applyCondition(proef, defs, src, 'burn');
  };
  proefContact(sa, sd, !r.attKO, !r.defKO);
  proefContact(sd, sa, !r.defKO, !r.attKO);

  return { spin, respin, markeer, vuurwervel: { a: am.spins, d: dm.spins }, aSlot, dSlot, r, gered, attRetreat, defRetreat, bolwerk, contact };
}
