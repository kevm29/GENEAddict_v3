# Construit data/carte-75.js (carte de Paris de l'onglet Communes) et data/paris-voies.js (recherche des voies).
#
# Carte : les 80 quartiers administratifs (depuis 1860), groupés par arrondissement, et une couche « avant 1860 » :
# les 48 quartiers des 12 anciens arrondissements (atlas Vasserot, 1810-1836) et, en gris, la zone annexée en 1860.
# Voies : les voies actuelles (arrondissements, quartiers, historique, origine du nom, dénomination, position) et les
# dénominations disparues (historique, souvent « Actuellement… »).
#
# Sources (licence ODbL, à citer) :
#   Ville de Paris, opendata.paris.fr : arrondissements, quartier_paris, denominations-emprises-voies-actuelles,
#     denominations-des-voies-caduques (exports GeoJSON / JSON, voir README) ;
#   ALPAGE, A.-L. Bethe 2015, « Vasserot 'Quartiers' (1790-1860) », https://purl.stanford.edu/ry227xq8127
#     (export GeoJSON du service ArcGIS VasserotQuartiers_1790to1860, couche 1).
# Usage : python3 outils/carte-paris.py <dossier des 5 fichiers>
import json, math, sys
from shapely.geometry import shape, Polygon, MultiPolygon
from shapely.ops import polylabel, unary_union
from shapely.strtree import STRtree

src = sys.argv[1]
lit = lambda f: json.load(open(src + '/' + f, encoding='utf-8'))
quartiers = lit('quartier_paris.geojson')['features']
arrs = lit('arrondissements.geojson')['features']
vass = lit('vasserot-quartiers.geojson')['features']

# noms des 48 anciens quartiers (la source les donne sans accents)
ANCIENS = {1: 'Roule', 2: 'Champs-Élysées', 3: 'Place-Vendôme', 4: 'Tuileries', 5: 'Chaussée-d’Antin', 6: 'Palais-Royal',
  7: 'Feydeau', 8: 'Faubourg-Montmartre', 9: 'Faubourg-Poissonnière', 10: 'Montmartre', 11: 'Saint-Eustache', 12: 'Mail',
  13: 'Saint-Honoré', 14: 'Louvre', 15: 'Marchés', 16: 'Banque-de-France', 17: 'Faubourg-Saint-Denis', 18: 'Porte-Saint-Martin',
  19: 'Bonne-Nouvelle', 20: 'Montorgueil', 21: 'Porte-Saint-Denis', 22: 'Saint-Martin-des-Champs', 23: 'Lombards', 24: 'Temple',
  25: 'Sainte-Avoie', 26: 'Mont-de-Piété', 27: 'Marché-Saint-Jean', 28: 'Arcis', 29: 'Marais', 30: 'Popincourt',
  31: 'Faubourg-Saint-Antoine', 32: 'Quinze-Vingts', 33: 'Île-Saint-Louis', 34: 'Hôtel-de-Ville', 35: 'Cité', 36: 'Arsenal',
  37: 'Monnaie', 38: 'Saint-Thomas-d’Aquin', 39: 'Invalides', 40: 'Faubourg-Saint-Germain', 41: 'Luxembourg',
  42: 'École-de-Médecine', 43: 'Sorbonne', 44: 'Palais-de-Justice', 45: 'Saint-Jacques', 46: 'Saint-Marcel',
  47: 'Jardin-du-Roi', 48: 'Observatoire'}
ordinal = lambda n: '1er' if n == 1 else '%de' % n

paris = unary_union([shape(f['geometry']).buffer(0) for f in arrs])
minx, miny, maxx, maxy = paris.bounds
k = math.cos(math.radians((miny + maxy) / 2))
L = 600.0
s = L / ((maxx - minx) * k)
H = (maxy - miny) * s
proj = lambda x, y: ((x - minx) * k * s, (maxy - y) * s)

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

def unites(elems):
    """elems : [(code, nom, géométrie WGS84, autres champs)] → objets de la carte, avec les voisins."""
    out, geoms = [], []
    for code, nom, g, extra in elems:
        p = projette(g).simplify(0.15, preserve_topology=True)
        grand = max(p.geoms, key=lambda x: x.area) if isinstance(p, MultiPolygon) else p
        c = polylabel(grand, tolerance=0.1)
        o = {'code': code, 'nom': nom, 'path': chemin(p), 'lx': round(c.x, 1), 'ly': round(c.y, 1), 'r': round(grand.exterior.distance(c), 1)}
        o.update(extra)
        out.append(o); geoms.append(g)
    arbre = STRtree(geoms)
    for i, o in enumerate(out):
        g = geoms[i].buffer(1e-5)
        o['v'] = [out[j]['code'] for j in arbre.query(g) if j != i and g.intersection(geoms[j]).area > 1e-10]
    return out

