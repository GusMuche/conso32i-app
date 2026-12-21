// Détection des points de bascule, reprise du tableau de bord d'origine.
// Ajouts : bornes de jours et date des panneaux arrière en paramètres (constantes de l'app).
// Entrée : lignes au format du tableur (voir calc.lignesPivots).
export const detecterPivots = (releves, { jmin = 25, jmax = 35, arriereDepuis = null } = {}) => {
  const num = (v) => typeof v === 'number' ? v : (v === '' || v == null || isNaN(+v) ? null : +v);
  const jour = (v) => (v && typeof v === 'object' && v.date) ? v.date : String(v ?? '').slice(0, 10);
  const pts = releves
    .filter((r) => typeof r['Mois'] === 'string' && /^\d{4}-\d{2}$/.test(r['Mois']) && num(r['Jours']) > 0 && num(r['Jours']) <= 60)
    .map((r) => ({
      date: jour(r['Date relevé']), mois: r['Mois'], y: +r['Mois'].slice(0, 4), m: +r['Mois'].slice(5, 7),
      j: num(r['Jours']), arr: num(r['Solaire arrière']), rem: typeof r['Remarque'] === 'string' ? r['Remarque'].trim() : '', r
    }))
    .sort((a, b) => a.date < b.date ? -1 : 1);
  if (pts.length < 13) return [];
  const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const lib = (p) => MOIS[p.m - 1] + ' ' + p.y;
  const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
  const mean = (a) => a.length ? a.reduce((t, v) => t + v, 0) / a.length : null;
  const iArr = arriereDepuis ? pts.findIndex((p) => p.mois >= arriereDepuis && p.arr > 0) : pts.findIndex((p) => p.arr > 1);
  const series = [
    {cle: 'maison', nom: 'Électricité maison', col: 'Conso maison', unite: 'kWh', seuil: 80},
    {cle: 'voiture', nom: 'Voiture', col: 'Voiture', unite: 'kWh', seuil: 100},
    {cle: 'solaire', nom: 'Solaire', col: 'Solaire total', unite: 'kWh', seuil: 100},
    {cle: 'reseau', nom: 'Réseau net', col: 'Réseau net', unite: 'kWh', seuil: 120},
    {cle: 'gaz', nom: 'Gaz', col: 'Gaz (m³)', unite: 'm³', seuil: 30},
    {cle: 'eau', nom: 'Eau', col: 'Eau (m³)', unite: 'm³', seuil: 2.5}
  ];
  const ete = (m) => m >= 6 && m <= 8, chauffe = (m) => m >= 10 || m <= 3;
  const out = [];
  const dev = {};
  for (const s of series) {
    const v = pts.map((p) => { const x = num(p.r[s.col]); return x == null ? null : x / p.j * 30; });
    const base = pts.map((p, i) => median(pts.map((q, k) => (q.m === p.m && q.y !== p.y && v[k] != null ? v[k] : null)).filter((x) => x != null)));
    const nb = pts.map((p) => pts.filter((q, k) => q.m === p.m && q.y !== p.y && v[k] != null).length);
    const d = v.map((x, i) => (x != null && base[i] != null && nb[i] >= 2) ? x - base[i] : null);
    const lim = base.map((b) => b == null ? null : Math.max(s.seuil, 0.35 * Math.abs(b)));
    dev[s.cle] = {v, base, d, lim};
  }
  const pourquoi = (s, type, sens, i) => {
    const p = pts[i];
    if ((s.cle === 'maison' || s.cle === 'solaire') && sens > 0 && iArr >= 0 && Math.abs(i - iArr) <= 1)
      return ['Expliqué', 'Mise en service des panneaux arrière (première production relevée en ' + lib(pts[iArr]) + ') : leur production s\u2019ajoute au solaire, et donc au calcul de la conso maison.'];
    const rem = [pts[i - 1], p].find((q) => q && q.rem && !/départ/i.test(q.rem));
    if (rem && (s.cle === 'reseau' || s.cle === 'maison')) return ['Piste', 'Remarque du relevé de ' + lib(rem) + ' : « ' + rem.rem + ' ».'];
    if (type === 'Pic' || type === 'Creux') {
      if (p.j < jmin || p.j > jmax) return ['Piste', 'Relevé sur ' + p.j + ' jours : ramené à 30 jours, l\u2019écart est accentué.'];
    }
    if (s.cle === 'reseau') {
      const ds = dev.solaire.d[i];
      if (ds != null && Math.abs(ds) >= 100 && Math.sign(ds) === -sens) return ['Piste', 'Suit la production solaire du mois (' + (ds > 0 ? '+' : '−') + Math.round(Math.abs(ds)) + ' kWh par rapport à d\u2019habitude).'];
      const dv = dev.voiture.d[i];
      if (dv != null && Math.abs(dv) >= 100 && Math.sign(dv) === sens) return ['Piste', 'Suit la recharge de la voiture (' + (dv > 0 ? '+' : '−') + Math.round(Math.abs(dv)) + ' kWh par rapport à d\u2019habitude).'];
    }
    if (s.cle === 'gaz') {
      if (chauffe(p.m)) return ['Piste', sens > 0 ? 'Période de chauffe plus froide que d\u2019habitude, ou thermostat plus haut ? À comparer avec les températures du mois.' : 'Hiver plus doux, absence ou chauffage réglé plus bas ?'];
      return ['À chercher', 'Hors saison de chauffe : eau chaude, cuisson ou chaudière restée en marche ?'];
    }
    if (s.cle === 'eau') {
      if (sens > 0 && ete(p.m)) return ['Piste', 'Pic d\u2019été : arrosage, piscine ou remplissage ? À vérifier.'];
      if (sens > 0) return ['À chercher', 'Hors été : vérifier une fuite (chasse d\u2019eau, robinet) ou un usage ponctuel.'];
      return ['Piste', 'Absence prolongée ou usage réduit ?'];
    }
    if (s.cle === 'voiture') return ['Piste', sens > 0 ? 'Plus de trajets, ou recharges faites à la maison plutôt qu\u2019ailleurs ?' : 'Moins de trajets, vacances, ou recharges faites ailleurs ?'];
    if (s.cle === 'solaire') return [sens > 0 ? 'Piste' : 'À chercher', sens > 0 ? 'Mois particulièrement ensoleillé.' : 'Mois peu ensoleillé, panneaux encrassés ou onduleur en défaut ? À vérifier si l\u2019écart dure.'];
    if (s.cle === 'maison') return ['À chercher', sens > 0 ? 'Nouvel appareil, chauffage d\u2019appoint ou plus de présence à la maison ? À identifier.' : 'Absence, appareil remplacé ou arrêté ? À identifier.'];
    return ['À chercher', 'Aucune explication trouvée dans les relevés.'];
  };
  const add = (s, type, i, fin, valeur, reference, ecart) => {
    const sens = Math.sign(ecart);
    const [statut, explication] = pourquoi(s, type, sens, i);
    out.push({
      id: s.cle + '-' + pts[i].mois + '-' + type, serie: s.nom, type, date: pts[i].date, mois: pts[i].mois, debut: lib(pts[i]),
      date_fin: fin != null ? pts[fin].date : null, fin: fin != null ? lib(pts[fin]) : null,
      unite: s.unite, valeur: Math.round(valeur), reference: Math.round(reference),
      ecart_pct: reference ? Math.round((valeur / reference - 1) * 100) : null, statut, explication
    });
  };
  for (const s of series) {
    const {v, base, d, lim} = dev[s.cle];
    const n = pts.length;
    // Paliers : écart moyen (désaisonnalisé) des 4 relevés après vs 4 avant
    const sh = d.map((_, i) => {
      if (i < 3 || i > n - 3) return null;
      const av = d.slice(Math.max(0, i - 4), i).filter((x) => x != null), ap = d.slice(i, i + 4).filter((x) => x != null);
      if (av.length < 3 || ap.length < 3) return null;
      const delta = mean(ap) - mean(av), mid = mean(av) + delta / 2;
      const ok = ap.every((x) => Math.sign(x - mid) === Math.sign(delta));
      const ref = mean(base.slice(i, i + 4).filter((x) => x != null).map(Math.abs)) || 0;
      return ok && Math.abs(delta) >= Math.max(s.seuil * 1.5, 0.25 * ref) ? delta : null;
    });
    const paliers = [];
    sh.forEach((x, i) => {
      if (x == null) return;
      const voisins = sh.slice(Math.max(0, i - 5), i + 6).filter((y) => y != null && Math.sign(y) === Math.sign(x));
      if (Math.abs(x) === Math.max(...voisins.map(Math.abs))) paliers.push(i);
    });
    for (const i of paliers) {
      const av = v.slice(Math.max(0, i - 4), i).filter((x) => x != null), ap = v.slice(i, i + 4).filter((x) => x != null);
      add(s, sh[i] > 0 ? 'Nouveau palier haut' : 'Nouveau palier bas', i, Math.min(n - 1, i + 3), mean(ap), mean(av), sh[i]);
    }
    // Tendances continues : au moins 6 relevés de suite au-dessus (ou au-dessous) du même mois de l'an dernier
    const yoy = pts.map((p, i) => {
      const k = pts.findIndex((q) => q.y === p.y - 1 && q.m === p.m);
      return k >= 0 && v[i] != null && v[k] != null ? v[i] - v[k] : null;
    });
    let i = 0;
    while (i < n) {
      const sg = yoy[i] == null || Math.abs(yoy[i]) < s.seuil * 0.5 ? 0 : Math.sign(yoy[i]);
      if (!sg) { i++; continue; }
      let k = i;
      while (k + 1 < n && yoy[k + 1] != null && Math.sign(yoy[k + 1]) === sg && Math.abs(yoy[k + 1]) >= s.seuil * 0.5) k++;
      if (k - i + 1 >= 6 && !paliers.some((p) => p >= i - 1 && p <= i + 2)) {
        const a = v.slice(i, k + 1).filter((x) => x != null), b = a.map((_, t) => v[pts.findIndex((q) => q.y === pts[i + t].y - 1 && q.m === pts[i + t].m)]).filter((x) => x != null);
        add(s, sg > 0 ? 'Hausse continue' : 'Baisse continue', i, k, mean(a), mean(b), sg);
      }
      i = k + 1;
    }
    // Pics et creux isolés
    for (let t = 0; t < n; t++) {
      if (d[t] == null || Math.abs(d[t]) < lim[t]) continue;
      // Règle du tableur : relevés hors bornes (25–35 jours par défaut) exclus des pics et creux.
      if (pts[t].j < jmin || pts[t].j > jmax) continue;
      const voisin = [t - 1, t + 1].some((u) => d[u] != null && Math.sign(d[u]) === Math.sign(d[t]) && Math.abs(d[u]) >= lim[u] * 0.6);
      if (voisin || paliers.some((p) => Math.abs(p - t) <= 1)) continue;
      add(s, d[t] > 0 ? 'Pic' : 'Creux', t, null, v[t], base[t], d[t]);
    }
  }
  return out.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
}
;
