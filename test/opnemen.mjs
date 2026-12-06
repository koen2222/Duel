// Neemt hotseat-potjes op uit de echte engine (#9): de staat na elke zet, en de
// zetten zelf (staten[i] → acties[i] → staten[i + 1]). test/regels/acties.test.mjs speelt het
// hele potje na met src/regels/ (met hetzelfde toeval: regelZaad) en eist dat de
// staat na elke zet exact gelijk is. Zo blijven de losse regels gelijk aan het spel.
// Bij een aanval staat er ook bij of de winnaar wilde evolueren (evo: [true/false]).
//
// Gebruik: npm run build (in de root), dan in test/:
//   node opnemen.mjs [aantal potjes] [map met build]
// Schrijft regels/opnames/potje-<zaad>.json (of naar de map in UIT=...). Een vast
// zaad: ZAAD=101. Opnieuw opnemen hoeft alleen als de spelregels bewust veranderen.
// MODUS=solo: de opnemer speelt p1 tegen de computer (een 'einde' bevat dan de hele
// beurt van de computer); handig om twee builds te vergelijken, niet om na te spelen.
// Chrome-pad via CHROME=/pad/naar/chrome (standaard /usr/bin/google-chrome).
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HIER = path.dirname(fileURLToPath(import.meta.url));
const AANTAL = Number(process.argv[2] || 3);
const ROOT = path.resolve(process.argv[3] || path.join(HIER, '../dist'));
const UIT = process.env.UIT || path.join(HIER, 'regels/opnames');
const MAX_ZETTEN = Number(process.env.MAX_ZETTEN || 160);
const MODUS = process.env.MODUS === 'solo' ? 'solo' : 'hotseat';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const dex = JSON.parse(fs.readFileSync(path.join(HIER, '../src/dex.json'), 'utf8'));

function serve() {
  return new Promise((res) => {
    const srv = http.createServer((req, rsp) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (!p.startsWith('/Duel/')) { rsp.writeHead(404); return rsp.end(); }
      p = path.join(ROOT, p.slice(6));
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
      fs.readFile(p, (e, d) => { if (e) { rsp.writeHead(404); return rsp.end(); } rsp.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); rsp.end(d); });
    }).listen(0, '127.0.0.1', () => res(srv));
  });
}

// De staat zoals de regels hem zien: zonder scherm-velden, schijven als hash.
function regelstaatInPagina() {
  const s = window.__rondelQA.state;
  const hash = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(16); };
  const units = {};
  for (const [k, u] of Object.entries(s.units)) {
    const { slots, ...rest } = u;
    units[k] = { ...rest, slotsHash: hash(JSON.stringify(slots)) };
  }
  return JSON.parse(JSON.stringify({
    turn: s.turn, turnN: s.turnN, actionsLeft: s.actionsLeft, firstMoveDone: s.firstMoveDone, over: s.over,
    units, bench: s.bench, hc: s.hc, plates: s.plates, usedPlates: s.usedPlates, plateUsed: s.plateUsed, pendingPlate: s.pendingPlate, naZet: s.naZet,
    mpBonus: s.mpBonus, warcry: s.warcry, counterAttack: s.counterAttack,
  }));
}

// Kiest een zet voor de speler aan de beurt en voert hem uit via dezelfde
// functies als een tik. Geeft de zet terug zoals de regels hem kennen.
function doeZetInPagina(kansAanval) {
  const s = window.__rondelQA.state, ik = s.turn, ander = ik === 'p1' ? 'p2' : 'p1';
  const doel = ik === 'p1' ? 'G2' : 'G1';
  if (s.actionsLeft <= 0) { endTurn(); return { t: 'einde' }; }
  // Na een stap met MP over: nog aanvallen of stoppen ('klaar')
  if (s.naZet) {
    const uid = s.naZet.uid, doelen = [...s.legalTargets];
    if (doelen.length && Math.random() < kansAanval) { const t = doelen[Math.floor(Math.random() * doelen.length)]; onNodeTap(t); return { t: 'zet', uid, punt: t, aanval: true }; }
    naZetKlaar(); return { t: 'klaar', uid };
  }
  const mijn = Object.values(s.units).filter((u) => u.owner === ik && u.node && !u.status.includes('wait') && !u.status.includes('sleep'));
  if (Math.random() < kansAanval) {
    for (const u of mijn) for (const t of legalMoves(u)) { const o = unitAt(t); if (o && o.owner === ander) { onUnitTap(u.uid); onNodeTap(t); return { t: 'zet', uid: u.uid, punt: t, aanval: true }; } }
  }
  const opties = [];
  for (const uid of s.bench[ik]) { const u = s.units[uid]; if (u.status.includes('wait')) continue; for (const t of deployTargets(u)) opties.push({ t: 'inzet', uid, punt: t }); }
  for (const u of mijn) for (const t of legalMoves(u)) if (!unitAt(t)) opties.push({ t: 'zet', uid: u.uid, punt: t });
  if (!opties.length || Math.random() < 0.08) { endTurn(); return { t: 'einde' }; }
  // Vaker richting het vijandelijke doel, anders willekeurig
  opties.sort((a, b) => distTo(a.punt, doel) - distTo(b.punt, doel));
  const z = Math.random() < 0.5 ? opties[0] : opties[Math.floor(Math.random() * opties.length)];
  if (z.t === 'inzet') onBenchTap(z.uid); else onUnitTap(z.uid);
  onNodeTap(z.punt);
  return z;
}

