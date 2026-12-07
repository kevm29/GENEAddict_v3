/* GENEAddict — voies de Paris (sous la carte de Paris, onglet Communes).
 *
 * Recherche par nom actuel ou ancien dans les voies actuelles et les dénominations disparues de la Ville de Paris
 * (opendata.paris.fr, ODbL) ; les noms anciens cités dans l'historique des voies actuelles sont trouvés aussi.
 * La fiche d'une voie donne arrondissements, quartiers, historique (anciens noms), origine du nom et dénomination ;
 * les voies actuelles citées dans un historique sont cliquables. La carte surligne les quartiers et la position.
 * Données : data/paris-voies.js (outils/carte-paris.py), chargé à la première recherche. */
(function (root) {
  'use strict';

  var VERSION_VOIES = '2026-12-07a';
  var MAX = 40;
  var esc = function (s) { return root.GA_UI.esc(s); };
  var chargement = null, D = null; // D : { a, c, an, cn, ah, liens }

  function n(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function charge() {
    if (D) return Promise.resolve(D);
    if (chargement) return chargement;
    chargement = new Promise(function (ok, ko) {
      var s = document.createElement('script');
      s.src = 'data/paris-voies.js?v=' + VERSION_VOIES;
      s.onload = function () {
        var V = root.GA_PARIS_VOIES;
        D = { a: V.a, c: V.c, an: V.a.map(function (v) { return ' ' + n(v[0]) + ' '; }), cn: V.c.map(function (v) { return ' ' + n(v[0]) + ' '; }),
          ah: V.a.map(function (v) { return ' ' + n(v[3]) + ' '; }) };
        // noms des voies actuelles, les plus longs d'abord, pour rendre cliquables ceux qu'un historique cite
        D.liens = V.a.map(function (v, i) { return [v[0].toLowerCase(), i]; }).filter(function (x) { return x[0].length >= 6; })
          .sort(function (x, y) { return y[0].length - x[0].length; });
        ok(D);
      };
      s.onerror = function () { chargement = null; ko(new Error('data/paris-voies.js introuvable')); };
      document.head.appendChild(s);
    });
    return chargement;
  }

  /* Voies actuelles citées dans un texte : [[début, fin, index]] sans chevauchement. */
  function citees(texte, sauf) {
    var bas = String(texte || '').toLowerCase(), pris = [], lettre = /[a-zà-ÿ0-9]/;
    if (!bas) return pris;
    D.liens.forEach(function (l) {
      if (l[1] === sauf) return;
      for (var p = bas.indexOf(l[0]); p >= 0; p = bas.indexOf(l[0], p + 1)) {
        var f = p + l[0].length;
        if ((p && lettre.test(bas[p - 1])) || lettre.test(bas[f] || '')) continue;
        if (pris.some(function (x) { return p < x[1] && f > x[0]; })) continue;
        pris.push([p, f, l[1]]);
      }
    });
    return pris.sort(function (x, y) { return x[0] - y[0]; });
  }
  function avecLiens(texte, sauf) {
    var t = String(texte || ''), out = '', i = 0;
    citees(t, sauf).forEach(function (x) {
      out += esc(t.slice(i, x[0])) + '<a href="#" class="lien-voie" data-a="' + x[2] + '">' + esc(t.slice(x[0], x[1])) + '</a>';
      i = x[1];
    });
    return out + esc(t.slice(i));
  }

  function lieu(arr, qs) {
    var a = arr ? arr.split(' ').join(', ') : '', q = (qs || '').split('|').filter(Boolean).join(', ');
    return [a, q].filter(Boolean).join(' · ');
  }

  /* Recherche : voies actuelles et noms disparus dont le nom contient tous les mots, puis voies actuelles dont
     l'historique cite l'expression (ancien nom). */
  function cherche(q) {
    var mots = n(q).split(' ').filter(Boolean), phrase = ' ' + n(q) + ' ';
    if (!mots.length) return null;
    var tous = function (x) { return mots.every(function (m) { return x.indexOf(m) >= 0; }); };
    var rang = function (x) { return x === phrase ? 0 : x.indexOf(phrase) >= 0 ? 1 : 2; };
    var a = [], c = [], h = [];
    D.an.forEach(function (x, i) { if (tous(x)) a.push(i); });
    D.cn.forEach(function (x, i) { if (tous(x)) c.push(i); });
    a.sort(function (i, j) { return rang(D.an[i]) - rang(D.an[j]) || D.an[i].length - D.an[j].length; });
    c.sort(function (i, j) { return rang(D.cn[i]) - rang(D.cn[j]) || D.cn[i].length - D.cn[j].length; });
    if (phrase.length > 5) D.ah.forEach(function (x, i) { if (x.indexOf(phrase) >= 0 && a.indexOf(i) < 0) h.push(i); });
    return { a: a, c: c, h: h };
  }

  /* conteneur : div sous la carte ; carte : { surligne(noms de quartiers, [lon, lat]) } */
  function monte(conteneur, carte) {
    conteneur.innerHTML =
      '<div class="voies-barre"><input type="search" class="voies-q" placeholder="Voie de Paris, nom actuel ou ancien (ex. rue des Poteries)…" autocomplete="off">' +
      '<span class="discret voies-etat"></span></div>' +
      '<div class="voie-fiche" hidden></div><div class="voies-res"></div>' +
      '<p class="credit voies-credit">Voies : Ville de Paris, dénominations des voies actuelles et caduques (opendata.paris.fr, ODbL)</p>';
    var champ = conteneur.querySelector('.voies-q'), etatEl = conteneur.querySelector('.voies-etat');
    var fiche = conteneur.querySelector('.voie-fiche'), res = conteneur.querySelector('.voies-res');
    var minuteur = null;

    function pret(f) {
      if (D) return f();
      etatEl.textContent = 'Chargement des voies…';
      charge().then(function () { etatEl.textContent = ''; f(); }, function (e) { etatEl.textContent = e.message; });
    }

    function ligne(type, i) {
      var v = type === 'a' ? D.a[i] : D.c[i];
      var apres = '';
      if (type === 'c') {
        var l = citees(v[3])[0];
        apres = l ? ' → <span class="voie-actuelle">' + esc(D.a[l[2]][0]) + '</span>' : '';
      }
      return '<li><a href="#" class="voie-ligne" data-' + type + '="' + i + '">' + esc(v[0]) + '</a>' +
        (type === 'c' ? ' <span class="badge-ancien">nom disparu</span>' : '') + apres +
        ' <span class="discret">' + esc(lieu(v[1], v[2])) + '</span></li>';
    }
    function bloc(titre, type, liste, max) {
      if (!liste.length) return '';
      max = max || MAX;
      return '<h4>' + titre + ' (' + liste.length + ')</h4><ul class="voies-liste">' + liste.slice(0, max).map(function (i) { return ligne(type, i); }).join('') +
        (liste.length > max ? '<li class="discret">… et ' + (liste.length - max) + ' autres : précisez la recherche</li>' : '') + '</ul>';
    }

    function montreFiche(type, i) {
      var v = type === 'a' ? D.a[i] : D.c[i], h = '';
      if (type === 'a') {
        h = '<h4>' + esc(v[0]) + '</h4><p class="voie-lieu">' + esc(lieu(v[1], v[2])) + '</p>' +
          (v[3] ? '<p><strong>Historique :</strong> ' + avecLiens(v[3], i) + '</p>' : '') +
          (v[4] ? '<p><strong>Origine du nom :</strong> ' + esc(v[4]) + '</p>' : '') +
          (v[5] ? '<p><strong>Dénomination :</strong> ' + esc(v[5]) + '</p>' : '');
        carte.surligne(v[2].split('|').filter(Boolean), v[6] ? [v[6], v[7]] : null);
      } else {
        var l = citees(v[3]);
        h = '<h4>' + esc(v[0]) + ' <span class="badge-ancien">nom disparu</span></h4>' +
          (v[1] || v[2] ? '<p class="voie-lieu">' + esc(lieu(v[1], v[2])) + '</p>' : '') +
          (v[3] ? '<p><strong>Historique :</strong> ' + avecLiens(v[3]) + '</p>' : '') +
          (v[4] ? '<p><strong>Date :</strong> ' + esc(v[4].split('-').reverse().join('/')) + '</p>' : '');
        var act = l.length ? D.a[l[0][2]] : null; // voie actuelle citée : sa position sur la carte
        carte.surligne((v[2] ? [v[2]] : []).concat(act ? act[2].split('|').filter(Boolean) : []), act && act[6] ? [act[6], act[7]] : null);
      }
      fiche.innerHTML = h;
      fiche.hidden = false;
    }

    function lance() {
      var q = champ.value.trim();
      if (!q) { res.innerHTML = ''; fiche.hidden = true; return; }
      pret(function () {
        var r = cherche(q);
        if (!r) return;
        res.innerHTML = (bloc('Voies actuelles', 'a', r.a) + bloc('Noms disparus', 'c', r.c) +
          bloc('Voies actuelles dont l’historique cite « ' + esc(q) + ' »', 'a', r.h)) || '<p class="discret">Aucune voie trouvée.</p>';
        var seul = r.a.length + r.c.length + r.h.length === 1;
        if (seul) montreFiche(r.a.length ? 'a' : r.c.length ? 'c' : 'a', r.a[0] != null ? r.a[0] : r.c[0] != null ? r.c[0] : r.h[0]);
        else fiche.hidden = true;
      });
    }

    champ.addEventListener('input', function () { clearTimeout(minuteur); minuteur = setTimeout(lance, 250); });
    conteneur.addEventListener('click', function (e) {
      var a = e.target.closest('[data-a], [data-c]');
      if (!a) return;
      e.preventDefault();
      montreFiche(a.dataset.a != null ? 'a' : 'c', +(a.dataset.a != null ? a.dataset.a : a.dataset.c));
      fiche.scrollIntoView({ block: 'nearest' });
    });

    return {
      /* clic sur un quartier de la carte : ses voies */
      quartier: function (nom, ancien) {
        if (ancien) {
          fiche.hidden = true;
          res.innerHTML = '<p class="discret">Quartier ' + esc(nom) + ' (avant 1860). Les voies sont rattachées aux quartiers actuels : passez en mode Quartiers, ou cherchez une voie par son nom.</p>';
          return;
        }
        pret(function () {
          var k = n(nom), a = [], c = [];
          D.a.forEach(function (v, i) { if (v[2].split('|').some(function (x) { return n(x) === k; })) a.push(i); });
          D.c.forEach(function (v, i) { if (n(v[2]) === k) c.push(i); });
          champ.value = '';
          fiche.hidden = true;
          res.innerHTML = '<p><strong>Quartier ' + esc(nom) + '</strong></p>' + bloc('Voies actuelles', 'a', a, 1000) + bloc('Noms disparus', 'c', c, 1000);
        });
      },
      cherche: function (q) { champ.value = q; lance(); }
    };
  }

  root.GA_PARIS_VOIES_UI = { monte: monte, charge: charge, cherche: function (q) { return D && cherche(q); } };
})(window);
