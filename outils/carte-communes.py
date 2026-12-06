# Construit data/carte-<dep>.js : contours des communes d'un département (84 : avec les communes de la Drôme qui ont fait
# partie des districts ou cantons du Vaucluse sous la Révolution), projetés en SVG, simplifiés, avec le point le plus
# intérieur de chaque commune (pôle d'inaccessibilité) pour placer les étiquettes. Les communes fusionnées depuis la
# date des contours sont réunies dans la commune actuelle (liste des communes de data/communes.js).
#
# Source des contours : IGN Admin Express (Licence ouverte Etalab), via https://github.com/gregoiredavid/france-geojson
# Usage : python3 outils/carte-communes.py <dossier france-geojson> <dep> data/carte-<dep>.js
import json, math, sys, subprocess
from shapely.geometry import shape, Polygon, MultiPolygon
from shapely.ops import polylabel, unary_union

src, dep, sortie = sys.argv[1], sys.argv[2], sys.argv[3]
DOSSIERS = {'84': '84-vaucluse', '22': '22-cotes-d-armor', '29': '29-finistere'}
NOMS = {'84': 'du Vaucluse (et communes de la Drôme passées par ses districts et cantons sous la Révolution)', '22': 'des Côtes-d\'Armor', '29': 'du Finistère'}
# communes actuelles et anciennes communes → commune actuelle (data/communes.js)
LISTE = json.loads(subprocess.check_output(['node', '-e', '''
global.window = {}; require(process.argv[1]);
const t = window.GA_COMMUNES.liste.split("\\n").map((l) => l.split("|"));
const actuelles = {}, vers = {};
t.forEach((x) => { if (!x[4] && x[0]) actuelles[x[0]] = x[1]; });
t.forEach((x) => { if (x[4] && x[0] && x[5] && !actuelles[x[0]]) vers[x[0]] = x[5]; });
console.log(JSON.stringify({ actuelles, vers }));''', __import__('os').path.abspath('data/communes.js')]))
DROME = {'26016', '26054', '26130', '26238', '26275', '26285', '26322', '26342', '26345', '26357', '26363'}  # Aubres, Bouchet, Eyroles, Les Pilles, Rochegude, Rousset-les-Vignes, Saint-Pantaléon-les-Vignes, Solérieux, Suze-la-Rousse, Tulette, Valouse

d = DOSSIERS[dep]
feats = json.load(open(src + '/departements/%s/communes-%s.geojson' % (d, d)))['features']
if dep == '84':
    feats += [f for f in json.load(open(src + '/departements/26-drome/communes-26-drome.geojson'))['features'] if f['properties']['code'] in DROME]

par = {}
for f in feats:
    code = f['properties']['code']
    if code not in LISTE['actuelles']:
        code = LISTE['vers'].get(code)
        if code not in LISTE['actuelles']:
            print('commune inconnue :', f['properties']['code'], f['properties']['nom']); continue
    par.setdefault(code, []).append(shape(f['geometry']))
geoms = [(code, LISTE['actuelles'][code], unary_union([x.buffer(0) for x in g]) if len(g) > 1 else g[0]) for code, g in par.items()]
manquent = [c for c in LISTE['actuelles'] if c[:2] == dep and c not in par]
if manquent: print('communes sans contour :', manquent)
minx = min(g.bounds[0] for _, _, g in geoms); maxx = max(g.bounds[2] for _, _, g in geoms)
miny = min(g.bounds[1] for _, _, g in geoms); maxy = max(g.bounds[3] for _, _, g in geoms)
k = math.cos(math.radians((miny + maxy) / 2))          # projection équirectangulaire corrigée à la latitude moyenne
L = 600.0
echelle = L / ((maxx - minx) * k)
H = (maxy - miny) * echelle
proj = lambda x, y: ((x - minx) * k * echelle, (maxy - y) * echelle)

def projette(g):
    if isinstance(g, Polygon):
        return Polygon([proj(*p) for p in g.exterior.coords], [[proj(*p) for p in r.coords] for r in g.interiors])
    return MultiPolygon([projette(p) for p in g.geoms])

def chemin(g):
    polys = [g] if isinstance(g, Polygon) else list(g.geoms)
    d = []
    for p in polys:
        for anneau in [p.exterior] + list(p.interiors):
            pts = list(anneau.coords)[:-1]
            if len(pts) < 3: continue
            d.append('M' + ' '.join('%.1f %.1f' % pt for pt in pts) + 'Z')
    return ''.join(d)

communes = []
for code, nom, g in geoms:
    p = projette(g).simplify(0.35, preserve_topology=True)
    grand = max(p.geoms, key=lambda x: x.area) if isinstance(p, MultiPolygon) else p
    c = polylabel(grand, tolerance=0.2)
    r = grand.exterior.distance(c)
    communes.append({'code': code, 'nom': nom, 'path': chemin(p), 'lx': round(c.x, 1), 'ly': round(c.y, 1), 'r': round(r, 1)})
communes.sort(key=lambda c: c['code'])
# voisines (frontière commune) : la carte colore deux cantons voisins de couleurs différentes
formes = {code: g for code, _, g in geoms}
for c in communes:
    g = formes[c['code']].buffer(1e-5)
    c['v'] = [d['code'] for d in communes if d is not c and g.intersects(formes[d['code']]) and g.intersection(formes[d['code']]).area > 1e-9]

entete = ('/* Communes ' + NOMS[dep] + '.\n'
          ' * Contours : IGN Admin Express (Licence ouverte Etalab), via https://github.com/gregoiredavid/france-geojson\n'
          ' * Fichier produit par outils/carte-communes.py. */\n')
open(sortie, 'w', encoding='utf-8').write(entete + 'window.GA_CARTE_COMMUNES = window.GA_CARTE_COMMUNES || {};\nwindow.GA_CARTE_COMMUNES["' + dep + '"] = ' +
    json.dumps({'viewBox': '0 0 %d %d' % (round(L), round(H)), 'communes': communes}, ensure_ascii=False, separators=(',', ':')) + ';\n')
print(len(communes), 'communes', 'viewBox 0 0 %d %d' % (L, H))
