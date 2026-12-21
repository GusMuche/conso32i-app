// Conso32i : interface. Données lues par data.js, calculs dans calc.js, points de bascule dans pivots.js.
import { lireConfig, ecrireConfig, effacerConfig, chargerDonnees } from './data.js';
import * as C from './calc.js';
import { detecterPivots } from './pivots.js';
import { lireExplications, mdEnHtml, STATUTS, statutDe } from './explications.js';
import { graphique, toutDetruire, couleur } from './charts.js';

const $ = (s, el = document) => el.querySelector(s);
const main = $('#main');
const nf = (d = 0) => new Intl.NumberFormat('fr-BE', { minimumFractionDigits: d, maximumFractionDigits: d });
const f0 = (v) => (v == null ? '–' : nf(0).format(v));
const f1 = (v) => (v == null ? '–' : nf(1).format(v));
const f2 = (v) => (v == null ? '–' : nf(2).format(v));
const pct = (a, b) => (a == null || b == null || !b ? null : (a / b - 1) * 100);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dateFR = (s) => new Date(s + 'T00:00:00Z').toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const moisFR = (m) => MOIS[+m.slice(5, 7) - 1] + ' ' + m.slice(2, 4);

const ENERGIES = {
  maison: { nom: 'Électricité maison', unite: 'kWh', aide: 'aide-conso-maison' },
  solaire: { nom: 'Solaire', unite: 'kWh' },
  voiture: { nom: 'Voiture', unite: 'kWh' },
  reseau: { nom: 'Réseau net', unite: 'kWh' },
  gaz: { nom: 'Gaz', unite: 'm³', aide: 'aide-gaz-kwh' },
  eau: { nom: 'Eau', unite: 'm³' }
};
const PIVOT_CLE = { 'Électricité maison': 'maison', 'Voiture': 'voiture', 'Solaire': 'solaire', 'Réseau net': 'reseau', 'Gaz': 'gaz', 'Eau': 'eau' };

const etat = { cfg: lireConfig(), d: null, periodeMois: +(localStorage.getItem('conso32i.periode') ?? 24), gazUnite: 'm3', elecMode: 'par30', filtreEnergie: 'maison', filtreStatut: '' };

// ---------- Chargement ----------
async function demarrer() {
  main.innerHTML = '<p class="chargement">Chargement des données…</p>';
  try {
    const brut = await chargerDonnees(etat.cfg);
    if (!brut) { etat.d = null; return rendre(); }
    const releves = C.normaliserReleves(brut.releves);
    const pers = C.periodes(releves, etat.cfg.kwhParM3 || 11.27);
    const expl = lireExplications(brut.explications);
    const pivots = detecterPivots(C.lignesPivots(pers)).map((p) => {
      const cle = PIVOT_CLE[p.serie];
      const fiche = expl.fiches.find((f) => f.id === `${cle}-${p.mois}`);
      return { ...p, cle, fiche, statutCle: fiche?.statut || statutDe(p.statut) };
    });
    etat.d = { ...brut, releves, pers, expl, pivots, alertes: C.controler(releves), annees: C.parAnnee(pers) };
  } catch (e) {
    etat.d = { erreur: e.message };
  }
  rendre();
}

// ---------- Navigation ----------
const VUES = { accueil: vueAccueil, electricite: vueElec, gaz: vueGaz, eau: vueEau, annees: vueAnnees, tendances: vueTendances, reglages: vueReglages };
function vueCourante() { const v = location.hash.slice(1); return VUES[v] ? v : 'accueil'; }
window.addEventListener('hashchange', rendre);

