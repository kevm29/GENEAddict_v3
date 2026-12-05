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

  function charge() {
    if (donnees) return Promise.resolve(donnees);
    if (chargement) return chargement;
    chargement = new Promise(function (ok, ko) {
      var s = document.createElement('script');
      s.src = 'data/communes.js';
      s.onload = function () {
        var g = root.GA_COMMUNES, parCode = {};
        var liste = g.liste.split('\n').map(function (l) {
          var t = l.split('|');
          var c = { code: t[0], nom: t[1], dep: t[2], cp: t[3] ? t[3].split(' ') : [], type: t[4], parent: t[5], pop: +t[6] || 0 };
          c.cle = normalise(c.nom);
          if (!c.type) parCode[c.code] = c;
          return c;
        });
        donnees = { liste: liste, parCode: parCode, deps: g.deps, am: g.am || {}, source: g.source };
        ok(donnees);
      };
      s.onerror = function () { chargement = null; ko(new Error('data/communes.js introuvable')); };
      document.head.appendChild(s);
    });
    return chargement;
  }

  /* Recherche : nom (début de mot prioritaire), code postal, code INSEE ; filtre département. */
  function cherche(q, dep) {
    var n = normalise(q), res = [];
    var chiffres = /^\d[\dab]{1,4}$/i.test(q.trim()) ? q.trim().toUpperCase() : '';
    donnees.liste.forEach(function (c) {
      if (dep && c.dep !== dep) return;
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
      res.push({ c: c, s: score + (c.type ? 0.5 : 0) });
    });
    res.sort(function (a, b) { return a.s - b.s || b.c.pop - a.c.pop || a.c.nom.localeCompare(b.c.nom, 'fr'); });
    return res.map(function (r) { return r.c; });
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
    var ad = centreAD(c.dep), site = (ad && ad.url) || (root.GA_INIT.sitesAD || {})[c.dep];
    morceaux.push('<span class="ad">' + (site ? lienExterne(site, 'Archives départementales (' + esc(c.dep) + ')') : 'AD ' + esc(c.dep)) +
      (ad ? ' · <a href="' + U.lien('archives', [ad.id]) + '" title="Ouvrir le centre dans GENEAddict">fiche</a>' : '') + '</span>');
    return morceaux.join('');
  }

  function ligne(c) {
    var parent = c.type && donnees.parCode[c.parent];
    var sorte = { D: 'commune déléguée de ', A: 'commune associée à ', R: 'arrondissement de ' }[c.type];
    if (sorte && parent && /^[aeiouyhéèêîôâ]/i.test(parent.nom)) sorte = sorte.replace(/de $/, 'd’').replace(/à $/, 'à ');
    var cp = c.cp.length ? c.cp : (parent ? parent.cp : []);
    var cpTexte = cp.length > 4 ? cp[0] + ' … ' + cp[cp.length - 1] + ' (' + cp.length + ')' : cp.join(', ');
    return '<tr><td><strong>' + esc(c.nom) + '</strong>' +
      (sorte && parent ? '<small class="discret">' + sorte + esc(parent.nom) + '</small>' : '') + '</td>' +
      '<td><span class="num-dep">' + esc(c.dep) + '</span> ' + esc(donnees.deps[c.dep] || '') + '</td>' +
      '<td class="mono" title="' + esc(cp.join(', ')) + '">' + esc(cpTexte) + '</td>' +
      '<td class="mono discret">' + esc(c.code) + '</td>' +
      '<td class="cell-archives">' + celluleArchives(c) + '</td></tr>';
  }

  function rendu(racine, route) {
    racine.innerHTML = '<div class="titre-vue"><h1>Communes</h1></div>' +
      '<div class="carte barre-communes"><input type="search" name="q" placeholder="Nom de commune, code postal ou code INSEE…" autocomplete="off" value="' + esc(route.params.q || '') + '">' +
      '<select name="dep"><option value="">Tous les départements</option></select>' +
      '<label class="case-am"><input type="checkbox" name="am"' + (route.params.am ? ' checked' : '') + '> avec archives communales</label></div>' +
      '<div class="resultats-communes"><div class="carte vide">Chargement de la liste des communes…</div></div>';
    var champ = U.$('[name=q]', racine), sel = U.$('[name=dep]', racine), caseAM = U.$('[name=am]', racine);
    var zone = U.$('.resultats-communes', racine);

    function dessine() {
      var q = champ.value, dep = sel.value;
      U.remplaceParams({ q: q, dep: dep, am: caseAM.checked ? '1' : '' });
      var res = cherche(q, dep);
      if (caseAM.checked) res = res.filter(function (c) { return servicesAM(c).length; });
      var n = res.length;
      zone.innerHTML = n ? '<p class="discret compte-communes">' + n.toLocaleString('fr') + ' résultat' + (n > 1 ? 's' : '') +
        (n > MAX ? ' — les ' + MAX + ' premiers' : '') + ' · ' + esc(donnees.source) + '</p>' +
        '<div class="defile"><table class="table-docs table-communes"><thead><tr><th>Commune</th><th>Département</th><th>Code postal</th><th>INSEE</th><th>Archives</th></tr></thead><tbody>' +
        res.slice(0, MAX).map(ligne).join('') + '</tbody></table></div>'
        : '<div class="carte vide">Aucune commune ne correspond.</div>';
    }

    charge().then(function () {
      sel.innerHTML += Object.keys(donnees.deps).sort(function (a, b) { return a.localeCompare(b, 'fr', { numeric: true }); }).map(function (k) {
        return '<option value="' + esc(k) + '"' + (route.params.dep === k ? ' selected' : '') + '>' + esc(k + ' — ' + donnees.deps[k]) + '</option>';
      }).join('');
      champ.addEventListener('input', U.debounce(dessine, 150));
      sel.addEventListener('change', dessine);
      caseAM.addEventListener('change', dessine);
      dessine();
      champ.focus();
    }, function (e) {
      zone.innerHTML = '<div class="carte vide">Impossible de charger la liste des communes (' + esc(e.message) + ').</div>';
    });
  }

  root.GA_VUES.communes = { titre: 'Communes', rendu: rendu };
  root.GA_COMMUNES_OUTILS = { normalise: normalise, charge: charge, cherche: cherche };
})(window);
