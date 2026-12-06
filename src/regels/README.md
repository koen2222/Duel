# src/regels/ — de spelregels als modules

Hier komen stap voor stap de regels van Schijfduel te staan, los van het scherm
(#9). Het doel is `applyAction(state, actie, rng)`: één pad voor solo, hotseat,
AI en online, en later een scheidsrechter-server (`docs/ONLINE.md`, optie C).

| Bestand | Inhoud |
|---|---|
| `bord.js` | het bord: 28 punten (`NODES`), lijnen (`ROUTES`), buren (`ADJ`) |
| `schijf.js` | vakken uit de dex (`laadDex`), statussen op de schijf (`applyStatus`), Verwarring (`nextAttackIndex`), de uitkomst van een botsing (`resolve`), level-up (`levelSlotBoost`) |
| `zetten.js` | MP (`effMP`), inzetten (`deployTargets`), lopen en aanvallen (`legalMoves`, `standplaatsVoor`, beide met een optioneel MP-budget), aanvallen na een stap (`aanvalsDoelen`), kortste pad (`bfs`), omsingelen (`isOmsingeld`, `wouldSurround`), lockout (`hasAnyAction`) — met de staat en de figuurdata (`defs`) als parameter |
| `status.js` | statussen: maar één speciale status tegelijk (`applyCondition`), wie ergens immuun voor is (`immuneTo`), Wacht (`markWait`) |
| `gevecht.js` | een gevecht: `gevechtUitkomst(staat, defs, att, def, rng)` draait de schijven en geeft de uitkomst (Herkansing, Verwarring, Scherpschutter, Vuurwervel, Bevroren, Bolwerk, kaarten, Schildwacht, Laatste Adem, Onverwoestbaar, Stevig, contact-abilities); kaart-effecten op het gedraaide vak (`applyPlateFx`); evolueren (`kanEvolueren`, `evolutieBonus`) |
| `acties.js` | zetten uitvoeren: `beslis(staat, defs, actie, rng)` geeft een lijst gebeurtenissen (`inzet`, `loop`, `naZet`, `naZetKlaar`, `aura`, `status`, `actieGedaan`, `ko`, `aanval`, `gevecht`, `evoVraag`, `evoAntwoord`, `evolutie`, `levelUp`, `gevechtKlaar`, `beurtWissel`, `einde`), `pasToe` past er één toe, `applyAction` doet beide. Voor inzetten, lopen (met aanvallen na een stap), aanvallen (met evolueren of een level erbij) en einde beurt; kaarten volgen |
| `toeval.js` | `maakRng(zaad)`: de toevalsbron van een potje (waar de schijf stopt). Zelfde zaad + zelfde zetten = hetzelfde potje |
| `index.js` | zet alles bij elkaar |

## Afspraken
- **Geen DOM, geen `window`, geen `Math.random()`.** Toeval komt binnen als `rng`-parameter (in de engine de toevalsbron van het potje, `Spel.rng`). Zo draaien de regels ook in Node (tests, server).
- **Een gevecht in gebeurtenissen.** `{ t: 'zet', uid, punt }` met een vijand op `punt` is een aanval: `[naZetKlaar] [loop naar de standplaats] aanval gevecht`, en dan `levelUp` voor de winnaar of `evoVraag` als zijn evolutie eronder hangt. Bij `evoVraag` wacht het potje op `{ t: 'evo', uid, ja, level }` (`level`: het level van de evolutie in de collectie, dat weet alleen het scherm). Daarna `gevechtKlaar` (plus omsingelen en lockout, net als na een zet) of `einde` als de aanvaller nu op het vijandelijke doel staat. Het `gevecht`-event bevat waar de schijven stopten; het scherm draait ze daarnaartoe (`speelGevecht` in de engine).
- **ES-modules.** `src/main.js` zet ze op `window.SchijfduelRegels`; de engine (een klassiek script) gebruikt ze via `Regels` en houdt dunne doorgeefluiken met de oude namen (bijv. `function resolve(a, d) { return Regels.resolve(a, d); }`), zodat de rest van de engine en de rooktest niets merken.
- **Tests:** `npm test` (unit-tests in `test/regels/`). Draait ook in GitHub Actions.
- **Opnames:** `test/regels/opnames/` bevat potjes uit de echte engine (staat na elke zet, en bij een aanval of de winnaar wilde evolueren). `test/regels/acties.test.mjs` speelt het hele potje na met `acties.js`, met hetzelfde toeval als in de browser (`regelZaad`), en eist dat de staat na elke zet exact gelijk is. Opnemen: `cd test && node opnemen.mjs` (zie de uitleg bovenin dat bestand); alleen opnieuw doen als de regels bewust veranderen. Een andere map naspelen: `OPNAMES=<map> npm test`.
- **Twee builds vergelijken:** `ZAAD=101 UIT=<map> node opnemen.mjs 1 <build>` met een oude en een nieuwe build geeft met hetzelfde zaad byte voor byte hetzelfde potje als het spel niet veranderd is; met `MODUS=solo` speelt de computer mee.
- **Online:** de tekst van deze modules telt mee in de versie-hash (`src/main.js`), dus twee spelers met verschillende regels kunnen niet tegen elkaar.
