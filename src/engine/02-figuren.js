// Figuren uit de dex. De schijven zelf (vakken, volgorde, 96 vakken) bouwt
// src/regels/schijf.js; hier staan de tabellen die de rest van de engine gebruikt.
let UNIT_DEFS = {};
let DISK_LAYOUT = {};
let UNIT_ART = {};
let UNIT_ABILITY = {};
let RARITY = {};
let EVOLUTIE = {};
const DEX_COUNT = 151;
const OLD_KEY_MAP = {
  squire:'p001', cleric:'p002', commander:'p003',
  imp:'p004', hellhound:'p005', pitlord:'p006',
  apprentice:'p007', runesmith:'p008', warden:'p009',
  scout:'p025', archer:'p026', weaver:'p125',
  skeleton:'p092', ghoul:'p093', necromancer:'p094',
  boar:'p147', lupine:'p148', wyrmling:'p149'
};

function applyDex(dex) {
  const d = Regels.laadDex(dex);
  ({ UNIT_DEFS, DISK_LAYOUT, UNIT_ART, UNIT_ABILITY, RARITY, EVOLUTIE } =
    d || { UNIT_DEFS: {}, DISK_LAYOUT: {}, UNIT_ART: {}, UNIT_ABILITY: {}, RARITY: {}, EVOLUTIE: {} });
  if (!d) return false;
  for (const [k, n] of d.waarschuwingen) console.warn('Rondel: schijf van', k, 'heeft', n, 'vakken');
  return true;
}

// DISK-ARRANGE-APPLY (marker voor headless tests — niet verwijderen)
if (!applyDex(window.RONDEL_DEX)) {
  console.warn('Rondel: dex ontbreekt — laad rondel-dex.js vóór de engine');
}

const ABILITIES = {
  blessing:  { name:'Zegenende Aura', nameEn:'Blessing Aura', desc:'Wis bij inzet de status van aangrenzende bondgenoten', descEn:'On entry, clear status from adjacent allies' },
  command:   { name:'Aanvoerder',     nameEn:'Commander', desc:'Aangrenzende bondgenoten krijgen +1 MP', descEn:'Adjacent allies gain +1 MP' },
  infernal:  { name:'Hellevaart',     nameEn:'Infernal', desc:'Wie met dit figuur vecht, raakt verbrand', descEn:'Fighters that clash with this figure are burned' },
  undying:   { name:'Onsterfelijk',   nameEn:'Undying', desc:'Eén keer per potje overleeft dit figuur een nederlaag en trekt terug', descEn:'Once per match, this figure survives a KO and retreats' },
  emberrune: { name:'Vuurrune',       nameEn:'Ember Rune', desc:'Wie met dit figuur vecht, raakt verbrand', descEn:'Fighters that clash with this figure are burned' },
  mountain:  { name:'Bergvast',       nameEn:'Mountain Stance', desc:'Standvastig: zwaarder te verdringen wanneer omringd', descEn:'Harder to push when surrounded' },
  stalk:     { name:'Sluipen',        nameEn:'Stalk', desc:'Loopt dwars door andere figuren heen', descEn:'Walks through other figures' },
  fly:       { name:'Vleugelslag',    nameEn:'Wings', desc:'Vliegt over andere figuren heen', descEn:'Flies over other figures' },
  rot:       { name:'Rot',            nameEn:'Rot', desc:'Wie met dit figuur vecht, raakt vergiftigd', descEn:'Fighters that clash with this figure are poisoned' },
  pack:      { name:'Roedel',         nameEn:'Pack', desc:'+1 MP zolang dit figuur naast een bondgenoot staat', descEn:'+1 MP while adjacent to an ally' },
  enchant:   { name:'Betovering',     nameEn:'Enchant', desc:'Wie met dit figuur vecht, raakt in de war', descEn:'Fighters that clash with this figure become confused' },
  raise:     { name:'Zielenoproep',   nameEn:'Soul Call', desc:'Wis bij inzet de Wacht-status van je zijlijn, zodat ze meteen weer inzetbaar zijn', descEn:'On entry, clear Wait from your bench' },
  guts:      { name:'Durf',           nameEn:'Guts', desc:'+50 schade zolang dit figuur een status heeft', descEn:'+50 damage while this figure has a status' },
  insomnia:  { name:'Slapeloos',      nameEn:'Sleepless', desc:'Kan niet in slaap worden gebracht', descEn:'Cannot be put to sleep' },
  icewall:   { name:'IJswal',         nameEn:'Ice Wall', desc:'Kan niet verbranden of bevriezen', descEn:'Cannot be burned or frozen' },
  grounding: { name:'Aarding',        nameEn:'Grounding', desc:'Kan niet verlamd raken', descEn:'Cannot be paralyzed' },
  shed:      { name:'Afschudden',     nameEn:'Shed', desc:'Wist aan het begin van jouw beurt alle statussen', descEn:'Clears all status at the start of your turn' },
  sturdy:    { name:'Stevig',         nameEn:'Sturdy', desc:'Wordt niet verslagen zolang het geen status heeft', descEn:'Cannot be KO’d while it has no status' },
  swiftswim: { name:'Stroomversnelling', nameEn:'Swift Current', desc:'+1 MP naast een Water-bondgenoot', descEn:'+1 MP next to a Water ally' },
};
function abilityName(ab) {
  if (!(ab && ABILITIES[ab])) return '';
  return isEn() ? (ABILITIES[ab].nameEn || ABILITIES[ab].name) : ABILITIES[ab].name;
}
function abilityDesc(ab) {
  if (!(ab && ABILITIES[ab])) return '';
  return isEn() ? (ABILITIES[ab].descEn || ABILITIES[ab].desc) : ABILITIES[ab].desc;
}

function abilityOf(u) { return u && UNIT_DEFS[u.defKey] ? UNIT_DEFS[u.defKey].ability : null; }
// Contact-status: welke status krijgt de tegenstander die ermee vecht?
function contactStatusOf(ability) { return { enchant:'confusion', emberrune:'burn', rot:'poison', infernal:'burn' }[ability] || null; }
function canPhase(u) { const a = abilityOf(u); return a === 'stalk' || a === 'fly' || !!(u && u.fx && u.fx.phase); }

// Move-labels (sessie 23): namen zitten sinds de twee-aanvallen-herontwerp
// ín de slots zelf (zie UNIT_DEFS). Blauw en Miss blijven naamloos.
function moveLabel(slot) {
  const n = slotName(slot);
  if (slot.k === 'white') return `${n || t('atk')} ${slot.v}`;
  if (slot.k === 'gold')  return `${n || t('gold')} ${slot.v}`;
  if (slot.k === 'purple') return `${n || t('curse')} ${'★'.repeat(slot.stars || 1)}`;
  if (slot.k === 'blue')  return n || t('dodge');
  return t('miss');
}
// ABILITIES-END (marker voor headless tests — niet verwijderen)

// Echte character-art (base64). Elke nieuwe PNG van Koen = één regel erbij.

