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
lignesSource('insee-cantons-2014.txt').forEach(([code, cts]) => { if (cts) ct14[code] = cts.split(' / ').map((n) => n.replace(/^Quimper (\d)(?:er|e) Canton$/, 'Quimper-$1')); }); // Quimper : noms d'usage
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
function fusionPeriodes(p) { // [[nom, début, fin]] : deux périodes de suite au même nom n'en font qu'une
  return p.reduce((acc, x) => { const d = acc[acc.length - 1]; if (d && d[0] === x[0]) d[2] = x[2]; else acc.push(x.slice()); return acc; }, []);
}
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
ad['22'].source = 'AD des Côtes-d\'Armor, annexes des inventaires 3 Q (enregistrement, 1791-1969) et 4 Q (hypothèques)';
ad['22'].avert = { [E3]: 'Selon les AD, cette liste est fiable pour 1791-1824 et indicative ensuite' };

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
  ajoute('84', c, av === ap ? ligneBureaux('Hypothèques (20-23 Q)', [[av, '']])
    : ligneBureaux('Hypothèques (20-23 Q)', [[av, 'jusqu\'en 1927'], [ap, 'depuis 1927']]));
});
const jusque = (f) => (/^\d{4}$/.test(f) ? 'jusqu\'en ' + f : /^\d/.test(f) ? 'jusqu\'au ' + f : /^an /.test(f) ? 'jusqu\'à l\'' + f : 'jusqu\'en ' + f);
const depuis = (d) => (/^\d{4}$/.test(d) ? 'à partir de ' + d : /^\d/.test(d) ? 'à partir du ' + d : /^an /.test(d) ? 'à partir de l\'' + d : 'à partir de ' + d);
const enClair = (p) => p.map(([n, d, f]) => [n, d && f ? d + '-' + f : d ? depuis(d) : jusque(f)]);

const MOIS_REP = ['vendémiaire', 'brumaire', 'frimaire', 'nivôse', 'pluviôse', 'ventôse', 'germinal', 'floréal', 'prairial', 'messidor', 'thermidor', 'fructidor'];
const MOIS_GREG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const ROMAIN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14 };
function cleDate(t) { // date révolutionnaire ou grégorienne → nombre (pour trier les périodes)
  if (!t) return null;
  let m = t.match(/(?:(\d+)(?:er)? )?(?:([a-zéû]+) )?an ([IVX]+)/);
  if (m) {
    const mois = m[2] ? MOIS_REP.indexOf(m[2]) : 0;
    return 1791 + ROMAIN[m[3]] + (8.7 + Math.max(mois, 0) + (m[1] ? (+m[1] - 1) / 30 : 0)) / 12;
  }
  m = t.match(/(?:(\d+)(?:er)? )?(?:([a-zéû]+) )?(\d{4})/);
  if (m) return +m[3] + ((m[2] ? MOIS_GREG.indexOf(m[2]) : 0) + (m[1] ? (+m[1] - 1) / 31 : 0)) / 12;
  return null;
}
// Frise pour la carte du Vaucluse (onglet Communes) : par commune, [nom, début, fin] avec des dates numériques.
// Deux périodes qui se touchent sans date connue (« Vaucluse » puis « Avignon ») sont réunies en « Vaucluse / Avignon ».
const FRISES = {}; // par département
const nouvelleFrise = () => ({ canton: {}, district: {}, region: {}, libelles: {} });
const FRISE84 = (FRISES['84'] = nouvelleFrise());
function frise84(mode, c, periodes, dep = '84') {
  const F = (FRISES[dep] = FRISES[dep] || nouvelleFrise());
  const p = [];
  periodes.slice().sort((a, b) => (a[1] ? cleDate(a[1]) : cleDate(a[2]) - 0.001) - (b[1] ? cleDate(b[1]) : cleDate(b[2]) - 0.001)).forEach(([n, d, f]) => {
    const prec = p[p.length - 1];
    if (prec && prec.f == null && d == null) { prec.n += ' / ' + n; prec.f = f; return; }
    p.push({ n, d, f });
  });
  p.forEach((x, i) => { // bornes inconnues : début 1790, fin à la période suivante ou à l'an IV
    if (x.d == null) x.d = i ? p[i - 1].f : '1790';
    if (x.f == null) x.f = p[i + 1] ? p[i + 1].d : 'an IV';
    F.libelles[cleDate(x.d).toFixed(4)] = x.d;
  });
  F[mode][c] = p.map((x) => [x.n, +cleDate(x.d).toFixed(4), +cleDate(x.f).toFixed(4)]);
}

