# src/regels/ — de spelregels als modules

Hier komen stap voor stap de regels van Schijfduel te staan, los van het scherm
(#9). Het doel is `applyAction(state, actie, rng)`: één pad voor solo, hotseat,
AI en online, en later een scheidsrechter-server (`docs/ONLINE.md`, optie C).

| Bestand | Inhoud |
|---|---|
| `bord.js` | het bord: 28 punten (`NODES`), lijnen (`ROUTES`), buren (`ADJ`) |
| `schijf.js` | vakken uit de dex (`laadDex`), statussen op de schijf (`applyStatus`), Verwarring (`nextAttackIndex`), de uitkomst van een botsing (`resolve`), level-up (`levelSlotBoost`) |
| `zetten.js` | MP (`effMP`), inzetten (`deployTargets`), lopen en aanvallen (`legalMoves`, `standplaatsVoor`, beide met een optioneel MP-budget), aanvallen na een stap (`aanvalsDoelen`), kortste pad (`bfs`), omsingelen (`isOmsingeld`, `wouldSurround`), lockout (`hasAnyAction`) — met de staat en de figuurdata (`defs`) als parameter |
| `acties.js` | zetten uitvoeren: `beslis(staat, defs, actie)` geeft een lijst gebeurtenissen (`inzet`, `loop`, `naZet`, `naZetKlaar`, `aura`, `status`, `actieGedaan`, `ko`, `beurtWissel`, `einde`), `pasToe` past er één toe, `applyAction` doet beide. Nu voor inzetten, lopen (met aanvallen na een stap) en einde beurt; gevechten en kaarten volgen |
| `toeval.js` | `maakRng(zaad)`: de toevalsbron van een potje (waar de schijf stopt). Zelfde zaad + zelfde zetten = hetzelfde potje |
| `index.js` | zet alles bij elkaar |

## Afspraken
- **Geen DOM, geen `window`, geen `Math.random()`.** Toeval komt later binnen als `rng`-parameter. Zo draaien de regels ook in Node (tests, server).
- **ES-modules.** `src/main.js` zet ze op `window.SchijfduelRegels`; de engine (een klassiek script) gebruikt ze via `Regels` en houdt dunne doorgeefluiken met de oude namen (bijv. `function resolve(a, d) { return Regels.resolve(a, d); }`), zodat de rest van de engine en de rooktest niets merken.
- **Tests:** `npm test` (unit-tests in `test/regels/`). Draait ook in GitHub Actions.
- **Opnames:** `test/regels/opnames/` bevat potjes uit de echte engine (staat na elke zet). `test/regels/acties.test.mjs` speelt ze na met `acties.js` en eist dat de staat exact gelijk blijft. Opnemen: `cd test && node opnemen.mjs` (zie de uitleg bovenin dat bestand); alleen opnieuw doen als de regels bewust veranderen.
- **Twee builds vergelijken:** `ZAAD=101 UIT=<map> node opnemen.mjs 1 <build>` met een oude en een nieuwe build geeft met hetzelfde zaad byte voor byte hetzelfde potje als het spel niet veranderd is; met `MODUS=solo` speelt de computer mee.
- **Online:** de tekst van deze modules telt mee in de versie-hash (`src/main.js`), dus twee spelers met verschillende regels kunnen niet tegen elkaar.
