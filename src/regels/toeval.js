// Toeval van de regels: waar de schijf stopt. Eén bron per potje met een vast
// startgetal (zaad), zodat een potje met hetzelfde zaad en dezelfde zetten
// precies hetzelfde loopt: online bij beide spelers, en in tests en opnames.
// Mulberry32: snel, 32 bit, ruim genoeg voor een bordspel. Geeft een functie
// die bij elke aanroep een getal in [0, 1) teruggeeft, net als Math.random.
export function maakRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