qs = sorted(quartiers, key=lambda f: int(f['properties']['c_qu']))
communes = unites([(f['properties']['c_quinsee'], f['properties']['l_qu'], shape(f['geometry']).buffer(0),
                    {'a': ordinal(f['properties']['c_ar']) + ' arrondissement'}) for f in qs])
vs = sorted(vass, key=lambda f: f['properties']['NUM_QUARTI'])
vg = [shape(f['geometry']).buffer(0) for f in vs]
hors = paris.difference(unary_union(vg).buffer(0.0003)).buffer(0)  # Paris d'aujourd'hui hors de l'enceinte des Fermiers généraux
hors = MultiPolygon([p for p in (hors.geoms if isinstance(hors, MultiPolygon) else [hors]) if p.area > 1e-6])
anciens = unites([('QA%d' % f['properties']['NUM_QUARTI'], ANCIENS[f['properties']['NUM_QUARTI']], g,
                   {'a': ordinal(f['properties']['NUM_ARROND']) + ' arrondissement (ancien)'}) for f, g in zip(vs, vg)]
                 + [('hors', 'Communes annexées en 1860', hors, {'hors': 1})])

carte = {'viewBox': '0 0 %d %d' % (round(L), round(H)), 'proj': [round(minx, 6), round(maxy, 6), round(k * s, 4), round(s, 4)],
         'modes': {'quartier': 'Quartiers', 'arrondissement': 'Arrondissements', 'ancien': 'Avant 1860'},
         'couches': {'ancien': {'communes': anciens}}, 'voies': 1,
         'credit': 'Contours : Ville de Paris (ODbL) · avant 1860 : ALPAGE, A.-L. Bethe 2015, d’après l’atlas Vasserot (ODbL)',
         'communes': communes}
entete = ('/* Paris : 80 quartiers administratifs (Ville de Paris, opendata.paris.fr, ODbL) et, avant 1860, 48 quartiers des\n'
          ' * 12 anciens arrondissements (ALPAGE, A.-L. Bethe 2015, atlas Vasserot, ODbL). Fichier produit par outils/carte-paris.py. */\n')
open('data/carte-75.js', 'w', encoding='utf-8').write(entete + 'window.GA_CARTE_COMMUNES = window.GA_CARTE_COMMUNES || {};\nwindow.GA_CARTE_COMMUNES["75"] = ' +
    json.dumps(carte, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('carte-75 :', len(communes), 'quartiers,', len(anciens) - 1, 'anciens quartiers, viewBox', carte['viewBox'])

# ---- voies ----
arr = lambda a: ' '.join(str(int(x[:-1])) + ('er' if x == '01e' else 'e') for x in (a if isinstance(a, list) else [a] if a else []) if x and x[:-1].isdigit())
txt = lambda x: (x or '').strip()
act = [[txt(v['typo_min']), arr(v['arrdt']), '|'.join(v['quartier'] or []), txt(v['historique']), txt(v['orig']), txt(v['denomination']),
        round(v['geo_point_2d']['lon'], 5) if v.get('geo_point_2d') else 0, round(v['geo_point_2d']['lat'], 5) if v.get('geo_point_2d') else 0]
       for v in lit('voies-actuelles.json') if v.get('typo_min')]
cad = [[txt(v['typo_min']), arr(v['arrdt']), txt(v['quartier'] if isinstance(v['quartier'], str) else '|'.join(v['quartier'] or [])), txt(v['historique']),
        (v.get('date_voie_ancienne') or '')[:10]]
       for v in lit('voies-caduques.json') if v.get('typo_min')]
act.sort(key=lambda v: v[0].lower()); cad.sort(key=lambda v: v[0].lower())
entete = ('/* Voies de Paris : voies actuelles et dénominations disparues (Ville de Paris, opendata.paris.fr, ODbL).\n'
          ' * a : [nom, arrondissements, quartiers « | », historique, origine du nom, dénomination, lon, lat]\n'
          ' * c : [nom, arrondissement, quartier, historique, date]. Fichier produit par outils/carte-paris.py. */\n')
open('data/paris-voies.js', 'w', encoding='utf-8').write(entete + 'window.GA_PARIS_VOIES = ' +
    json.dumps({'a': act, 'c': cad}, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('paris-voies :', len(act), 'voies actuelles,', len(cad), 'dénominations disparues')