const zaadBasis = Number(process.env.ZAAD || Date.now() % 100000);
const srv = await serve();
const base = `http://127.0.0.1:${srv.address().port}/Duel/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
fs.mkdirSync(UIT, { recursive: true });

for (let n = 0; n < AANTAL; n++) {
  const zaad = zaadBasis + n;
  const page = await browser.newPage({ viewport: { width: 430, height: 900 } });
  const fouten = [];
  page.on('pageerror', (e) => fouten.push(String(e)));
  // Vast zaad voor Math.random (team, AI-keuzes zijn er niet in hotseat) en een
  // profiel met alle figuren op wisselende levels, animaties uit, zelf beurt beëindigen.
  const owned = Object.fromEntries(dex.map((e, i) => [e.id, 1 + ((i * 7 + zaad) % 4)]));
  await page.addInitScript(({ zaad, owned }) => {
    let a = zaad >>> 0;
    Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    localStorage.setItem('schijfduel_profile', JSON.stringify({ credits: 400, owned, settings: { animSpeed: 'uit', clockMinutes: 0, lang: 'nl', autoEndTurn: false, showHints: false, confirmExit: false } }));
  }, { zaad, owned });
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__rondelQA && document.querySelector('#tile-hotseat'));
  await page.click(MODUS === 'solo' ? '#tile-solo' : '#tile-hotseat');
  for (let i = 0; i < (MODUS === 'solo' ? 1 : 2); i++) {
    await page.waitForSelector('#deck-overlay.active', { timeout: 5000 });
    await page.click('#btn-deck-random');
    await page.waitForFunction(() => !document.querySelector('#btn-deck-start').disabled);
    await page.click('#btn-deck-start');
    await page.waitForTimeout(150);
  }
  await page.waitForFunction((modus) => { const s = window.__rondelQA.state; return s && s.mode === modus && Object.keys(s.units).length === 12 && !document.querySelector('#vs-overlay.active'); }, MODUS, { timeout: 15000 });

  // Keuzes van de opnemer zelf (wel/niet evolueren) ook met een vast zaad, zodat
  // dezelfde build met hetzelfde zaad exact hetzelfde potje speelt.
  let k = (zaad * 2654435761) >>> 0;
  const kies = () => { k = (k + 0x6D2B79F5) >>> 0; let t = k; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // Solo: rustig is pas als de computer klaar is en p1 weer aan de beurt is.
  const rustig = () => page.evaluate((modus) => { const s = window.__rondelQA.state; return s.over || (!s.locked && !s.animating && !document.querySelector('#combat-overlay.active, #evo-overlay.active, #vs-overlay.active') && (modus !== 'solo' || s.turn === 'p1')); }, MODUS);
  let evoKeuzes = [];   // evolutiekeuzes tijdens de laatste zet
  async function wachtTotRust() {
    for (let i = 0; i < 400; i++) {
      if (await page.$eval('#btn-combat-continue', (e) => e.offsetParent !== null && getComputedStyle(e).display !== 'none').catch(() => false)) await page.click('#btn-combat-continue').catch(() => {});
      if (await page.$('#evo-overlay.active')) { const ja = kies() < 0.5; await page.click(ja ? '#btn-evo-ja' : '#btn-evo-nee').then(() => evoKeuzes.push(ja), () => {}); }
      if (await rustig()) return true;
      await page.waitForTimeout(50);
    }
    return false;
  }

  const staten = [], acties = [];
  const start = Date.now();
  if (!(await wachtTotRust())) fouten.push('bord kwam niet tot rust bij de start');
  staten.push(await page.evaluate(regelstaatInPagina));
  const regelZaad = await page.evaluate(() => window.__rondelQA.zaad);   // startgetal van Spel.rng (waar de schijven stoppen)
  while (!fouten.length && !staten.at(-1).over && acties.length < MAX_ZETTEN && Date.now() - start < 240000) {
    const voor = await page.evaluate(regelstaatInPagina);
    if (JSON.stringify(voor) !== JSON.stringify(staten.at(-1))) { fouten.push('staat veranderde tussen twee zetten door'); break; }
    evoKeuzes = [];
    const actie = await page.evaluate(doeZetInPagina, 0.6);
    if (!(await wachtTotRust())) { fouten.push('bord kwam niet tot rust na ' + JSON.stringify(actie)); break; }
    if (evoKeuzes.length) actie.evo = evoKeuzes;
    acties.push(actie);
    staten.push(await page.evaluate(regelstaatInPagina));
  }
  const bestand = path.join(UIT, `${MODUS === 'solo' ? 'solo-' : ''}potje-${zaad}.json`);
  fs.writeFileSync(bestand, JSON.stringify({ zaad, regelZaad, staten, acties }) + '\n');
  const soorten = {};
  for (const a of acties) { const k = a.aanval ? 'aanval' : a.t; soorten[k] = (soorten[k] || 0) + 1; }
  console.log(`Potje ${zaad}: ${acties.length} zetten ${JSON.stringify(soorten)}, ${staten.at(-1).over ? 'uitgespeeld' : 'afgebroken'} → ${path.relative(process.cwd(), bestand)}${fouten.length ? '\n  FOUTEN: ' + fouten.join('\n  ') : ''}`);
  if (fouten.length) process.exitCode = 1;
  await page.close();
}
await browser.close(); srv.close();
