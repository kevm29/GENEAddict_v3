# GENEAddict v3

Suivi de mes recherches généalogiques en archives : centres d'archives, actes à chercher,
demandés, obtenus ou perdus, annotations, dépouillements de registres, fiches de consultation
à imprimer.

**Aucun serveur, aucune installation** : on double-clique sur `index.html` et c'est parti.
Toute la base tient dans **un seul fichier `geneaddict.json`** que l'application met à jour
toute seule à chaque modification.

---

## Démarrer

1. Téléchargez le projet (bouton vert **Code → Download ZIP** sur GitHub) et décompressez-le
   où vous voulez.
2. Ouvrez `index.html` avec **Chrome** ou **Edge** (double-clic, ou glisser le fichier dans le navigateur).
3. Sur l'accueil, cliquez sur **« Choisir le dossier de ma base »** et choisissez un dossier
   (par exemple `Documents/Généalogie`, ou un dossier OneDrive / Dropbox pour retrouver la base
   sur plusieurs ordinateurs).

C'est tout. Ce dossier contiendra :

```text
Généalogie/
├── geneaddict.json      ← la base, réécrite automatiquement à chaque modification
├── sauvegardes/         ← une copie par jour (30 derniers jours gardés)
└── a-importer/          ← déposez-y des fichiers .txt / .csv d'actes à ajouter
    └── importes/        ← les fichiers déjà importés y sont rangés
```

> À chaque nouvelle session, le navigateur redemande par sécurité l'autorisation d'écrire dans
> le dossier : un clic sur **« Autoriser et ouvrir »** suffit.
>
> Avec Firefox ou Safari (qui ne savent pas écrire dans un dossier), la base est gardée dans le
> navigateur ; pensez alors à l'**exporter** régulièrement depuis *Ma base*.

Astuce : ajoutez `index.html` à vos favoris ou créez un raccourci sur le bureau.

---

## Ce qu'on peut faire

| Écran | Rôle |
|---|---|
| **Accueil** | Compteurs par statut, centres où il reste des actes à chercher, dépouillements en cours, derniers documents modifiés. |
| **Archives** | Carte des départements, outre-mer compris (Guadeloupe, Martinique, Guyane, La Réunion, Mayotte en encarts), avec numéros et noms ; tout l'écran tient sans défiler, la carte reste fixe et se zoome (molette, double-clic, boutons), couleur selon le nombre de documents, liseré pour les actes à chercher. Les autres centres sont rangés par onglets — Archives nationales, Défense (SHD), municipales, bibliothèques, ministères, religieuses, étranger, privées — et regroupés par institution avec leurs sites (ex. *AN (Archives nationales)* → Paris, Pierrefitte-sur-Seine). Fiche de chaque centre : site, entraide FranceGenWeb / FDA, adresse, horaires, n° de lecteur, notes. |
| **Documents** | Liste filtrable (texte libre — `-PG` exclut les documents contenant « PG », `-"prisonnier de guerre"` une expression —, centre, type, période, statut), tri, changement de statut en un clic, sélection multiple, fiche détaillée avec annotations, transcription, étiquettes et historique des statuts. |
| **Saisie rapide** | Ajout d'actes **sans formulaire** : texte à balises ou tableau copié depuis Excel, avec suggestions à la frappe après `@`, aperçu, contrôle des erreurs et détection des doublons. Les balises que vous inventez (`@parrain`, `@source`…) sont gardées comme champs personnalisés. Voir [`docs/FORMAT_SAISIE.md`](docs/FORMAT_SAISIE.md). |
| **Fiche de consultation** | Feuille A4 portrait à emporter aux archives : nom simple du centre, une ligne par document, la cote puis les informations séparées par des tirets (date — acte — personnes — notaire…), case à cocher, rappel des dépouillements en cours ; la dernière page est complétée de lignes de notes jusqu'en bas (aucune s'il ne reste pas de place) ; annotations et lignes vides en option. |
| **Dépouillements** | Suivi page à page de la lecture d'un registre, d'une étude notariale ou d'un fonds. |
| **Études de cas** | Les TP par année (2023 : 8 études ; 2024 et 2025 : 4 études chacune), protégés par mot de passe : couvertures ; un clic sur un TP montre sa couverture en grand, puis « Suivant » les défis ; « Retour » revient aux années et reverrouille tout. Pages de défis avec leurs liens cliquables, aux couleurs de chaque année. Le mot de passe des énoncés montre les questions ; celui des solutions donne aussi les réponses, cachées au départ et révélées une à une d'un clic (ou toutes avec « Tout révéler »), ainsi que les questions et documents propres à la correction. |
| **Liens** | Sites utiles, rangés par catégorie. |
| **Ma base** | Dossier d'enregistrement, export JSON / CSV, restauration, reprise de l'ancienne base MySQL. |

