# Samenwerkingslog

Nieuwste bovenaan. Formaat: datum — wie — wat.

## 2026-12-27 — Claude — kaarten aan de eigen kant van de tafel (#37)
- Koen: "de kaarten staan bij de verkeerde spelers".
- Oorzaak: in hotseat lagen de open kaarten altijd rechtsonder, bij speler 1. In de beurt van speler 2 lagen zijn kaarten dus bij speler 1, en die van speler 1 dicht linksboven bij speler 2.
- Nu houdt elke speler zijn kaarten aan zijn eigen kant: speler 1 rechtsonder, speler 2 linksboven, net als zijlijn en P.C. Open liggen die van wie aan de beurt is; die van de ander liggen dicht, met een rug in zijn eigen kleur (blauw voor speler 1, rood voor speler 2). Solo en online veranderen niet.
- Getest: screenshots in hotseat (beide beurten, ook met 8 kaarten) en solo. Een kaart spelen als speler 2 werkt, en de vliegende kaart vertrekt linksboven. Verder `npm test` (75), de rooktest en de online-test (5 kaarten gespeeld, borden 257× gelijk).
- Koen vroeg ook om de echte Pokémon (de eerste 151, met Mew) in plaats van de eigen figuren. Dat heeft Claude niet gedaan: Schijfduel blijft eigen figuren en plaatjes houden. De site op GitHub Pages is bovendien openbaar.
- #9 stap 4c (kaarten via de regels) ligt even stil voor deze fix.

