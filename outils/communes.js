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
// ---- Archives communales : annuaire FranceArchives + liste « en ligne » de Geneawiki ----
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/œ/g, 'oe').replace(/[-'’ ]+/g, ' ').replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').trim();
const sansArticle = (s) => norm(s).replace(/^(le|la|les|l) /, '');
const actuelles = communes.filter((c) => c.type === 'commune-actuelle');
const parCode = Object.fromEntries(actuelles.map((c) => [c.code, c]));
const parNomDep = {};
actuelles.forEach((c) => { parNomDep[sansArticle(c.nom) + '|' + c.departement] = c; });
const lignesSource = (f) => fs.readFileSync(path.join(__dirname, 'sources-archives', f), 'utf8')
  .split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split('|'));
const url = (u) => (u ? (/^https?:/.test(u) ? u : 'https://' + u) : '');
const INTERCO = /communaut|agglo|metropole|métropole|territoire|intercommunal|grand |cap atlantique|carene|civis|casud|cirest|\(tco\)/i;

const am = {};
const avert = [];
lignesSource('francearchives-communales.txt').forEach(([insee, nom, site, mel, eid]) => {
  let c = parCode[insee];
  const premier = nom.split(/ et | \(|\/| - /)[0];
  if (!INTERCO.test(nom) && (!c || sansArticle(c.nom) !== sansArticle(premier))) {
    const dep = insee.startsWith('97') || insee.startsWith('98') ? insee.slice(0, 3) : insee.slice(0, 2);
    const autre = parNomDep[sansArticle(premier) + '|' + dep];
    if (autre && autre !== c) { avert.push(nom + ' : ' + insee + ' → ' + autre.code); c = autre; }
  }
  if (!c) c = communes.find((x) => x.code === insee);
  if (!c) { avert.push('INSEE inconnu : ' + insee + ' ' + nom); return; }
  (am[c.code] = am[c.code] || []).push({ nom, url: url(site), email: mel || '', fa: eid || '', interco: INTERCO.test(nom) });
});
lignesSource('geneawiki-en-ligne.txt').forEach(([nom, dep, contenu, site]) => {
  const c = parNomDep[sansArticle(nom) + '|' + dep] || (nom === 'Paris' && parCode['75056']);
  if (!c) { avert.push('Geneawiki, commune introuvable : ' + nom + ' (' + dep + ')'); return; }
  const liste = (am[c.code] = am[c.code] || []);
  let s = liste.find((x) => !x.interco) || liste[0];
  if (!s) { s = { nom: nom === 'Paris' ? 'Archives de Paris' : / — (.+)$/.test(contenu) ? contenu.match(/ — (.+)$/)[1] : nom, url: '', email: '', fa: '' }; liste.unshift(s); }
  contenu = contenu.replace(/ — .+$/, '');
  s.contenu = contenu;
  if (!s.url && site) s.url = url(site);
});
// commune d'abord, intercommunalité ensuite ; on retire les champs internes
Object.keys(am).forEach((k) => {
  am[k] = am[k].sort((a, b) => (a.interco ? 1 : 0) - (b.interco ? 1 : 0)).map((x) => {
    const o = { nom: x.nom }; ['url', 'email', 'fa', 'contenu'].forEach((f) => { if (x[f]) o[f] = x[f]; }); return o;
  });
});
if (avert.length) console.log('Contrôles :\n  ' + avert.join('\n  '));

const TYPES = { 'commune-actuelle': '', 'commune-deleguee': 'D', 'commune-associee': 'A', 'arrondissement-municipal': 'R' };
const lignes = communes
  .filter((c) => c.departement && c.type in TYPES)
  .sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.code.localeCompare(b.code))
  .map((c) => [c.code, c.nom, c.departement, (c.codesPostaux || []).join(' '), TYPES[c.type],
    c.type === 'commune-actuelle' ? '' : (c.chefLieu || c.commune || ''), c.population || ''].join('|'));
// ---- Communes disparues ou renommées depuis 1943 (INSEE) : type X, parent = commune actuelle, dernier champ = année ----
const fAnc = path.join(__dirname, 'sources-archives', 'insee-anciennes-communes.txt');
let nAnc = 0, sansParent = 0;
if (fs.existsSync(fAnc)) {
  fs.readFileSync(fAnc, 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).forEach((l) => {
    const [code, nom, annee, succ] = l.split('|');
    const parent = parCode[succ || code] || parCode[code];
    if (!parent) sansParent++;
    const dep = parent ? parent.departement : code.slice(0, code.startsWith('97') ? 3 : 2);
    lignes.push([code, nom, dep, '', 'X', parent ? parent.code : '', annee].join('|'));
    nAnc++;
  });
  lignes.sort((a, b) => { const x = a.split('|'), y = b.split('|'); return x[1].localeCompare(y[1], 'fr') || x[0].localeCompare(y[0]); });
  console.log(nAnc + ' anciennes communes (' + sansParent + ' sans commune actuelle retrouvée)');
}
const sortie = {
  source: 'Code officiel géographique (INSEE), via @etalab/decoupage-administratif ' + version + ' ; communes disparues : INSEE COG 2026 (depuis 1943)',
  deps: Object.fromEntries(deps.map((d) => [d.code, d.nom])),
  am,
  liste: lignes.join('\n')
};
const cible = path.join(__dirname, '..', 'data', 'communes.js');
fs.writeFileSync(cible, '/* Généré par outils/communes.js — ne pas modifier à la main. */\nwindow.GA_COMMUNES = ' + JSON.stringify(sortie) + ';\n');
console.log(lignes.length + ' lignes, ' + Object.keys(am).length + ' archives communales → ' + cible + ' (' + Math.round(fs.statSync(cible).size / 1024) + ' Ko)');