### Saisie rapide en 10 secondes

```text
@centre CARAN
@date 02/06/1642
@type Procuration
@personne Gentien de MARIGNER
@notaire REGNAULT
@cote ET/LXXXV/366

@centre 35
@date 1712
@type Contrat de mariage
@personne Jean MURET & Anne LE GALL
@cote 4 E 1234
```

…ou collez directement des lignes copiées depuis un tableur. Des exemples sont dans [`exemples/`](exemples).

### Reprendre les données de l'ancien site

Dans phpMyAdmin (base `docach`), exportez la table `docs` en CSV avec les noms de colonnes,
puis ouvrez le fichier dans la *Saisie rapide* : les colonnes de l'ancienne table sont reconnues
telles quelles (détails dans *Ma base* et dans le guide du format).

---

## Pour les curieux : organisation du code

HTML, CSS et JavaScript simples, **sans compilation ni dépendance** (les scripts sont chargés
directement par `index.html`, ce qui permet l'ouverture en `file://`).

```text
index.html
css/app.css               styles écran
css/impression.css        fiches imprimables (A4 paysage)
js/saisie.js              lecture du texte à balises et des tableaux (testé sous Node)
js/donnees.js             la base : fichier JSON, sauvegardes, dossier a-importer/, IndexedDB
js/donnees-initiales.js   centres et liens proposés dans une base neuve
js/carte-france.js        tracé des départements et position des étiquettes
js/carte.js               carte interactive (zoom, étiquettes, liseré, encarts outre-mer)
js/autocompletion.js      suggestions de la saisie rapide
js/ui.js                  outils d'interface (fenêtres, notifications, routeur)
js/vue-*.js               un fichier par écran
js/app.js                 démarrage et menu
tests/                    tests du parseur (node --test) et test de bout en bout (Playwright)
outils/                   préparation de la carte (Python) et chiffrement des études de cas (outils/etudes.js)
etudes/                   études de cas chiffrées (etudes.js) et leurs images
```

Le fichier `geneaddict.json` est lisible et modifiable à la main ; s'il change pendant que
l'application est ouverte (autre ordinateur via OneDrive, édition manuelle…), il est rechargé
quand la fenêtre reprend le focus.

Tests : `npm test` (parseur), `npm run test:navigateur` (parcours complet dans Chrome,
nécessite `npm install`).

## Communes

L'onglet **Communes** liste les ~37 000 communes (et communes déléguées, associées, arrondissements)
du Code officiel géographique : département, codes postaux. Pour chacune : les
**Archives départementales** et, quand il existe, le **service d'archives communal ou intercommunal**
(site, courriel, fiche FranceArchives) avec ce qui est consultable en ligne. Recherche par nom,
code postal (ou code INSEE), filtre par département, case « avec archives communales ».

Les **communes disparues ou renommées depuis 1943** (≈ 1 700, ex. Lambézellec → Brest, Paramé → Saint-Malo)
sont aussi trouvables, marquées « ancienne » : année de disparition, commune actuelle, et ses archives.
Une case permet de les masquer. Un clic sur un en-tête (Commune, Département, Code postal)
trie A→Z, un second clic Z→A, un troisième revient à l'ordre de pertinence.

Chaque commune affiche son **canton** (celui d'avant la réforme de 2015) (INSEE, COG 2014 : le découpage hérité pour l'essentiel de 1801,
celui qui servait aux bureaux d'enregistrement), dans le même bloc que les bureaux relevés auprès des AD :

- **Côtes-d'Armor (22)** : enregistrement (3 Q, 1791-1969) avec les observations des AD (au survol des lieux), hypothèques (4 Q) —
  annexes des inventaires (`ad22-3q-enregistrement.txt`, `ad22-4q-hypotheques.txt`) ;
- **Finistère (29)** : enregistrement (3 Q) avant et après 1941, d'après le tableau des localités (`ad29-3q-enregistrement.txt`),
  et hypothèques (4 Q) par canton d'après la carte d'avant 1927 — Quimperlé, puis Quimper après 1927 (`ad29-4q-hypotheques.txt`) ;
- **Vaucluse (84)** : enregistrement (19 Q), transcrit des 8 pages du tableau des communes (`ad84-3q-enregistrement.txt`),
  hypothèques avant 1927 (Apt, Avignon, Carpentras, Orange) et après 1927 (Avignon, Orange) d'après les deux cartes (`ad84-4q-hypotheques.txt`), et les **municipalités de canton (an IV-an VIII, série 6 L)**,
  qui complètent les cantons de l'an IV (`ad84-6l-municipalites-canton.txt`).
  Et le **district** (une seule rubrique de 1790 à l'an IV) (Apt, Orange, Tarascon / Orange, Forcalquier pour le comté de Sault, Nyons pour
  Saint-Marcellin-lès-Vaison, Vaucluse / Avignon, Ouvèze / Carpentras) d'après les pages « Composition des districts
  de 1790 à 1793 » (`ad84-districts-1790-1793.txt`), y compris les communes de l'Ouvèze aujourd'hui dans la Drôme.
  puis de 1793 à l'an IV (Apt, Avignon, Carpentras, Orange ; Montélimar ou Nyons pour les communes passées dans la Drôme,
  `ad84-districts-1793-an4.txt`) : districts successifs visibles, périodes et départements au survol.
  Les **cantons** de 1790 à l'an X (annexes III et IV, `ad84-cantons-1790-an10.txt`) sont réunis au canton d'avant 2015
  dans une seule ligne « Canton » (chefs-lieux successifs visibles, périodes au survol) ; le **nom révolutionnaire** de
  l'an II s'affiche entre parenthèses après le nom de la commune, par exemple Sarrians (Marat)
  (`ad84-toponymes-revolutionnaires.txt`) ; la **création de la commune**, sa **suppression momentanée** et les
  **localités réunies** (paroisses, fiefs, communes éphémères ; `ad84-communes-creations-reunions.txt`).
  L'**Ancien Régime** (carte « La région vauclusienne avant la Révolution » des AD, série L, `ad84-ancien-regime.txt` :
  Comtat Venaissin, État d'Avignon, fiefs « in Comitatu sed non de Comitatu », principauté d'Orange, terres adjacentes,
  vigueries d'Apt, d'Aix et de Forcalquier, Dauphiné ; cas douteux vérifiés et précisés au survol) et le **département**
  successif (Bouches-du-Rhône, Drôme, Basses-Alpes, puis Vaucluse le 20 août 1793 ; canton de Suze-la-Rousse rendu à la Drôme en 1800).
  Les **cantons de l'an X** (arrêté du 7 frimaire an X, 22 cantons, `ad84-cantons-1801.txt` d'après Wikipédia) prolongent
  ceux de la Révolution jusqu'en 2015 (Avignon : Nord et Sud, puis Est et Ouest en 1973 ; contrôlés sur les cantons INSEE de 2014).
  **Côtes-d'Armor et Finistère** : la ligne « Canton » part aussi de l'an X (`ad22-cantons-histoire.txt`, `ad29-cantons-histoire.txt` :
  changements de nom, Étables 1821, Saint-Brieuc 1982, Brest 1973-1985-1991, Quimper 1973-1985, Guilvinec 1982, Edern 1924 ;
  le canton INSEE de 2014 termine chaque ligne) et finit par le canton depuis 2015 (`ad22-cantons-2015.txt`, `ad29-cantons-2015.txt`).
  Les **cantons depuis 2015** (17 cantons, `ad84-cantons-2015.txt`, partage d'Avignon au survol) terminent la ligne « Canton ».

**Carte du Vaucluse** : avec le département 84 choisi, l'icône de carte (après « communes disparues ») ouvre la carte
des communes, au même style et avec le même zoom que la carte de l'onglet Archives. On choisit **Région** (avant la Révolution, puis les départements successifs jusqu'en 1800), **Districts** ou **Cantons**
et une date sur la barrette (1790, 1791, an II, an III, an IV, an VI…, puis 7 frimaire an X, 1973 et « depuis 2015 » pour les cantons) : chaque commune
prend la couleur de son canton ou district à cette date (deux voisins n'ont jamais la même), le chef-lieu est nommé,
le survol donne la période ; les communes sans canton ou district relevé à cette date (Comtat et Avignon avant 1791,
communes créées plus tard) restent grises. Un clic sur une commune l'affiche dans le tableau. Contours : IGN Admin Express
(Licence ouverte), via france-geojson, avec les 11 communes de la Drôme passées par les districts et cantons du Vaucluse
(`outils/carte-communes.py` → `data/carte-84.js`) ; les périodes viennent de la « frise » produite par `outils/communes.js`.

**Cartes des Côtes-d'Armor et du Finistère** : cantons de l'an X à aujourd'hui : 22 → an X (47 cantons), 22 août 1821
(Étables), 1836, 1881, 1957 (changements de nom), 20 janvier 1982 (Saint-Brieuc en six : 52 cantons), depuis 2015 (27) ;
29 → 7 brumaire an X (43), an XI, 1829, 1924, 23 juillet 1973, 15 janvier 1982, 22 janvier 1985, 27 février 1991 (54),
depuis 2015 (27).

**Tous les départements** (101, outre-mer compris) ont leur carte : modes **Communes** (communes actuelles, nom et code
postal au survol), **Cantons** (« avant 2015 » d'après l'INSEE 2014, « depuis 2015 » par croisement des contours des
communes et des cantons IGN) et **Arrondissements** (actuels, Code officiel géographique), plus les modes datés là où ils
ont été relevés (84, 22, 29). Seuls les modes qui ont des données sont proposés, la barrette disparaît s'il n'y a qu'une date.
Le croisement des cantons de 2015 garde le canton qui couvre le plus la commune et, pour une commune partagée, ceux dont une
bonne part est dans la commune (ou qui portent son nom : Lille-2) ; noms remis à jour (Guerlédan, Lamballe-Armor) ; îles
hors des contours simplifiés : canton le plus proche ; métropole de Lyon et Paris : pas de canton. Contrôle : identique aux
listes relevées du 22, du 29 et du 84 (772 communes, Brest, Quimper, Saint-Brieuc et Avignon compris).
Construction : `node outils/communes.js …` puis
`python3 outils/carte-communes.py <france-geojson> <@etalab/decoupage-administratif/data> [dep…]` → `data/carte-<dep>.js`
et `data/cartes.js` (liste des départements). Les communes fusionnées depuis la date des contours (~2018) sont réunies dans
la commune actuelle ; 7 communes rétablies depuis n'ont pas de contour.

**Paris** (75) : la carte montre les **80 quartiers administratifs** (mode Quartiers), les **20 arrondissements**, et
**Avant 1860** : les 12 anciens arrondissements et leurs 48 quartiers (1795-1859, atlas Vasserot), la zone annexée le
1er janvier 1860 en gris. Sous la carte, **recherche des voies** par nom actuel ou ancien : voies actuelles (6 626 :
arrondissements, quartiers, historique, origine du nom, dénomination), noms disparus (9 110, avec « Actuellement… »),
et voies actuelles dont l'historique cite l'ancien nom cherché (« faubourg Saint-Marceau » → rue Mouffetard). Les voies
actuelles citées dans un historique sont cliquables ; la carte surligne les quartiers de la voie et place un point.
Un clic sur un quartier liste ses voies. Données : Ville de Paris, opendata.paris.fr (ODbL) — `arrondissements`,
`quartier_paris` (export GeoJSON), `denominations-emprises-voies-actuelles` et `denominations-des-voies-caduques`
(export JSON, colonnes typo_min, arrdt, quartier, historique, orig, denomination, date_arret, siecle, geo_point_2d /
date_voie_ancienne) ; avant 1860 : ALPAGE, A.-L. Bethe 2015 (https://purl.stanford.edu/ry227xq8127, ODbL), export
GeoJSON du service ArcGIS `VasserotQuartiers_1790to1860` (couche 1). Construction :
`python3 outils/carte-paris.py <dossier des 5 fichiers>` → `data/carte-75.js` et `data/paris-voies.js` (3 Mo, chargé à
la première recherche) ; `outils/carte-communes.py` ne touche plus à `data/carte-75.js`.

Présentation commune : les bureaux s'affichent dans l'ordre, séparés par « / » ; au survol, les dates de chaque
bureau, son historique et les remarques des AD propres à la commune (relues : sans les renvois à l'aide en ligne ou à la
salle de lecture des AD). Pour les municipalités de canton : le canton, avec au survol les cotes, le lieu de conservation
et les communes du canton.

Ces fichiers sont dans `outils/sources-archives/` ; pour un autre département, il suffit d'ajouter un fichier du même
genre et quelques lignes dans `outils/communes.js` (fonction `ajoute`).

Dans **Documents**, les en-têtes Date, Acte, Personnes, Notaire, Cote, Centre et Statut sont aussi
cliquables (A→Z puis Z→A, la cote restant en ordre naturel) ; le bouton A→Z / Z→A à côté du menu de tri fait de même.

Les données (`data/communes.js`, chargé à la première ouverture de l'onglet) sont produites par
`node outils/communes.js <dossier data de @etalab/decoupage-administratif>` à partir de :
`outils/sources-archives/francearchives-communales.txt` (annuaire FranceArchives, 05/12/2026) et
`outils/sources-archives/geneawiki-en-ligne.txt` (liste Geneawiki des archives municipales en ligne) et
`outils/sources-archives/insee-anciennes-communes.txt` (communes disparues, INSEE COG 2026) et
`outils/sources-archives/insee-cantons-2014.txt` (cantons au 1er janvier 2014).

## Études de cas

Le contenu est **chiffré** dans `etudes/etudes.js` : le mot de passe sert de clé, il n'est écrit
nulle part, et sans lui le texte est illisible, même en lisant le code ou le dépôt GitHub.
Les images sont dans `etudes/<année>/img/` (non chiffrées).

Pour modifier une année ou y ajouter les réponses (Node 18 ou plus) :

```sh
node outils/etudes.js extraire 2023 <mot de passe des solutions>   # recrée etudes/sources/2023.json
# … modifier etudes/sources/2023.json : champ "solution" de chaque défi, en HTML …
node outils/etudes.js chiffrer etudes/sources/2023.json              # met à jour etudes/etudes.js
```

Dans le fichier source, chaque élément de `defis` est un défi (`texte`, `solution`, `bonus: true`
pour une question bonus non numérotée), un `intertitre` ou une `note` intercalée. `defisSolution`
remplace la liste en mode correction quand les questions y diffèrent, et `annexeSolution`
(titre + galerie d'images légendées) n'apparaît qu'en correction. `theme.accent` donne la couleur
de l'année ; les images `motif.jpg` et `bandeau.jpg` du dossier de l'année font le décor.

### Réponses des participants (Supabase)

Avec le mot de passe des énoncés, chaque défi a une zone de réponse (brouillon gardé dans le
navigateur ; une fois validée par Entrée ou en cliquant ailleurs, la réponse est masquée sous des
points et ne se réaffiche qu’avec le petit œil, contre la copie des voisins). Le bouton « Envoyer mes réponses » les enregistre dans une table Supabase, une ligne
par réponse remplie ; une fois l'envoi réussi, les cases, les brouillons et le nom sont vidés (en cas
d'échec, tout reste en place). Mise en place : voir [docs/SUPABASE.md](docs/SUPABASE.md) (script SQL
`docs/supabase.sql`, puis URL du projet et clé publique dans `etudes/supabase.js`). Tant que ce
fichier n'est pas rempli, le bouton reste grisé.

`etudes/sources/` contient le texte en clair (réponses comprises) : il est exclu de git.
Pour une nouvelle année, copier un fichier source, changer `annee` et `motsDePasse`,
déposer les images dans `etudes/<année>/img/`, puis `chiffrer`.

Le chiffrement empêche de lire les réponses dans le code, mais un mot de passe court comme
« 2023 » se devine : c'est une porte fermée pour une séance, pas un coffre-fort.

## Mettre le site en ligne (GitHub Pages)

L'application peut aussi être servie par GitHub Pages, sans rien changer au code. Les données,
elles, ne vont jamais sur GitHub : elles restent dans le dossier choisi sur l'ordinateur
(ou dans le navigateur).

GitHub Pages n'est gratuit que pour un **dépôt public** (ou avec un abonnement GitHub Pro) :
le code de l'application devient alors visible de tous, pas vos données.

1. *Settings → General → Danger Zone → Change visibility → Public* (si besoin).
2. *Settings → Pages → Build and deployment* : *Source* = **Deploy from a branch**,
   branche **main**, dossier **/ (root)**, *Save*.
3. Après une minute, le site est en ligne à l'adresse `https://<compte>.github.io/GENEAddict_v3/`.

Ouvert depuis cette adresse ou depuis `index.html`, le navigateur considère qu'il s'agit de deux
sites différents : la copie gardée dans le navigateur n'est pas partagée, mais il suffit de
choisir le **même dossier** dans les deux cas pour retrouver la même base.

## Pistes pour la suite

- Arbres : import GEDCOM et lien entre actes et individus.
- Import des dépouillements de l'ancienne table `recherches`.
- Saisie par balises des centres et des dépouillements.
- Catégories de centres modifiables depuis l'interface.
- Pièces jointes (photos d'actes) rangées dans le dossier de la base.

## Crédits

Carte des départements : [@svg-maps/france.departments](https://github.com/VictorCazanave/svg-maps)
par Victor Cazanave, licence CC BY 4.0. Départements d'outre-mer : IGN Admin Express (Licence
ouverte Etalab), via [france-geojson](https://github.com/gregoiredavid/france-geojson).
