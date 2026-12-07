/* GENEAddict — carte des communes d'un département (onglet Communes), pour tous les départements.
 * Communes et arrondissements actuels partout ; cantons d'avant 2015 (INSEE) et depuis 2015 (croisement des contours) ;
 * en plus, cantons datés de la Révolution ou de l'an X, districts et régions là où ils ont été relevés (84, 22, 29).
 *
 * Les communes sont colorées par canton ou par district à la date choisie sur la barrette : on voit la carte
 * telle qu'elle était, par exemple, en l'an III. Dernier cran (cantons) : les cantons depuis la réforme de 2015.
 * Contours : data/carte-<dep>.js (outils/carte-communes.py) ; périodes : frise de data/communes.js (outils/communes.js).
 * Même style, même zoom et même déplacement que la carte des départements de l'onglet Archives (GA_CARTE_UI.zoomable). */
(function (root) {
  'use strict';

  var esc = function (s) { return root.GA_UI.esc(s); };
  var VERSION_CARTE = '2026-12-07c';
  var CHARGEES = {};
  var AVANT_2015 = 9999, DEPUIS_2015 = 10000, AUJOURDHUI = 10001;
  // couleurs franches mais assez sombres pour le texte clair, deux unités voisines n'ont jamais la même
  var PALETTE = ['#2f8f9d', '#b0673a', '#5f8f35', '#7f5aa3', '#b08a2e', '#3d68a8', '#a24b66', '#348f62', '#8a7a3a', '#5689c0'];
  // couleurs fixes pour les territoires et départements (on compare d'un cran à l'autre) ; index dans PALETTE
  var FIXES = { 'Vaucluse': 5, 'Bouches-du-Rhône': 1, 'Drôme': 3, 'Basses-Alpes': 2, 'États pontificaux': 4, 'Avignon et Comtat réunis à la France': 8,
    'Comtat Venaissin': 4, 'État d\'Avignon': 5, 'Principauté d\'Orange': 6, 'Provence, viguerie d\'Apt': 2, 'Provence, viguerie d\'Aix': 1,
    'Provence, viguerie de Forcalquier': 9, 'Dauphiné': 3 };
  // étiquettes courtes sur la carte (le nom complet reste au survol)
  var COURT = { 'Fiefs « in Comitatu sed non de Comitatu »': 'Fiefs « in Comitatu »', 'Partagée entre le Comtat Venaissin et le Dauphiné': 'Comtat / Dauphiné',
    'Avignon et Comtat réunis à la France': 'Avignon et Comtat réunis' };
  function court(u) { return COURT[u] || u.replace(/ arrondissement( \(ancien\))?$/, ' arr.').replace(/^Terres adjacentes de Provence \((.)(.*)\)$/, function (m, a, b) { return a.toUpperCase() + b; }).replace(/^Provence, v/, 'V'); }
  var MODES = { commune: 'Communes', region: 'Région', district: 'Districts', canton: 'Cantons', arrondissement: 'Arrondissements' }; // ordre chronologique après Communes
  var SOURCES = { // crédit des périodes, par département et par mode
    '84': { canton: 'cantons : AD de Vaucluse (1790-an X), Wikipédia (an X-2015), carte des cantons de 2015',
      district: 'districts : AD de Vaucluse (1790-an IV)',
      region: 'avant la Révolution : carte des AD de Vaucluse (série L) ; départements : AD de Vaucluse (création le 25 juin 1793, districts du 20 août 1793)' },
    '22': { canton: 'cantons : Wikipédia, infobretagne (an X-2015), INSEE (2014), Wikipédia (depuis 2015)' },
    '29': { canton: 'cantons : Wikipédia, FranceArchives (an X-2015), INSEE (2014), Wikipédia (depuis 2015)' } };
  // Paris (data/carte-75.js) apporte ses propres modes : quartier, arrondissement, ancien (avant 1860, autre couche de contours)
  var QUOI = { commune: ['commune', 'communes'], quartier: ['quartier', 'quartiers'], ancien: ['arrondissement', 'arrondissements'], region: ['territoire', 'territoires'], district: ['district', 'districts'], canton: ['canton', 'cantons'],
    arrondissement: ['arrondissement', 'arrondissements'] };
  var SOURCES_PARTOUT = { canton: 'cantons : INSEE (avant 2015), croisement avec les contours IGN des cantons (depuis 2015)',
    arrondissement: 'arrondissements actuels : Code officiel géographique (INSEE)', commune: '' };

  function chargeContours(dep) {
    if (root.GA_CARTE_COMMUNES && root.GA_CARTE_COMMUNES[dep]) return Promise.resolve(root.GA_CARTE_COMMUNES[dep]);
    if (CHARGEES[dep]) return CHARGEES[dep];
    CHARGEES[dep] = new Promise(function (ok, ko) {
      var s = document.createElement('script');
      s.src = 'data/carte-' + dep + '.js?v=' + VERSION_CARTE;
      s.onload = function () { ok(root.GA_CARTE_COMMUNES[dep]); };
      s.onerror = function () { CHARGEES[dep] = null; ko(new Error('data/carte-' + dep + '.js introuvable')); };
      document.head.appendChild(s);
    });
    return CHARGEES[dep];
  }

  function cle(v) { return (+v).toFixed(4); }
  function norm(s) { return root.GA_COMMUNES_OUTILS.normalise(s); }

  /* Crans de la barrette : toutes les dates de début relevées (+ « avant 2015 » et « depuis 2015 » pour les cantons). */
  function crans(frise, mode, carte, donnees) {
    if (mode === 'commune' || mode === 'arrondissement' || mode === 'quartier') return [{ v: AUJOURDHUI, lib: 'aujourd’hui' }];
    if (mode === 'ancien') return [{ v: 1795, lib: '1795-1859 : 12 arrondissements, 48 quartiers' }];
    var vus = {}, f = frise[mode] || {};
    Object.keys(f).forEach(function (c) { f[c].forEach(function (p) { vus[cle(p[1])] = +p[1]; }); });
    var l = Object.keys(vus).map(function (k) { return vus[k]; }).sort(function (a, b) { return a - b; })
      .map(function (v) { return { v: v, lib: frise.libelles[cle(v)] || String(Math.floor(v)) }; });
    if (mode !== 'canton') return l;
    var jusqua2015 = Object.keys(f).some(function (c) { return f[c].some(function (p) { return p[2] >= 2015 && p[2] < 9998; }); });
    var en2014 = carte.communes.some(function (c) { return ((donnees.parCode[c.code] || {}).ct || []).length; });
    if (!jusqua2015 && en2014) l.push({ v: AVANT_2015, lib: 'avant 2015' }); // inutile quand la frise va déjà jusqu'en 2015
    if (frise.ct2015 || carte.communes.some(function (c) { return c.k; })) l.push({ v: DEPUIS_2015, lib: 'depuis 2015' });
    return l;
  }
  /* Modes proposés : ceux qui ont des données pour ce département. */
  function modesDe(frise, carte, donnees) {
    if (carte.modes) return Object.keys(carte.modes);
    return Object.keys(MODES).filter(function (m) {
      if (m === 'commune') return true;
      if (m === 'arrondissement') return carte.communes.some(function (c) { return c.a; });
      return crans(frise, m, carte, donnees).length;
    });
  }

  function annee(v, lib) { return /\ban [IVX]+/.test(lib) ? ' (≈ ' + Math.floor(v) + ')' : ''; } // équivalence pour le calendrier républicain

  /* Unité (canton ou district) de chaque commune à la date v : { nom, debut, fin } ou null. */
  function uniteDe(frise, mode, com, v, donnees) {
    var code = com.code;
    if (mode === 'commune' || mode === 'quartier') return { nom: com.nom, commune: true };
    if (mode === 'ancien') return com.hors ? null : { nom: com.a };
    if (mode === 'arrondissement') return com.a ? { nom: com.a } : null;
    if (v === DEPUIS_2015) {
      var n = frise.ct2015 ? frise.ct2015[code] : com.k && [com.k];
      if (!n) return null;
      return { nom: n[0].length > 1 ? (donnees.parCode[code] || {}).nom + ' (' + n[0].length + ' cantons)' : n[0][0],
        liste: n[0].join(' / '), recent: true };
    }
    if (v === AVANT_2015) {
      var c = donnees.parCode[code];
      if (!c || !c.ct.length) return null; // commune partagée entre plusieurs cantons : une unité à elle seule
      return { nom: c.ct.length > 1 ? c.nom + ' (' + c.ct.length + ' cantons)' : c.ct[0], liste: c.ct.join(' / '), avant2015: true };
    }
    var ps = ((frise[mode] || {})[code] || []).filter(function (x) { return x[1] <= v && v < x[2]; }), p = ps[0];
    if (ps.length > 1) { // commune partagée entre plusieurs cantons (Avignon, Carpentras, Orange) : une unité à elle seule
      var nomC = (donnees.parCode[code] || {}).nom || code;
      return { nom: nomC + ' (' + ps.length + ' ' + QUOI[mode][1] + ')', liste: ps.map(function (x) { return x[0]; }).join(' / '), avant2015: true, partage: true,
        debut: frise.libelles[cle(p[1])] || '', fin: p[2] >= 9998 ? 'aujourd’hui' : frise.libelles[cle(p[2])] || finLib(p[2]) };
    }
    return p ? { nom: p[0], debut: p[1] < 1790 ? '' : frise.libelles[cle(p[1])] || '', fin: p[2] >= 9998 ? 'aujourd’hui' : p[1] < 1790 ? '' : frise.libelles[cle(p[2])] || finLib(p[2]) } : null;
  }
  function finLib(v) { // fins qui ne sont le début d'aucune période (an X…)
    var an = Math.round(v - 1791 - 8.7 / 12), R = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    return Math.abs(v - (1791 + an + 8.7 / 12)) < 0.01 && R[an] ? 'an ' + R[an] : String(Math.floor(v));
  }

  /* Coloration : les unités les plus grandes d'abord, chacune prend sa couleur « préférée » (selon son nom)
     sauf si une voisine l'a déjà. */
  function colore(unites, voisins) {
    var couleur = {};
    Object.keys(unites).sort(function (a, b) { return unites[b].length - unites[a].length || a.localeCompare(b, 'fr'); }).forEach(function (u) {
      var pris = {};
      Object.keys(voisins[u] || {}).forEach(function (w) { if (couleur[w] != null) pris[couleur[w]] = 1; });
      var h = 0;
      for (var i = 0; i < u.length; i++) h = (h * 31 + u.charCodeAt(i)) % 9973;
      if (FIXES[u] != null) h = FIXES[u];
      for (var k = 0; k < PALETTE.length; k++) { var j = (h + k) % PALETTE.length; if (!pris[j]) { couleur[u] = j; break; } }
      if (couleur[u] == null) couleur[u] = h % PALETTE.length;
    });
    return couleur;
  }

  var ICONE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 4v14M15 6v14" stroke="currentColor" stroke-width="1.8"/></svg>';

  /* conteneur : élément HTML ; opts : { dep, donnees, mode, date (libellé), choisi (nom), clic(nom), memorise({mode, date}) } */
  function ouvre(conteneur, opts) {
    var donnees = opts.donnees, ad = donnees.ad[opts.dep] || {}, frise = ad.frise || { libelles: {} };
    if (ad.ct2015) frise.ct2015 = ad.ct2015;
    conteneur.innerHTML = '<div class="vide discret">Chargement de la carte…</div>';
    var jeton = conteneur.dataset.carte = String(+(conteneur.dataset.carte || 0) + 1); // seule la dernière carte ouverte répond
    var actuelle = function () { return conteneur.dataset.carte === jeton; };
    chargeContours(opts.dep).then(function (carte) {
      if (!actuelle()) return;
      var modes = modesDe(frise, carte, donnees); // modes relevés pour ce département
      var etat = { mode: modes.indexOf(opts.mode) >= 0 ? opts.mode : modes.indexOf('canton') >= 0 ? 'canton' : modes[0], choisi: opts.choisi || '' };
      var liste = crans(frise, etat.mode, carte, donnees);
      var i0 = liste.findIndex(function (c) { return c.lib === opts.date; });
      etat.i = i0 >= 0 ? i0 : Math.max(0, liste.findIndex(function (c) { return c.lib === 'an III'; }));
      var parCode, parNom, couche = null, cs; // couche de contours du mode (Paris avant 1860 : autre découpage)
      var libMode = function (m) { return (carte.modes && carte.modes[m]) || MODES[m]; };
      etat.surl = { noms: [], pt: null }; // voie de Paris surlignée : ses quartiers et sa position

      conteneur.innerHTML =
        '<div class="carte-communes-outils">' +
        '<span class="choix-mode"' + (modes.length > 1 ? '' : ' hidden') + '>' + modes.map(function (m) {
          return '<label><input type="radio" name="mode-carte" value="' + m + '"' + (m === etat.mode ? ' checked' : '') + '> ' + libMode(m) + '</label>';
        }).join('') + '</span>' +
        '<button type="button" class="btn-icone" data-pas="-1" title="Date précédente">◀</button>' +
        '<input type="range" class="barrette" min="0" step="1" aria-label="Date">' +
        '<button type="button" class="btn-icone" data-pas="1" title="Date suivante">▶</button>' +
        '<strong class="date-carte"></strong></div>' +
        '<div class="zone-carte zone-carte-communes"><div class="carte-boite">' +
        '<svg class="carte-france carte-communes" viewBox="' + carte.viewBox + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Carte des communes">' +
        '<g class="fonds"></g><g class="liseres"></g><g class="etiquettes"></g></svg>' +
        '<div class="zoom"><button type="button" class="btn-icone" data-z="1.6" title="Zoomer">+</button>' +
        '<button type="button" class="btn-icone" data-z="0.625" title="Dézoomer">−</button>' +
        '<button type="button" class="btn-icone" data-z="0" title="Vue d\'ensemble">⟲</button></div></div></div>' +
        '<p class="legende legende-communes"></p>' + (carte.voies ? '<div class="voies-paris"></div>' : '');

      var svg = conteneur.querySelector('svg'), fonds = svg.querySelector('.fonds'), etiqs = svg.querySelector('.etiquettes');
      var liseres = svg.querySelector('.liseres'), barre = conteneur.querySelector('.barrette');
      var dateEl = conteneur.querySelector('.date-carte'), legende = conteneur.querySelector('.legende-communes');
      var echelle = 1;

      function prendCouche() { // contours du mode courant
        var c = (carte.couches && carte.couches[etat.mode]) || null;
        if (c === couche && cs) return;
        couche = c; cs = c ? c.communes : carte.communes; parCode = {}; parNom = {};
        cs.forEach(function (x) { parCode[x.code] = x; parNom[norm(x.nom)] = x; });
        fonds.innerHTML = cs.map(function (x) {
          return '<path class="commune' + (x.hors ? ' hors' : '') + '" data-code="' + x.code + '" d="' + x.path + '"><title></title></path>';
        }).join('');
      }

      function place() { // étiquettes : chefs-lieux toujours, noms de communes quand ils tiennent
        var fsU = 12.5 / echelle, fsC = 10.5 / echelle; // tailles à l'écran (px), quel que soit le zoom
        Array.prototype.forEach.call(etiqs.querySelectorAll('text'), function (t) {
          var x = +t.dataset.x, y = +t.dataset.y;
          if (t.classList.contains('etiq-unite')) {
            t.setAttribute('font-size', fsU.toFixed(2)); t.setAttribute('stroke-width', (3.2 / echelle).toFixed(3)); t.setAttribute('x', x); t.setAttribute('y', (y - fsU * 0.45).toFixed(2));
          } else {
            var tient = root.GA_CARTE_UI.largeurTexte(t.textContent, fsC) <= 2.6 * +t.dataset.r && fsC * 1.1 <= 2 * +t.dataset.r;
            t.style.display = tient ? '' : 'none';
            t.setAttribute('font-size', fsC.toFixed(2)); t.setAttribute('stroke-width', (2.6 / echelle).toFixed(3)); t.setAttribute('x', x); t.setAttribute('y', (y + fsC * 0.35).toFixed(2));
          }
        });
        Array.prototype.forEach.call(etiqs.querySelectorAll('circle'), function (c) { c.setAttribute('r', ((c.classList.contains('pt-voie') ? 5 : 2.2) / echelle).toFixed(2)); });
      }

      function dessine() {
        prendCouche();
        var cran = liste[etat.i], v = cran.v;
        barre.max = liste.length - 1; barre.value = etat.i;
        Array.prototype.forEach.call(conteneur.querySelectorAll('.barrette, [data-pas]'), function (e) { e.hidden = liste.length < 2; });
        dateEl.textContent = v === AUJOURDHUI ? '' : cran.lib + annee(v, cran.lib);
        // mars-septembre 1791 : districts créés par l'Assemblée électorale de Vaucluse, avant la réunion à la France
        if (opts.dep === '84' && etat.mode === 'district' && v < 1791.7) dateEl.textContent += v < 1791 ? '' : ' · districts des États réunis d’Avignon et du Comtat, pas encore français';
        var unites = {}, de = {};
        cs.forEach(function (c) {
          var u = uniteDe(frise, etat.mode, c, v, donnees);
          de[c.code] = u;
          if (u) (unites[u.nom] = unites[u.nom] || []).push(c);
        });
        var voisins = {};
        cs.forEach(function (c) {
          var u = de[c.code];
          if (u) c.v.forEach(function (w) { var x = de[w]; if (x && x.nom !== u.nom) (voisins[u.nom] = voisins[u.nom] || {})[x.nom] = 1; });
        });
        var couleur = colore(unites, voisins), quoi = QUOI[etat.mode][0];
        Array.prototype.forEach.call(fonds.children, function (p) {
          var c = parCode[p.dataset.code], u = de[c.code];
          p.style.fill = u ? PALETTE[couleur[u.nom]] : '';
          p.classList.toggle('sans', !u);
          p.querySelector('title').textContent = carte.modes ? c.nom + (c.hors ? ' (Auteuil, Passy, Batignolles-Monceau, Montmartre, La Chapelle, La Villette, Belleville, Charonne, Bercy, Vaugirard, Grenelle et des parties de communes voisines, rattachées le 1er janvier 1860)' : ' — ' + c.a)
            : u && u.commune ? c.nom + ((donnees.parCode[c.code] || {}).cp || []).slice(0, 1).map(function (x) { return ' (' + x + ')'; }).join('') : c.nom + ' — ' + (u
            ? (u.recent ? 'canton depuis 2015 : ' + u.liste : u.partage ? 'cantons ' + u.liste + ' (' + u.debut + ' – ' + u.fin + ')' : u.avant2015 ? 'canton d’avant la réforme de 2015 : ' + u.liste
              : (etat.mode === 'region' ? u.nom : quoi + ' ' + (/^[AEIOUYÉÈ]/i.test(u.nom) ? 'd’' : 'de ') + u.nom) + (u.debut || u.fin ? ' (' + (u.debut || '?') + ' – ' + (u.fin || '?') + ')' : ''))
            : 'pas de ' + quoi + ' relevé à cette date');
        });
        // étiquettes : nom de l'unité au chef-lieu (ou à la plus grande commune de l'unité), noms des communes
        var t = '';
        Object.keys(unites).forEach(function (u) {
          if (etat.mode === 'commune') { var c0 = unites[u][0]; t += '<text class="etiq-commune" data-x="' + c0.lx + '" data-y="' + c0.ly + '" data-r="' + c0.r + '">' + esc(c0.nom) + '</text>'; return; }
          var morceaux = u.split(' / '), chef = null;
          for (var k = morceaux.length - 1; k >= 0 && !chef; k--) {
            var m = parNom[norm(morceaux[k].replace(/ \(.*\)$/, '').replace(/-(\d+|Nord|Sud|Est|Ouest|Centre)$/, ''))];
            if (m && unites[u].indexOf(m) >= 0) chef = m;
          }
          var ici = chef || unites[u].slice().sort(function (a, b) { return b.r - a.r; })[0];
          if (chef) t += '<circle class="pt-chef" cx="' + chef.lx + '" cy="' + chef.ly + '"/>';
          t += '<text class="etiq-unite" data-x="' + ici.lx + '" data-y="' + ici.ly + '">' + esc(court(u)) + '</text>';
          unites[u].forEach(function (c) { if (c !== ici) t += '<text class="etiq-commune" data-x="' + c.lx + '" data-y="' + c.ly + '" data-r="' + c.r + '">' + esc(c.nom) + '</text>'; });
        });
        cs.forEach(function (c) { if (!de[c.code]) t += '<text class="etiq-commune" data-x="' + c.lx + '" data-y="' + c.ly + '" data-r="' + c.r + '">' + esc(c.nom) + '</text>'; });
        if (etat.surl.pt && carte.proj) { // position de la voie choisie
          var P = carte.proj, px = (etat.surl.pt[0] - P[0]) * P[2], py = (P[1] - etat.surl.pt[1]) * P[3];
          t += '<circle class="pt-voie" cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '"/>';
        }
        etiqs.innerHTML = t;
        var ch = etat.choisi && parNom[norm(etat.choisi)];
        liseres.innerHTML = (ch ? '<path class="lisere choisi" d="' + ch.path + '"/>' : '') +
          etat.surl.noms.map(function (n) { var q = parNom[norm(n)]; return q && q !== ch ? '<path class="lisere surligne" d="' + q.path + '"/>' : ''; }).join('');
        place();
        var vrais = {}; Object.keys(de).forEach(function (k) { var u = de[k]; if (u) (u.liste ? u.liste.split(' / ') : [u.nom]).forEach(function (x) { vrais[x] = 1; }); });
        var n = Object.keys(vrais).length, sans = cs.filter(function (c) { return !de[c.code] && !c.hors; }).length;
        legende.innerHTML = '<span>' + n + ' ' + QUOI[etat.mode][n > 1 ? 1 : 0] + (etat.mode === 'ancien' ? ' (48 quartiers)' : '') + '</span>' +
          (cs.some(function (c) { return c.hors; }) ? '<span><i class="leg leg-sans"></i>communes annexées en 1860</span>' : '') +
          (sans ? '<span><i class="leg leg-sans"></i>' + sans + ' commune' + (sans > 1 ? 's' : '') + ' sans ' + quoi + ' relevé à cette date</span>' : '') +
          '<span>' + (carte.voies ? 'Cliquez un quartier pour voir ses voies' : 'Cliquez une commune pour l’afficher dans le tableau') + '</span>' +
          '<span class="credit">' + (carte.credit || 'Contours : IGN Admin Express (Licence ouverte)') + (function (x) { return x ? ' · ' + x : ''; })(
            carte.credit ? '' : v === DEPUIS_2015 && !frise.ct2015 ? SOURCES_PARTOUT.canton : (SOURCES[opts.dep] || {})[etat.mode] || SOURCES_PARTOUT[etat.mode]) + '</span>';
        if (opts.memorise) opts.memorise({ mode: etat.mode, date: cran.lib });
      }

      barre.addEventListener('input', function () { etat.i = +barre.value; dessine(); });
      conteneur.addEventListener('change', function (e) {
        if (!actuelle() || e.target.name !== 'mode-carte') return;
        var v = liste[etat.i].v; // même date, sinon la dernière date relevée avant
        etat.mode = e.target.value; liste = crans(frise, etat.mode, carte, donnees);
        var j = 0;
        liste.forEach(function (c, k) { if (c.v <= v) j = k; });
        etat.i = j; dessine();
      });
      conteneur.addEventListener('click', function (e) {
        if (!actuelle()) return;
        var b = e.target.closest('[data-pas]');
        if (b) { etat.i = Math.min(liste.length - 1, Math.max(0, etat.i + +b.dataset.pas)); dessine(); return; }
        var p = e.target.closest('path.commune');
        if (p && parCode[p.dataset.code].hors) return;
        if (p && voies) { etat.choisi = parCode[p.dataset.code].nom; etat.surl = { noms: [], pt: null }; dessine(); voies.quartier(etat.choisi, etat.mode === 'ancien'); return; }
        if (p) { etat.choisi = parCode[p.dataset.code].nom; dessine(); if (opts.clic) opts.clic(etat.choisi); }
      });
      // voies de Paris : recherche sous la carte, qui surligne les quartiers et la position de la voie choisie
      var voies = carte.voies && root.GA_PARIS_VOIES_UI ? root.GA_PARIS_VOIES_UI.monte(conteneur.querySelector('.voies-paris'), {
        surligne: function (noms, pt) {
          etat.surl = { noms: noms || [], pt: pt || null };
          if (etat.mode === 'ancien' && noms && noms.length) { etat.mode = 'quartier'; liste = crans(frise, etat.mode, carte, donnees); etat.i = 0;
            Array.prototype.forEach.call(conteneur.querySelectorAll('[name=mode-carte]'), function (r) { r.checked = r.value === 'quartier'; }); }
          etat.choisi = ''; dessine();
        } }) : null;
      root.GA_CARTE_UI.zoomable(conteneur.querySelector('.zone-carte'), svg, carte.viewBox.split(' ').map(Number), {
        apres: function (k) { echelle = k; place(); }
      });
      dessine();
    }, function (e) {
      conteneur.innerHTML = '<div class="vide">Impossible de charger la carte (' + esc(e.message) + ').</div>';
    });
  }

  /* La carte existe pour ce département (contours et frise) ? */
  function disponible(donnees, dep) { return !!(dep && (root.GA_CARTES_COMMUNES_DISPO || []).indexOf(dep) >= 0); }

  root.GA_CARTE_COMMUNES_UI = { ouvre: ouvre, disponible: disponible, ICONE: ICONE };
})(window);
