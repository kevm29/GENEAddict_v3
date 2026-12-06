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
// Communes des Côtes-d'Armor disparues avant 1943 (absentes du COG) mais citées par les AD 22 : sans code INSEE
[['Bothoa', '1836', '22321'], ['Perros-Hamon', '1824', '22210'], ['Trégenestre', '1823', '22093'], ['Loguivy-lès-Lannion', '1961', '22113']]
  .forEach(([nom, an, parent]) => lignes.push(['', nom, '22', '', 'X', parent, an].join('|')));
// Idem pour le Finistère (tableau des localités des AD 29)
[['Brouennou', '1822', '29101'], ['Guicquelleau', '1829', '29055'], ['Lababan', '1827', '29225'], ['Le Quilliou', '1820', '29175'],
  ['Perguet', '1878', '29006'], ['Saint-Honoré', '1832', '29167'], ["Quimerc'h", '1965', '29302']]
  .forEach(([nom, an, parent]) => lignes.push(['', nom, '29', '', 'X', parent, an].join('|')));
lignes.sort((a, b) => { const x = a.split('|'), y = b.split('|'); return x[1].localeCompare(y[1], 'fr') || x[0].localeCompare(y[0]); });

// ---- Cantons de 2014 (avant la réforme de 2015) : table des noms + index dans chaque ligne (8e champ) ----
const ct14 = {};
lignesSource('insee-cantons-2014.txt').forEach(([code, cts]) => { if (cts) ct14[code] = cts.split(' / '); });
const cantons = [], idxCanton = {};
const indexDe = (nom) => (nom in idxCanton ? idxCanton[nom] : (idxCanton[nom] = cantons.push(nom) - 1));
let sansCanton = 0;
for (let i = 0; i < lignes.length; i++) {
  const t = lignes[i].split('|');
  // Arrondissements municipaux : à Paris, le canton n° N = le N-ième arrondissement ; à Lyon et Marseille, les cantons
  // ne suivent pas les arrondissements : on n'en affiche aucun plutôt que la liste de toute la ville.
  let cts;
  if (t[4] === 'R' && t[5] === '75056') { const n = +t[0].slice(3); cts = [`Paris ${n}${n === 1 ? 'er' : 'e'} canton`]; }
  else if (t[4] === 'R') cts = null;
  else cts = ct14[t[0]] || (t[5] && ct14[t[5]]);
  if (!cts) sansCanton++;
  lignes[i] += '|' + (cts ? cts.map(indexDe).join('+') : '');
}
console.log(cantons.length + ' cantons 2014 ; ' + sansCanton + ' lignes sans canton');

