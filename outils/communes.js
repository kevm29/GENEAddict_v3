#!/usr/bin/env node
/* Construit data/communes.js à partir du jeu officiel « découpage administratif »
   (npm @etalab/decoupage-administratif, issu du Code officiel géographique de l'INSEE)
   et de outils/archives-communales.json (archives municipales recherchées à la main).
   Usage : node outils/communes.js <dossier data du paquet etalab> */
'use strict';
const fs = require('fs'), path = require('path');
const src = process.argv[2];
if (!src) { console.error('usage : node outils/communes.js <…/package/data>'); process.exit(1); }
const communes = JSON.parse(fs.readFileSync(path.join(src, 'communes.json'), 'utf8'));
const deps = JSON.parse(fs.readFileSync(path.join(src, 'departements.json'), 'utf8'));
const version = JSON.parse(fs.readFileSync(path.join(src, '..', 'package.json'), 'utf8')).version;
const fichAM = path.join(__dirname, 'archives-communales.json');
const am = fs.existsSync(fichAM) ? JSON.parse(fs.readFileSync(fichAM, 'utf8')) : {};

const TYPES = { 'commune-actuelle': '', 'commune-deleguee': 'D', 'commune-associee': 'A', 'arrondissement-municipal': 'R' };
const lignes = communes
  .filter((c) => c.departement && c.type in TYPES)
  .sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.code.localeCompare(b.code))
  .map((c) => [c.code, c.nom, c.departement, (c.codesPostaux || []).join(' '), TYPES[c.type],
    c.type === 'commune-actuelle' ? '' : (c.chefLieu || c.commune || ''), c.population || ''].join('|'));
const sortie = {
  source: 'Code officiel géographique (INSEE), via @etalab/decoupage-administratif ' + version,
  deps: Object.fromEntries(deps.map((d) => [d.code, d.nom])),
  am,
  liste: lignes.join('\n')
};
const cible = path.join(__dirname, '..', 'data', 'communes.js');
fs.writeFileSync(cible, '/* Généré par outils/communes.js — ne pas modifier à la main. */\nwindow.GA_COMMUNES = ' + JSON.stringify(sortie) + ';\n');
console.log(lignes.length + ' lignes, ' + Object.keys(am).length + ' archives communales → ' + cible + ' (' + Math.round(fs.statSync(cible).size / 1024) + ' Ko)');
