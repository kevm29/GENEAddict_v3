# Construit data/carte-<dep>.js pour chaque département : contours des communes projetés en SVG, simplifiés, avec le
# point le plus intérieur de chaque commune (pôle d'inaccessibilité) pour placer les étiquettes, les communes voisines,
# l'arrondissement actuel et le ou les cantons depuis 2015 (croisement des contours des communes et des cantons).
# 84 : avec les 11 communes de la Drôme passées par les districts et cantons du Vaucluse sous la Révolution.
# Les communes fusionnées depuis la date des contours sont réunies dans la commune actuelle (liste de data/communes.js,
# donc lancer après outils/communes.js). Écrit aussi data/cartes.js (liste des départements qui ont une carte).
#
# Source des contours : IGN Admin Express (Licence ouverte Etalab), via https://github.com/gregoiredavid/france-geojson
# Usage : python3 outils/carte-communes.py <dossier france-geojson> <dossier @etalab/decoupage-administratif/data> [dep…]
import json, math, sys, subprocess, os
from shapely.geometry import shape, Polygon, MultiPolygon
from shapely.ops import polylabel, unary_union
from shapely.strtree import STRtree

src, dec = sys.argv[1], sys.argv[2]
choix = set(sys.argv[3:])
DROME = {'26016', '26054', '26130', '26238', '26275', '26285', '26322', '26342', '26345', '26357', '26363'}  # Aubres, Bouchet, Eyroles, Les Pilles, Rochegude, Rousset-les-Vignes, Saint-Pantaléon-les-Vignes, Solérieux, Suze-la-Rousse, Tulette, Valouse
LISTE = json.loads(subprocess.check_output(['node', '-e', '''
global.window = {}; require(process.argv[1]);
const t = window.GA_COMMUNES.liste.split("\\n").map((l) => l.split("|"));
const actuelles = {}, vers = {}, anciens = [];
t.forEach((x) => { if (!x[4] && x[0]) actuelles[x[0]] = [x[1], x[2]]; });
t.forEach((x) => { if (x[4] && x[0] && x[5] && !actuelles[x[0]]) vers[x[0]] = x[5]; });
t.forEach((x) => { if (x[4] && x[5] && actuelles[x[5]]) anciens.push([x[1], x[5]]); });
console.log(JSON.stringify({ actuelles, vers, anciens, deps: window.GA_COMMUNES.deps }));''', os.path.abspath('data/communes.js')]))
ACT, VERS = LISTE['actuelles'], LISTE['vers']
DEC = {c['code']: c for c in json.load(open(dec + '/communes.json')) if c.get('type') == 'commune-actuelle'}
for c in DEC.values():  # anciens codes absorbés (sans commune déléguée)
    for x in c.get('anciensCodes') or []:
        if x not in ACT: VERS.setdefault(x, c['code'])
ARR = {a['code']: a['nom'] for a in json.load(open(dec + '/arrondissements.json'))}

feats = json.load(open(src + '/communes-avec-outre-mer.geojson'))['features']
par = {}  # commune actuelle → morceaux
for f in feats:
    code = f['properties']['code']
    if code not in ACT:
        code = VERS.get(code)
        if code not in ACT:
            print('commune inconnue :', f['properties']['code'], f['properties']['nom']); continue
    par.setdefault(code, []).append(shape(f['geometry']))
formes = {c: (unary_union([x.buffer(0) for x in g]) if len(g) > 1 else g[0]) for c, g in par.items()}
import unicodedata, re
def sans(n):  # nom comparable : sans accents, sans article, sans ponctuation
    n = ''.join(ch for ch in unicodedata.normalize('NFD', n) if unicodedata.category(ch) != 'Mn').lower()
    return re.sub(r'[^a-z0-9]', '', re.sub(r"^(le|la|les|l')\s*", '', n))
def depDeCanton(code): return code[:3] if code.startswith('97') else code[:2]
# noms de communes par département (actuels, puis anciens noms → commune actuelle) pour remettre à jour le nom des cantons
NOMS_COM = {}
for f in feats:
    c0 = f['properties']['code']; c = c0 if c0 in ACT else VERS.get(c0)
    if c in ACT: NOMS_COM.setdefault((ACT[c][1], sans(f['properties']['nom'])), ACT[c][0])
for n, c in LISTE['anciens']: NOMS_COM.setdefault((ACT[c][1], sans(n)), ACT[c][0])
for c, (n, d) in ACT.items(): NOMS_COM[(d, sans(n))] = n
def nomCanton(nom, code):
    m = re.match(r'^(.*?)(-\d+)?$', nom)
    n = NOMS_COM.get((depDeCanton(code), sans(m.group(1))))
    return n + (m.group(2) or '') if n else nom
cantons = [(nomCanton(f['properties']['nom'], f['properties']['code']), depDeCanton(f['properties']['code']), shape(f['geometry']).buffer(0))
           for f in json.load(open(src + '/cantons-avec-outre-mer.geojson'))['features']]
arbre_ct = STRtree([g for _, _, g in cantons])

# Métropole de Lyon : plus de canton départemental depuis 2015
SANS_CANTON = {m['code'] for e in json.load(open(dec + '/epci.json')) if e['code'] == '200046977' for m in e['membres']}

