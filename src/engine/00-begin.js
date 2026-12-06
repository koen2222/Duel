if (window.__RONDEL_BOOTED) {
  if (typeof window.__rondelBoot === 'function') window.__rondelBoot();
} else {
window.__RONDEL_BOOTED = true;
// De spelregels als modules (src/regels/), klaargezet door src/main.js.
const Regels = window.SchijfduelRegels;

