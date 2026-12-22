// Conso32i : interface. Données lues par data.js, calculs dans calc.js, points de bascule dans pivots.js.
import { lireConfig, ecrireConfig, effacerConfig, chargerDonnees, ecrireFichier, FICHIERS } from './data.js';
import { toCSV, csvTableur } from './csv.js';
import * as C from './calc.js';
import { detecterPivots } from './pivots.js';
import { lireExplications, mdEnHtml, STATUTS, statutDe, CATEGORIES, ecrireFiche, supprimerFiche } from './explications.js';
import { graphique, toutDetruire, couleur } from './charts.js';
import { lireCleIA, ecrireCleIA, construireDemande, interpreter, DELAI } from './ia.js';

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

const etat = { cfg: lireConfig(), brut: null, d: null, periodeMois: +(localStorage.getItem('conso32i.periode') ?? 24), gazUnite: 'm3', eauUnite: 'm3', elecMode: 'par30', filtreEnergie: 'maison', pas: +(localStorage.getItem('conso32i.pas') ?? 1), anneeAccueil: null, meteoVisible: localStorage.getItem('conso32i.meteo') !== '0', filtreStatut: '', bilan: 'conso', elecCle: 'maison', saisieMode: 'nouveau', saisieDate: '' };

// Constantes modifiables dans Réglages (data/constantes.json du dépôt de données).
export const CONSTANTES = { kwh_m3: 11.27, base_dj: 16.5, jours_min: 25, jours_max: 35, seuil_meteo: 20, arriere_depuis: '2026-07', compteur_depuis: '2026-11-01' };
const K = () => ({ ...CONSTANTES, ...(etat.brut?.constantes || {}) });

// ---------- Chargement ----------
async function demarrer() {
  main.innerHTML = '<p class="chargement">Chargement des données…</p>';
  try {
    etat.brut = await chargerDonnees(etat.cfg);
    if (!etat.brut) { etat.d = null; return rendre(); }
    calculer();
  } catch (e) {
    etat.d = { erreur: e.message };
  }
  rendre();
}

// Tout est recalculé à partir des fichiers bruts (après chaque modification aussi).
function calculer() {
  const brut = etat.brut, k = K();
  const releves = C.normaliserReleves(brut.releves);
  const pers = C.periodes(releves, k.kwh_m3);
  const meteo = C.ajouterMeteo(pers, C.indexMeteo(brut.meteo));
  const expl = lireExplications(brut.explications);
  const pivots = detecterPivots(C.lignesPivots(pers), { jmin: k.jours_min, jmax: k.jours_max, arriereDepuis: k.arriere_depuis }).map((p) => {
    const cle = PIVOT_CLE[p.serie];
    const fiche = expl.fiches.find((f) => f.id === `${cle}-${p.mois}`);
    // Proposition météo (pics et creux seulement), à valider avant d'être écrite dans le fichier.
    const per = meteo && /^(Pic|Creux)$/.test(p.type) ? pers.find((q) => q.date === p.date) : null;
    const propMeteo = per ? C.raisonMeteo(per, cle, Math.sign(p.valeur - p.reference), k.seuil_meteo) : null;
    return { ...p, cle, fiche, propMeteo, statutCle: fiche?.statut || statutDe(p.statut) };
  });
  // Événements ajoutés à la main ou fiches sans point détecté : affichés comme événements.
  const vus = new Set(pivots.map((p) => `${p.cle}-${p.mois}`));
  const evenements = expl.fiches.filter((f) => /bascule/i.test(f.section) && !vus.has(f.id)).map((f) => {
    const [cle, a, m] = f.id.split('-');
    return { evenement: true, cle, mois: `${a}-${m}`, serie: ENERGIES[cle]?.nom || cle, type: f.manuel ? 'Événement ajouté' : 'Fiche', debut: moisFR(`${a}-${m}`), fiche: f, statutCle: f.statut, date: `${a}-${m}-15` };
  });
  const tous = [...pivots, ...evenements].sort((x, y) => (x.mois < y.mois ? 1 : x.mois > y.mois ? -1 : 0));
  etat.d = { ...brut, releves, pers, meteo, expl, pivots: tous, alertes: C.controler(releves), annees: C.parAnnee(pers) };
}

// Enregistre un fichier dans le dépôt privé (un commit), puis recalcule.
// En démo ou en dossier local, la modification reste en mémoire.
async function enregistrer(cle, texte, message, appliquer) {
  const chemin = FICHIERS[cle];
  try {
    if (etat.brut.ecrivable) {
      const sha = await ecrireFichier(etat.cfg, chemin, texte, message, etat.brut.shas[chemin]);
      etat.brut.shas[chemin] = sha;
    }
    appliquer();
    calculer();
    rendre();
    toast(etat.brut.ecrivable ? 'Enregistré dans le dépôt privé.' : 'Non enregistré (démo ou dossier local) : modification gardée dans cette page seulement.');
    return true;
  } catch (e) {
    toast(e.message, true);
    return false;
  }
}
function toast(t, erreur = false) {
  const el = $('#toast'); el.textContent = t; el.className = 'toast' + (erreur ? ' erreur' : ''); el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, erreur ? 8000 : 3500);
}

// ---------- Navigation ----------
const VUES = { accueil: vueAccueil, electricite: vueElec, gaz: vueGaz, eau: vueEau, annees: vueAnnees, tendances: vueTendances, saisie: vueSaisie, reglages: vueReglages };
// Adresse : #vue ou #vue/energie/AAAA-MM (lien direct vers un relevé d'un graphique).
function vueCourante() {
  const [v, cle, mois] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (cle) { etat.cible = { cle, mois }; history.replaceState(null, '', '#' + v); }
  return VUES[v] ? v : 'accueil';
}
const ELEC = ['maison', 'solaire', 'voiture', 'reseau'];
const lienGraphe = (cle, mois) => (ELEC.includes(cle) ? `#electricite/${cle}/${mois}` : `#${cle}/${cle}/${mois}`);
window.addEventListener('hashchange', rendre);
// « Accueil » (menu ou nom de l'app) : retour à l'année en cours, en haut de la page, même si on y est déjà.
document.querySelector('.entete').addEventListener('click', (e) => {
  if (!e.target.closest('a[href="#accueil"]')) return;
  e.preventDefault();
  etat.anneeAccueil = null;
  if (location.hash !== '#accueil') history.pushState(null, '', '#accueil');
  rendre();
  window.scrollTo(0, 0);
});
main.addEventListener('click', (e) => {
  const st = e.target.closest('[data-statut]');
  if (st) { etat.filtreStatut = st.dataset.statut; etat.filtreEnergie = ''; }
  const pm = e.target.closest('[data-meteo]');
  if (pm) { const p = listePivots.courante?.[+pm.dataset.meteo]; if (p) editerFiche({ cle: p.cle, mois: p.mois, fiche: p.fiche, pivot: p, propose: p.propMeteo }); return; }
  const b = e.target.closest('[data-edit]'); if (!b) return;
  const p = listePivots.courante?.[+b.dataset.edit]; if (p) editerFiche({ cle: p.cle, mois: p.mois, fiche: p.fiche, pivot: p.evenement ? null : p });
});

function rendre() {
  toutDetruire();
  const v = vueCourante();
  document.querySelectorAll('nav a').forEach((a) => a.setAttribute('aria-current', a.getAttribute('href') === '#' + v ? 'page' : 'false'));
  $('#bandeau').innerHTML = etat.d?.demo ? '<strong>Démo</strong> : données fictives. <a href="#reglages">Se connecter</a> pour voir vos données.' : '';
  $('#bandeau').hidden = !etat.d?.demo;
  $('#source').textContent = etat.d?.pers?.length ? `Dernier relevé : ${dateFR(etat.d.releves.at(-1).date)}` : '';
  document.querySelectorAll('#periode button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.m === etat.periodeMois)));
  $('#periode').hidden = !['electricite', 'gaz', 'eau', 'tendances'].includes(v) || !etat.d?.pers;
  if (etat.cible) etat.pas = 1;
  document.querySelectorAll('#pas button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.p === etat.pas)));
  $('#pas').hidden = !['electricite', 'gaz', 'eau'].includes(v) || !etat.d?.pers;
  if (v !== 'reglages' && !etat.d) return vueConnexion();
  if (v !== 'reglages' && etat.d.erreur) return vueErreur();
  VUES[v]();
  main.focus({ preventScroll: true });
}

$('#periode').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  etat.periodeMois = +b.dataset.m; localStorage.setItem('conso32i.periode', etat.periodeMois); rendre();
});

$('#pas').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  etat.pas = +b.dataset.p; localStorage.setItem('conso32i.pas', etat.pas); rendre();
});