def cantons2015(code, g):
    """Cantons depuis 2015 : celui qui couvre le plus la commune ; plus, pour une commune partagée, ceux dont une bonne
    part se trouve dans la commune (les contours des cantons sont simplifiés : les bordures ne comptent pas).
    Île hors des contours simplifiés : le canton le plus proche du même département."""
    if code in SANS_CANTON or code[:2] == '75': return []
    a, d, nom = g.area, ACT[code][1], sans(ACT[code][0])
    parts = []
    for i in arbre_ct.query(g):
        n, dc, gc = cantons[i]
        if dc != d: continue
        x = g.intersection(gc).area
        if x > 0: parts.append((x / a, x / gc.area, n))
    parts.sort(reverse=True)
    if not parts:
        proches = [(g.distance(gc), n) for n, dc, gc in cantons if dc == d]
        return [min(proches)[1]] if proches else []
    # part réelle : la majeure partie du canton est dans la commune, ou une part notable des deux, ou un canton
    # au nom de la commune (Lille-2 pour Lille)
    meme = lambda n: sans(re.sub(r'-\d+$', '', n)) == nom
    return [parts[0][2]] + [n for fa, fc, n in parts[1:] if fc >= 0.5 or (fc >= 0.1 and fa >= 0.03) or (meme(n) and fa >= 0.005)]

def depDe(code):
    return ACT[code][1]

groupes = {}
for code in formes:
    d = depDe(code)
    groupes.setdefault(d, []).append(code)
    if code in DROME: groupes.setdefault('84', []).append(code)

def chemin(g):
    polys = [g] if isinstance(g, Polygon) else list(g.geoms)
    d = []
    for p in polys:
        for anneau in [p.exterior] + list(p.interiors):
            pts = list(anneau.coords)[:-1]
            if len(pts) < 3: continue
            d.append('M' + ' '.join('%.1f %.1f' % pt for pt in pts) + 'Z')
    return ''.join(d)

NOMS = json.load(open(dec + '/departements.json'))
NOMS = {d['code']: d['nom'] for d in NOMS}
faits = []
for dep, codes in sorted(groupes.items()):
    if choix and dep not in choix: continue
    if dep == '75':  # Paris : carte des quartiers faite par outils/carte-paris.py
        faits.append(dep); continue
    geoms = [(c, ACT[c][0], formes[c]) for c in codes]
    minx = min(g.bounds[0] for _, _, g in geoms); maxx = max(g.bounds[2] for _, _, g in geoms)
    miny = min(g.bounds[1] for _, _, g in geoms); maxy = max(g.bounds[3] for _, _, g in geoms)
    k = math.cos(math.radians((miny + maxy) / 2))          # projection équirectangulaire corrigée à la latitude moyenne
    L = 600.0
    echelle = L / ((maxx - minx) * k)
    H = (maxy - miny) * echelle
    if H > 900:  # départements très allongés : hauteur limitée
        echelle *= 900 / H; L *= 900 / H; H = 900.0
    proj = lambda x, y: ((x - minx) * k * echelle, (maxy - y) * echelle)
    def projette(g):
        if isinstance(g, Polygon):
            return Polygon([proj(*p) for p in g.exterior.coords], [[proj(*p) for p in r.coords] for r in g.interiors])
        return MultiPolygon([projette(p) for p in g.geoms])
    communes = []
    for code, nom, g in geoms:
        p = projette(g).simplify(0.35, preserve_topology=True)
        if p.is_empty: p = projette(g)
        grand = max(p.geoms, key=lambda x: x.area) if isinstance(p, MultiPolygon) else p
        c = polylabel(grand, tolerance=0.2)
        o = {'code': code, 'nom': nom, 'path': chemin(p), 'lx': round(c.x, 1), 'ly': round(c.y, 1), 'r': round(grand.exterior.distance(c), 1)}
        ct = cantons2015(code, g)
        if ct: o['k'] = ct
        a = ARR.get((DEC.get(code) or {}).get('arrondissement'))
        if a: o['a'] = a
        communes.append(o)
    communes.sort(key=lambda c: c['code'])
    # voisines (frontière commune) : deux unités voisines n'ont jamais la même couleur
    liste = [formes[c['code']] for c in communes]
    arbre = STRtree(liste)
    for i, c in enumerate(communes):
        g = liste[i].buffer(1e-5)
        c['v'] = [communes[j]['code'] for j in arbre.query(g) if j != i and g.intersection(liste[j]).area > 1e-9]
    nomDep = NOMS.get(dep, dep) + (' (et communes de la Drôme passées par ses districts et cantons sous la Révolution)' if dep == '84' else '')
    entete = ('/* Communes : ' + dep + ' ' + nomDep + '.\n'
              ' * Contours : IGN Admin Express (Licence ouverte Etalab), via https://github.com/gregoiredavid/france-geojson\n'
              ' * Fichier produit par outils/carte-communes.py. */\n')
    open('data/carte-%s.js' % dep, 'w', encoding='utf-8').write(entete + 'window.GA_CARTE_COMMUNES = window.GA_CARTE_COMMUNES || {};\nwindow.GA_CARTE_COMMUNES["' + dep + '"] = ' +
        json.dumps({'viewBox': '0 0 %d %d' % (round(L), round(H)), 'communes': communes}, ensure_ascii=False, separators=(',', ':')) + ';\n')
    faits.append(dep)
    print(dep, len(communes), 'communes', 'viewBox 0 0 %d %d' % (L, H), flush=True)
manquent = [c for c in ACT if c not in formes]
if manquent: print('communes sans contour :', len(manquent), manquent[:20])
if not choix:
    open('data/cartes.js', 'w', encoding='utf-8').write('/* Départements qui ont une carte des communes (outils/carte-communes.py). */\nwindow.GA_CARTES_COMMUNES_DISPO = ' + json.dumps(faits) + ';\n')