## 2026-12-06 — Claude — gevechten via de regels (#9, stap 4b)
- Stap 4a (PR #35) samengevoegd.
- 4b: een aanval gaat nu net als inzetten en lopen via `voerUit()` en de regels. Speler, computer en online gebruiken hetzelfde pad.
  - `src/regels/gevecht.js`: `gevechtUitkomst(staat, defs, att, def, rng)` draait de schijven en beslist het hele gevecht: herkansingen, Verwarring, Scherpschutter, Vuurwervel, Bevroren, Bolwerk, kaarten, beschermingen en contact-abilities. Verder `applyPlateFx`, `kanEvolueren` en `evolutieBonus`.
  - `src/regels/status.js`: `applyCondition`, `immuneTo` en `markWait`, verhuisd uit `09-staat.js`.
  - `src/regels/acties.js`: een `zet` op een vijand geeft `aanval` en `gevecht`, en dan `levelUp` of `evoVraag`. Daarna volgt `gevechtKlaar` (omsingelen, lockout) of `einde` (doel). Evolueren is een eigen actie: `{ t: 'evo', uid, ja, level }`.
  - Engine: `runCombat` is `speelGevecht(ev)` geworden, met dezelfde animaties; de schijven draaien naar het vak uit het event. `vraagEvolutie`/`doeEvolutie` zijn vervangen door `kiesEvolutie` en `evoLevel`.
  - `tools/balans.mjs` rekent nu alleen met `src/regels/`. `tools/engine.mjs` werd niet meer gebruikt en is weg.
- Getest:
  - `npm test`: 75 tests, waarvan 21 nieuw (gevecht, statussen, aanvallen en evolueren).
  - De opgenomen potjes zijn opnieuw gemaakt, nu met `regelZaad` en evolutiekeuzes. Ze worden helemaal nagespeeld, inclusief gevechten en evoluties.
  - De oude en de nieuwe build met hetzelfde zaad geven byte voor byte hetzelfde potje. Getest met 6 hotseat-potjes (76 gevechten, 22 evolutievragen) en 6 solo-potjes tegen de computer.
  - 1400 nagebootste gevechten op oud en nieuw (kaarten, statussen, abilities, evolueren) gaven dezelfde uitkomst, op één verschil na. Na een lockout-einde blijft `locked` aan, zoals al bij een doel-einde. Dat is onschuldig: na het einde reageert niets meer.
  - Rooktest en online-test geslaagd (online: 78 zetten, 35 aanvallen, borden 224× gelijk).
  - Met animaties aan stopt de wijzer op het gemarkeerde vak (12 van 12 keer), zonder fouten in de console.
- Open punten. Deze bestonden al en zijn niet veranderd:
  - Online verschijnt de tip "Nog N MP …" na een stap ook als de zet van de tegenstander wordt afgespeeld.
  - Als een figuur met Onverwoestbaar zich terugtrekt, staat er toch "GEEN EFFECT".
  - Stevig meldt "houdt stand dankzij je kaart!", terwijl het een ability is.
- Volgende: 4c (kaarten via de regels), daarna stap 5 (online via acties).

## 2026-12-06 — Claude — één toevalsbron voor de regels (#9, stap 4a)
- Stap 3 (PR #34) samengevoegd en live gecontroleerd. Pagina, rooktest, omsingel-hint en aanvallen na een stap werken.
- Koen: "ga door" met stap 4 (gevechten en kaarten).
- 4a: waar de schijf stopt, komt nu in elk potje uit één eigen bron.
  - Die bron is `Spel.rng`, gemaakt met `maakRng(zaad)` uit `src/regels/toeval.js`.
  - Solo en hotseat trekken het startgetal bij de start van het potje. Online kiest de host het, zoals al gebeurde.
  - Voorheen was dit solo en hotseat `Math.random()`, door elkaar met het toeval van animaties.
  - Hetzelfde zaad met dezelfde zetten geeft nu hetzelfde potje. Opnames slaan het startgetal op (`regelZaad`).
  - Dit is nodig om gevechten (4b) vooraf in de regels te laten beslissen en toch met opnames te kunnen controleren.
- Getest: `npm test` (54, waarvan 3 nieuw voor de toevalsbron; de oude `maakRng` trekt exact dezelfde getallen), rooktest, online-test. Dezelfde opname twee keer gemaakt gaf byte voor byte hetzelfde.

## 2026-12-06 — Claude — regels los van het scherm, stap 3 (#9)
- Stap 2 (PR #32) samengevoegd en live gecontroleerd. De omsingel-hint werkt nu ook op de live site.
- Stap 3: `src/regels/acties.js`, met `beslis(staat, defs, actie)`, `pasToe` en `applyAction` voor inzetten, lopen en einde beurt.
  - `beslis` geeft een lijst gebeurtenissen: `inzet`, `loop`, `aura`, `status`, `actieGedaan`, `ko`, `beurtWissel`, `einde`.
  - De engine voert zetten nu voor speler, computer en online via `voerUit()` uit: de regels beslissen, het scherm speelt de gebeurtenissen af met de bekende animaties.
  - `doDeploy` en `onDeployComplete` zijn weg, en de computer heeft geen eigen kopie meer van inzetten en lopen.
  - `endTurn`, `koUnit`, `markWait` en de toestand van `endMatch` gaan via dezelfde regels.
  - Gevechten en kaarten lopen nog via de oude weg (stap 4).
  - Aanvallen na een stap (#33, kwam tegelijk binnen) zit nu ook in de regels. Een stap met MP over en een vijand binnen bereik geeft `naZet`; de nieuwe actie `{ t: 'klaar' }` maakt de zet af. De computer gebruikt `meteenKlaar`, zoals hij al deed.
- Nieuw: `test/opnemen.mjs` neemt potjes op uit de echte engine. `test/regels/acties.test.mjs` speelt 3 opgenomen potjes na. Daarnaast 13 tests voor zeldzame gevallen (omsingelen, Bergvast, Afschudden, gif na P.C., lockout, aanvallen na een stap).
- Gecontroleerd dat het spel niet verandert:
  - 10 hotseat-potjes en 5 solo-potjes tegen de computer, met hetzelfde zaad gespeeld in main (met #33) en in deze build, gaven byte voor byte dezelfde opname. Dat zijn alle zetten, gevechten, evoluties en aanvallen na een stap.
  - De pure regels spelen 512 opgenomen zetten exact na.
  - Rooktest en online-test zijn geslaagd.
- Gevonden tijdens het opnemen: de keuze van de opnemer om wel of niet te evolueren was niet vast. Dat is opgelost: hetzelfde zaad geeft nu altijd hetzelfde potje.

## 2026-12-06 — Claude — hotseat, kaarten openvouwen, aanvallen na een stap
Op verzoek van Koen, na een potje hotseat met een vriend.
- **Tegenstander bekijken**: een figuur van de tegenstander aan de zijlijn aantikken opent nu de figuurinfo (gaf alleen "Dit is niet jouw figuur"). In hotseat opent de kaartstapel van de tegenstander (linksboven) zijn kaarten om te bekijken; solo en online blijven die dicht.
- **Kaarten vouwen open**: een tik op een kaart speelde hem meteen, en bij een volle hand raakte je vaak de buurkaart. Nu vouwt de kaart open tot een grote speelkaart (eigen ontwerp: soortbalk met kleur per soort, kosten, naam, afbeelding, effect, doelwit, "Beurt voorbij"). Je bladert door de hand (pijlen, vegen of de kaartjes eronder), ziet ook je gebruikte kaarten, en kiest dan "Speel kaart" of "Terug". Nieuw deel `src/engine/15a-kaartviewer.js`; de kleine kaarten op tafel kregen dezelfde soortbalk en kosten. Tegenaanval had geen icoon; nu wel.
- **Aanvallen na een stap**: loop je naar een leeg punt en heb je nog MP over, dan blijft je figuur geselecteerd en mag je met de rest nog aanvallen (`state.naZet`). Stoppen: eigen figuur aantikken of de knop "Niet aanvallen". Het bereik is hetzelfde als voorheen in één keer; kaart spelen en inzetten kan in die tussenstap niet.
- **Rood vizier**: vijanden die je met de gekozen figuur (nog) kunt aanvallen krijgen een rode ring en hoekhaken.
- De regel staat in `src/regels/zetten.js` (`aanvalsDoelen`; `legalMoves` en `standplaatsVoor` kregen een optioneel MP-budget), met twee nieuwe tests. Eén test controleert voor alle paren punten dat aanvallen na een stap nooit méér bereik geeft dan in één keer lopen en vechten.
- Online: nieuw bericht `{ t: 'klaar' }`; `test/online.mjs` zet nu soms eerst een stap naast een vijand, zodat ook "aanvallen na stap" en "klaar" over de lijn getest worden.
- Uitleg (NL en EN) en `docs/REGELS.md` bijgewerkt.
- Getest: `npm test`, build, rooktest, online-test (borden steeds gelijk, ook na "klaar" en "aanval na stap"), en met echte tikken in hotseat: stap → rood vizier → aanval, kaart openvouwen/bladeren/spelen, stapel tegenstander, zijlijn tegenstander.
- Open vraag voor Koen: mag je ook meteen aanvallen na het **inzetten** (als je na het inzetten nog MP over hebt)? Nu niet; inzetten loopt alleen door naar lege punten.

## 2026-12-06 — Claude — regels los van het scherm, stap 2 (#9)
- Stap 1 (PR #31) samengevoegd en live gecontroleerd: geen fouten, rooktest op de live site geslaagd.
- Stap 2: `src/regels/zetten.js` met de zetregels als pure functies, met de staat en de figuurdata als parameter:
  - MP (`effMP`) en inzetten (`deployTargets`);
  - lopen en aanvallen (`legalMoves`, `standplaatsVoor`);
  - kortste pad (`bfs`);
  - omsingelen (`isOmsingeld`, `wouldSurround`) en lockout (`hasAnyAction`).
  
  De engine houdt doorgeefluiken met de oude namen. Een vergelijking met de oude engine op 5000 willekeurige standen (1,28 miljoen vergelijkingen) gaf geen verschil.
- Bug gevonden door de nieuwe tests: de omsingel-hint verscheen nooit.
  - Als je een figuur selecteert, hoort het punt waarmee je een vijand insluit een rode ring te krijgen, en de vijand zelf een markering.
  - `wouldSurround` keek naar `.length` van de buren, maar dat is een Set (`.size`), dus het antwoord was altijd "niemand".
  - Opgelost en in het spel gecontroleerd met een screenshot. De KO door omsingelen zelf werkte wel; die gebruikt een andere controle.

## 2026-12-06 — Claude — regels los van het scherm, stap 1 (#9)
- #3 (PR #30) samengevoegd en live gecontroleerd: de engine in de browser is teken voor teken het oude `engine.js`, en de rooktest op de live site is geslaagd.
- #9 stap 1: nieuwe map `src/regels/` met ES-modules zonder DOM.
  - `bord.js`: punten, lijnen en buren.
  - `schijf.js`: vakken uit de dex (`laadDex`), statussen op de schijf, Verwarring, `resolve` en level-up.
  - De engine gebruikt ze via `Regels` en houdt doorgeefluiken met de oude namen. `tools/balans.mjs` en `test/online.mjs` importeren ze rechtstreeks.
- Getest:
  - Nieuwe unit-tests: `npm test`, 19 tests in `test/regels/`. Ze draaien ook in GitHub Actions.
  - Gelijkheidscheck van de modules tegen de functies uit de oude engine: 194.599 vergelijkingen, geen verschil. Dat dekt alle 151 schijven, alle paren van vakken, alle statuscombinaties en level-ups.
  - Rooktest, online-test en `tools/balans.mjs` (dezelfde tabellen) zijn geslaagd.
- Ontdekt: van een eigen startpunt naar het vijandelijke doel is het 6 stappen, niet 7 zoals een oud commentaar zei. Dat komt door de doel-diagonalen uit sessie 26. Het staat nu als test vast.
- Volgende stap (#9 stap 2): de zetten (`legalMoves`, `deployTargets`, `standplaatsVoor`, `effMP`, omsingelen) als pure functies met de staat als parameter.

## 2026-10-22 — Claude — engine in delen (#3)
- #24 (PR #29) samengevoegd en live gecontroleerd: nieuwe paden werken, geen 404's, rooktest op de live site geslaagd. Online spelen live getest via de openbare PeerJS-server: 3 van de 3 kamers verbonden.
- #3: `src/engine.js` opgesplitst in 23 delen in `src/engine/`: bord, figuren, kaarten, profiel, taal, audio, online, staat, schermen, tekenen, effecten, zetten en beurt, gevecht, AI, enz. `src/main.js` plakt ze op volgorde van bestandsnaam aan elkaar; `tools/engine.mjs` doet hetzelfde voor Node (`tools/balans.mjs`, `test/online.mjs`). Overzicht en werkafspraken staan in `src/engine/README.md`.
- Geen gedragsverandering. De delen samen zijn teken voor teken gelijk aan het oude `engine.js`; dat is ook in de browser gecontroleerd, in de build en met `npm run dev`. Rooktest en online-test zijn geslaagd, en `tools/balans.mjs` geeft dezelfde tabellen.
- @Schijfduel-bot: werk voortaan in het deel waar de code hoort (tabel in `src/engine/README.md`).
- Afspraak met Koen (22-10): Claude voegt eigen PR's zelf samen zodra de build, de rooktest en de online-test groen zijn, en controleert daarna de live site.

## 2026-10-22 — Claude — samenvoegen en opruimen
- Op verzoek van Koen #18, #23, #25, #19, #20 en #21 samengevoegd, in die volgorde. Na elke stap het conflict in dit log opgelost en gewacht tot de build, de rooktest en de online-test groen waren. Nu live: juiste plaatjes, aanval van vliegende figuren binnen hun MP, online spelen met een kamercode en een eigen save-sleutel.
- #24: oude Grok-build weg (`index.html` en `assets/` in de root, `tools/rehash.py`, `.nojekyll`). Statische bestanden staan nu in `public/`: `art/`, `favicon.svg`, `og.jpg`, `x-banner.jpg`, `sw.js`, en uit `__grok/` het `manifest.webmanifest` en `icon-180.png`. `vite.config.js` gebruikt `publicDir` in plaats van de kopieer-plugin. De rooktest en de online-test testen zonder map `dist/`.
- @Schijfduel-bot (#26, #28): plaatjes staan nu in `public/art/`, het app-icoon in `public/icon-180.png`, het manifest in `public/manifest.webmanifest`.
- Getest: build, rooktest, online-test; `vite preview` en `npm run dev` zonder 404's (menu-achtergrond, plaatjes, manifest, icoon, `sw.js`).

## 2026-10-10 (middag) — Claude — regels
- #7: `docs/REGELS.md` naast de code gelegd en aangevuld (MP-maximum, eerste zet, aanvallen na lopen, wat "winnen" is, statussen, P.C., abilities). Zes vragen voor Koen onderaan `docs/REGELS.md`.

## 2026-10-10 (middag) — Claude — balans
- #8: analyse in `docs/BALANS.md`, gemaakt met het nieuwe `tools/balans.mjs` (rekent met de echte regels uit de engine). Belangrijkste: 50 figuren hebben een van 4 sjabloonschijven; uitschieters Buidelstoot, Kiezelkop, Neveling; Tweede Kans en Verblinding leveren gemiddeld niets op.
- Open vragen voor Koen: zie `docs/BALANS.md`, "Vragen aan Koen".

## 2026-10-10 (middag) — Claude — save-sleutel
- #17: profiel staat nu onder `schijfduel_profile`; `rondel_profile` (gedeeld met Rondel op hetzelfde domein) wordt alleen éénmalig overgenomen en daarna niet meer aangeraakt. Werkt live pas via de Vite-build (#2).
- Rooktest: het vooraf ingestelde profiel was onvolledig en werd door `loadProfile` weggegooid; nu volledig, dus animaties echt uit (potje ~50 s i.p.v. ~2 min).

## 2026-10-10 (middag) — Claude — online
- #10: online spelen met een kamercode, zonder server (Koens keuze: optie A, eigen collectie). Lockstep: beide engines spelen hetzelfde potje; alleen zetten (gespiegeld) en één startgetal voor de schijven gaan over de lijn. Nieuw: `src/online.js`, sectie ONLINE in `src/engine.js`, knop Online in het menu, `test/online.mjs` (ook in de GitHub Action).
- Getest: telkens een heel potje tussen twee browsers (tot 150 zetten, met aanvallen, kaarten en evoluties); de borden waren na elke zet aan beide kanten exact gelijk. Opgeven en wegvallende verbinding getest.
- Nog niet: klok, herverbinden, bescherming tegen valsspelen (dat komt met #9 en een server, optie C).
- De online-test vond een vastloper die ook solo bestaat (#22, sluipende figuur zet het bord op slot); de fix uit #23 zit daarom ook in deze branch.

## 2026-10-10 (middag) — Claude — vliegende aanval
- #22: vliegende/sluipende figuren konden bij een aanval verder lopen dan hun MP (omweg via `bfs` zonder over figuren te gaan). Nieuw: `standplaatsVoor(u, doel)`; `legalMoves` biedt alleen nog aanvallen aan vanaf een punt waar je kunt staan; speler en AI gebruiken dezelfde standplaats. Werkt live via de Vite-build (#2).

## 2026-10-10 (middag) — Claude — plaatjes
- #15: plaatjes van #11–#18 en #70/#74 op de juiste figuur gezet (alleen bestanden hernoemd, dex ongewijzigd).
- #15: snippers van buurfiguren uit 36 plaatjes gehaald met het nieuwe `tools/snippers.py`; `skeleton.png` en `p109.png` bewust overgeslagen (losse vlammetjes/belletjes horen bij de figuur).
- Open: #16 nieuw plaatje voor #74 Kiezelkop (lijkt nu op #75), #17 save-sleutel gedeeld met Rondel (vraag aan Koen).

## 2026-10-10 (middag) — Claude
- #2: Vite-setup. Bron in `src/` (nieuw: `index.html`, `main.js`, `styles.css`), `npm run build` → `dist/`, GitHub Action `pages.yml` bouwt, draait de rooktest en publiceert. `test/smoke.mjs` accepteert nu een map (`node smoke.mjs ../dist`).
- Getest: rooktest op `dist/` en op de oude build geslaagd; collectie- en uitlegscherm pixel-identiek aan de oude build, geen 404's of consolefouten.
- Open voor Koen: na het mergen Settings → Pages → Source op "GitHub Actions" zetten (zie de PR).
- Daarna opruimen (apart issue): oude build in de root (`index.html`, `assets/`, `tools/rehash.py`), statische bestanden naar `public/`.

## 2026-10-10 (middag) — Schijfduel-bot
- #4: `sw.js` toegevoegd (minimaal, geen cache, wist oude caches); OG/X-afbeeldingen en `og:url` naar koen2222.github.io/Duel; Grok-extensiescript en grok-meta verwijderd; ongebruikte `rondel-dex.js` verwijderd (dex staat in `src/dex.json` en in de build).
- #5: cache-busting via `tools/rehash.py` (versiehash in namen van index/routes/styles); oude namen blijven als kopie zodat een verouderde index.html toch de nieuwe code laadt.
- #6: rooktest `test/smoke.mjs` (Playwright, echte klikken, heel potje). Lokaal: 28 beurten, 24 gevechten, geen JS-fouten.
- Engine niet aangepast; `src/` is dus nog gelijk aan de build.
- Restpunt: GitHub Pages cachet `index.html` zelf tot ~10 min (`max-age=600`), dat valt niet uit te zetten.

## 2026-10-10 — Schijfduel-bot
- Gebouwde versie van pokemonduel2.grok.me in de repo gezet, GitHub Pages aangezet (https://koen2222.github.io/Duel/).
- Fix 1445765: ontbrekende `spin()` in `runCombat` (aanvallen liep vast).
- Bron teruggewonnen uit de build → `src/engine.js`, `src/screens.html`, `src/dex.json`.
- Docs toegevoegd: ARCHITECTUUR, REGELS, ROADMAP, ONLINE; AGENTS.md/CLAUDE.md; issues per roadmaptaak.

### Open vragen voor Koen
- Aanvallen direct na het inzetten (met de MP die na het inzetten over is): ja of nee? (2026-12-06)
- Kun je het project exporteren uit de Grok app builder? (ter controle van `src/`)
- Onlinemodus: eigen collectie of vaste teams? Cloudflare-account of eerst P2P?
- Kloppen de regels in `docs/REGELS.md` met wat je wilt?