// ---------- Briques ----------
const aide = (cle, titre = 'Comment lire') => { const t = etat.d?.expl?.aides?.[cle]; return t ? `<details class="aide"><summary>${titre}</summary>${mdEnHtml(t)}</details>` : ''; };
const carte = (titre, corps, cls = '') => `<section class="carte ${cls}"><h2>${titre}</h2>${corps}</section>`;
const zone = (id, h = 300) => `<div class="graph" style="height:${h}px"><canvas id="${id}" role="img" aria-label="Graphique, voir le tableau ci-dessous"></canvas></div>`;
function tableau(cols, lignes, titre = 'Voir le tableau des données') {
  return `<details class="tab"><summary>${titre}</summary><div class="defile"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${lignes.map((l) => `<tr>${l.map((v, i) => `<td${i ? ' class="n"' : ''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}
const persFiltrees = () => C.filtrer(etat.d.pers, etat.periodeMois);
const libPer = (p) => { const y = p.mois.slice(0, 4), m = +p.mois.slice(5); if (!p.pas) return moisFR(p.mois);
  return (p.pas === 12 ? y : `${p.pas === 3 ? 'T' : 'S'}${(m - 1) / p.pas + 1} ${y}`) + (p.jours < p.pas * 30.4 * 0.9 ? ' (partiel)' : ''); };
// Périodes affichées, regroupées selon le choix Mois / 3 mois / 6 mois / Année.
const persAff = () => {
  if (etat.pas === 1) return persFiltrees();
  const fin = new Set(persFiltrees().map((p) => p.date));
  return C.regrouper(etat.d.pers, etat.pas).filter((g) => g.dates.some((d) => fin.has(d)));
};
const uPas = () => ({ 1: '30 j', 3: '3 mois', 6: '6 mois', 12: 'an' })[etat.pas];
const vPas = (p, c) => C.parPas(p, c, etat.pas);
const noteBarres = () => `<p class="note">Chaque barre : ${etat.pas === 1 ? 'le relevé ramené à 30 jours' : 'les relevés de la période, ramenés à ' + (etat.pas === 12 ? '1 an' : uPas()) + ' (« partiel » : période pas encore complète)'}. Pointillés : moyenne de la période affichée. Touchez une barre pour le détail${etat.pas === 1 ? ' et la raison' : ''}.</p>`;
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
  // Années proposées : de la 2e année de données (il faut l'année d'avant pour comparer) à l'année en cours.
  const anDer = +pers.at(-1).date.slice(0, 4);
  const annees = []; for (let a = anDer; a > +pers[0].debut.slice(0, 4); a--) annees.push(a);
  if (!annees.includes(etat.anneeAccueil)) etat.anneeAccueil = null;
  const y = C.depuisJanvier(pers, etat.anneeAccueil);
  // Couleur des tuiles. Année en cours : dernier relevé (par 30 jours) comparé au même mois l'an dernier.
  // Année passée : total de l'année comparé à l'année d'avant. Seuil : ±10 %.
  const der0 = y.passee ? pers.filter((q) => q.mois <= `${y.annee}-12`).at(-1) : pers.at(-1);
  const memeMois = pers.find((q) => q.mois === `${+der0.mois.slice(0, 4) - 1}${der0.mois.slice(4)}`);
  const tendance = (cle, inverse) => {
    const p = y.passee ? pct(y.champs[cle].valeur, y.champs[cle].precedent) : pct(C.par30(der0, cle), memeMois ? C.par30(memeMois, cle) : null);
    if (p == null) return { cls: '', txt: '' };
    const cls = Math.abs(p) < 10 ? 'neutre' : (p < 0) !== inverse ? 'bon' : 'mauvais';
    const ecart = `${p > 0 ? '+' : p < 0 ? '−' : ''}${nf(0).format(Math.abs(Math.round(p)))} %`;
    // Année passée : l'écart est déjà sur la ligne de comparaison de la tuile.
    return { cls, txt: y.passee ? '' : `<div class="t-mois">${moisFR(der0.mois)} : ${ecart} vs ${moisFR(memeMois.mois)}</div>` };
  };
  const tuile = (cle, nom, unite, val, prec, dec = 0, sub = '', inverse = false) => { const t = tendance(cle, inverse); return `<a class="tuile ${t.cls}" href="${lienGraphe(cle, der0.mois)}" style="--c:${couleur(cle)}" title="Voir ${moisFR(der0.mois)} sur le graphique">
      <div class="t-nom"><span class="pastille"></span>${nom}</div>
      <div class="t-val">${dec ? f1(val) : f0(val)} <small>${unite}</small></div>
      <div class="t-cmp">${delta(val, prec, inverse)} vs ${dec ? f1(prec) : f0(prec)} ${unite} en ${y.annee - 1}</div>${sub}${t.txt}</a>`; };
  const c = y.champs;
  const der = (y.passee ? pers.filter((p) => p.mois.startsWith(String(y.annee))) : pers.slice(-6)).reverse();
  const aChercher = etat.d.pivots.filter((p) => p.statutCle === 'a-chercher').length;
  main.innerHTML = `
    <h1>${y.passee ? `Année ${y.annee}` : `Depuis le 1<sup>er</sup> janvier ${y.annee}`}</h1>
    <div class="bascule defile-h" role="group" aria-label="Année" id="bAnnee">${annees.map((a) => `<button data-a="${a}" aria-pressed="${a === y.annee}">${a}</button>`).join('')}</div>
    <p class="sous">${y.passee ? `Du 1<sup>er</sup> janvier au 31 décembre ${y.annee}, comparé à ${y.annee - 1}.` : `Du 1<sup>er</sup> janvier au ${dateFR(y.fin)}, comparé à la même période de ${y.annee - 1}.`} Les relevés à cheval sur deux périodes sont répartis au prorata des jours.</p>
    <div class="tuiles">
      ${tuile('maison', 'Électricité maison', 'kWh', c.maison.valeur, c.maison.precedent)}
      ${tuile('voiture', 'Voiture', 'kWh', c.voiture.valeur, c.voiture.precedent)}
      ${tuile('solaire', 'Solaire', 'kWh', c.solaire.valeur, c.solaire.precedent, 0, '', true)}
      ${tuile('reseau', 'Réseau net', 'kWh', c.reseau.valeur, c.reseau.precedent)}
      ${tuile('gaz', 'Gaz', 'm³', c.gaz.valeur, c.gaz.precedent, 0, `<div class="t-sub">${f0(c.gaz_kwh.valeur)} kWh</div>`)}
      ${tuile('eau', 'Eau', 'm³', c.eau.valeur, c.eau.precedent, 1)}
    </div>
    <p class="legende-tuiles"><span class="lt bon"></span> en mieux <span class="lt neutre"></span> stable (±10 %) <span class="lt mauvais"></span> en moins bien · fond : ${y.passee ? `année ${y.annee} comparée à ${y.annee - 1}` : 'dernier relevé par 30 jours comparé au même mois l\'an dernier'} (pour le solaire, une hausse est en mieux)</p>
    ${aide('aide-conso-maison')}
    ${aChercher ? `<p class="rappel"><a href="#tendances" data-statut="a-chercher">${aChercher} point${aChercher > 1 ? 's' : ''} de bascule à expliquer</a></p>` : ''}
    ${carte(y.passee ? `Relevés de ${y.annee}` : 'Derniers relevés', `<div class="defile"><table><thead><tr><th>Période</th><th>Jours</th><th>Maison</th><th>Voiture</th><th>Solaire</th><th>Réseau</th><th>Gaz m³</th><th>Eau m³</th></tr></thead><tbody>
      ${der.map((p) => `<tr><td>${dateFR(p.debut)} → ${dateFR(p.date)}</td><td class="n">${p.jours}</td><td class="n">${f0(p.maison)}</td><td class="n">${f0(p.voiture)}</td><td class="n">${f0(p.solaire)}</td><td class="n">${f0(p.reseau)}</td><td class="n">${f0(p.gaz)}</td><td class="n">${f1(p.eau)}</td></tr>`).join('')}
    </tbody></table></div><p class="note">Valeurs du relevé (kWh sauf indication).</p>`)}
    ${alertes.length ? carte('Contrôles', `<ul>${alertes.map((a) => `<li>${dateFR(a.date)} : ${esc(a.texte)}</li>`).join('')}</ul>`, 'alerte') : ''}
    ${etat.d.pivots.length ? carte('Derniers points de bascule', listePivots(etat.d.pivots.slice(0, 3)) + '<p><a href="#tendances">Tous les points et tendances</a></p>') : ''}`;
  $('#bAnnee').onclick = (e) => { const b = e.target.closest('button'); if (b) { etat.anneeAccueil = +b.dataset.a === anDer ? null : +b.dataset.a; rendre(); } };
}

// ---------- Météo (IRM) ----------
const voirMeteo = () => !!etat.d.meteo && etat.meteoVisible;
const boutonMeteo = () => (etat.d.meteo ? `<button class="bouton petit secondaire" id="bMeteo" aria-pressed="${etat.meteoVisible}">${etat.meteoVisible ? 'Masquer la météo' : 'Afficher la météo'}</button>` : '');
function lierMeteo() { const b = $('#bMeteo'); if (b) b.onclick = () => { etat.meteoVisible = !etat.meteoVisible; localStorage.setItem('conso32i.meteo', etat.meteoVisible ? '1' : '0'); rendre(); }; }
const serieMeteo = (P, c, nom, unite, brut = false) => ({ type: 'line', nom, unite, axe: 'y2', tirets: true, couleur: getComputedStyle(document.documentElement).getPropertyValue('--ink-2').trim(), data: P.map((p) => (brut ? p[c] ?? null : vPas(p, c))) });
const SOLEIL = 'Soleil, IRM', DJ = 'Degrés-jours, IRM';
// Tendances : météo utile par énergie [champ, nom, unité]. Voiture et eau : pas de lien direct, pas de courbe.
const METEO_TENDANCE = { gaz: ['dj', DJ, 'DJ / 30 j'], maison: ['soleil', SOLEIL, 'h / 30 j'], solaire: ['soleil', SOLEIL, 'h / 30 j'], reseau: ['soleil', SOLEIL, 'h / 30 j'] };
// kWh de gaz par degré-jour, seulement en période de chauffe (au moins 100 DJ / 30 j) : sinon l'eau chaude domine.
const gazParDJ = (p) => (p.dj != null && p.gaz_kwh != null && (p.dj / p.jours) * 30 >= 100 ? p.gaz_kwh / p.dj : null);

function vueElec() {
  const cible = etat.cible && ELEC.includes(etat.cible.cle) ? etat.cible : null;
  if (cible) etat.elecCle = cible.cle;
  etat.cible = null;
  const P = persAff();
  const eur = unitesEur(etat.elecMode), par30 = etat.elecMode !== 'releve';
  const E = eur ? carteEuros('gElecEur', P, 'maison', 'Coût de l’électricité par an', 'elec_eur') : null;
  const val = (p, c) => (par30 ? vPas(p, c) : p[c]);
  const cles = ['maison', 'solaire', 'voiture', 'reseau'];
  const num = etat.d.pers.filter((p) => p.numerique && p.debut >= K().compteur_depuis);
  main.innerHTML = `
    <h1>Électricité</h1>
    <div class="bascule" role="group" aria-label="Affichage">
      <button data-m="par30" aria-pressed="${par30 && !eur}">Par ${etat.pas === 1 ? '30 jours' : uPas()}</button><button data-m="releve" aria-pressed="${!par30}">${etat.pas === 1 ? 'Par relevé' : 'Brut'}</button>${etat.pas === 12 ? `<button data-m="eur" aria-pressed="${eur}">€</button>` : ''}
    </div> ${eur ? '' : boutonMeteo()}
    ${eur ? E.html : carte('Maison, solaire, voiture et réseau', zone('gElec', 340) + '<p class="note">Pointillés : moyenne de la période affichée.</p>' + aide('aide-par-30-jours') + (voirMeteo() ? aide('aide-meteo', 'Courbe météo : comment lire') : '') +
      tableau(['Période', 'Jours', ...cles.map((k) => ENERGIES[k].nom), ...(etat.d.meteo ? ['Soleil (h)', 'kWh solaire par h de soleil'] : [])],
        P.slice().reverse().map((p) => [libPer(p), p.jours, ...cles.map((k) => f0(val(p, k))), ...(etat.d.meteo ? [f0(p.soleil), p.solaire != null && p.soleil ? f1(p.solaire / p.soleil) : '–'] : [])])))}
    ${eur ? '' : carte('Relevé par relevé', `<div class="bascule" role="group" aria-label="Énergie" id="puces">${cles.map((k) => `<button data-k="${k}" aria-pressed="${k === etat.elecCle}">${ENERGIES[k].nom}</button>`).join('')}</div>` + zone('gElecBarres', 300) + '<div id="gElecBarres-detail"></div>' + noteBarres())}
    ${eur ? '' : carte('Même mois, années précédentes : électricité maison', zone('gElecAnnees', 280) + '<p class="note">Par 30 jours, selon le mois couvert par le relevé.</p>')}
    ${!eur && num.length ? carte('Compteur numérique : heures pleines et creuses', zone('gHPHC', 240) + blocNumerique(num) + aide('aide-compteur-numerique')) : ''}`;
  main.querySelector('.bascule').onclick = (e) => { const b = e.target.closest('button'); if (b) { etat.elecMode = b.dataset.m; rendre(); } };
  if (eur) { E.dessiner(); return; }
  lierMeteo();
  graphique($('#gElec'), { labels: P.map(libPer), unite: par30 ? 'kWh / ' + uPas() : 'kWh', series: [...cles.map((k) => ({ cle: k, nom: ENERGIES[k].nom, moyenne: true, data: P.map((p) => val(p, k)) })),
    ...(voirMeteo() ? [serieMeteo(P, 'soleil', SOLEIL, par30 ? 'h / ' + uPas() : 'h', !par30)] : [])] });
  grapheAnnees('gElecAnnees', 'maison', 'kWh / 30 j');
  $('#puces').onclick = (e) => { const b = e.target.closest('button'); if (b) { etat.elecCle = b.dataset.k; rendre(); } };
  barresReleves('gElecBarres', P, etat.elecCle, etat.elecCle, 'kWh', 0, cible?.mois, voirMeteo() ? (Q) => serieMeteo(Q, 'soleil', SOLEIL, 'h / ' + uPas()) : null);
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


// Fiche et point de bascule d'un relevé (pas pour les périodes regroupées).
const ficheRef = (cle, p) => !p.pas && etat.d.expl.fiches.find((f) => f.id === `${cle}-${p.mois}`);
const pivotRef = (cle, p) => !p.pas && etat.d.pivots.find((q) => q.cle === cle && q.mois === p.mois);
// Points d'explication (pages d'énergie et Tendances) : rouge = à expliquer, orange clair = expliqué.
function pointsExplication(cle, P, v) {
  const st = P.map((p) => { const f = ficheRef(cle, p), q = pivotRef(cle, p); return f ? f.statut || 'a-chercher' : q ? q.statutCle : null; });
  return [
    { nom: 'À expliquer', couleur: couleur('8'), data: v.map((x, i) => (st[i] && st[i] !== 'explique' ? x : null)), repere: 'circle', taille: 6 },
    { nom: 'Expliqué', couleur: '#f7b977', data: v.map((x, i) => (st[i] === 'explique' ? x : null)), repere: 'circle', taille: 6 }];
}

// Une barre par relevé (par 30 jours). Repère : même mois N−1. Points : rouge à expliquer, orange clair expliqué.
// Toucher une barre affiche le détail (jours réels, alerte hors bornes) et la fiche, modifiable.
const ciblePour = (cle) => { const c = etat.cible; etat.cible = null; return c && c.cle === cle ? c.mois : null; };
function barresReleves(id, P0, champ, cle, unite, dec = 0, moisCible = null, extra = null) {
  // Un mois demandé hors de la période choisie : on affiche tout l'historique.
  const P = moisCible && !P0.some((p) => p.mois === moisCible) ? etat.d.pers : P0;
  const tous = C.regrouper(etat.d.pers, etat.pas);
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const v = P.map((p) => vPas(p, champ)), u30 = uPas();
  const nm1 = P.map((p) => { const m = `${+p.mois.slice(0, 4) - 1}${p.mois.slice(4)}`; const q = tous.find((x) => x.mois === m); return q ? vPas(q, champ) : null; });
  const ficheDe = (p) => ficheRef(cle, p), pivotDe = (p) => pivotRef(cle, p);
  const k = K(), hors = (p) => p.jours < k.jours_min || p.jours > k.jours_max;
    const fx = dec ? f1 : f0;
  const detail = (i) => {
    const p = P[i], fiche = ficheDe(p), piv = pivotDe(p);
    $('#' + id + '-detail').innerHTML = `<div class="details2">
      <div class="carte-int"><h3>${libPer(p)}</h3>
        <p><strong>${fx(v[i])} ${unite} / ${u30}</strong> · brut ${fx(p[champ])} ${unite} sur ${p.jours} jours${p.nb ? ` (${p.nb} relevés)` : ''} (${dateFR(p.debut)} → ${dateFR(p.date)})</p>
        <p>${p.pas ? 'Même période' : 'Même mois'} N−1 : ${fx(nm1[i])} ${unite} / ${u30} ${nm1[i] != null ? '(' + delta(v[i], nm1[i], cle === 'solaire') + ')' : ''}</p>
        ${hors(p) && !p.pas ? `<p class="statut piste"><span aria-hidden="true">!</span> Période de ${p.jours} jours, hors ${k.jours_min}–${k.jours_max} jours : exclue des pics et creux.</p>` : ''}</div>
      ${p.pas ? '' : `<div class="carte-int">${fiche ? `<h3>${esc(fiche.titre)}</h3>${statutBadge(fiche.statut)}${mdEnHtml(fiche.texte)}`
        : piv ? `<h3>${esc(piv.type)}</h3>${statutBadge(piv.statutCle)}<p>${esc(piv.explication)}</p><p class="note">Explication automatique.</p>`
        : '<p class="note">Pas de raison notée pour ce relevé.</p>'}
        ${piv?.propMeteo && !fiche?.texte ? blocMeteo(piv.propMeteo, `id="${id}-meteo"`) : ''}
        <p class="actions"><button class="bouton petit" id="${id}-raison">${fiche ? 'Modifier la raison' : 'Ajouter une raison'}</button></p></div>`}</div>`;
    if (!p.pas) $('#' + id + '-raison').onclick = () => editerFiche({ cle, mois: p.mois, fiche, pivot: piv });
    const bm = $('#' + id + '-meteo'); if (bm) bm.onclick = () => editerFiche({ cle, mois: p.mois, fiche, pivot: piv, propose: piv.propMeteo });
  };
  graphique($('#' + id), { type: 'bar', labels: P.map(libPer), unite: unite + ' / ' + u30, onClic: detail, series: [
    { cle, nom: ENERGIES[cle].nom, data: v, moyenne: true },
    { nom: etat.pas === 1 ? 'Même mois N−1' : 'Même période N−1', couleur: css('--ink'), data: nm1, repere: 'line', taille: 10 },
    ...pointsExplication(cle, P, v),
    ...(extra ? [extra(P)] : [])] });
  const iCible = moisCible ? P.map((p) => p.mois).lastIndexOf(moisCible) : -1;
  if (P.length) detail(iCible >= 0 ? iCible : P.length - 1);
  if (iCible >= 0) requestAnimationFrame(() => $('#' + id).closest('.carte').scrollIntoView({ block: 'start' }));
}

// Coûts annuels (€) saisis à la main, en barres : une barre par année affichée (vue « Année » seulement).
const unitesEur = (cur) => etat.pas === 12 && cur === 'eur';
function carteEuros(id, P, cle, titre, col = cle + '_eur') {
  const an = P.map((p) => p.mois.slice(0, 4));
  const v = an.map((a) => { const c = etat.d.couts.find((x) => x.annee === a); return c ? C.num(c[col]) : null; });
  return { html: carte(titre, zone(id) + '<p class="note">Factures annuelles saisies à la main (écran Saisie). Année sans facture : pas de barre.</p>' + tableau(['Année', '€'], an.map((a, i) => [a, v[i] == null ? '–' : f0(v[i]) + ' €']).reverse())),
    dessiner: () => graphique($('#' + id), { type: 'bar', labels: an, unite: '€', series: [{ cle, nom: ENERGIES[cle].nom, data: v, moyenne: true }] }) };
}

function vueGaz() {
  const P = persAff();
  const eur = unitesEur(etat.gazUnite), kwh = etat.gazUnite === 'kwh', champ = kwh ? 'gaz_kwh' : 'gaz', u = kwh ? 'kWh' : 'm³';
  const E = eur ? carteEuros('gGazEur', P, 'gaz', 'Coût du gaz par an') : null;
  main.innerHTML = `
    <h1>Gaz</h1>
    <div class="bascule" role="group" aria-label="Unité"><button data-u="m3" aria-pressed="${!kwh && !eur}">m³</button><button data-u="kwh" aria-pressed="${kwh}">kWh</button>${etat.pas === 12 ? `<button data-u="eur" aria-pressed="${eur}">€</button>` : ''}</div> ${eur ? '' : boutonMeteo()}
    ${eur ? E.html : carte('Consommation par ' + uPas(), zone('gGaz') + '<div id="gGaz-detail"></div>' + noteBarres() + aide('aide-gaz-kwh') + (voirMeteo() ? aide('aide-meteo', 'Courbe météo : comment lire') : '') + tableau(['Période', 'Jours', 'm³', 'kWh', 'm³ / ' + uPas()], P.slice().reverse().map((p) => [libPer(p), p.jours, f0(p.gaz), f0(p.gaz_kwh), f0(vPas(p, 'gaz'))])))}
    ${eur ? '' : carte('Même mois, années précédentes', zone('gGazAnnees', 280))}
    ${eur ? '' : etat.d.meteo ? carte('Gaz par degré-jour (corrigé du froid)', zone('gGazDJ', 260) + '<p class="note">kWh de gaz ÷ degrés-jours de la période. Une baisse durable = moins de gaz pour le même froid (isolation, réglages). Mois de chauffe seulement (au moins 100 degrés-jours par 30 jours).</p>' + aide('aide-degres-jours') +
      tableau(['Mois', 'Degrés-jours', 'Normale', 'Gaz kWh', 'kWh par degré-jour'], P.slice().reverse().map((p) => [libPer(p), f0(p.dj), f0(p.dj_ref), f0(p.gaz_kwh), gazParDJ(p) == null ? '–' : f1(gazParDJ(p))])))
      : carte('Degrés-jours', `<p class="note">Données météo IRM pas encore disponibles (fichier data/meteo.csv).</p>${aide('aide-degres-jours')}`)}`;
  main.querySelector('.bascule').onclick = (e) => { const b = e.target.closest('button'); if (b) { etat.gazUnite = b.dataset.u; rendre(); } };
  if (eur) { E.dessiner(); return; }
  lierMeteo();
  barresReleves('gGaz', P, champ, 'gaz', u, 0, ciblePour('gaz'), voirMeteo() ? (Q) => serieMeteo(Q, 'dj', DJ, 'DJ / ' + uPas()) : null);
  if (etat.d.meteo) graphique($('#gGazDJ'), { labels: P.map(libPer), unite: 'kWh / DJ', series: [{ cle: 'gaz', nom: 'Gaz par degré-jour', points: 3, trous: true, data: P.map(gazParDJ) }] });
  grapheAnnees('gGazAnnees', champ, u + ' / 30 j');
}

function vueEau() {
  const P = persAff();
  const eur = unitesEur(etat.eauUnite), E = eur ? carteEuros('gEauEur', P, 'eau', 'Coût de l’eau par an') : null;
  main.innerHTML = `
    <h1>Eau</h1>
    ${etat.pas === 12 ? `<div class="bascule" role="group" aria-label="Unité"><button data-u="m3" aria-pressed="${!eur}">m³</button><button data-u="eur" aria-pressed="${eur}">€</button></div>` : ''}
    ${eur ? E.html : carte('Consommation par ' + uPas(), zone('gEau') + '<div id="gEau-detail"></div>' + noteBarres() + tableau(['Période', 'Jours', 'm³', 'm³ / ' + uPas()], P.slice().reverse().map((p) => [libPer(p), p.jours, f1(p.eau), f1(vPas(p, 'eau'))])))}
    ${eur ? '' : carte('Même mois, années précédentes', zone('gEauAnnees', 280))}`;
  const bu = main.querySelector('.bascule'); if (bu) bu.onclick = (e) => { const b = e.target.closest('button'); if (b) { etat.eauUnite = b.dataset.u; rendre(); } };
  if (eur) { E.dessiner(); return; }
  barresReleves('gEau', P, 'eau', 'eau', 'm³', 1, ciblePour('eau'));
  grapheAnnees('gEauAnnees', 'eau', 'm³ / 30 j');
}

function vueAnnees() {
  const { annees, couts, officielles } = etat.d;
  const cout = (a) => { const c = couts.find((x) => +x.annee === a) || {}; return { gaz: C.num(c.gaz_eur), elec: C.num(c.elec_eur), eau: C.num(c.eau_eur) }; };
  const totalCout = (c) => (c.gaz == null && c.elec == null && c.eau == null ? null : (c.gaz || 0) + (c.elec || 0) + (c.eau || 0));
  const eur = (v) => (v == null ? '–' : f0(v) + ' €');
  const lignes = annees.slice().reverse().map((l) => {
    const c = cout(l.annee);
    const etatAn = l.enCours ? ' <span class="badge">en cours</span>' : !l.complete ? ' <span class="badge">partielle</span>' : '';
    return [l.annee + etatAn, l.jours, f0(l.maison), f0(l.voiture), f0(l.solaire), f0(l.reseau), f0(l.gaz), f0(l.gaz_kwh), f1(l.eau), eur(c.gaz), eur(c.elec), eur(c.eau), eur(totalCout(c))];
  });
  const off = officielles.filter((o) => +o.annee >= 2016 && +o.annee <= 2018);
  const moy = (k) => { const v = off.map((o) => C.num(o[k])).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const pleines = annees.filter((l) => l.complete);

  // Bilan : chaque année comparée à la précédente.
  const conso = etat.bilan === 'conso';
  const champsC = [['maison', 'Maison', 'kWh'], ['voiture', 'Voiture', 'kWh'], ['solaire', 'Solaire', 'kWh'], ['reseau', 'Réseau net', 'kWh'], ['gaz', 'Gaz', 'm³'], ['eau', 'Eau', 'm³']];
  const bilan = annees.slice(1).reverse().map((l) => {
    const p = annees.find((x) => x.annee === l.annee - 1);
    if (conso) return [l.annee + (l.complete ? '' : ' <span class="badge">partielle</span>'), ...champsC.map(([k, , u]) => {
      const j = l[k] == null ? null : l[k] / l.jours, jp = p?.[k] == null ? null : p[k] / p.jours;
      return j == null ? '–' : `${(u === 'm³' ? f2 : f1)(j)} <small>${u}/j</small> ${delta(j, jp, k === 'solaire')}`;
    })];
    const c = cout(l.annee), cp = cout(l.annee - 1), t = totalCout(c), tp = totalCout(cp);
    return [String(l.annee), ...[['gaz', c.gaz, cp.gaz], ['elec', c.elec, cp.elec], ['eau', c.eau, cp.eau], ['total', t, tp]].map(([, v, vp]) => (v == null ? '–' : `${eur(v)} ${delta(v, vp)}`)),
      c.gaz != null && l.gaz ? f2(c.gaz / l.gaz) : '–', c.gaz != null && l.gaz_kwh ? f2(c.gaz / l.gaz_kwh) : '–', c.elec != null && l.reseau ? f2(c.elec / l.reseau) : '–', c.eau != null && l.eau ? f2(c.eau / l.eau) : '–'];
  });
  const tetesBilan = conso ? ['Année', ...champsC.map(([, n]) => n + ' par jour')] : ['Année', 'Gaz', 'Électricité', 'Eau', 'Total', '€/m³ gaz', '€/kWh gaz', '€/kWh réseau', '€/m³ eau'];

  main.innerHTML = `
    <h1>Par année</h1>
    ${carteComparateur()}
    ${carte('Électricité par année civile', zone('gAnnees', 300) + '<p class="note">Années civiles, relevés répartis au prorata des jours. Seules les années complètes sont affichées.</p>')}
    ${carte('Bilan par rapport à l’année précédente', `<div class="bascule" role="group" aria-label="Bilan" id="bBilan"><button data-b="conso" aria-pressed="${conso}">Consommation</button><button data-b="couts" aria-pressed="${!conso}">Coûts</button></div>
      <div class="defile"><table><thead><tr>${tetesBilan.map((t) => `<th>${t}</th>`).join('')}</tr></thead><tbody>${bilan.map((l) => `<tr>${l.map((v, i) => `<td${i ? ' class="n"' : ''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="note">${conso ? 'Consommation moyenne par jour, pour comparer aussi les années partielles. Écart en % par rapport à l’année précédente (vert : favorable).' : 'Factures annuelles saisies à la main (écran Saisie). €/kWh réseau = facture électricité ÷ électricité nette prise au réseau, indicatif.'}</p>`)}
    ${carte('Tableau annuel', `<div class="defile"><table><thead><tr><th>Année</th><th>Jours</th><th>Maison kWh</th><th>Voiture kWh</th><th>Solaire kWh</th><th>Réseau kWh</th><th>Gaz m³</th><th>Gaz kWh</th><th>Eau m³</th><th>Coût gaz</th><th>Coût élec</th><th>Coût eau</th><th>Total</th></tr></thead>
      <tbody>${lignes.map((l) => `<tr>${l.map((v, i) => `<td${i ? ' class="n"' : ''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="note"><a href="#saisie">Saisir ou corriger les coûts annuels</a></p>`)}
    ${off.length ? carte('Référence officielle 2016–2018', `<p>Moyenne annuelle avant panneaux et voiture : <strong>${f0(moy('gaz_m3'))} m³</strong> de gaz et <strong>${f0(moy('elec_total_kwh'))} kWh</strong> d'électricité (${f0(moy('elec_jour_kwh'))} jour, ${f0(moy('elec_nuit_kwh'))} nuit).</p>`) : ''}`;
  $('#bBilan').onclick = (e) => { const b = e.target.closest('button'); if (b) { etat.bilan = b.dataset.b; rendre(); } };
  graphique($('#gAnnees'), { type: 'bar', labels: pleines.map((l) => String(l.annee)), unite: 'kWh', series: ['maison', 'solaire', 'voiture', 'reseau'].map((k) => ({ cle: k, nom: ENERGIES[k].nom, data: pleines.map((l) => l[k]) })) });
}

// Totaux des 12 derniers mois, à encoder dans un comparateur de fournisseurs d'énergie.
function carteComparateur() {
  const d = C.douzeMois(etat.d.pers); if (!d) return '';
  const c = d.champs, plus = (a, b) => (a.valeur == null && b.valeur == null ? { valeur: null, jours: 0 } : { valeur: (a.valeur || 0) + (b.valeur || 0), jours: Math.min(a.jours, b.jours) });
  const lignes = [
    ['Électricité prélevée, heures pleines', c.import_hp, 'kWh'], ['Électricité prélevée, heures creuses', c.import_hc, 'kWh'], ['Électricité prélevée, total', plus(c.import_hp, c.import_hc), 'kWh'],
    ['Électricité injectée, heures pleines', c.export_hp, 'kWh'], ['Électricité injectée, heures creuses', c.export_hc, 'kWh'], ['Électricité injectée, total', plus(c.export_hp, c.export_hc), 'kWh'],
    ['Réseau net jour (index)', c.jour, 'kWh'], ['Réseau net nuit (index)', c.nuit, 'kWh'], ['Production solaire', c.solaire, 'kWh'],
    ['Consommation maison', c.maison, 'kWh'], ['Recharge voiture', c.voiture, 'kWh'],
    ['Gaz', c.gaz_kwh, 'kWh'], ['Gaz', c.gaz, 'm³'], ['Eau', c.eau, 'm³']
  ].filter(([, x]) => x.valeur != null);
  const est = (x) => (x.jours > 0 && x.jours < 360 ? `${f0((x.valeur / x.jours) * 365)}` : '');
  return carte('12 derniers mois, pour un comparateur', `<p>Du ${dateFR(d.debut)} au ${dateFR(d.fin)}.</p>
    <div class="defile"><table><thead><tr><th>Donnée</th><th>Total</th><th>Unité</th><th>Jours couverts</th><th>Estimé sur 1 an</th></tr></thead>
    <tbody>${lignes.map(([n, x, u]) => `<tr><td>${n}</td><td class="n"><strong>${f0(x.valeur)}</strong></td><td>${u}</td><td class="n">${x.jours}</td><td class="n">${est(x)}</td></tr>`).join('')}</tbody></table></div>
    <p class="note">À encoder dans un comparateur (prélèvement et injection annuels, heures pleines et creuses, gaz en kWh). Relevés répartis au prorata des jours. « Estimé sur 1 an » : quand moins de 360 jours sont couverts.</p>`);
}

function listePivots(liste) {
  if (!liste.length) return '<p>Aucun point de bascule pour ce filtre.</p>';
  listePivots.courante = liste;
  return `<ul class="pivots">${liste.map((p, i) => `<li class="pivot">
    <div class="p-tete"><span class="p-type">${esc(p.type)}</span> <strong>${esc(p.serie)}</strong>, ${esc(p.debut)}${p.fin ? ' → ' + esc(p.fin) : ''} ${statutBadge(p.statutCle)}</div>
    ${p.valeur != null ? `<div class="p-chiffres">${f0(p.valeur)} ${p.unite} par 30 jours contre ${f0(p.reference)} d'habitude${p.ecart_pct != null ? ` (${p.ecart_pct > 0 ? '+' : '−'}${Math.abs(p.ecart_pct)} %)` : ''}</div>` : ''}
    ${p.fiche?.titre && p.evenement ? `<div class="p-titre">${esc(p.fiche.titre)}${p.fiche.categorie ? ' · ' + esc(CATEGORIES[p.fiche.categorie] || p.fiche.categorie) : ''}</div>` : p.fiche?.categorie ? `<div class="p-titre">${esc(CATEGORIES[p.fiche.categorie] || p.fiche.categorie)}</div>` : ''}
    <div class="p-texte">${p.fiche?.texte ? mdEnHtml(p.fiche.texte) : p.explication ? `<p>${esc(p.explication)}</p><p class="note">Explication automatique, à confirmer ou remplacer.</p>` : '<p class="note">Pas encore de raison.</p>'}</div>
    ${p.propMeteo && !p.fiche?.texte ? blocMeteo(p.propMeteo, `data-meteo="${i}"`) : ''}
    <p class="actions">${ENERGIES[p.cle] ? `<a class="bouton petit secondaire" href="${lienGraphe(p.cle, p.mois)}">Voir sur le graphique</a> ` : ''}<button class="bouton petit secondaire" data-edit="${i}">${p.fiche?.texte ? 'Modifier' : 'Ajouter une raison'}</button></p>
  </li>`).join('')}</ul>`;
}

const blocMeteo = (pm, attr) => `<div class="prop-meteo"><p><strong>Proposition météo</strong> : ${esc(pm.texte)}</p><p class="actions"><button class="bouton petit" ${attr}>Vérifier et valider</button></p></div>`;

const MOIS_LONG = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const titreAuto = (cle, mois, pivot) => `${MOIS_LONG[+mois.slice(5, 7) - 1]} ${mois.slice(0, 4)} : ${(ENERGIES[cle]?.nom || cle).toLowerCase()}${pivot ? ', ' + pivot.type.toLowerCase() : ''}`;

// Fenêtre d'édition d'une raison (fiche du fichier d'explications). nouveau = événement ajouté à la main.
// propose = proposition météo : statut « piste », catégorie « météo » et texte pré-remplis, à valider.
function editerFiche({ cle = 'maison', mois = '', fiche = null, pivot = null, nouveau = false, propose = null }) {
  const dlg = $('#dlg');
  const st = propose ? 'piste' : fiche?.statut || 'piste';
  const cat = propose ? 'meteo' : fiche?.categorie || 'autre';
  const txt = propose ? propose.texte : fiche?.texte || '';
  dlg.innerHTML = `<form method="dialog" class="form" id="fFiche">
    <h2>${propose ? 'Valider la raison météo' : nouveau ? 'Ajouter un événement' : fiche ? 'Modifier la raison' : 'Ajouter une raison'}</h2>
    ${nouveau ? `<label>Mois <input type="month" name="mois" required value="${esc(mois)}"></label>
      <label>Énergie <select name="cle">${Object.entries(ENERGIES).map(([k, v]) => `<option value="${k}" ${k === cle ? 'selected' : ''}>${v.nom}</option>`).join('')}</select></label>`
      : `<p class="note">${esc(ENERGIES[cle]?.nom || cle)}, ${esc(moisFR(mois))}${pivot ? ' · ' + esc(pivot.type) : ''}</p>`}
    <label>Titre <input name="titre" required maxlength="120" value="${esc(fiche?.titre || (nouveau ? '' : titreAuto(cle, mois, pivot)))}"></label>
    <label>Statut <select name="statut">${Object.entries(STATUTS).map(([k, v]) => `<option value="${k}" ${k === st ? 'selected' : ''}>${v.libelle}</option>`).join('')}</select></label>
    <label>Catégorie <select name="categorie">${Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}" ${k === cat ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>Raison <textarea name="texte" rows="5" placeholder="ex. vacances du 2 au 16, nouveau congélateur…">${esc(txt)}</textarea></label>
    ${propose ? '<p class="note">Proposition calculée à partir des données IRM. Modifiez si besoin, puis enregistrez pour la valider.</p>' : ''}
    <p class="actions">
      <button class="bouton" value="ok">Enregistrer</button>
      ${fiche && !fiche.manuel && fiche.texte ? '<button class="bouton secondaire" value="retirer" formnovalidate>Retirer la raison</button>' : ''}
      ${fiche?.manuel ? '<button class="bouton secondaire danger" value="supprimer" formnovalidate>Supprimer l’événement</button>' : ''}
      <button class="bouton secondaire" value="annuler" formnovalidate>Annuler</button>
    </p></form>`;
  dlg.onclose = async () => {
    const choix = dlg.returnValue, f = new FormData($('#fFiche'));
    if (!choix || choix === 'annuler') return;
    const md0 = etat.brut.explications;
    let md, msg;
    if (choix === 'supprimer') {
      md = supprimerFiche(md0, fiche.id); msg = `Suppression de l'événement ${fiche.id}`;
    } else {
      const c = nouveau ? f.get('cle') : cle, m = nouveau ? f.get('mois') : mois;
      if (!/^\d{4}-\d{2}$/.test(m)) return toast('Mois invalide.', true);
      const id = `${c}-${m}`;
      if (nouveau && etat.d.expl.fiches.some((x) => x.id === id)) return toast(`Une fiche ${id} existe déjà : modifiez-la depuis la liste.`, true);
      const titre = String(f.get('titre') || '').replace(/\s+/g, ' ').trim() || titreAuto(c, m, pivot);
      const retirer = choix === 'retirer';
      md = ecrireFiche(md0, { id, titre, statut: retirer ? 'a-chercher' : f.get('statut'), categorie: f.get('categorie'), texte: retirer ? '' : String(f.get('texte') || ''), manuel: nouveau || !!fiche?.manuel });
      msg = `${retirer ? 'Raison retirée' : nouveau ? 'Événement ajouté' : 'Raison mise à jour'} : ${id}`;
    }
    await enregistrer('explications', md, msg, () => { etat.brut.explications = md; });
  };
  dlg.showModal();
}

// ---------- Interprétation par IA ----------
// Points à soumettre : ceux sans raison ou « À chercher » ; tout = aussi les explications existantes.
// Le texte des explications n'est envoyé que pour « Réinterpréter tout ».
function pointsIA(tout) {
  const m = new Map();
  for (const p of etat.d.pivots.filter((x) => !x.evenement)) {
    const id = `${p.cle}-${p.mois}`;
    if (!m.has(id)) m.set(id, { id, cle: p.cle, mois: p.mois, fiche: p.fiche, pivot: p, detections: [] });
    m.get(id).detections.push({ type: p.type, valeur: p.valeur, reference: p.reference, ecart_pct: p.ecart_pct });
  }
  for (const f of etat.d.expl.fiches) if (!m.has(f.id)) m.set(f.id, { id: f.id, fiche: f, detections: [] });
  return [...m.values()].filter((p) => (tout ? p.detections.length || p.fiche?.texte : p.detections.length && (!p.fiche?.texte || p.fiche.statut === 'a-chercher')));
}

async function lancerIA(tout) {
  const cle = lireCleIA();
  if (!cle) { location.hash = 'reglages'; return toast('Ajoutez d’abord une clé Gemini (carte « Interprétation par IA »).', true); }
  const cibles = pointsIA(tout);
  if (!cibles.length) return toast('Aucun point à expliquer.');
  const points = cibles.map(({ id, detections, fiche }) => ({ id, detections, ...(tout && fiche?.texte ? { explication: fiche.texte } : {}) }));
  const dlg = $('#dlg'), ctl = new AbortController(), debut = Date.now();
  dlg.innerHTML = `<h2>Interprétation en cours</h2><div class="attente"><span class="tourbillon" aria-hidden="true"></span><p id="iaEtat" role="status"></p></div>
    <p class="note"><span id="iaSec">0</span> s (${DELAI} s maximum par essai)</p><p class="actions"><button class="bouton secondaire" id="iaAnnuler">Annuler</button></p>`;
  dlg.onclose = () => ctl.abort();
  $('#iaAnnuler').onclick = () => dlg.close();
  dlg.showModal();
  const horloge = setInterval(() => { const s = $('#iaSec'); if (s) s.textContent = Math.round((Date.now() - debut) / 1000); }, 1000);
  try {
    const demande = (lot) => construireDemande({ pers: etat.d.pers, points: lot, constantes: K() });
    const res = await interpreter({ cle, demande, points, signal: ctl.signal,
      suivi: (t) => { const p = $('#iaEtat'); if (p) p.textContent = t; } });
    validerIA(res, cibles);
  } catch (e) {
    if (ctl.signal.aborted) return toast('Demande annulée.');
    dlg.innerHTML = `<h2>Pas de résultat</h2><p>${esc(e.message)}</p><p class="actions"><button class="bouton" id="iaFermer">Fermer</button></p>`;
    $('#iaFermer').onclick = () => dlg.close();
  } finally { clearInterval(horloge); }
}

// Propositions vues une par une : rien n'est écrit sans « Valider ».
function validerIA({ propositions, arret }, cibles) {
  const dlg = $('#dlg'), VERDICT = { nouveau: 'Nouvelle raison', completer: 'À compléter', contredire: 'Contredite par les chiffres' };
  const cible = (x) => cibles.find((c) => c.id === x.id);
  const nom = (c) => c.fiche?.titre || titreAuto(c.cle, c.mois, c.pivot);
  const gardees = propositions.filter((x) => x.verdict === 'garder'), aVoir = propositions.filter((x) => x.verdict !== 'garder');
  let i = 0, ecrites = 0;
  dlg.onclose = null;
  const options = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v}</option>`).join('');
  const afficher = () => {
    if (i >= aVoir.length) {
      const sans = cibles.length - propositions.length;
      dlg.innerHTML = `<h2>Terminé</h2><p>${ecrites} raison${ecrites > 1 ? 's' : ''} enregistrée${ecrites > 1 ? 's' : ''}, ${aVoir.length - ecrites} passée${aVoir.length - ecrites > 1 ? 's' : ''}.${sans ? ` ${sans} point${sans > 1 ? 's' : ''} sans réponse de l’IA.` : ''}</p>${arret ? `<p class="note">${esc(arret)}</p>` : ''}
        ${gardees.length ? `<p><strong>À garder telles quelles (${gardees.length})</strong></p><ul>${gardees.map((x) => `<li><strong>${esc(nom(cible(x)))}</strong> : ${esc(x.motif)}</li>`).join('')}</ul>` : ''}
        <p class="actions"><button class="bouton" id="iaFermer">Fermer</button></p>`;
      $('#iaFermer').onclick = () => dlg.close();
      return;
    }
    const x = aVoir[i], c = cible(x), f = c.fiche;
    // L'IA ne confirme jamais une cause : « piste », sauf complément d'une fiche existante.
    const statut = x.verdict === 'completer' ? f.statut : 'piste';
    dlg.innerHTML = `<form class="form" id="fIA"><h2>Proposition ${i + 1} sur ${aVoir.length}</h2>
      <p><strong>${esc(nom(c))}</strong><br><span class="note">${VERDICT[x.verdict]} · ${esc(x.modele)}</span></p>
      ${f?.texte ? `<div class="carte-int"><h3>Explication actuelle</h3>${statutBadge(f.statut)}${mdEnHtml(f.texte)}</div>` : ''}
      ${x.motif ? `<p class="note">${esc(x.motif)}</p>` : ''}
      <label>Raison proposée <textarea name="texte" rows="6" required>${esc(x.texte)}</textarea></label>
      <label>Statut <select name="statut">${options(STATUTS_NOMS, statut)}</select></label>
      <label>Catégorie <select name="categorie">${options(CATEGORIES, x.verdict === 'completer' ? f.categorie : x.categorie)}</select></label>
      <p class="alerte-saisie bloquant" id="iaErreur" role="alert" hidden></p>
      <p class="actions"><button class="bouton" type="submit">Valider</button> <button class="bouton secondaire" type="button" id="iaPasser">Passer</button> <button class="bouton secondaire" type="button" id="iaArreter">Arrêter</button></p></form>`;
    dlg.scrollTop = 0;
    $('#iaPasser').onclick = () => { i++; afficher(); };
    $('#iaArreter').onclick = () => dlg.close();
    $('#fIA').onsubmit = async (ev) => {
      ev.preventDefault();
      const d = new FormData(ev.target), boutons = dlg.querySelectorAll('button');
      boutons.forEach((b) => { b.disabled = true; });
      const md = ecrireFiche(etat.brut.explications, { id: c.id, titre: nom(c), statut: d.get('statut'), categorie: d.get('categorie'), texte: String(d.get('texte')), manuel: !!f?.manuel });
      if (await enregistrer('explications', md, `Raison proposée par IA et validée : ${c.id}`, () => { etat.brut.explications = md; })) { ecrites++; i++; afficher(); return; }
      boutons.forEach((b) => { b.disabled = false; });
      $('#iaErreur').textContent = $('#toast').textContent; $('#iaErreur').hidden = false;
    };
  };
  afficher();
}
const STATUTS_NOMS = Object.fromEntries(Object.entries(STATUTS).map(([k, v]) => [k, v.libelle]));

function vueTendances() {
  const { pivots, expl } = etat.d;
  const P = persFiltrees();
  const e = etat.filtreEnergie, s = etat.filtreStatut;
  const met = METEO_TENDANCE[e], voirMet = !!met && voirMeteo();
  const liste = pivots.filter((p) => (!e || p.cle === e) && (!s || p.statutCle === s));
  const fond = expl.fiches.filter((f) => /tendance/i.test(f.section));
  const compte = (k) => pivots.filter((p) => (!e || p.cle === e) && p.statutCle === k).length;
  main.innerHTML = `
    <h1>Tendances et points de bascule</h1>
    <div class="filtres">
      <div class="bascule defile-h" role="group" aria-label="Énergie" id="fEnergie"><button data-e="" aria-pressed="${!e}">Toutes</button>${Object.entries(ENERGIES).map(([k, v]) => `<button data-e="${k}" aria-pressed="${k === e}">${k === 'maison' ? 'Maison' : v.nom}</button>`).join('')}</div>
      <div class="bascule" role="group" aria-label="Statut"><button data-s="" aria-pressed="${!s}">Tous</button>${Object.entries(STATUTS).map(([k, v]) => `<button data-s="${k}" aria-pressed="${s === k}">${v.libelle} (${compte(k)})</button>`).join('')}</div>
    </div>
    ${e ? carte(`${ENERGIES[e].nom} : relevés et normale du mois`, zone('gPivot', 300) + '<p class="note">Trait plein : par 30 jours. Tirets gris : médiane du même mois les autres années. Points : rouge à expliquer, orange clair expliqué.' + (voirMet ? ` Tirets verts (axe de droite) : ${met[0] === 'dj' ? 'degrés-jours (plus haut = plus froid)' : 'heures de soleil'}.` : '') + '</p>' + (met && etat.d.meteo ? `<p class="actions">${boutonMeteo()}</p>` : '') + (voirMet ? aide('aide-meteo', 'Courbe météo : comment lire') : '')) : ''}
    ${aide('aide-point-de-bascule')}
    <p class="actions"><button class="bouton" id="ajoutEvt">Ajouter un événement</button> <button class="bouton secondaire" id="iaNouveaux">IA : expliquer les points (${pointsIA(false).length})</button> <button class="bouton secondaire" id="iaTout">Réinterpréter tout</button></p>
    ${carte(`Points de bascule et événements (${liste.length})`, listePivots(liste) + aide('aide-statuts'))}
    ${fond.length ? carte('Tendances de fond', fond.map((f) => `<div class="pivot"><div class="p-tete"><strong>${esc(f.titre.replace(/^tendance-/, '').replace(/-/g, ' '))}</strong> ${statutBadge(f.statut)}</div>${mdEnHtml(f.texte)}</div>`).join('')) : ''}`;
  $('#fEnergie button[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  $('#fEnergie').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { etat.filtreEnergie = b.dataset.e; rendre(); } };
  $('#iaNouveaux').onclick = () => lancerIA(false);
  $('#iaTout').onclick = () => lancerIA(true);
  $('#ajoutEvt').onclick = () => editerFiche({ cle: e || 'maison', mois: etat.d.pers.at(-1).mois, nouveau: true });
  main.querySelector('.filtres .bascule[aria-label="Statut"]').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { etat.filtreStatut = b.dataset.s; rendre(); } };
  if (e) {
    lierMeteo();
    const tous = etat.d.pers;
    const v = P.map((p) => C.par30(p, e));
    const normale = P.map((p) => { const a = tous.filter((q) => q.mois.slice(5) === p.mois.slice(5) && q.mois !== p.mois && q[e] != null).map((q) => C.par30(q, e)).sort((x, y) => x - y); const n = a.length; return n >= 2 ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; });
    graphique($('#gPivot'), { labels: P.map(libPer), unite: ENERGIES[e].unite + ' / 30 j', series: [
      { cle: e, nom: ENERGIES[e].nom, data: v },
      { nom: 'Normale du mois', couleur: getComputedStyle(document.documentElement).getPropertyValue('--ink-2').trim(), data: normale, tirets: true },
      ...pointsExplication(e, P, v),
      ...(voirMet ? [{ nom: met[1], unite: met[2], axe: 'y2', tirets: true, couleur: couleur('6'), data: P.map((p) => C.par30(p, met[0])) }] : [])] });
  }
}

// ---------- Saisie ----------
const SOURCES = { auto: 'Auto', photo: 'Photo', manuel: 'Manuel' };
const lireNombre = (v) => { const t = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.'); if (!t) return null; const x = +t; return Number.isFinite(x) ? x : NaN; };
const moisAvant = (date) => { const y = +date.slice(0, 4), m = +date.slice(5, 7); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const CHAMPS_SAISIE = [
  ['gaz_m3', 'Index gaz (m³)', 'index'], ['eau_m3', 'Index eau (m³)', 'index'],
  ['elec_jour', 'Index jour (kWh)', 'ancien'], ['elec_nuit', 'Index nuit (kWh)', 'ancien'],
  ['import_hp', 'Import heures pleines (kWh)', 'numerique'], ['import_hc', 'Import heures creuses (kWh)', 'numerique'],
  ['export_hp', 'Export heures pleines (kWh)', 'numerique'], ['export_hc', 'Export heures creuses (kWh)', 'numerique'],
  ['solaire_toit', 'Solaire toit (kWh, sur la période)', 'periode'], ['solaire_arriere', 'Solaire arrière (kWh, sur la période)', 'periode'],
  ['voiture', 'Voiture (kWh, sur la période)', 'periode']
];
const lireSources = (t) => Object.fromEntries(String(t || '').split(';').filter(Boolean).map((x) => x.split(':')));

function vueSaisie() {
  const k = K(), brut = etat.brut, rows = brut.releves.slice().sort((x, y) => (x.date < y.date ? -1 : 1));
  const corr = etat.saisieMode === 'corriger';
  if (!etat.form || etat.formMode !== etat.saisieMode + (corr ? etat.saisieDate : '')) {
    if (corr) {
      etat.saisieDate ||= rows.at(-1).date;
      const r = rows.find((x) => x.date === etat.saisieDate) || rows.at(-1);
      etat.form = Object.fromEntries(['date', ...CHAMPS_SAISIE.map((c) => c[0]), 'remarque'].map((c) => [c, String(r[c] ?? '').replace('.', ',')]));
      etat.src = lireSources(r.sources);
    } else {
      const b = brut.brouillon;
      const auj = new Date().toISOString().slice(0, 10);
      etat.form = b?.form ? { ...b.form } : { date: rows.some((x) => x.date === auj) ? '' : auj };
      etat.src = b?.src ? { ...b.src } : {};
    }
    etat.formMode = etat.saisieMode + (corr ? etat.saisieDate : '');
  }
  const F = etat.form;
  const date = F.date || '';
  const numerique = date >= k.compteur_depuis, ancien = date <= k.compteur_depuis;
  const visibles = CHAMPS_SAISIE.filter(([, , t]) => (t === 'ancien' ? ancien : t === 'numerique' ? numerique : true));
  const champ = ([c, lib]) => `<div class="champ"><label for="s-${c}">${lib}</label><div class="ligne-champ">
      <input id="s-${c}" data-c="${c}" inputmode="decimal" autocomplete="off" value="${esc(F[c] ?? '')}">
      <select data-src="${c}" aria-label="Source de ${lib}">${Object.entries(SOURCES).map(([sk, sl]) => `<option value="${sk}" ${(etat.src[c] || 'manuel') === sk ? 'selected' : ''}>${sl}</option>`).join('')}</select></div></div>`;
  const anneesCouts = brut.couts.slice().sort((x, y) => +y.annee - +x.annee);
  main.innerHTML = `
    <h1>Saisie</h1>
    <div class="bascule" role="group" aria-label="Mode" id="sMode"><button data-m="nouveau" aria-pressed="${!corr}">Nouveau relevé</button><button data-m="corriger" aria-pressed="${corr}">Corriger un relevé</button></div>
    ${!brut.ecrivable ? `<p class="bandeau-int">${brut.demo ? 'Démo' : 'Dossier local'} : rien n'est enregistré dans le dépôt.</p>` : ''}
    ${carte(corr ? 'Corriger un relevé' : 'Nouveau relevé', `
      ${corr ? `<label class="champ">Relevé à corriger <select id="sDate">${rows.slice().reverse().map((r) => `<option value="${r.date}" ${r.date === etat.saisieDate ? 'selected' : ''}>${dateFR(r.date)}</option>`).join('')}</select></label>`
        : `<ol class="etapes">
          <li><strong>Automatique</strong> : arrivera avec la collecte des modules (phase D). <button class="bouton petit secondaire" disabled>Récupérer</button></li>
          <li><strong>Photo</strong> : la lecture automatique d'une photo n'est pas encore disponible ; pour un index lu sur une photo, choisissez la source « Photo ».</li>
          <li><strong>Manuel</strong> : le reste, à la main. Tout champ reste modifiable.</li></ol>
          ${brut.brouillon?.form ? `<p class="note">Brouillon repris (enregistré le ${esc(brut.brouillon.maj || '')}).</p>` : ''}`}
      <div class="grille-saisie">
        <div class="champ"><label for="s-date">Date du relevé</label><input id="s-date" data-c="date" type="date" value="${esc(date)}"></div>
        ${visibles.map(champ).join('')}
        <div class="champ large"><label for="s-remarque">Remarque</label><input id="s-remarque" data-c="remarque" value="${esc(F.remarque || '')}" placeholder="ex. vacances du 2 au 16"></div>
      </div>
      <div id="apercu"></div>
      <p class="actions">${corr ? '<button class="bouton" id="sCorriger">Enregistrer la correction</button> <button class="bouton secondaire danger" id="sSupprimer">Supprimer ce relevé</button>'
        : '<button class="bouton" id="sValider">Valider le relevé</button> <button class="bouton secondaire" id="sBrouillon">Garder en brouillon</button>'}</p>`)}
    ${carte('Coûts annuels', `<p class="note">Factures annuelles en € TTC, saisies à la main.</p>
      <div class="defile"><table class="couts"><thead><tr><th>Année</th><th>Gaz €</th><th>Électricité €</th><th>Eau €</th><th>Remarque</th></tr></thead><tbody>
      ${anneesCouts.map((c, i) => `<tr data-i="${i}"><td><input data-k="annee" inputmode="numeric" value="${esc(c.annee)}" size="5"></td><td><input data-k="gaz_eur" inputmode="decimal" value="${esc(c.gaz_eur || '')}" size="7"></td><td><input data-k="elec_eur" inputmode="decimal" value="${esc(c.elec_eur || '')}" size="7"></td><td><input data-k="eau_eur" inputmode="decimal" value="${esc(c.eau_eur || '')}" size="7"></td><td><input data-k="remarque" value="${esc(c.remarque || '')}"></td></tr>`).join('')}
      </tbody></table></div>
      <p class="actions"><button class="bouton secondaire" id="cAjout">Ajouter une année</button> <button class="bouton" id="cEnreg">Enregistrer les coûts</button></p>`)}`;

  $('#sMode').onclick = (e) => { const b = e.target.closest('button'); if (b) { etat.saisieMode = b.dataset.m; rendre(); } };
  if (corr) $('#sDate').onchange = (e) => { etat.saisieDate = e.target.value; rendre(); };
  main.querySelectorAll('[data-c]').forEach((el) => el.addEventListener('input', () => {
    const c = el.dataset.c; F[c] = el.value;
    if (c !== 'date' && c !== 'remarque') { etat.src[c] ||= 'manuel'; }
    if (c === 'date' && ((el.value >= k.compteur_depuis) !== numerique || (el.value <= k.compteur_depuis) !== ancien)) return rendre();
    apercu();
  }));
  main.querySelectorAll('[data-src]').forEach((el) => el.addEventListener('change', () => { etat.src[el.dataset.src] = el.value; apercu(); }));

  // Ligne de releves.csv issue du formulaire. base = relevé précédent.
  function ligne() {
    const avant = rows.filter((r) => r.date < F.date && (!corr || r.date !== etat.saisieDate));
    const base = C.normaliserReleves(avant).at(-1);
    const n = Object.fromEntries(CHAMPS_SAISIE.map(([c]) => [c, lireNombre(F[c])]));
    let jour = n.elec_jour, nuit = n.elec_nuit;
    if (numerique && !ancien && base) {
      if (n.import_hp != null && n.export_hp != null) jour = +(base.elec_jour + n.import_hp - n.export_hp).toFixed(2);
      if (n.import_hc != null && n.export_hc != null) nuit = +(base.elec_nuit + n.import_hc - n.export_hc).toFixed(2);
    }
    const src = Object.entries(etat.src).filter(([c, v]) => v !== 'manuel' && F[c] !== '' && F[c] != null && visibles.some((x) => x[0] === c)).map(([c, v]) => `${c}:${v}`).join(';');
    const types = new Set(visibles.filter(([c]) => F[c]).map(([c]) => etat.src[c] || 'manuel'));
    const r = { date: F.date, mois_ref: F.date ? moisAvant(F.date) : '', source: types.size === 1 ? [...types][0] : types.size ? 'mixte' : 'manuel', remarque: (F.remarque || '').trim(), sources: src };
    for (const [c] of CHAMPS_SAISIE) r[c] = n[c] == null || Number.isNaN(n[c]) ? '' : String(n[c]);
    if (jour != null) r.elec_jour = String(jour);
    if (nuit != null) r.elec_nuit = String(nuit);
    if (!numerique) for (const c of ['import_hp', 'import_hc', 'export_hp', 'export_hc']) r[c] = '';
    return { r, base, n };
  }

  function controles() {
    const { r, base, n } = ligne();
    const al = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(F.date || '')) al.push(['bloquant', 'Date manquante.']);
    if (!corr && rows.some((x) => x.date === F.date)) al.push(['bloquant', 'Un relevé existe déjà à cette date : utilisez « Corriger un relevé ».']);
    if (corr && F.date !== etat.saisieDate && rows.some((x) => x.date === F.date)) al.push(['bloquant', 'Un autre relevé existe déjà à cette date.']);
    for (const [c, lib] of CHAMPS_SAISIE) if (Number.isNaN(n[c])) al.push(['bloquant', `${lib} : nombre invalide.`]);
    const jours = base && F.date ? Math.round((new Date(F.date) - new Date(base.date)) / 864e5) : null;
    if (base && jours != null && jours > 0 && (jours < k.jours_min || jours > k.jours_max)) al.push(['info', `Période de ${jours} jours : ce relevé sera exclu des pics et creux.`]);
    if (base && n.gaz_m3 != null && n.gaz_m3 < base.gaz_m3) al.push(['attention', 'L’index gaz recule par rapport au relevé précédent.']);
    if (base && n.eau_m3 != null && n.eau_m3 < base.eau_m3) al.push(['attention', 'L’index eau recule par rapport au relevé précédent.']);
    if (Object.entries(etat.src).some(([c, v]) => v === 'photo' && F[c])) al.push(['info', 'Des valeurs viennent d’une photo : vérifiez-les avant de valider.']);
    return { r, base, jours, al };
  }

  function apercu() {
    const { r, base, jours, al } = controles();
    let html = '';
    if (base) {
      const d = (c) => (C.num(r[c]) != null && base[c] != null ? C.num(r[c]) - base[c] : null);
      const res = d('elec_jour') != null && d('elec_nuit') != null ? d('elec_jour') + d('elec_nuit') : null;
      const sol = C.num(r.solaire_toit) == null && C.num(r.solaire_arriere) == null ? null : (C.num(r.solaire_toit) || 0) + (C.num(r.solaire_arriere) || 0);
      const mai = res == null ? null : res - (C.num(r.voiture) || 0) + (sol || 0);
      html = `<div class="apercu"><div><span>Jours depuis le ${dateFR(base.date)}</span><strong>${jours ?? '–'}</strong></div>
        <div><span>Index jour</span><strong>${f2(C.num(r.elec_jour))}</strong></div><div><span>Index nuit</span><strong>${f2(C.num(r.elec_nuit))}</strong></div>
        <div><span>Gaz consommé</span><strong>${f1(d('gaz_m3'))} m³</strong></div><div><span>Eau consommée</span><strong>${f1(d('eau_m3'))} m³</strong></div>
        <div><span>Conso maison</span><strong>${f0(mai)} kWh${mai != null && jours > 0 ? ` <small>(${f0((mai / jours) * 30)} / 30 j)</small>` : ''}</strong></div></div>`;
    }
    html += al.map(([t, m]) => `<p class="alerte-saisie ${t}"><span aria-hidden="true">${t === 'info' ? 'i' : '!'}</span> ${esc(m)}</p>`).join('');
    $('#apercu').innerHTML = html;
    return al;
  }
  apercu();

  const colonnes = () => { const h = brut.entetesReleves.slice(); if (!h.includes('sources')) h.push('sources'); return h; };
  // Recalcule les index jour/nuit des relevés numériques qui suivent (ils dépendent du précédent).
  const rechainer = (liste) => {
    liste.sort((x, y) => (x.date < y.date ? -1 : 1));
    for (let i = 1; i < liste.length; i++) {
      const r = liste[i], p = liste[i - 1];
      if (r.date <= k.compteur_depuis || C.num(r.import_hp) == null) continue;
      r.elec_jour = String(+(C.num(p.elec_jour) + C.num(r.import_hp) - (C.num(r.export_hp) || 0)).toFixed(2));
      r.elec_nuit = String(+(C.num(p.elec_nuit) + (C.num(r.import_hc) || 0) - (C.num(r.export_hc) || 0)).toFixed(2));
    }
    return liste;
  };
  const sauverReleves = async (liste, msg) => {
    const cols = colonnes();
    const texte = toCSV(liste, cols);
    return enregistrer('releves', texte, msg, () => { brut.releves = liste; brut.entetesReleves = cols; etat.form = null; etat.formMode = null; });
  };

  if (corr) $('#sCorriger').onclick = async () => {
    const al = apercu(); if (al.some((a) => a[0] === 'bloquant')) return toast('Corrigez les erreurs avant d’enregistrer.', true);
    const { r } = ligne();
    const liste = rechainer(rows.filter((x) => x.date !== etat.saisieDate).concat([{ ...rows.find((x) => x.date === etat.saisieDate), ...r }]));
    if (await sauverReleves(liste, `Correction du relevé du ${etat.saisieDate}`)) { etat.saisieDate = r.date; rendre(); toast(`Correction du relevé du ${dateFR(r.date)} enregistrée.`); }
  };
  if (corr) $('#sSupprimer').onclick = () => {
    const dlg = $('#dlg'), d = etat.saisieDate;
    dlg.innerHTML = `<form method="dialog" class="form"><h2>Supprimer le relevé du ${dateFR(d)} ?</h2>
      <p>La ligne est retirée de releves.csv (un commit : elle reste récupérable dans l'historique du dépôt). Les index jour/nuit des relevés suivants sont recalculés.</p>
      <p class="actions"><button class="bouton danger-plein" value="ok">Supprimer</button> <button class="bouton secondaire" value="annuler">Annuler</button></p></form>`;
    dlg.onclose = async () => {
      if (dlg.returnValue !== 'ok') return;
      const liste = rechainer(rows.filter((x) => x.date !== d));
      if (await sauverReleves(liste, `Suppression du relevé du ${d}`)) { etat.saisieDate = ''; rendre(); toast(`Relevé du ${dateFR(d)} supprimé.`); }
    };
    dlg.showModal();
  };
  else {
    $('#sValider').onclick = async () => {
      const al = apercu(); if (al.some((a) => a[0] === 'bloquant')) return toast('Corrigez les erreurs avant de valider.', true);
      const { r } = ligne();
      if (!(await sauverReleves(rechainer(rows.concat([r])), `Relevé du ${r.date}`))) return;
      if (brut.brouillon) await enregistrer('brouillon', 'null\n', 'Brouillon vidé après validation', () => { brut.brouillon = null; etat.form = null; etat.formMode = null; });
      toast(`Relevé du ${dateFR(r.date)} enregistré.${brut.ecrivable ? '' : ' (démo : non enregistré dans le dépôt)'}`);
    };
    $('#sBrouillon').onclick = async () => {
      const b = { form: { ...F }, src: { ...etat.src }, maj: new Date().toLocaleString('fr-BE') };
      await enregistrer('brouillon', JSON.stringify(b, null, 2) + '\n', 'Brouillon de relevé', () => { brut.brouillon = b; });
    };
  }

  const lireCouts = () => [...main.querySelectorAll('table.couts tbody tr')].map((tr) => Object.fromEntries([...tr.querySelectorAll('input')].map((i) => [i.dataset.k, i.value.trim().replace(',', '.')])));
  $('#cAjout').onclick = () => {
    const tb = main.querySelector('table.couts tbody');
    const an = Math.max(new Date().getFullYear() - 1, ...brut.couts.map((c) => +c.annee + 1).filter(Number.isFinite));
    tb.insertAdjacentHTML('afterbegin', `<tr><td><input data-k="annee" inputmode="numeric" value="${an}" size="5"></td><td><input data-k="gaz_eur" inputmode="decimal" size="7"></td><td><input data-k="elec_eur" inputmode="decimal" size="7"></td><td><input data-k="eau_eur" inputmode="decimal" size="7"></td><td><input data-k="remarque"></td></tr>`);
    tb.querySelector('input[data-k="gaz_eur"]').focus();
  };
  $('#cEnreg').onclick = async () => {
    const liste = lireCouts().filter((c) => /^\d{4}$/.test(c.annee));
    if (new Set(liste.map((c) => c.annee)).size !== liste.length) return toast('Deux lignes pour la même année.', true);
    if (liste.some((c) => ['gaz_eur', 'elec_eur', 'eau_eur'].some((x) => c[x] && !Number.isFinite(+c[x])))) return toast('Un montant n’est pas un nombre.', true);
    liste.sort((x, y) => +x.annee - +y.annee);
    const texte = toCSV(liste, ['annee', 'gaz_eur', 'elec_eur', 'eau_eur', 'remarque']);
    await enregistrer('couts', texte, 'Coûts annuels', () => { brut.couts = liste; });
  };
}

const CONST_CHAMPS = [
  ['kwh_m3', 'Gaz : kWh par m³', 'n', 'Pouvoir calorifique de la facture (11,27).'],
  ['base_dj', 'Base des degrés-jours (°C)', 'n', 'Standard belge : 16,5 °C.'],
  ['jours_min', 'Relevé le plus court pour les pics et creux (jours)', 'n', 'En dessous, le relevé est exclu des pics et creux.'],
  ['jours_max', 'Relevé le plus long pour les pics et creux (jours)', 'n', 'Au-dessus, le relevé est exclu.'],
  ['seuil_meteo', 'Seuil des propositions météo (%)', 'n', 'Écart de soleil ou de degrés-jours, par rapport aux autres années, à partir duquel la météo est proposée comme raison (20 %).'],
  ['arriere_depuis', 'Panneaux arrière comptés depuis', 'month', 'Mise en service.'],
  ['compteur_depuis', 'Compteur numérique depuis le', 'date', 'Après cette date : import/export HP et HC, index jour/nuit recalculés.']
];

// ---------- Export CSV pour Numbers ----------
const EXPORTS = {
  releves: {
    nom: 'Relevés',
    lignes: () => { const pers = new Map(etat.d.pers.map((p) => [p.date, p])); return etat.d.releves.map((r) => ({ ...r, p: pers.get(r.date) || {} })); },
    colonnes: [
      ['Date relevé', (r) => r.date], ['Année', (r) => +r.mois_ref.slice(0, 4)], ['Mois', (r) => +r.mois_ref.slice(5, 7)], ['Jours', (r) => r.p.jours],
      ['Index gaz (m³)', (r) => r.gaz_m3, 3], ['Index eau (m³)', (r) => r.eau_m3, 3], ['Index élec jour (kWh)', (r) => r.elec_jour], ['Index élec nuit (kWh)', (r) => r.elec_nuit],
      ['Import HP (kWh)', (r) => r.import_hp], ['Import HC (kWh)', (r) => r.import_hc], ['Export HP (kWh)', (r) => r.export_hp], ['Export HC (kWh)', (r) => r.export_hc],
      ['Solaire toit (kWh)', (r) => r.solaire_toit], ['Solaire arrière (kWh)', (r) => r.solaire_arriere], ['Voiture (kWh)', (r) => r.voiture],
      ['Conso gaz (m³)', (r) => r.p.gaz, 3], ['Conso gaz (kWh)', (r) => r.p.gaz_kwh], ['Conso eau (m³)', (r) => r.p.eau, 3],
      ['Réseau net (kWh)', (r) => r.p.reseau], ['Conso maison (kWh)', (r) => r.p.maison],
      ['Degrés-jours', (r) => r.p.dj, 1], ['Soleil (h)', (r) => r.p.soleil, 1], ['Remarque', (r) => r.remarque]
    ]
  },
  annees: {
    nom: 'Par année',
    lignes: () => {
      const par = new Map();
      for (const [cle, liste] of [['a', etat.d.annees], ['c', etat.d.couts], ['o', etat.d.officielles]])
        for (const x of liste) par.set(+x.annee, { a: {}, c: {}, o: {}, ...par.get(+x.annee), [cle]: x });
      return [...par].sort((x, y) => x[0] - y[0]).map(([annee, x]) => ({ annee, ...x }));
    },
    colonnes: [
      ['Année', (x) => x.annee], ['Jours couverts', (x) => x.a.jours],
      ['Gaz (m³)', (x) => x.a.gaz, 1], ['Gaz (kWh)', (x) => x.a.gaz_kwh, 0], ['Eau (m³)', (x) => x.a.eau, 1],
      ['Réseau net (kWh)', (x) => x.a.reseau, 0], ['Conso maison (kWh)', (x) => x.a.maison, 0], ['Voiture (kWh)', (x) => x.a.voiture, 0], ['Solaire (kWh)', (x) => x.a.solaire, 0],
      ['Coût gaz (€)', (x) => C.num(x.c.gaz_eur)], ['Coût élec (€)', (x) => C.num(x.c.elec_eur)], ['Coût eau (€)', (x) => C.num(x.c.eau_eur)],
      ['Jours officiels', (x) => C.num(x.o.jours)], ['Gaz officiel (m³)', (x) => C.num(x.o.gaz_m3)], ['Élec officielle (kWh)', (x) => C.num(x.o.elec_total_kwh)]
    ]
  },
  meteo: {
    nom: 'Météo par jour',
    lignes: () => etat.brut.meteo || [],
    colonnes: [
      ['Date', (m) => m.date], ['Temp. moyenne (°C)', (m) => C.num(m.temp_moy)], ['Temp. min (°C)', (m) => C.num(m.temp_min)], ['Temp. max (°C)', (m) => C.num(m.temp_max)],
      ['Degrés-jours', (m) => C.num(m.dj)], ['Soleil (h)', (m) => C.num(m.soleil_h)], ['Rayonnement (W/m²)', (m) => C.num(m.rayonnement_wm2)]
    ]
  }
};
function exporter(cle) {
  const x = EXPORTS[cle], lignes = x.lignes();
  if (!lignes.length) return toast('Aucune donnée à exporter.', true);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csvTableur(lignes, x.colonnes)], { type: 'text/csv;charset=utf-8' }));
  a.download = `conso32i-${etat.d.demo ? 'demo-' : ''}${cle}-${C.iso(new Date())}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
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
          <li>Permissions › Repository › <em>Contents</em> : <strong>Read and write</strong> (lecture seule suffit pour consulter, mais pas pour saisir ou modifier les raisons).</li>
          <li>Copier le jeton ici. Il reste dans ce navigateur (stockage local) et n'est envoyé qu'à api.github.com.</li>
        </ol>
      </details>`)}
    ${carte('Interprétation par IA', `
      <form id="fIACle" class="form"><label>Clé Gemini <input name="cle" type="password" value="${esc(lireCleIA())}" autocomplete="off"></label>
        <p class="actions"><button class="bouton" type="submit">Enregistrer la clé</button> <button class="bouton secondaire" type="button" id="iaOublier">Oublier la clé</button></p></form>
      <p class="note">Clé à créer sur <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a>. Elle reste dans ce navigateur et n’est envoyée qu’à Google. Boutons dans l’écran Tendances.</p>
      <p class="note">Envoyé à Google : les consommations par mois, la météo et les points détectés. « Réinterpréter tout » envoie aussi le texte de vos explications. Jamais envoyés : le jeton GitHub, les index, les coûts et les remarques des relevés.</p>`)}
    ${etat.brut ? carte('Constantes', `<form id="fConst" class="form">
      ${CONST_CHAMPS.map(([cle, lib, type, aideTxt]) => `<label>${lib} <input name="${cle}" ${type === 'n' ? 'inputmode="decimal"' : `type="${type}"`} value="${esc(type === 'n' ? String(K()[cle]).replace('.', ',') : K()[cle])}" required><small>${aideTxt}</small></label>`).join('')}
      <p class="actions"><button class="bouton" type="submit">Enregistrer et recalculer</button> <button class="bouton secondaire" type="button" id="constDefaut">Valeurs par défaut</button></p></form>`) : ''}
    ${etat.brut ? carte('Météo IRM', `<p>${etat.brut.meteo?.length ? `Dernier jour reçu : <strong>${dateFR(etat.brut.meteo.at(-1).date)}</strong> (${etat.brut.meteo.length} jours).` : 'Aucune donnée météo pour l’instant.'}</p>
      <p class="note">Mise à jour automatique chaque matin par GitHub Actions, station IRM d’Ernage (Gembloux). Les jours manquants sont rattrapés automatiquement. Données IRM/KMI, licence CC BY 4.0.</p>
      <p class="actions"><a class="bouton secondaire" href="https://github.com/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}/actions/workflows/meteo.yml" target="_blank" rel="noopener">Mettre à jour maintenant</a></p><p class="note">Ouvre GitHub : bouton « Run workflow ». Rechargez l’app une minute après.</p>`) : ''}
    ${etat.d?.releves ? carte('Export pour Numbers', `<p class="actions">${Object.entries(EXPORTS).map(([k, x]) => `<button class="bouton secondaire" type="button" data-export="${k}">${x.nom}</button>`).join(' ')}</p>
      <p class="note">Fichiers CSV à ouvrir dans Numbers (région France ou Belgique) : point-virgule, virgule décimale, dates JJ/MM/AAAA.</p>`) : ''}
    ${etat.d?.expl ? carte('Aide', Object.entries(etat.d.expl.aides).map(([k, t]) => `<h3>${esc(k.replace(/^aide-/, '').replace(/-/g, ' '))}</h3>${mdEnHtml(t)}`).join('')) : ''}`;
  $('#fCfg').onsubmit = (ev) => { ev.preventDefault(); const f = new FormData(ev.target); Object.assign(etat.cfg, Object.fromEntries(['owner', 'repo', 'branch', 'token'].map((k) => [k, String(f.get(k)).trim()])), { mode: '' }); ecrireConfig(etat.cfg); location.hash = 'accueil'; demarrer(); };
  $('#fIACle').onsubmit = (ev) => { ev.preventDefault(); ecrireCleIA(String(new FormData(ev.target).get('cle')).trim()); toast(lireCleIA() ? 'Clé enregistrée dans ce navigateur.' : 'Clé effacée.'); };
  $('#iaOublier').onclick = () => { ecrireCleIA(''); $('#fIACle').elements.cle.value = ''; toast('Clé effacée.'); };
  if (etat.brut) {
    const sauver = (obj) => enregistrer('constantes', JSON.stringify(obj, null, 2) + '\n', 'Constantes', () => { etat.brut.constantes = obj; });
    $('#fConst').onsubmit = (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target), obj = {};
      for (const [cle, lib, type] of CONST_CHAMPS) {
        const v = String(f.get(cle)).trim();
        if (type === 'n') { const x = lireNombre(v); if (x == null || Number.isNaN(x)) return toast(`${lib} : nombre invalide.`, true); obj[cle] = x; } else obj[cle] = v;
      }
      if (obj.jours_min >= obj.jours_max) return toast('La borne basse doit être plus petite que la borne haute.', true);
      sauver(obj);
    };
    $('#constDefaut').onclick = () => sauver({ ...CONSTANTES });
  }
  main.querySelectorAll('[data-export]').forEach((b) => { b.onclick = () => exporter(b.dataset.export); });
  $('#demo').onclick = () => { etat.cfg.mode = 'demo'; ecrireConfig(etat.cfg); location.hash = 'accueil'; demarrer(); };
  $('#oublier').onclick = () => { effacerConfig(); etat.cfg = lireConfig(); etat.d = null; location.hash = 'accueil'; rendre(); };
}

demarrer();