function rendre() {
  toutDetruire();
  const v = vueCourante();
  document.querySelectorAll('nav a').forEach((a) => a.setAttribute('aria-current', a.getAttribute('href') === '#' + v ? 'page' : 'false'));
  $('#bandeau').innerHTML = etat.d?.demo ? '<strong>Démo</strong> : données fictives. <a href="#reglages">Se connecter</a> pour voir vos données.' : '';
  $('#bandeau').hidden = !etat.d?.demo;
  $('#source').textContent = etat.d?.pers?.length ? `Dernier relevé : ${dateFR(etat.d.releves.at(-1).date)} · ${etat.d.origine}` : '';
  document.querySelectorAll('#periode button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.m === etat.periodeMois)));
  $('#periode').hidden = !['electricite', 'gaz', 'eau', 'tendances'].includes(v) || !etat.d?.pers;
  if (v !== 'reglages' && !etat.d) return vueConnexion();
  if (v !== 'reglages' && etat.d.erreur) return vueErreur();
  VUES[v]();
  main.focus({ preventScroll: true });
}

$('#periode').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  etat.periodeMois = +b.dataset.m; localStorage.setItem('conso32i.periode', etat.periodeMois); rendre();
});

// ---------- Briques ----------
const aide = (cle) => { const t = etat.d?.expl?.aides?.[cle]; return t ? `<details class="aide"><summary>Comment lire</summary>${mdEnHtml(t)}</details>` : ''; };
const carte = (titre, corps, cls = '') => `<section class="carte ${cls}"><h2>${titre}</h2>${corps}</section>`;
const zone = (id, h = 300) => `<div class="graph" style="height:${h}px"><canvas id="${id}" role="img" aria-label="Graphique, voir le tableau ci-dessous"></canvas></div>`;
function tableau(cols, lignes, titre = 'Voir le tableau des données') {
  return `<details class="tab"><summary>${titre}</summary><div class="defile"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${lignes.map((l) => `<tr>${l.map((v, i) => `<td${i ? ' class="n"' : ''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}
const persFiltrees = () => C.filtrer(etat.d.pers, etat.periodeMois);
const libPer = (p) => moisFR(p.mois);
const statutBadge = (k) => { const s = STATUTS[k] || STATUTS['a-chercher']; return `<span class="statut ${s.classe}"><span aria-hidden="true">${s.icone}</span> ${s.libelle}</span>`; };
function delta(v, ref, inverse = false) {
  const p = pct(v, ref); if (p == null) return '<span class="delta">–</span>';
  const r = Math.round(p), s = r > 0 ? '+' : r < 0 ? '−' : '';
  return `<span class="delta ${Math.abs(p) < 3 ? '' : (p > 0) !== inverse ? 'haut' : 'bas'}">${s}${nf(0).format(Math.abs(p))} %</span>`;
}

// ---------- Écrans ----------
function vueConnexion() {
  main.innerHTML = `<section class="carte accueil-vide">
    <h1>Conso32i</h1>
    <p>Suivi de l'électricité, du gaz et de l'eau d'une maison. Les données sont privées : elles restent dans un dépôt GitHub privé, lu avec un jeton qui reste dans ce navigateur.</p>
    <p class="actions"><a class="bouton" href="#reglages">Se connecter avec un jeton</a> <button class="bouton secondaire" id="voirDemo">Voir la démo</button></p>
  </section>`;
  $('#voirDemo').onclick = () => { etat.cfg.mode = 'demo'; ecrireConfig(etat.cfg); demarrer(); };
}

function vueErreur() {
  main.innerHTML = carte('Impossible de lire les données', `<p>${esc(etat.d.erreur)}</p><p class="actions"><a class="bouton" href="#reglages">Vérifier les réglages</a> <button class="bouton secondaire" id="reessayer">Réessayer</button></p>`);
  $('#reessayer').onclick = demarrer;
}

function vueAccueil() {
  const { pers, alertes } = etat.d;
  const y = C.depuisJanvier(pers);
  const tuile = (cle, nom, unite, val, prec, dec = 0, sub = '', inverse = false) => `<div class="tuile" style="--c:${couleur(cle)}">
      <div class="t-nom"><span class="pastille"></span>${nom}</div>
      <div class="t-val">${dec ? f1(val) : f0(val)} <small>${unite}</small></div>
      <div class="t-cmp">${delta(val, prec, inverse)} vs ${dec ? f1(prec) : f0(prec)} ${unite} en ${y.annee - 1}</div>${sub}</div>`;
  const c = y.champs;
  const der = pers.slice(-6).reverse();
  const aChercher = etat.d.pivots.filter((p) => p.statutCle === 'a-chercher').length;
  main.innerHTML = `
    <h1>Depuis le 1<sup>er</sup> janvier ${y.annee}</h1>
    <p class="sous">Du 1<sup>er</sup> janvier au ${dateFR(y.fin)}, comparé à la même période de ${y.annee - 1}. Les relevés à cheval sur deux périodes sont répartis au prorata des jours.</p>
    <div class="tuiles">
      ${tuile('maison', 'Électricité maison', 'kWh', c.maison.valeur, c.maison.precedent)}
      ${tuile('voiture', 'Voiture', 'kWh', c.voiture.valeur, c.voiture.precedent)}
      ${tuile('solaire', 'Solaire', 'kWh', c.solaire.valeur, c.solaire.precedent, 0, '', true)}
      ${tuile('reseau', 'Réseau net', 'kWh', c.reseau.valeur, c.reseau.precedent)}
      ${tuile('gaz', 'Gaz', 'm³', c.gaz.valeur, c.gaz.precedent, 0, `<div class="t-sub">${f0(c.gaz_kwh.valeur)} kWh</div>`)}
      ${tuile('eau', 'Eau', 'm³', c.eau.valeur, c.eau.precedent, 1)}
    </div>
    ${aide('aide-conso-maison')}
    ${aChercher ? `<p class="rappel"><a href="#tendances">${aChercher} point${aChercher > 1 ? 's' : ''} de bascule à expliquer</a></p>` : ''}
    ${carte('Derniers relevés', `<div class="defile"><table><thead><tr><th>Période</th><th>Jours</th><th>Maison</th><th>Voiture</th><th>Solaire</th><th>Réseau</th><th>Gaz m³</th><th>Eau m³</th></tr></thead><tbody>
      ${der.map((p) => `<tr><td>${dateFR(p.debut)} → ${dateFR(p.date)}</td><td class="n">${p.jours}</td><td class="n">${f0(p.maison)}</td><td class="n">${f0(p.voiture)}</td><td class="n">${f0(p.solaire)}</td><td class="n">${f0(p.reseau)}</td><td class="n">${f0(p.gaz)}</td><td class="n">${f1(p.eau)}</td></tr>`).join('')}
    </tbody></table></div><p class="note">Valeurs du relevé (kWh sauf indication). Source du dernier relevé : ${esc(etat.d.releves.at(-1).source)}.</p>`)}
    ${alertes.length ? carte('Contrôles', `<ul>${alertes.map((a) => `<li>${dateFR(a.date)} : ${esc(a.texte)}</li>`).join('')}</ul>`, 'alerte') : ''}
    ${etat.d.pivots.length ? carte('Derniers points de bascule', listePivots(etat.d.pivots.slice(0, 3)) + '<p><a href="#tendances">Tous les points et tendances</a></p>') : ''}`;
}

function vueElec() {
  const P = persFiltrees();
  const par30 = etat.elecMode === 'par30';
  const val = (p, c) => (par30 ? C.par30(p, c) : p[c]);
  const cles = ['maison', 'solaire', 'voiture', 'reseau'];
  const num = etat.d.pers.filter((p, i, a) => p.numerique && i > 0 && a[i - 1].numerique);
  main.innerHTML = `
    <h1>Électricité</h1>
    <div class="bascule" role="group" aria-label="Affichage">
      <button data-m="par30" aria-pressed="${par30}">Par 30 jours</button><button data-m="releve" aria-pressed="${!par30}">Par relevé</button>
    </div>
    ${carte('Maison, solaire, voiture et réseau', zone('gElec', 340) + aide('aide-par-30-jours') +
      tableau(['Mois', 'Jours', ...cles.map((k) => ENERGIES[k].nom)], P.slice().reverse().map((p) => [libPer(p), p.jours, ...cles.map((k) => f0(val(p, k)))])))}
    ${carte('Même mois, années précédentes : électricité maison', zone('gElecAnnees', 280) + '<p class="note">Par 30 jours, selon le mois couvert par le relevé.</p>')}
    ${num.length ? carte('Compteur numérique : heures pleines et creuses', zone('gHPHC', 240) + blocNumerique(num) + aide('aide-compteur-numerique')) : ''}`;
  main.querySelector('.bascule').onclick = (e) => { const b = e.target.closest('button'); if (b) { etat.elecMode = b.dataset.m; rendre(); } };
  graphique($('#gElec'), { labels: P.map(libPer), unite: par30 ? 'kWh / 30 j' : 'kWh', series: cles.map((k) => ({ cle: k, nom: ENERGIES[k].nom, data: P.map((p) => val(p, k)) })) });
  grapheAnnees('gElecAnnees', 'maison', 'kWh / 30 j');
  if (num.length) graphique($('#gHPHC'), { type: 'bar', empile: true, labels: num.map(libPer), unite: 'kWh', series: [
    { nom: 'Import HP', couleur: couleur('reseau'), data: num.map((p) => p.import_hp) },
    { nom: 'Import HC', couleur: couleur('maison'), data: num.map((p) => p.import_hc) }] });
}

function blocNumerique(num) {
  const lignes = num.slice().reverse().map((p) => {
    const exp = (p.export_hp || 0) + (p.export_hc || 0), imp = (p.import_hp || 0) + (p.import_hc || 0);
    const auto = p.solaire != null ? p.solaire - exp : null;
    return [libPer(p), f0(p.import_hp), f0(p.import_hc), f0(exp), f0(auto), auto != null && p.solaire ? f0((auto / p.solaire) * 100) + ' %' : '–', auto != null && p.maison ? f0((auto / p.maison) * 100) + ' %' : '–', imp ? f0((p.import_hc / imp) * 100) + ' %' : '–'];
  });
  return `<div class="defile"><table><thead><tr><th>Mois</th><th>Import HP</th><th>Import HC</th><th>Injection</th><th>Autoconsommé</th><th>Taux d'autoconso</th><th>Part solaire de la maison</th><th>Part HC de l'import</th></tr></thead><tbody>${lignes.map((l) => `<tr>${l.map((v, i) => `<td${i ? ' class="n"' : ''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <p class="note">Autoconsommé = production solaire − injection (kWh). Taux d'autoconsommation = autoconsommé ÷ production. Part solaire de la maison = autoconsommé ÷ conso maison. Le premier relevé du compteur numérique, partiel, est exclu.</p>`;
}

// Barres groupées : un groupe par mois de l'année, une barre par année (couleur fixe par année).
function grapheAnnees(id, champ, unite, conv = (x) => x) {
  const pers = etat.d.pers.filter((p) => p.jours >= 15 && p.jours <= 60);
  const annees = [...new Set(pers.map((p) => +p.mois.slice(0, 4)))].sort();
  const toutes = [...new Set(etat.d.pers.map((p) => +p.mois.slice(0, 4)))].sort();
  const garde = annees.slice(-5);
  graphique($('#' + id), { type: 'bar', labels: MOIS, unite, series: garde.map((a) => ({
    nom: String(a), couleur: getComputedStyle(document.documentElement).getPropertyValue(`--s-${(toutes.indexOf(a) % 8) + 1}`).trim(),
    data: MOIS.map((_, m) => { const p = pers.find((q) => q.mois === `${a}-${String(m + 1).padStart(2, '0')}`); const v = p ? C.par30(p, champ) : null; return v == null ? null : conv(v); })
  })) });
}


// Une barre par relevé (par 30 jours). Repère : même mois N−1. Point rouge : fiche ou point de bascule.
// Relevés hors 25–35 jours en barre pâle. Toucher une barre affiche le détail et la fiche.
function barresReleves(id, P, champ, cle, unite, dec = 0) {
  const tous = etat.d.pers;
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const v = P.map((p) => C.par30(p, champ));
  const nm1 = P.map((p) => { const m = `${+p.mois.slice(0, 4) - 1}${p.mois.slice(4)}`; const q = tous.find((x) => x.mois === m); return q ? C.par30(q, champ) : null; });
  const ficheDe = (p) => etat.d.expl.fiches.find((f) => f.id === `${cle}-${p.mois}`);
  const pivotDe = (p) => etat.d.pivots.find((q) => q.cle === cle && q.mois === p.mois);
  const hors = (p) => p.jours < 25 || p.jours > 35;
  const c = couleur(cle);
  const fx = dec ? f1 : f0;
  const detail = (i) => {
    const p = P[i], fiche = ficheDe(p), piv = pivotDe(p);
    $('#' + id + '-detail').innerHTML = `<div class="details2">
      <div class="carte-int"><h3>${libPer(p)}</h3>
        <p><strong>${fx(v[i])} ${unite} / 30 j</strong> · brut ${fx(p[champ])} ${unite} sur ${p.jours} jours (${dateFR(p.debut)} → ${dateFR(p.date)})</p>
        <p>Même mois N−1 : ${fx(nm1[i])} ${unite} / 30 j ${nm1[i] != null ? '(' + delta(v[i], nm1[i], cle === 'solaire') + ')' : ''}</p>
        ${hors(p) ? '<p class="statut piste"><span aria-hidden="true">!</span> Période de ' + p.jours + ' jours, hors 25–35 jours : exclue des pics et creux.</p>' : ''}</div>
      <div class="carte-int">${fiche ? `<h3>${esc(fiche.titre)}</h3>${statutBadge(fiche.statut)}${mdEnHtml(fiche.texte)}`
        : piv ? `<h3>${esc(piv.type)}</h3>${statutBadge(piv.statutCle)}<p>${esc(piv.explication)}</p><p class="note">Explication automatique. Ajoutez une fiche <code>${cle}-${p.mois}</code> pour la remplacer.</p>`
        : `<p class="note">Pas de fiche pour ce relevé. Pour en ajouter une : <code>${cle}-${p.mois}</code> dans le fichier d'explications.</p>`}</div></div>`;
  };
  graphique($('#' + id), { type: 'bar', labels: P.map(libPer), unite: unite + ' / 30 j', onClic: detail, series: [
    { cle, nom: ENERGIES[cle].nom, data: v, couleurs: P.map((p) => (hors(p) ? c + '59' : c)) },
    { nom: 'Même mois N−1', couleur: css('--ink'), data: nm1, repere: 'line', taille: 10 },
    { nom: 'Fiche ou point de bascule', couleur: css('--s-8'), data: P.map((p, i) => (ficheDe(p) || pivotDe(p) ? v[i] : null)), repere: 'circle', taille: 5 }] });
  if (P.length) detail(P.length - 1);
}

function vueGaz() {
  const P = persFiltrees();
  const kwh = etat.gazUnite === 'kwh', champ = kwh ? 'gaz_kwh' : 'gaz', u = kwh ? 'kWh' : 'm³';
  main.innerHTML = `
    <h1>Gaz</h1>
    <div class="bascule" role="group" aria-label="Unité"><button data-u="m3" aria-pressed="${!kwh}">m³</button><button data-u="kwh" aria-pressed="${kwh}">kWh</button></div>
    ${carte('Consommation par 30 jours', zone('gGaz') + '<div id="gGaz-detail"></div><p class="note">Touchez une barre pour le détail. Barres pâles : relevés hors 25–35 jours.</p>' + aide('aide-gaz-kwh') + tableau(['Mois', 'Jours', 'm³', 'kWh', 'm³ / 30 j'], P.slice().reverse().map((p) => [libPer(p), p.jours, f0(p.gaz), f0(p.gaz_kwh), f0(C.par30(p, 'gaz'))])))}
    ${carte('Même mois, années précédentes', zone('gGazAnnees', 280))}
    ${carte('Degrés-jours (bientôt)', `<p class="note">La comparaison au froid de chaque période (degrés-jours, base 16,5 °C, Namur) arrive avec la collecte météo de la phase D : kWh de gaz par degré-jour, consommation corrigée du climat.</p>${aide('aide-degres-jours')}`)}`;
  main.querySelector('.bascule').onclick = (e) => { const b = e.target.closest('button'); if (b) { etat.gazUnite = b.dataset.u; rendre(); } };
  barresReleves('gGaz', P, champ, 'gaz', u);
  grapheAnnees('gGazAnnees', champ, u + ' / 30 j');
}

function vueEau() {
  const P = persFiltrees();
  main.innerHTML = `
    <h1>Eau</h1>
    ${carte('Consommation par 30 jours', zone('gEau') + '<div id="gEau-detail"></div><p class="note">Touchez une barre pour le détail. Barres pâles : relevés hors 25–35 jours.</p>' + tableau(['Mois', 'Jours', 'm³', 'm³ / 30 j'], P.slice().reverse().map((p) => [libPer(p), p.jours, f1(p.eau), f1(C.par30(p, 'eau'))])))}
    ${carte('Même mois, années précédentes', zone('gEauAnnees', 280))}`;
  barresReleves('gEau', P, 'eau', 'eau', 'm³', 1);
  grapheAnnees('gEauAnnees', 'eau', 'm³ / 30 j');
}

function vueAnnees() {
  const { annees, couts, officielles } = etat.d;
  const cout = (a) => couts.find((c) => +c.annee === a) || {};
  const lignes = annees.slice().reverse().map((l) => {
    const c = cout(l.annee), ge = C.num(c.gaz_eur), ee = C.num(c.elec_eur);
    const etatAn = l.enCours ? ' <span class="badge">en cours</span>' : !l.complete ? ' <span class="badge">partielle</span>' : '';
    return [l.annee + etatAn, l.jours, f0(l.maison), f0(l.voiture), f0(l.solaire), f0(l.reseau), f0(l.gaz), f0(l.gaz_kwh), f1(l.eau), ge == null ? '–' : f0(ge) + ' €', ee == null ? '–' : f0(ee) + ' €',
      ge != null && l.gaz_kwh ? f2(ge / l.gaz_kwh) : '–', ee != null && l.reseau ? f2(ee / l.reseau) : '–'];
  });
  const off = officielles.filter((o) => +o.annee >= 2016 && +o.annee <= 2018);
  const moy = (k) => { const v = off.map((o) => C.num(o[k])).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const pleines = annees.filter((l) => l.complete);
  main.innerHTML = `
    <h1>Par année</h1>
    ${carte('Électricité par année civile', zone('gAnnees', 300) + '<p class="note">Années civiles, relevés répartis au prorata des jours. La première et la dernière année sont partielles.</p>')}
    ${carte('Tableau annuel', `<div class="defile"><table><thead><tr><th>Année</th><th>Jours</th><th>Maison kWh</th><th>Voiture kWh</th><th>Solaire kWh</th><th>Réseau kWh</th><th>Gaz m³</th><th>Gaz kWh</th><th>Eau m³</th><th>Coût gaz</th><th>Coût élec</th><th>€/kWh gaz</th><th>€/kWh réseau</th></tr></thead>
      <tbody>${lignes.map((l) => `<tr>${l.map((v, i) => `<td${i ? ' class="n"' : ''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="note">€/kWh réseau = facture électricité ÷ électricité nette prise au réseau, indicatif (la facture ne suit pas l'année civile).</p>`)}
    ${off.length ? carte('Référence officielle 2016–2018', `<p>Moyenne annuelle avant panneaux et voiture : <strong>${f0(moy('gaz_m3'))} m³</strong> de gaz et <strong>${f0(moy('elec_total_kwh'))} kWh</strong> d'électricité (${f0(moy('elec_jour_kwh'))} jour, ${f0(moy('elec_nuit_kwh'))} nuit).</p>`) : ''}`;
  graphique($('#gAnnees'), { type: 'bar', labels: pleines.map((l) => String(l.annee)), unite: 'kWh', series: ['maison', 'solaire', 'voiture', 'reseau'].map((k) => ({ cle: k, nom: ENERGIES[k].nom, data: pleines.map((l) => l[k]) })) });
}

function listePivots(liste) {
  if (!liste.length) return '<p>Aucun point de bascule pour ce filtre.</p>';
  return `<ul class="pivots">${liste.map((p) => `<li class="pivot">
    <div class="p-tete"><span class="p-type">${esc(p.type)}</span> <strong>${esc(p.serie)}</strong>, ${esc(p.debut)}${p.fin ? ' → ' + esc(p.fin) : ''} ${statutBadge(p.statutCle)}</div>
    <div class="p-chiffres">${f0(p.valeur)} ${p.unite} par 30 jours contre ${f0(p.reference)} d'habitude${p.ecart_pct != null ? ` (${p.ecart_pct > 0 ? '+' : '−'}${Math.abs(p.ecart_pct)} %)` : ''}</div>
    <div class="p-texte">${p.fiche?.texte ? mdEnHtml(p.fiche.texte) : `<p>${esc(p.explication)}</p><p class="note">Explication automatique. Pour la remplacer, ajoutez une fiche <code>${p.cle}-${p.mois}</code> dans le fichier d'explications.</p>`}</div>
  </li>`).join('')}</ul>`;
}

function vueTendances() {
  const { pivots, expl } = etat.d;
  const P = persFiltrees();
  const e = etat.filtreEnergie, s = etat.filtreStatut;
  const liste = pivots.filter((p) => (!e || p.cle === e) && (!s || p.statutCle === s));
  const fond = expl.fiches.filter((f) => /tendance/i.test(f.section));
  const compte = (k) => pivots.filter((p) => (!e || p.cle === e) && p.statutCle === k).length;
  main.innerHTML = `
    <h1>Tendances et points de bascule</h1>
    <div class="filtres">
      <label>Énergie <select id="fEnergie"><option value="">Toutes</option>${Object.entries(ENERGIES).map(([k, v]) => `<option value="${k}" ${k === e ? 'selected' : ''}>${v.nom}</option>`).join('')}</select></label>
      <div class="bascule" role="group" aria-label="Statut"><button data-s="" aria-pressed="${!s}">Tous</button>${Object.entries(STATUTS).map(([k, v]) => `<button data-s="${k}" aria-pressed="${s === k}">${v.libelle} (${compte(k)})</button>`).join('')}</div>
    </div>
    ${e ? carte(`${ENERGIES[e].nom} : relevés et normale du mois`, zone('gPivot', 300) + '<p class="note">Trait plein : par 30 jours. Tirets : médiane du même mois les autres années. Points : points de bascule détectés.</p>') : ''}
    ${aide('aide-point-de-bascule')}
    ${carte(`Points de bascule (${liste.length})`, listePivots(liste) + aide('aide-statuts'))}
    ${fond.length ? carte('Tendances de fond', fond.map((f) => `<div class="pivot"><div class="p-tete"><strong>${esc(f.titre.replace(/^tendance-/, '').replace(/-/g, ' '))}</strong> ${statutBadge(f.statut)}</div>${mdEnHtml(f.texte)}</div>`).join('')) : ''}`;
  $('#fEnergie').onchange = (ev) => { etat.filtreEnergie = ev.target.value; rendre(); };
  main.querySelector('.filtres .bascule').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { etat.filtreStatut = b.dataset.s; rendre(); } };
  if (e) {
    const tous = etat.d.pers;
    const v = P.map((p) => C.par30(p, e));
    const normale = P.map((p) => { const a = tous.filter((q) => q.mois.slice(5) === p.mois.slice(5) && q.mois !== p.mois && q[e] != null).map((q) => C.par30(q, e)).sort((x, y) => x - y); const n = a.length; return n >= 2 ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; });
    const marques = P.map((p, i) => (pivots.some((q) => q.cle === e && q.mois === p.mois) ? v[i] : null));
    graphique($('#gPivot'), { labels: P.map(libPer), unite: ENERGIES[e].unite + ' / 30 j', series: [
      { cle: e, nom: ENERGIES[e].nom, data: v },
      { nom: 'Normale du mois', couleur: getComputedStyle(document.documentElement).getPropertyValue('--ink-2').trim(), data: normale, tirets: true },
      { nom: 'Point de bascule', couleur: getComputedStyle(document.documentElement).getPropertyValue('--s-8').trim(), data: marques, points: 6, ligne: false }] });
  }
}

function vueReglages() {
  const c = etat.cfg;
  main.innerHTML = `
    <h1>Réglages</h1>
    ${carte('Accès aux données privées', `
      <form id="fCfg" class="form">
        <label>Propriétaire du dépôt <input name="owner" value="${esc(c.owner)}" autocomplete="off" required></label>
        <label>Dépôt de données (privé) <input name="repo" value="${esc(c.repo)}" autocomplete="off" required></label>
        <label>Branche <input name="branch" value="${esc(c.branch)}" autocomplete="off" required></label>
        <label>Jeton GitHub <input name="token" type="password" value="${esc(c.token)}" autocomplete="off" placeholder="github_pat_…"></label>
        <p class="actions"><button class="bouton" type="submit">Enregistrer et charger</button> <button class="bouton secondaire" type="button" id="demo">Mode démo</button> <button class="bouton secondaire" type="button" id="oublier">Oublier le jeton</button></p>
      </form>
      <details class="aide" open><summary>Créer le jeton</summary>
        <ol>
          <li>Ouvrir <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub › Fine-grained token</a>.</li>
          <li>Repository access : <em>Only select repositories</em> › <code>${esc(c.repo)}</code>.</li>
          <li>Permissions › Repository › <em>Contents</em> : <strong>Read-only</strong> (la saisie de relevés, plus tard, demandera Read and write).</li>
          <li>Copier le jeton ici. Il reste dans ce navigateur (stockage local) et n'est envoyé qu'à api.github.com.</li>
        </ol>
      </details>`)}
    ${carte('Constantes', `<form id="fConst" class="form"><label>Conversion du gaz (kWh/m³) <input name="kwhParM3" type="number" step="0.01" value="${c.kwhParM3}"></label><p class="actions"><button class="bouton" type="submit">Appliquer</button></p></form>`)}
    ${etat.d?.expl ? carte('Aide', Object.entries(etat.d.expl.aides).map(([k, t]) => `<h3>${esc(k.replace(/^aide-/, '').replace(/-/g, ' '))}</h3>${mdEnHtml(t)}`).join('')) : ''}`;
  $('#fCfg').onsubmit = (ev) => { ev.preventDefault(); const f = new FormData(ev.target); Object.assign(etat.cfg, Object.fromEntries(['owner', 'repo', 'branch', 'token'].map((k) => [k, String(f.get(k)).trim()])), { mode: '' }); ecrireConfig(etat.cfg); location.hash = 'accueil'; demarrer(); };
  $('#fConst').onsubmit = (ev) => { ev.preventDefault(); etat.cfg.kwhParM3 = +new FormData(ev.target).get('kwhParM3') || 11.27; ecrireConfig(etat.cfg); demarrer(); };
  $('#demo').onclick = () => { etat.cfg.mode = 'demo'; ecrireConfig(etat.cfg); location.hash = 'accueil'; demarrer(); };
  $('#oublier').onclick = () => { effacerConfig(); etat.cfg = lireConfig(); etat.d = null; location.hash = 'accueil'; rendre(); };
}

demarrer();
