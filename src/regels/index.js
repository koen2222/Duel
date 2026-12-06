// De spelregels van Schijfduel als losse modules, zonder DOM (zie README.md).
// src/main.js zet dit object op window.SchijfduelRegels; de engine gebruikt het
// als `Regels` (src/engine/00-begin.js).
export * from './bord.js';
export * from './schijf.js';
export * from './zetten.js';
export * from './status.js';
export * from './gevecht.js';
export * from './acties.js';
export * from './toeval.js';