// ---- Bureaux de l'enregistrement, des hypothèques, etc. par département (relevés des AD) ----
// ad[dep] = { source, c: { clé commune (code INSEE ou « n:Nom ») : [[libellé, texte, détail?], …] } }
const cle = {}, actuelle = {};
lignes.forEach((l) => {
  const t = l.split('|'), d = t[2], k = sansArticle(t[1]);
  const m = (cle[d] = cle[d] || {}); (actuelle[d] = actuelle[d] || {});
  if (!m[k] || !t[4]) m[k] = t[0] || 'n:' + t[1];
  if (!t[4]) actuelle[d][k] = 1;
});
const nomAD = (s) => { // « Bouillie (La) » → « La Bouillie », « Bréhat (Ile-de) » → « Île-de-Bréhat », « St-… » → « Saint-… »
  s = s.split(' ¶ ')[0].trim().replace(/^St-/, 'Saint-').replace(/^Ste-/, 'Sainte-');
  const m = s.match(/^(.*) \((Le|La|Les|L'|Ile-de)\)$/i);
  return m ? (/^ile/i.test(m[2]) ? 'Île-de-' + m[1] : m[2] + (/'$/.test(m[2]) ? '' : ' ') + m[1]) : s;
};
const ALIAS = {
  22: { 'chams geraux': 'champs geraux', 'gommene': 'gomene', 'saint ygeaux': 'saint igeaux', 'loscoet sur meu': 'loscouet sur meu', 'pestivien': 'bulat pestivien' },
  29: { 'plouegat guerrand': 'plouegat guerand', 'plourin': 'plourin les morlaix', 'plourin ploudalmezeau': 'plourin' },
  84: { 'vaucluse': 'fontaine de vaucluse', 'castellet': 'castellet en luberon', 'savoillans': 'savoillan', 'saumanes': 'saumane de vaucluse',
    'beaumes': 'beaumes de venise', 'morieres': 'morieres les avignon' },
  26: { 'rousset': 'rousset les vignes' }
};
const codeDe = (dep, nom) => {
  const m = cle[dep] || {}, act = actuelle[dep] || {};
  let k = sansArticle(nomAD(nom)); k = (ALIAS[dep] || {})[k] || k;
  if (m[k]) return m[k];
  if (m[k.replace(/c h\b/g, 'ch')]) return m[k.replace(/c h\b/g, 'ch')];
  // ancien nom devenu une partie du nom actuel : Jugon → Jugon-les-Lacs, Trigavou → Pleslin-Trigavou
  const noms = Object.keys(m);
  for (const test of [(n) => n.startsWith(k + ' ') && act[n], (n) => n.startsWith(k + ' '), (n) => n.endsWith(' ' + k)]) {
    const prop = noms.filter(test);
    if (prop.length === 1) return m[prop[0]];
    if (prop.length) return undefined;
  }
};
const ad = {}, introuvables = [];
const ajoute = (dep, c, ligne, origine) => { // origine : nom de la localité dans le relevé des AD (sert à fusionner les doublons)
  const o = (ad[dep] = ad[dep] || { source: '', c: {} }).c; (o[c] = o[c] || []).push(Object.assign(ligne, { origine }));
};
const compte = (dep, lib) => Object.values((ad[dep] || { c: {} }).c).filter((l) => l.some((x) => x[0] === lib)).length;
// les cantons d'avant 2015 de chaque ligne (pour les relevés faits par canton)
const cantonsDe = {};
lignes.forEach((l) => { const t = l.split('|'); cantonsDe[t[0] || 'n:' + t[1]] = t[7] ? t[7].split('+').map((i) => cantons[+i]) : []; });

// ---- Mise en forme commune à tous les départements ----
// Visible : les bureaux dans l'ordre, séparés par « / » (deux périodes de suite dans le même bureau = un seul nom).
// Au survol : une ligne par bureau avec ses dates, puis les remarques propres à la commune.
const ouvert = (d) => d.replace(/^(.+?)-…$/, 'depuis $1'); // « 1956-… » → « depuis 1956 »
const fusionDates = (a, b) => { // « 1793-1940 » + « 1941-juillet 1959 » → « 1793-juillet 1959 »
  const x = a.match(/^(.+)-(\d{4})$/), y = b.match(/^(?:\D*)?(\d{4})-(.+)$/);
  return x && y && +y[1] - +x[2] <= 1 ? x[1] + '-' + y[2] : a + ', ' + b;
};
function ligneBureaux(lib, periodes, remarques) { // periodes : [[bureau, dates?]]
  const groupes = [];
  periodes.forEach(([b, d]) => {
    const g = groupes[groupes.length - 1];
    if (g && g[0] === b) g[1] = g[1] && d ? fusionDates(g[1], d) : g[1] || d;
    else groupes.push([b, d || '']);
  });
  const survol = groupes.filter((g) => g[1]).map((g) => g[0] + ' : ' + ouvert(g[1]));
  return [lib, groupes.map((g) => g[0]).join(' / '), survol.concat(remarques || []).filter(Boolean).join('\n')];
}
// Remarques : on retire ce qui renvoie à l'aide en ligne ou à la salle de lecture des AD (sans objet ici).
const HORS_SUJET = /consultez|classeur|salle de lecture|aide en ligne|Trucs et astuces/i;
const curation = (phrases) => phrases.map((p) => p.trim().replace(/\s+/g, ' ').replace(/\.$/, '')
  .replace(/([a-zéX\d]) (Avant|En 1\d{3}|Voir)\b/g, '$1. $2').replace(/^./, (x) => x.toUpperCase()))
  .filter((p) => p && p.length > 3 && !HORS_SUJET.test(p) && !/voir aussi$/i.test(p));

// Côtes-d'Armor (22) : annexes des inventaires 3 Q et 4 Q
const E3 = 'Enregistrement (3 Q)', H4 = 'Hypothèques (4 Q)';
// Historique de chaque bureau, établi d'après les observations de l'annexe 2 (identiques pour toutes les communes d'un bureau).
const HIST22 = {
  'Belle-Isle-en-Terre': '1791-1969', 'Binic': '1842-1969', 'Bourbriac': 'ouvert en 1791, au moins jusqu\'en 1941',
  'Broons': '1791-1969 (reçoit Caulnes en 1934)', 'Bégard': '1875-1944, puis rattaché à Guingamp rural',
  'Guingamp rural': 'supprimé en 1953', 'Callac': '1791-1969', 'Caulnes': '1881-1934, puis rattaché à Broons',
  'Châtelaudren': '1791-1954, puis rattaché à Saint-Brieuc', 'Collinée': '1881-1925, puis rattaché à Moncontour (ou Merdrignac)',
  'Corlay': '1791-1969', 'Dinan': '1791-1969', 'Évran': '1842-1969', 'Gouarec': '1863-1927, puis rattaché à Rostrenen',
  'Guingamp': '1791-1969', 'Jugon-les-Lacs': '1791-1969', 'Lamballe': '1791-1969', 'Lannion': '1791-1969',
  'Lanvollon': '1791-1969', 'Loudéac': '1791-1969', 'Lézardrieux': '1810, rattaché à Paimpol au XXe siècle',
  'Matignon': '1791-1969', 'Merdrignac': '1791-1969', 'Moncontour': '1791-1969', 'Paimpol': '1791-1969',
  'Perros-Guirec': '1881-1969', 'Plancoët': '1791-1969', 'Plestin-les-Grèves': '1791-1969', 'Ploeuc-sur-Lié': '1881-1969',
  'Plouaret': '1886-1969', 'Ploubalay': 'vers 1877, au moins jusqu\'en 1915', 'Plouguenast': '1881-1969', 'Plouha': '1887-1969',
  'Plumaudan': '1791-1810', 'Pontrieux': '1791-1969', 'Quintin': '1791-1969', 'La Roche-Derrien': '1878-1969',
  'Rostrenen': '1791-1969', 'Saint-Brieuc': '1791-1969', 'Saint-Nicolas-du-Pélem': '1791-1925/1926, puis rattaché à Corlay',
  'Tréguier': '1791-1969', 'Uzel': '1791-1954, puis rattaché à Loudéac', 'Le Vieux-Marché': '1791-1886, remplacé par Plouaret'
};
const nomBureau22 = (b) => nomAD(b.replace(/\/rural$/, ' rural')).replace('Roche-Derrein', 'Roche-Derrien').replace('Ploeuc-sur Lié', 'Ploeuc-sur-Lié')
  .replace('Jugon-les-lacs', 'Jugon-les-Lacs').replace('Moncoutour', 'Moncontour');
// Phrases des observations qui décrivent l'histoire d'un bureau (reprises par HIST22) : retirées des remarques.
const HISTOIRE_BUREAU = /^(Le|Les) [Bb]ureaux? (d|du )|^Selon (notre documentation|les dates extrêmes)|^Il s'est maintenu/;
lignesSource('ad22-3q-enregistrement.txt').forEach(([nom, arr, canton, bureaux, obs]) => {
  const c = codeDe('22', nom);
  if (!c) { introuvables.push('22 3Q ' + nom); return; }
  const remarques = [], periodes = [], cellules = [];
  bureaux.split(' ¶ ').forEach((x) => { if (/^\d/.test(x) && cellules.length) cellules[cellules.length - 1] += ' ' + x; else cellules.push(x); });
  cellules.forEach((x) => {
    if (/^Voir/i.test(x)) { remarques.push(x.replace(/^Voir/i, 'Voir')); return; }
    const m = x.match(/^(.*?),? (à partir de|jusqu'en|avant|après) (.+)$/), b = m ? m[1].replace(/,$/, '') : x;
    if (/^Inconnu$/i.test(b)) { periodes.push(['inconnu', '']); return; }
    const n = nomBureau22(b);
    periodes.push([n, '']);
    const quand = m ? ' (pour cette commune ' + m[2] + ' ' + m[3].replace(/^de /, '') + ')' : '';
    if (HIST22[n] || quand) periodes[periodes.length - 1][1] = 'bureau ' + (HIST22[n] || '?') + quand;
  });
  // Guingamp rural, rattachement de Bégard : on ajoute sa ligne s'il suit Bégard
  const phrases = (nom.includes(' ¶ ') ? nom.split(' ¶ ').slice(1) : []).concat((obs || '').replace(/Le Bureau/g, 'Le bureau')
    .split(/ (?=Le [Bb]ureau|Les bureaux|Selon|Bureau|Il s|Après|Voir|La commune|Mais|Cette commune|Commune |Dont |En 1974|Depuis|Kerfot|L'ancienne|Le Vieux-Marché|Binic a)/));
  curation(phrases).forEach((p) => {
    if (HISTOIRE_BUREAU.test(p)) return;
    remarques.push(p.replace('cellse', 'celles').replace('Sainte-Uriellea', 'Sainte-Urielle a').replace("l'ancien-chef-lieu", "l'ancien chef-lieu")
      .replace(/^Bureau de ([^ ]+) (à partir de|après) /, 'Bureau de $1 $2 '));
  });
  const l = ligneBureaux(E3, periodes, [...new Set(remarques)]);
  l[1] = l[1].replace(/\bbureau \?/g, '');
  ajoute('22', c, l, nomAD(nom));
});
const hyp22 = {};
lignesSource('ad22-4q-hypotheques.txt').forEach(([bureau, liste]) => {
  liste.split(', ').forEach((nom) => {
    const c = codeDe('22', nom.replace(/^Pludino$/, 'Pluduno').replace(/^Lanvally$/, 'Lanvallay').replace(/^Yffignac$/, 'Yffiniac')
      .replace(/^Ploubalzannec$/, 'Ploubazlanec').replace(/^Trébivan$/, 'Trébrivan').replace(/^Rouilla,c$/, 'Rouillac'));
    if (!c) { introuvables.push('22 4Q ' + nom); return; }
    (hyp22[c] = hyp22[c] || []).includes(bureau) || hyp22[c].push(bureau);
  });
});
Object.entries(hyp22).forEach(([c, b]) => ajoute('22', c, ligneBureaux(H4, b.map((x) => [x, '']),
  b.length > 1 ? ['Commune citée dans les listes de deux bureaux'] : [])));
ad['22'].source = 'AD des Côtes-d\'Armor, annexes des inventaires 3 Q (enregistrement, 1791-1969) et 4 Q (hypothèques). ' +
  'Selon les AD, la liste est fiable pour 1791-1824 et indicative ensuite.';

// Finistère (29) : tableau des localités (3 Q) et carte des hypothèques avant 1927 (par canton)
let sansObjet29 = 0;
const periodes29 = (cell) => (cell || '').split(' ; ').map((x) => x.trim().replace(/^-/, '')).filter((x) => x && !/^Sans objet/i.test(x))
  .map((x) => { const m = x.match(/^(.*?) ?\(([^)]*)\)$/); return [(m ? m[1] : x).replace(/ \/ /g, '–').replace(/ \*$/, '').replace(/ tous bureaux$/, ' (tous bureaux)'), m ? m[2] : '']; });
lignesSource('ad29-3q-enregistrement.txt').forEach(([loc, avant, apres]) => {
  const m = loc.match(/^(.*?) \((.*)\)$/), nom = (m ? m[1] : loc).split(' ou ')[0];
  const note = m ? m[2] : '';
  apres = (apres || '').replace(/\. \* .*$/, ''); // renvoi de bas de tableau vers l'aide en ligne : retiré
  if ((/^Sans objet/i.test(apres) && /supprim/i.test(note)) || /autre dénomination de/.test(note)) { sansObjet29++; return; } // paroisse supprimée en 1790-1793
  const c = codeDe('29', nom);
  if (!c) { introuvables.push('29 3Q ' + loc); return; }
  ajoute('29', c, ligneBureaux(E3, periodes29(avant).concat(periodes29(apres)), curation(note.split(/\. /))), nom);
});
const bureau29 = {};
lignesSource('ad29-4q-hypotheques.txt').forEach(([bureau, liste]) => liste.split(' ; ').forEach((ct) => { bureau29[ct] = bureau; }));
const hyp29 = (ct) => bureau29[ct] || (/^Brest-/.test(ct) && bureau29['Brest-*']);
const codes29 = new Set(Object.values(cle['29']));
Object.entries(cantonsDe).forEach(([c, cts]) => {
  if (!codes29.has(c)) return;
  const b = [...new Set(cts.map(hyp29).filter(Boolean))];
  if (!b.length) return;
  if (/^Quimperlé/.test(b[0])) ajoute('29', c, ligneBureaux(H4, [['Quimperlé', 'jusqu\'en 1927'], ['Quimper', 'depuis 1927']],
    ['En 1927, la suppression de l\'arrondissement de Quimperlé rattache son bureau à celui de Quimper']));
  else ajoute('29', c, ligneBureaux(H4, b.map((x) => [x, ''])));
});
ad['29'].source = 'AD du Finistère, aides à la recherche : tableau des localités (enregistrement) et carte des bureaux des hypothèques avant 1927';

// Vaucluse (84) : tableau des communes (enregistrement), cartes des hypothèques, municipalités de canton (6 L)
lignesSource('ad84-3q-enregistrement.txt').forEach(([nom, bureaux]) => {
  const c = codeDe('84', nom);
  if (!c) { introuvables.push('84 enr ' + nom); return; }
  ajoute('84', c, ligneBureaux('Enregistrement (19 Q)', bureaux.split(' ; ').map((x) => { const m = x.match(/^(.*?) \((.*)\)$/); return [m[1], m[2]]; })));
});
const hyp84 = { 'avant 1927': {}, 'après 1927': {} }, defaut84 = {};
lignesSource('ad84-4q-hypotheques.txt').forEach(([periode, bureau, liste]) => {
  if (liste === '*') { defaut84[periode] = bureau; return; }
  liste.split(', ').forEach((nom) => { const c = codeDe('84', nom); if (c) hyp84[periode][c] = bureau; else introuvables.push('84 hyp ' + nom); });
});
[...new Set(Object.values(cle['84']))].filter((c) => !c.startsWith('n:')).forEach((c) => {
  const av = hyp84['avant 1927'][c] || defaut84['avant 1927'], ap = hyp84['après 1927'][c] || defaut84['après 1927'];
  ajoute('84', c, av === ap ? ligneBureaux('Hypothèques (20-23 Q)', [[av, '']], ['Même bureau avant et après 1927'])
    : ligneBureaux('Hypothèques (20-23 Q)', [[av, 'jusqu\'en 1927'], [ap, 'depuis 1927']]));
});
// « AD84 6 L 109 ; AC Caromb » + « AD Vaucluse ; Mairie de Caromb » → « AD de Vaucluse (6 L 109) ; mairie de Caromb »
const elision = (n) => (/^[AEIOUYÉÈÂÎ]/.test(n) ? "d'" : 'de ') + n;
function ouFonds84(cotes, lieu) {
  const ad = cotes.split(' ; ').filter((x) => !/^AC /.test(x)).map((x) => x.replace(/^AD84 /, ''));
  const commune = lieu.split(' ; ').filter((x) => !/^AD /.test(x))
    .map((x) => x.replace(/^AM (.*)$/, (m, n) => 'archives municipales ' + elision(n)).replace(/^Mairie /, 'mairie ').replace(/^mairie de la tour/i, 'mairie de la Tour'));
  return (ad.length ? ['AD de Vaucluse (' + ad.join(', ') + ')'] : []).concat(commune).join(' ; ');
}
lignesSource('ad84-6l-municipalites-canton.txt').forEach(([canton, liste, cotes, lieu, rem, id]) => {
  liste.split(', ').forEach((nom) => {
    if (/^(Montfavet|Thouzon|Urban)$/.test(nom)) return; // quartier, hameau ou ancienne commune absente du COG
    const c = codeDe('84', nom);
    if (!c) { introuvables.push('84 6L ' + nom); return; }
    ajoute('84', c, ['Municipalité de canton (an IV-an VIII)', canton,
      ['Fonds conservé : ' + ouFonds84(cotes, lieu), 'Communes du canton : ' + liste].concat(rem ? [rem.charAt(0).toUpperCase() + rem.slice(1)] : []).join('\n'),
      'https://earchives.vaucluse.fr/archives/show/FRAD084_egf_de-' + id]);
  });
});
// Vaucluse : districts de 1790 à 1793 (pages « Composition des districts » fournies par Kévin).
// Une partie du district de l'Ouvèze est aujourd'hui dans la Drôme (Aubres, Bouchet, Les Pilles, Rochegude…).
const ITALIQUE84 = 'Localité qui n\'avait pas le statut de commune ou fut commune éphémère';
lignesSource('ad84-districts-1790-1793.txt').forEach(([district, descr, groupe, liste]) => {
  liste.split(' ; ').forEach((brut) => {
    const italique = brut.startsWith('*'), m = brut.replace(/^\*/, '').match(/^(.*?)(?: \((.*)\))?$/), nom = m[1];
    let dep = '84', c = codeDe('84', nom);
    if (!c) { dep = '26'; c = codeDe('26', nom); }
    if (!c) { if (!italique) introuvables.push('84 district ' + nom); return; } // hameau ou ancienne paroisse sans commune
    const notes = descr.split(' ¶ ').concat([groupe !== 'États pontificaux' && groupe !== 'Enclave dauphinoise' ? groupe : '']);
    if (m[2]) notes.push(nom + ' : ' + m[2]);
    if (italique) notes.push(nom + ' : ' + ITALIQUE84.charAt(0).toLowerCase() + ITALIQUE84.slice(1) + (nom === 'Morières' ? ' (commune en 1870)' : ''));
    ajoute(dep, c, ['District (1790-1793)', district, notes.filter(Boolean).join('\n')], nom);
  });
});
lignesSource('ad84-districts-1793-an4.txt').forEach(([district, brut, avant]) => {
  const italique = brut.startsWith('*'), nom = brut.replace(/^\*/, '');
  let dep = '84', c = codeDe('84', nom);
  if (!c) { dep = '26'; c = codeDe('26', nom); }
  if (!c) { if (!italique) introuvables.push('84 district 1793 ' + nom); return; }
  const notes = /Drôme/.test(district)
    ? ['Rattachée en 1793 au district de ' + district.replace(' (Drôme)', '') + ', département de la Drôme']
    : ['Arrêté des représentants Rovère et Poultier du 20 août 1793 (département de Vaucluse créé par le décret du 25 juin 1793)'];
  if (avant) notes.push(/^Partie/.test(avant) ? avant.split(' ; ').map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join('\n') : 'Avant 1793 : ' + avant.charAt(0).toLowerCase() + avant.slice(1));
  if (italique) notes.push(nom + ' : ' + ITALIQUE84.charAt(0).toLowerCase() + ITALIQUE84.slice(1) + (nom === 'Morières' ? ' (commune en 1870)' : ''));
  ajoute(dep, c, ['District (1793-an IV)', district, notes.join('\n')], nom);
});
if (ad['26']) ad['26'].source = 'AD de Vaucluse, composition des districts de 1790 à 1793 et de 1793 à l\'an IV (communes passées depuis dans la Drôme)';

// ---- Fusion des doublons : une seule ligne par rubrique et par commune ----
// (communes issues de plusieurs localités du relevé : Carhaix + Plouguer, Pleslin + Trigavou, Plonéour + Lanvern…)
const nomDe = {};
lignes.forEach((l) => { const t = l.split('|'); nomDe[t[0] || 'n:' + t[1]] = t[1]; });
const memeNom = (a, b) => sansArticle(a || '') === sansArticle(b || '');
Object.values(ad).forEach(({ c: parCommune }) => Object.entries(parCommune).forEach(([k, liste]) => {
  const sortie = [];
  liste.forEach((l) => {
    const prec = sortie.find((x) => x[0] === l[0]);
    if (!prec) { sortie.push(l); return; }
    (prec.autres = prec.autres || []).push(l);
  });
  sortie.forEach((l, i) => {
    if (!l.autres) return;
    let toutes = [l].concat(l.autres).filter((x, j, a) => a.findIndex((y) => y[1] === x[1] && y[2] === x[2]) === j); // copies exactes
    toutes = toutes.filter((x) => x[1] || toutes.every((y) => !y[1])); // ligne vide (« Voir Bulat-Pestivien »)
    if (toutes.length === 1) { sortie[i] = toutes[0]; return; }
    if (/^Municipalité de canton/.test(l[0])) { // commune passée d'un canton à l'autre (Lagarde-d'Apt, an VI)
      toutes.sort((a, b) => /jusqu/.test(b[2]) - /jusqu/.test(a[2]));
      sortie[i] = [l[0], toutes.map((x) => x[1]).join(' / '), toutes.map((x) => x[1] + ' — ' + x[2].replace(/\n/g, ' ; ')).join('\n'), toutes[0][3]];
      return;
    }
    // la localité qui porte le nom de la commune actuelle d'abord, sinon la plus longue
    const principale = toutes.find((x) => memeNom(x.origine, nomDe[k])) || toutes.slice().sort((a, b) => b[1].split(' / ').length - a[1].split(' / ').length)[0];
    const ordre = [principale].concat(toutes.filter((x) => x !== principale));
    const origines = ordre.map((x) => x.origine).filter(Boolean);
    const lignesDe = (x) => (x[2] || '').split('\n').filter((y) => y && !origines.some((o) => !memeNom(o, x.origine) && new RegExp('^Voir( aussi)? ' + o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$').test(y)));
    const memesBureaux = ordre.every((x) => x[1] === principale[1]);
    // lignes identiques pour toutes les localités : écrites une fois (seulement si les bureaux sont les mêmes,
    // sinon on garderait des morceaux de chronologie) ; la localité principale sans titre quand les bureaux diffèrent
    const communes = memesBureaux ? lignesDe(ordre[0]).filter((y) => ordre.every((x) => lignesDe(x).includes(y))) : lignesDe(principale);
    const blocs = (memesBureaux ? ordre : ordre.slice(1)).map((x, j) => {
      if (!memesBureaux) j = 1;
      const propres = lignesDe(x).filter((y) => !communes.includes(y));
      const tete = (x.origine || '?') + (j && x[1] !== principale[1] ? ' : ' + x[1] : '');
      return propres.length || (j && x[1] !== principale[1]) ? tete + (propres.length ? '\n' + propres.map((y) => '   ' + y).join('\n') : '') : '';
    }).filter(Boolean);
    sortie[i] = [l[0], principale[1], communes.concat(blocs).join('\n'), principale[3]];
  });
  parCommune[k] = sortie.map((l) => l.slice(0, l[3] ? 4 : 3));
}));

ad['84'].source = 'AD de Vaucluse : tableau des communes (bureaux de l\'enregistrement), carte des bureaux des hypothèques, état des fonds 6 L (municipalités de canton)';
console.log('Bureaux AD : ' + Object.keys(ad).map((d) => d + ' → ' + Object.keys(ad[d].c).length + ' communes').join(', ') +
  ' ; 29 : ' + sansObjet29 + ' paroisses supprimées ignorées' + (introuvables.length ? '\n  introuvables : ' + introuvables.join(', ') : ''));

const sortie = {
  source: 'Code officiel géographique (INSEE), via @etalab/decoupage-administratif ' + version + ' ; communes disparues : INSEE COG 2026 (depuis 1943) ; cantons : INSEE COG 2014',
  deps: Object.fromEntries(deps.map((d) => [d.code, d.nom])),
  am,
  cantons,
  ad,
  liste: lignes.join('\n')
};
const cible = path.join(__dirname, '..', 'data', 'communes.js');
fs.writeFileSync(cible, '/* Généré par outils/communes.js — ne pas modifier à la main. */\nwindow.GA_COMMUNES = ' + JSON.stringify(sortie) + ';\n');
console.log(lignes.length + ' lignes, ' + Object.keys(am).length + ' archives communales → ' + cible + ' (' + Math.round(fs.statSync(cible).size / 1024) + ' Ko)');