// ---- Vaucluse : districts de 1790 à l'an IV (pages « Composition des districts » fournies par Kévin) ----
// Une seule rubrique « District » : visible = les districts successifs ; au survol = leurs périodes, les départements
// et les précisions propres à la commune. Une partie des communes est aujourd'hui dans la Drôme.
const DISTRICTS1790 = { // libellé visible de la source → périodes [nom, début, fin] et départements
  'Apt': { p: [['Apt', '1790', '20 août 1793']], dep: 'Bouches-du-Rhône (1790)' },
  'Orange': { p: [['Orange', '1790', '20 août 1793']], dep: 'Drôme (mars 1790), Bouches-du-Rhône (octobre 1790)' },
  'Tarascon / Orange': { p: [['Tarascon', '1790', '13 octobre 1790'], ['Orange', '13 octobre 1790', '20 août 1793']], dep: 'Bouches-du-Rhône (1790)' },
  'Forcalquier': { p: [['Forcalquier', '1790', '20 août 1793']], dep: 'Basses-Alpes (1790)' },
  'Nyons': { p: [['Nyons', '1790', '20 août 1793']], dep: 'Drôme (1790)' },
  'Vaucluse / Avignon': { p: [['Vaucluse', 'mars 1791', null], ['Avignon', null, '20 août 1793']], dep: 'Bouches-du-Rhône (mars 1792)',
    note: 'District de Vaucluse ou de Cavaillon en mars 1791, district de Vaucluse en octobre 1791, puis d\'Avignon' },
  'Ouvèze / Carpentras': { p: [['Ouvèze', 'mars 1791', null], ['Carpentras', null, '20 août 1793']], dep: 'Drôme (mars 1792)',
    note: 'District de Carpentras ou de Vaison en mars 1791, district de l\'Ouvèze en octobre 1791, puis de Carpentras' }
};
const ITALIQUE84 = 'n\'avait pas le statut de commune ou fut commune éphémère';
const districts84 = {}; // clé « dep|code » → { periodes, deps, notes, avant }
const dist84 = (dep, c) => (districts84[dep + '|' + c] = districts84[dep + '|' + c] || { dep, c, periodes: [], deps: [], notes: [] });
const trouve8426 = (nom) => { const c = codeDe('84', nom); return c ? ['84', c] : codeDe('26', nom) ? ['26', codeDe('26', nom)] : [null, null]; };
lignesSource('ad84-districts-1790-1793.txt').forEach(([district, descr, groupe, liste]) => {
  liste.split(' ; ').forEach((brut) => {
    const italique = brut.startsWith('*'), m = brut.replace(/^\*/, '').match(/^(.*?)(?: \((.*)\))?$/), nom = m[1];
    const [dep, c] = trouve8426(nom);
    if (!c) { if (!italique) introuvables.push('84 district ' + nom); return; } // hameau ou ancienne paroisse sans commune
    const d = dist84(dep, c), def = DISTRICTS1790[district];
    d.periodes.push(...def.p.map((x) => x.slice()));
    d.deps.push(def.dep);
    if (def.note) d.notes.push(def.note);
    // le territoire d'Ancien Régime (groupe) est dans la rubrique « Ancien Régime »
    if (district === 'Nyons') d.notes.push('Enclave dauphinoise dans les États pontificaux, canton de Mollans');
    if (m[2] && nom !== 'Rochegude') d.notes.push(/^la page imprime/.test(m[2]) ? 'La source imprime « Cabrières-d\'Avignon » dans la viguerie d\'Apt ; le tableau de 1793 confirme Cabrières-d\'Aigues' : nom + ' : ' + m[2]);
    if (italique) d.notes.push(nom + ' ' + ITALIQUE84 + (nom === 'Morières' ? ' (commune en 1870)' : ''));
    d.dernier = def.p[def.p.length - 1][0];
  });
});
lignesSource('ad84-districts-1793-an4.txt').forEach(([district, brut, avant]) => {
  const italique = brut.startsWith('*'), nom = brut.replace(/^\*/, '');
  const [dep, c] = trouve8426(nom);
  if (!c) { if (!italique) introuvables.push('84 district 1793 ' + nom); return; }
  const d = dist84(dep, c), drome = /Drôme/.test(district), n = district.replace(' (Drôme)', '');
  d.periodes.push([n, '20 août 1793', drome ? null : 'an IV']);
  d.deps.push(drome ? 'Drôme (1793)' : 'Vaucluse (1793)');
  if (/^Partie/.test(avant)) d.notes.push(...avant.split(' ; ').map((x) => x.charAt(0).toUpperCase() + x.slice(1)));
  else if (avant && d.dernier && !avant.replace(/ \(.*\)$/, '').match(new RegExp('(de |d\')' + d.dernier + '$'))) {
    d.notes.push('Le tableau de 1793 indique « ' + avant.charAt(0).toLowerCase() + avant.slice(1) + ' » avant 1793'); // désaccord entre les deux pages
  }
  if (!d.dernier && avant) { // commune absente des listes de 1790-1793 (Suze-la-Rousse, Tulette) : situation avant 1793 du tableau
    const a = avant.replace(/^District (de |d')/, '').replace(/ \(.*\)$/, '');
    d.periodes.unshift([a, null, '20 août 1793']);
    if (/Montélimar|Nyons/.test(a)) d.deps.unshift('Drôme');
  }
  if (italique) d.notes.push(nom + ' ' + ITALIQUE84 + (nom === 'Morières' ? ' (commune en 1870)' : ''));
});
Object.values(districts84).forEach((d) => {
  const deps = d.deps.filter((x, i) => d.deps.findIndex((y) => y.split(' (')[0] === x.split(' (')[0]) === i); // un département une fois
  const l = ligneBureaux('District', enClair(fusionPeriodes(d.periodes)), [...new Set(d.notes)]); // départements : rubrique « Département »
  ajoute(d.dep, d.c, l);
  frise84('district', d.c, d.periodes);
});
// ---- Vaucluse : cantons de 1790 à l'an X (annexes III et IV) et municipalités de canton (6 L, an IV-an VIII) ----
// Visible = les chefs-lieux successifs ; au survol = leurs périodes (réunis au canton d'avant 2015 par l'affichage).
const cantonsRev = {}; // clé « dep|code » → { periodes: [[chef-lieu, début, fin]], notes }
lignesSource('ad84-cantons-1790-an10.txt').forEach(([chef, debut, fin, liste, rem]) => {
  liste.split(' ; ').forEach((brut) => {
    const nom = brut.replace(/^[*!]/, ''), [dep, c] = trouve8426(nom);
    if (!c) { if (!/^\*/.test(brut)) introuvables.push('84 canton ' + nom); return; }
    const k = dep + '|' + c, o = (cantonsRev[k] = cantonsRev[k] || { dep, c, periodes: [], notes: [] });
    if (brut.startsWith('!')) { o.notes.push(rem); return; } // mention douteuse : signalée, pas comptée
    o.periodes.push([chef, debut, fin]);
    if (!rem || (/^Rochegude/.test(rem) && nom !== 'Rochegude')) return;
    // remarque propre au canton : précédée du nom du chef-lieu, sauf si elle nomme déjà la commune ou cite une source
    o.notes.push(/^(Rochegude|Selon|Enclave|4e)/.test(rem) ? rem : chef + ' : ' + rem.charAt(0).toLowerCase() + rem.slice(1));
  });
});
// Mirabeau : absente des cantons de l'an IV (voir la remarque d'Auribeau)
{ const c = codeDe('84', 'Mirabeau'), o = cantonsRev['84|' + c];
  if (o) o.notes.push('Absente des cantons de l\'an IV ; l\'annexe IV cite « Auribeau » dans le canton de La Tour-d\'Aigues, sans doute pour Mirabeau'); }
// ---- Vaucluse : cantons de l'an X (arrêté du 7 frimaire an X) jusqu'en 2015 (Wikipédia, liste des cantons de Vaucluse) ----
// Ils prolongent les cantons de la Révolution ; Avignon : Nord / Sud jusqu'au redécoupage de 1973 (Morières passe à Avignon-Est),
// Le Pontet (commune en 1925) dans Avignon-Nord. Contrôle : chaque canton doit être celui d'avant 2015 (INSEE), sauf Avignon.
{ const de = {}, codes84 = lignes.filter((l) => { const t = l.split('|'); return t[2] === '84' && !t[4]; }).map((l) => l.split('|')[0]);
  let reste = null;
  lignesSource('ad84-cantons-1801.txt').forEach(([ct, liste]) => {
    if (liste === '*') { reste = ct; return; }
    liste.split(' ; ').forEach((nom) => { const c = codeDe('84', nom); if (!c) introuvables.push('84 canton an X ' + nom); else (de[c] = de[c] || []).push(ct); });
  });
  const AVIGNON = codeDe('84', 'Avignon'), MORIERES = codeDe('84', 'Morières-lès-Avignon'), PONTET = codeDe('84', 'Le Pontet');
  codes84.forEach((c) => {
    const cts = de[c] || [reste], k = '84|' + c, o = (cantonsRev[k] = cantonsRev[k] || { dep: '84', c, periodes: [], notes: [] });
    const en2014 = (cantonsDe[c] || []).map((x) => x.replace(/^Canton (de |d'|de la |du |des )?/i, ''));
    if (c === AVIGNON) { // Nord et Sud continuent (limites changées), Est et Ouest créés en 1973
      cts.forEach((ct) => o.periodes.push([ct, '7 frimaire an X', '2015']));
      o.periodes.push(['Avignon-Est', '1973', '2015'], ['Avignon-Ouest', '1973', '2015']);
      o.notes.push('1973 : Avignon redécoupé en quatre cantons (Nord, Sud, Est, Ouest)');
    } else if (c === MORIERES) o.periodes.push(['Avignon-Nord', '7 frimaire an X', '1973'], ['Avignon-Est', '1973', '2015']);
    else if (c === PONTET) { o.periodes.push([cts[0], '7 frimaire an X', '2015']); o.notes.push('Quartier d\'Avignon (canton d\'Avignon-Nord) jusqu\'en 1925'); }
    else {
      cts.forEach((ct) => o.periodes.push([ct, '7 frimaire an X', '2015']));
      if (cts.join(' / ') !== en2014.join(' / ')) introuvables.push('84 canton an X ≠ 2014 : ' + c + ' ' + cts.join('/') + ' ≠ ' + en2014.join('/'));
    }
  });
}
Object.values(cantonsRev).forEach((o) => {
  o.periodes.sort((a, b) => cleDate(a[1]) - cleDate(b[1]) || cleDate(a[2]) - cleDate(b[2]));
  // rubrique « Canton » : l'affichage la réunit au canton d'avant 2015 (une seule ligne Canton par commune)
  ajoute(o.dep, o.c, ligneBureaux('Canton', enClair(fusionPeriodes(o.periodes)), [...new Set(o.notes)]));
  frise84('canton', o.c, o.periodes);
});

// ---- Vaucluse : toponymes révolutionnaires (an II) ----
lignesSource('ad84-toponymes-revolutionnaires.txt').forEach(([nom, topo]) => {
  const c = codeDe('84', nom);
  if (!c) { introuvables.push('84 toponyme ' + nom); return; }
  (ad['84'].rev = ad['84'].rev || {})[c] = topo; // affiché entre parenthèses après le nom de la commune
});

// ---- Vaucluse : créations, communes éphémères, suppression momentanée, localités réunies (pages « Communes ») ----
const maj = (t) => t.charAt(0).toUpperCase() + t.slice(1), min = (t) => t.charAt(0).toLowerCase() + t.slice(1);
// « arrêté du 22 juillet 1790 » → visible « 22 juillet 1790 », le texte entier au survol
const dateSeule = (t) => { const m = t.match(/^(?:arrêté|ordonnance)[^0-9]* du ((?:\d+(?:er)? )?(?:[a-zéû]+ )?(?:\d{4}|an [IVX]+)).*$/); return m ? m[1] : t.replace(/ \(.*\)$/, ''); };
const reunies = {};
lignesSource('ad84-communes-creations-reunions.txt').forEach((t) => {
  const [type] = t;
  if (type === 'C') {
    const [, nom, situation, date, rem] = t, [dep, c] = trouve8426(nom);
    if (!c) { introuvables.push('84 création ' + nom); return; }
    ajoute(dep, c, ['Création de la commune', dateSeule(date), (dateSeule(date) !== date ? [maj(date)] : []).concat(['Sous l\'Ancien Régime : ' + min(situation)], rem ? rem.split(' ¶ ') : []).join('\n')]);
  } else if (type === 'E') {
    const [, nom, situation, debut, fin, benef] = t, [dep, c] = trouve8426(nom);
    if (!c || nom !== 'Morières') return; // les autres communes éphémères ont disparu : reprises chez leur commune bénéficiaire
    ajoute(dep, c, ['Création de la commune', dateSeule(debut), [maj(debut), 'Commune éphémère, supprimée par ' + fin + ' et réunie à ' + benef, 'Sous l\'Ancien Régime : ' + min(situation)]
      .concat(nom === 'Morières' ? ['De nouveau commune en 1870 (Morières-lès-Avignon)'] : []).join('\n')]);
  } else if (type === 'S') {
    const [, nom, debut, fin, rem] = t, c = codeDe('84', nom);
    if (!c) { introuvables.push('84 suppression ' + nom); return; }
    ajoute('84', c, ['Suppression momentanée', debut + '-' + fin, rem]);
  } else if (type === 'R') {
    const [, loc, situation, benef, date, rem] = t, [dep, c] = trouve8426(benef);
    if (!c) { introuvables.push('84 réunion ' + benef); return; }
    const k = dep + '|' + c;
    (reunies[k] = reunies[k] || { dep, c, l: [] }).l.push([loc.replace(/ \(.*\)$/, ''), loc + ' (' + min(situation) + ') : ' + date + (rem ? '. ' + rem : '')]);
  }
});
Object.values(reunies).forEach(({ dep, c, l }) => ajoute(dep, c, ['Localités réunies', [...new Set(l.map((x) => x[0]))].join(' / '), l.map((x) => x[1]).join('\n')]));

if (ad['26']) ad['26'].source = '';

// ---- Vaucluse : avant la Révolution (carte des AD, série L) et départements successifs (1790 → 1800) ----
// Une rubrique « Ancien Régime » et une rubrique « Département » ; la carte (mode Région) part de l'Ancien Régime
// puis suit les départements : Apt, Orange, Sault déjà français en 1790 ; Avignon et le Comtat réunis le 14 septembre 1791,
// rattachés aux Bouches-du-Rhône (district de Vaucluse) et à la Drôme (district de l'Ouvèze) le 28 mars 1792 ; département de
// Vaucluse (décret du 25 juin 1793, districts du 20 août 1793) ; canton de Suze-la-Rousse rendu à la Drôme en l'an VIII (1800).
{ const terr = {}, notesAR = {}, PAPAL = /Comtat|Avignon|in Comitatu/;
  lignesSource('ad84-ancien-regime.txt').forEach((t) => {
    if (t[0] === 'T') t[2].split(' ; ').forEach((nom) => { const [, c] = trouve8426(nom); if (!c) introuvables.push('84 Ancien Régime ' + nom); else terr[c] = t[1]; });
    if (t[0] === 'N') { const [, c] = trouve8426(t[1]); if (!c) introuvables.push('84 Ancien Régime (note) ' + t[1]); else notesAR[c] = t[2]; }
  });
  const codes = new Set(Object.keys(FRISE84.district).concat(lignes.filter((l) => { const x = l.split('|'); return x[2] === '84' && !x[4]; }).map((l) => l.split('|')[0])));
  const SUZE = ['Suze-la-Rousse', 'Tulette', 'Rochegude', 'Bouchet'].map((n) => trouve8426(n)[1]);
  const PARENT = { [codeDe('84', 'Le Pontet')]: codeDe('84', 'Avignon'), [codeDe('84', 'Althen-des-Paluds')]: codeDe('84', 'Monteux') };
  const K = (t) => +cleDate(t).toFixed(4), AOUT93 = K('20 août 1793'), OCT90 = K('13 octobre 1790');
  const deps84 = {};
  codes.forEach((c) => {
    const t = terr[c] || 'Comtat Venaissin';
    const p = [];
    (districts84['84|' + c] || districts84['26|' + c] || districts84['84|' + PARENT[c]] || { periodes: [] }).periodes
      .slice().sort((a, b) => (a[1] ? cleDate(a[1]) : cleDate(a[2]) - 0.001) - (b[1] ? cleDate(b[1]) : cleDate(b[2]) - 0.001))
      .forEach(([n, d, f]) => {
        const deb = d ? K(d) : null;
        if (deb != null && deb >= AOUT93) { // département de Vaucluse ou Drôme
          if (/Nyons|Montélimar/.test(n)) p.push(['Drôme', '20 août 1793', null]);
          else if (SUZE.includes(c)) p.push(['Vaucluse', '20 août 1793', '1800'], ['Drôme', '1800', null]);
          else p.push(['Vaucluse', '20 août 1793', null]);
        } else if (n === 'Vaucluse' || n === 'Avignon' || n === 'Ouvèze' || n === 'Carpentras') { // districts de l'État réuni
          if (p.some((x) => x[0] === 'États pontificaux')) return; // Vaucluse puis Avignon : déjà traité
          p.push(['États pontificaux', '1790', '14 septembre 1791'], ['Avignon et Comtat réunis à la France', '14 septembre 1791', '28 mars 1792'],
            [n === 'Vaucluse' || n === 'Avignon' ? 'Bouches-du-Rhône' : 'Drôme', '28 mars 1792', '20 août 1793']);
        } else if (n === 'Orange' && (deb == null || deb < OCT90) && !/Provence/.test(t)) p.push(['Drôme', '1790', '13 octobre 1790'], ['Bouches-du-Rhône', '13 octobre 1790', '20 août 1793']);
        else p.push([{ Apt: 'Bouches-du-Rhône', Tarascon: 'Bouches-du-Rhône', Orange: 'Bouches-du-Rhône', Forcalquier: 'Basses-Alpes', Nyons: 'Drôme', Montélimar: 'Drôme' }[n] || '?', d || '1790', f || '20 août 1793']);
      });
    if (!p.length) return;
    const fus = fusionPeriodes(p);
    if (fus.some((x) => x[0] === '?')) introuvables.push('84 département ? ' + c);
    const [dep] = c.startsWith('26') ? ['26'] : ['84'];
    // rubriques du tableau
    const adj = t.match(/^Terres adjacentes de Provence \((.*)\)$/);
    ajoute(dep, c, ['Ancien Régime', adj ? maj(adj[1]) : /^Fiefs/.test(t) ? 'Fief « dans le Comtat mais pas du Comtat »' : t,
      [adj ? 'Terre adjacente de Provence' : /^Fiefs/.test(t) ? t : '', notesAR[c] || ''].filter(Boolean).join('\n')]);
    const vrais = fus.filter((x) => !/États pontificaux|réunis/.test(x[0]));
    const l = ligneBureaux('Département', enClair(fus));
    ajoute(dep, c, ['Département', [...new Set(vrais.map((x) => x[0]))].join(' / '), l[2]]);
    // frise de la carte (mode Région) : l'Ancien Régime, puis les départements successifs
    FRISE84.region[c] = [[t, 1700, 1790]].concat(fus.map(([n, d, f]) => [n, K(d), f ? K(f) : 9998]));
    fus.forEach(([, d]) => { FRISE84.libelles[K(d).toFixed(4)] = d; });
  });
  FRISE84.libelles['1700.0000'] = 'avant la Révolution';
}
// ---- Côtes-d'Armor et Finistère : cantons de l'an X à 2015 (Wikipédia, infobretagne, FranceArchives) ----
// Le canton INSEE de 2014 prolonge chaque ligne jusqu'en 2015 ; changements de nom (N) et périodes antérieures (C).
function cantonsHistoire(dep, fichier) {
  let debut = 'an X';
  const noms = [], expl = {}, notes = {};
  lignesSource(fichier).forEach((t) => {
    if (t[0] === 'DEBUT') debut = t[1];
    else if (t[0] === 'N') noms.push(t.slice(1));
    else if (t[0] === 'C') {
      const c = codeDe(dep, t[1]);
      if (!c) { introuvables.push(dep + ' canton (histoire) ' + t[1]); return; }
      (expl[c] = expl[c] || []).push([t[2], t[3], t[4]]);
      if (t[5]) (notes[c] = notes[c] || []).push(t[5]);
    }
  });
  lignes.forEach((l) => {
    const t = l.split('|');
    if (t[2] !== dep || t[4] || !ct14[t[0]]) return;
    const c = t[0], en2014 = ct14[c], p = (expl[c] || []).map((x) => x.slice());
    const fin = p.length ? p.reduce((m, x) => (cleDate(x[2]) > cleDate(m) ? x[2] : m), p[0][2]) : debut;
    en2014.forEach((n) => { // prolonge le même canton, sinon nouvelle période jusqu'en 2015
      const meme = p.find((x) => x[0] === n && x[2] === fin);
      if (meme) meme[2] = '2015'; else p.push([n, fin, '2015']);
    });
    const ren = [];
    p.forEach((x) => noms.forEach(([n, ancien, date, rem]) => { // ancien nom du canton avant la date
      if (x[0] === n && cleDate(x[1]) < cleDate(date)) { ren.push([ancien, x[1], date]); x[1] = date; if (rem) (notes[c] = notes[c] || []).push(rem); }
    }));
    const tout = ren.concat(p).sort((a, b) => cleDate(a[1]) - cleDate(b[1]) || cleDate(a[2]) - cleDate(b[2]));
    ajoute(dep, c, ligneBureaux('Canton', enClair(fusionPeriodes(tout)), [...new Set(notes[c] || [])]));
    frise84('canton', c, tout, dep); // carte du département
  });
}
cantonsHistoire('22', 'ad22-cantons-histoire.txt');
cantonsHistoire('29', 'ad29-cantons-histoire.txt');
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
  const ORDRE = ['Canton', 'Ancien Régime', 'Département', 'Création de la commune', 'Suppression momentanée', 'Localités réunies', 'District', 'Enregistrement', 'Hypothèques']; // ordre chronologique des rubriques
  const rang = (l) => ORDRE.findIndex((o) => l[0].startsWith(o));
  sortie.sort((a, b) => rang(a) - rang(b));
  parCommune[k] = sortie.map((l) => l.slice(0, l[3] ? 4 : 3));
}));

Object.entries(FRISES).forEach(([dep, F]) => { // modes sans données retirés
  ['canton', 'district', 'region'].forEach((m) => { if (!Object.keys(F[m]).length) delete F[m]; });
  ad[dep].frise = F;
});
// ---- Cantons depuis la réforme de 2015 : 84 (carte fournie par Kévin), 22 et 29 (Wikipédia) ----
// Remarque « Commune : … » rattachée à cette commune seulement (partage d'Avignon, de Brest, de Quimper…).
function cantons2015(dep, fichier) {
  const ct = {}, vues = {};
  lignesSource(fichier).forEach(([canton, liste, rem]) => liste.split(' ; ').forEach((nom) => {
    const c = codeDe(dep, nom);
    if (!c) { introuvables.push(dep + ' canton 2015 ' + nom); return; }
    (ct[c] = ct[c] || { n: [], r: [] }).n.push(canton);
    if (rem && rem.startsWith(nom + ' : ') || rem && rem.startsWith(canton + ' : ') && nom === rem.split(' : ')[0].replace(/-\d+$/, '')) ct[c].r.push(rem);
    vues[c] = 1;
  }));
  const manquent = lignes.filter((l) => { const t = l.split('|'); return t[2] === dep && !t[4] && !vues[t[0]]; });
  if (manquent.length) introuvables.push(dep + ' sans canton 2015 : ' + manquent.map((l) => l.split('|')[1]).join(', '));
  (ad[dep] = ad[dep] || { c: {} }).ct2015 = Object.fromEntries(Object.entries(ct).map(([c, o]) => [c, o.r.length ? [o.n, [...new Set(o.r)]] : [o.n]]));
}
cantons2015('84', 'ad84-cantons-2015.txt');
cantons2015('22', 'ad22-cantons-2015.txt');
cantons2015('29', 'ad29-cantons-2015.txt');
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
