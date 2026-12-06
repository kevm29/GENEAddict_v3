/* GENEAddict — communes de France : département, codes postaux, archives (AD et archives municipales).
   Les données (data/communes.js, ~1,3 Mo) ne sont chargées qu'à la première ouverture de l'écran. */
(function (root) {
  'use strict';

  var D = root.GA_DONNEES, U = root.GA_UI, esc = U.esc;
  var MAX = 150;
  var donnees = null, chargement = null;

  function normalise(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[-'’_.]/g, ' ')
      .replace(/\bste\b/g, 'sainte').replace(/\bst\b/g, 'saint').replace(/\s+/g, ' ').trim();
  }

  var VERSION_DONNEES = '2026-12-06r';

  /* Ancien format (data/communes.js d'avant le 05/12/2026 : Côtes-d'Armor seulement, champ ad22). */
  function adDepuisAncien(a) {
    var c = {};
    Object.keys(a.enr || {}).forEach(function (k) { (c[k] = c[k] || []).push(['Enregistrement (3 Q)', a.enr[k][0], a.enr[k][1]]); });
    Object.keys(a.hyp || {}).forEach(function (k) { (c[k] = c[k] || []).push(['Hypothèques (4 Q)', a.hyp[k]]); });
    return { 22: { source: a.source || '', c: c } };
  }

  function charge() {
    if (donnees) return Promise.resolve(donnees);
    if (chargement) return chargement;
    chargement = new Promise(function (ok, ko) {
      var s = document.createElement('script');
      s.src = 'data/communes.js?v=' + VERSION_DONNEES; // version : le navigateur ne garde pas une ancienne copie
      s.onload = function () {
        var g = root.GA_COMMUNES, parCode = {};
        var liste = g.liste.split('\n').map(function (l) {
          var t = l.split('|');
          var c = { code: t[0], nom: t[1], dep: t[2], cp: t[3] ? t[3].split(' ') : [], type: t[4], parent: t[5], pop: +t[6] || 0 };
          if (c.type === 'X') { c.annee = t[6]; c.pop = 0; } // commune disparue : le 7e champ est l'année
          c.ct = t[7] ? t[7].split('+').map(function (i) { return g.cantons[+i]; }) : [];
          c.cle = normalise(c.nom);
          if (!c.type) parCode[c.code] = c;
          return c;
        });
        donnees = { liste: liste, parCode: parCode, deps: g.deps, am: g.am || {}, source: g.source, ad: g.ad || (g.ad22 ? adDepuisAncien(g.ad22) : {}) };
        ok(donnees);
      };
      s.onerror = function () { chargement = null; ko(new Error('data/communes.js introuvable')); };
      document.head.appendChild(s);
    });
    return chargement;
  }

  /* Recherche : nom (début de mot prioritaire), code postal, code INSEE ; filtre département. */
  function cherche(q, dep, sansAnciennes) {
    var n = normalise(q), res = [];
    var chiffres = /^\d[\dab]{1,4}$/i.test(q.trim()) ? q.trim().toUpperCase() : '';
    donnees.liste.forEach(function (c) {
      if (dep && c.dep !== dep) return;
      if (sansAnciennes && c.type === 'X') return;
      // commune déléguée qui porte le nom de la commune nouvelle : doublon inutile
      if (c.type === 'D' && donnees.parCode[c.parent] && donnees.parCode[c.parent].nom === c.nom) return;
      var score;
      if (!n) score = 3;
      else if (chiffres) {
        if (c.code === chiffres || c.cp.indexOf(chiffres) >= 0) score = 0;
        else if (chiffres.length >= 2 && (c.cp.some(function (p) { return p.indexOf(chiffres) === 0; }) || c.code.indexOf(chiffres) === 0)) score = 1;
        else return;
      } else if (c.cle === n) score = 0;
      else if (c.cle.indexOf(n) === 0) score = 1;
      else if ((' ' + c.cle).indexOf(' ' + n) >= 0) score = 2;
      else if (c.cle.indexOf(n) >= 0) score = 3;
      else return;
      res.push({ c: c, s: score + (c.type === 'X' ? 0.8 : c.type ? 0.5 : 0) });
    });
    res.sort(function (a, b) { return a.s - b.s || b.c.pop - a.c.pop || a.c.nom.localeCompare(b.c.nom, 'fr'); });
    return res.map(function (r) { return r.c; });
  }

  /* Canton d'avant 2015, puis bureaux relevés dans les aides à la recherche des AD
     (enregistrement, hypothèques, municipalités de canton…) : un bloc commun pour tous les départements. */
  function bureauxAD(c) {
    var k = c.code || 'n:' + c.nom, src = donnees.ad[c.dep], lignes = (src && src.c[k]) || [];
    if (!c.ct.length && !lignes.length && !(src && src.ct2015 && src.ct2015[c.code])) return '';
    var t = '<span class="bureaux-ad">';
    // une seule ligne Canton : cantons de la Révolution (s'ils sont relevés), puis canton d'avant la réforme de 2015
    var rev = lignes.filter(function (l) { return l[0] === 'Canton'; })[0];
    lignes = lignes.filter(function (l) { return l[0] !== 'Canton'; });
    var ct15 = src && src.ct2015 && src.ct2015[c.code]; // canton depuis la réforme de 2015 (s'il est relevé)
    if (c.ct.length || rev || ct15) {
      var noms = rev ? rev[1].split(' / ') : [], survol = rev && rev[2] ? rev[2].split('\n') : [];
      // canton d'avant 2015 : déjà au bout de la ligne quand elle est suivie jusqu'en 2015 (Vaucluse, cantons de l'an X)
      if (c.ct.length && !c.ct.every(function (n) { return noms.indexOf(n) >= 0; })) {
        noms = noms.concat(c.ct);
        survol.push(c.ct.join(' / ') + ' : canton d’avant la réforme de 2015');
      }
      if (ct15) {
        if (!(ct15[0].length === 1 && noms[noms.length - 1] === ct15[0][0])) noms = noms.concat(ct15[0]);
        survol.push(ct15[0].join(' / ') + ' : canton depuis 2015');
        if (ct15[1]) survol = survol.concat(ct15[1]);
      }
      t += '<span class="canton-2014"><b>Canton' + (noms.length > 1 ? 's' : '') + '</b> : ' +
        (rev || ct15 ? '<span class="survol" title="' + esc(survol.join('\n')) + '">' + esc(noms.join(' / ')) + '</span>'
          : '<span title="Canton d’avant la réforme de 2015">' + esc(noms.join(' / ')) + '</span>') + '</span>';
    }
    lignes.forEach(function (l) {
      // observations / détails des AD : au survol des lieux
      var avert = src.avert && src.avert[l[0]]; // avertissement des AD sur la fiabilité de la liste, seulement s'il existe
      t += '<span><b' + (avert ? ' class="survol" title="' + esc(avert) + '"' : '') + '>' + esc(l[0]) + '</b> : ' +
        (l[2] ? '<span class="survol" title="' + esc(l[2]) + '">' + esc(l[1] || 'inconnu') + '</span>' : esc(l[1] || 'inconnu')) +
        '</span>';
    });
    return t + '</span>';
  }

  function centreAD(dep) {
    return D.etat.data.centres.find(function (c) { return c.categorie === 'AD' && c.dep === dep; });
  }

  function lienExterne(url, texte, titre) {
    return '<a target="_blank" rel="noopener" href="' + esc(U.urlSure(url)) + '"' + (titre ? ' title="' + esc(titre) + '"' : '') + '>' + texte + '</a>';
  }

  /* Services d'archives communaux / intercommunaux (annuaire FranceArchives + Geneawiki), puis AD. */
  function servicesAM(c) {
    var parent = c.type && donnees.parCode[c.parent];
    return donnees.am[c.code] || (parent && donnees.am[parent.code]) || [];
  }

  function celluleArchives(c) {
    var morceaux = servicesAM(c).map(function (s) {
      var titre = s.url ? lienExterne(s.url, esc(s.nom), 'Site des archives') : esc(s.nom);
      var plus = [];
      if (s.email) plus.push('<a href="mailto:' + esc(s.email) + '" title="' + esc(s.email) + '">✉</a>');
      if (s.fa) plus.push(lienExterne('https://francearchives.gouv.fr/fr/service/' + encodeURIComponent(s.fa), 'fiche', 'Fiche FranceArchives : adresse, horaires, contact'));
      return '<span class="am">' + titre + (plus.length ? ' · ' + plus.join(' · ') : '') +
        (s.contenu ? '<small class="en-ligne">En ligne : ' + esc(s.contenu) + '</small>' : '') + '</span>';
    });
    morceaux.push(bureauxAD(c));
    var ad = centreAD(c.dep), site = (ad && ad.url) || (root.GA_INIT.sitesAD || {})[c.dep];
    morceaux.push('<span class="ad">' + (site ? lienExterne(site, 'Archives départementales (' + esc(c.dep) + ')') : 'AD ' + esc(c.dep)) +
      (ad ? ' · <a href="' + U.lien('archives', [ad.id]) + '" title="Ouvrir le centre dans GENEAddict">fiche</a>' : '') + '</span>');
    return morceaux.join('');
  }

  function ligne(c) {
    var parent = c.type && donnees.parCode[c.parent];
    var sorte = { D: 'commune déléguée de ', A: 'commune associée à ', R: 'arrondissement de ' }[c.type];
    if (c.type === 'X') sorte = parent && parent.code === c.code ? 'nom porté jusqu’en ' + c.annee + ', aujourd’hui ' :
      'commune disparue en ' + c.annee + (parent ? ', aujourd’hui dans ' : '');
    if (sorte && parent && /^[aeiouyhéèêîôâ]/i.test(parent.nom)) sorte = sorte.replace(/de $/, 'd’').replace(/à $/, 'à ');
    var cp = c.cp.length ? c.cp : (parent ? parent.cp : []);
    var cpTexte = cp.length > 4 ? cp[0] + ' … ' + cp[cp.length - 1] + ' (' + cp.length + ')' : cp.join(', ');
    var rev = donnees.ad[c.dep] && donnees.ad[c.dep].rev && donnees.ad[c.dep].rev[c.code]; // nom révolutionnaire (an II)
    return '<tr' + (c.type === 'X' ? ' class="ancienne"' : '') + '><td><strong>' + esc(c.nom) + '</strong>' +
      (rev ? ' <span class="nom-rev" title="Nom révolutionnaire (an II)">(' + esc(rev) + ')</span>' : '') +
      (c.type === 'X' ? ' <span class="badge-ancienne" title="Commune disparue ou renommée depuis 1943 (INSEE)">ancienne</span>' : '') +
      (sorte ? '<small class="discret">' + sorte + (parent ? esc(parent.nom) : '') + '</small>' : '') + '</td>' +
      '<td><span class="num-dep">' + esc(c.dep) + '</span> ' + esc(donnees.deps[c.dep] || '') + '</td>' +
      '<td class="mono" title="' + esc(cp.join(', ')) + '">' + esc(cpTexte) + '</td>' +
      '<td class="cell-archives">' + celluleArchives(c) + '</td></tr>';
  }

  var NATUREL = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
  function cpDe(c) { var p = c.type && donnees.parCode[c.parent]; return c.cp[0] || (p && p.cp[0]) || '\uffff'; }
  var COLONNES = {
    nom: { lib: 'Commune', f: function (c) { return c.nom; } },
    dep: { lib: 'Département', f: function (c) { return c.dep; } },
    cp: { lib: 'Code postal', f: cpDe }
  };

  function rendu(racine, route) {
    racine.innerHTML = '<div class="titre-vue"><h1>Communes</h1></div>' +
      '<div class="carte barre-communes"><input type="search" name="q" placeholder="Nom de commune ou code postal…" autocomplete="off" value="' + esc(route.params.q || '') + '">' +
      '<select name="dep"><option value="">Tous les départements</option></select>' +
      '<label class="case-am"><input type="checkbox" name="am"' + (route.params.am ? ' checked' : '') + '> avec archives communales</label>' +
      '<label class="case-am" title="Communes fusionnées, absorbées ou renommées depuis 1943 (INSEE)"><input type="checkbox" name="anc"' + (route.params.anc === '0' ? '' : ' checked') + '> communes disparues</label>' +
      '<button type="button" class="btn-icone btn-carte-communes" hidden title="Carte des communes à une date choisie (cantons, districts…)">' + root.GA_CARTE_COMMUNES_UI.ICONE + '</button></div>' +
      '<div class="carte panneau-carte-communes" hidden></div>' +
      '<div class="resultats-communes"><div class="carte vide">Chargement de la liste des communes…</div></div>';
    var champ = U.$('[name=q]', racine), sel = U.$('[name=dep]', racine), caseAM = U.$('[name=am]', racine), caseAnc = U.$('[name=anc]', racine);
    var tri = { col: route.params.tri || '', sens: route.params.sens === 'desc' ? 'desc' : 'asc' };
    var zone = U.$('.resultats-communes', racine);
    var btnCarte = U.$('.btn-carte-communes', racine), panneau = U.$('.panneau-carte-communes', racine);
    var CC = root.GA_CARTE_COMMUNES_UI;
    var carte = { ouverte: route.params.carte === '1', dep: '', mode: route.params.mode || '', date: route.params.date || '' };

    /* Carte du département (cantons / districts à une date) : bouton après « communes disparues ». */
    function majCarte() {
      var dep = sel.value, dispo = CC.disponible(donnees, dep);
      btnCarte.hidden = !dispo;
      var ouvrir = dispo && carte.ouverte;
      btnCarte.classList.toggle('actif', ouvrir);
      btnCarte.setAttribute('aria-pressed', ouvrir ? 'true' : 'false');
      if (!ouvrir) { panneau.hidden = true; panneau.innerHTML = ''; carte.dep = ''; return; }
      panneau.hidden = false;
      if (carte.dep === dep) return;
      carte.dep = dep;
      CC.ouvre(panneau, { dep: dep, donnees: donnees, mode: carte.mode, date: carte.date, choisi: champ.value,
        clic: function (nom) { champ.value = nom; dessine(); },
        memorise: function (m) { carte.mode = m.mode; carte.date = m.date; params(); } });
    }

    function params() {
      var ouverte = carte.ouverte && CC.disponible(donnees, sel.value);
      U.remplaceParams({ q: champ.value, dep: sel.value, am: caseAM.checked ? '1' : '', anc: caseAnc.checked ? '' : '0',
        tri: tri.col, sens: tri.col && tri.sens === 'desc' ? 'desc' : '',
        carte: ouverte ? '1' : '', mode: ouverte && carte.mode !== 'canton' ? carte.mode : '', date: ouverte ? carte.date : '' });
    }

    function dessine() {
      var q = champ.value, dep = sel.value;
      params();
      var res = cherche(q, dep, !caseAnc.checked);
      if (caseAM.checked) res = res.filter(function (c) { return servicesAM(c).length; });
      if (COLONNES[tri.col]) {
        var f = COLONNES[tri.col].f, k = tri.sens === 'desc' ? -1 : 1;
        res = res.map(function (c) { return { c: c, v: f(c) }; }).sort(function (a, b) {
          return k * (NATUREL.compare(a.v, b.v) || NATUREL.compare(a.c.nom, b.c.nom)) || a.c.code.localeCompare(b.c.code);
        }).map(function (x) { return x.c; });
      }
      var n = res.length;
      zone.innerHTML = n ? '<p class="discret compte-communes">' + n.toLocaleString('fr') + ' résultat' + (n > 1 ? 's' : '') +
        (n > MAX ? ' — les ' + MAX + ' premiers' : '') + ' · ' + esc(donnees.source) + '</p>' +
        '<div class="defile"><table class="table-docs table-communes"><thead><tr>' +
        Object.keys(COLONNES).map(function (k) { return U.enteteTri(k, COLONNES[k].lib, tri); }).join('') +
        '<th>Archives</th></tr></thead><tbody>' +
        res.slice(0, MAX).map(ligne).join('') + '</tbody></table></div>'
        : '<div class="carte vide">Aucune commune ne correspond.</div>';
    }

    zone.addEventListener('click', function (e) {
      var th = e.target.closest('[data-tri]');
      if (!th) return;
      var s = U.triSuivant(tri, th.dataset.tri, true); tri.col = s.col; tri.sens = s.sens;
      dessine();
    });

    charge().then(function () {
      sel.innerHTML += Object.keys(donnees.deps).sort(function (a, b) { return a.localeCompare(b, 'fr', { numeric: true }); }).map(function (k) {
        return '<option value="' + esc(k) + '"' + (route.params.dep === k ? ' selected' : '') + '>' + esc(k + ' — ' + donnees.deps[k]) + '</option>';
      }).join('');
      champ.addEventListener('input', U.debounce(dessine, 150));
      sel.addEventListener('change', function () { majCarte(); dessine(); });
      btnCarte.addEventListener('click', function () { carte.ouverte = !carte.ouverte; majCarte(); params(); });
      majCarte();
      caseAM.addEventListener('change', dessine);
      caseAnc.addEventListener('change', dessine);
      dessine();
      champ.focus();
    }, function (e) {
      zone.innerHTML = '<div class="carte vide">Impossible de charger la liste des communes (' + esc(e.message) + ').</div>';
    });
  }

  root.GA_VUES.communes = { titre: 'Communes', rendu: rendu };
  root.GA_COMMUNES_OUTILS = { normalise: normalise, charge: charge, cherche: cherche };
})(window);
