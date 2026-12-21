// Calculs : relevés -> périodes, répartition par jour, cumul par mois et par année.
// Règles (plan §3.3) :
//  - gaz, eau, elec_jour, elec_nuit sont des index cumulés ;
//  - import/export HP/HC, solaire toit/arrière et voiture sont des valeurs de la période ;
//  - compteur numérique : index jour = précédent + import HP − export HP, nuit = précédent + import HC − export HC ;
//  - réseau net = Δ jour + Δ nuit ; maison = réseau − voiture + solaire (toit + arrière) ;
//  - gaz en kWh = m³ × 11,27.

export const CHAMPS = ['gaz', 'gaz_kwh', 'eau', 'jour', 'nuit', 'reseau', 'maison', 'voiture', 'solaire',
  'solaire_toit', 'solaire_arriere', 'import_hp', 'import_hc', 'export_hp', 'export_hc'];

const DAY = 86400000;
export const num = (v) => {
  if (v == null || v === '') return null;
  const x = typeof v === 'number' ? v : +String(v).replace(',', '.');
  return Number.isFinite(x) ? x : null;
};
export const toDate = (s) => new Date(s + 'T00:00:00Z');
export const iso = (d) => d.toISOString().slice(0, 10);
// Mois couvert par un relevé : le mois qui précède sa date (règle EOMONTH(date;-1) du tableur).
const moisPrecedent = (date) => { const y = +date.slice(0, 4), m = +date.slice(5, 7); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };

export function normaliserReleves(rows) {
  const out = rows
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date || ''))
    .map((r) => ({
      date: r.date, source: r.source || 'manuel',
      mois_ref: /^\d{4}-\d{2}$/.test(r.mois_ref || '') ? r.mois_ref : moisPrecedent(r.date),
      gaz_m3: num(r.gaz_m3), eau_m3: num(r.eau_m3), elec_jour: num(r.elec_jour), elec_nuit: num(r.elec_nuit),
      import_hp: num(r.import_hp), import_hc: num(r.import_hc), export_hp: num(r.export_hp), export_hc: num(r.export_hc),
      solaire_toit: num(r.solaire_toit), solaire_arriere: num(r.solaire_arriere), voiture: num(r.voiture),
      remarque: r.remarque || ''
    }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  // Index jour/nuit recalculés pour le compteur numérique quand ils manquent.
  for (let i = 1; i < out.length; i++) {
    const r = out[i], p = out[i - 1];
    const numerique = r.import_hp != null || r.import_hc != null;
    r.numerique = numerique;
    if (numerique) {
      if (r.elec_jour == null && p.elec_jour != null) r.elec_jour = p.elec_jour + (r.import_hp || 0) - (r.export_hp || 0);
      if (r.elec_nuit == null && p.elec_nuit != null) r.elec_nuit = p.elec_nuit + (r.import_hc || 0) - (r.export_hc || 0);
    }
  }
  return out;
}

// Contrôles de cohérence (plan §7 phase A) : index qui reculent, doublons, périodes anormales.
export function controler(releves) {
  const alertes = [];
  for (let i = 1; i < releves.length; i++) {
    const r = releves[i], p = releves[i - 1];
    if (r.date === p.date) alertes.push({ date: r.date, texte: 'Deux relevés à la même date.' });
    for (const [c, nom] of [['gaz_m3', 'gaz'], ['eau_m3', 'eau']])
      if (r[c] != null && p[c] != null && r[c] < p[c]) alertes.push({ date: r.date, texte: `Index ${nom} qui recule (${p[c]} → ${r[c]}).` });
  }
  return alertes;
}

export function periodes(releves, kwhParM3 = 11.27) {
  const out = [];
  for (let i = 1; i < releves.length; i++) {
    const r = releves[i], p = releves[i - 1];
    const jours = Math.round((toDate(r.date) - toDate(p.date)) / DAY);
    if (jours <= 0) continue;
    const d = (c) => (r[c] != null && p[c] != null ? r[c] - p[c] : null);
    const jour = d('elec_jour'), nuit = d('elec_nuit');
    const reseau = jour != null && nuit != null ? jour + nuit : null;
    const st = r.solaire_toit, sa = r.solaire_arriere;
    const solaire = st == null && sa == null ? null : (st || 0) + (sa || 0);
    const voiture = r.voiture;
    const maison = reseau == null ? null : reseau - (voiture || 0) + (solaire || 0);
    const gaz = d('gaz_m3');
    out.push({
      debut: p.date, date: r.date, jours, mois: r.mois_ref, numerique: !!r.numerique, source: r.source, remarque: r.remarque,
      gaz, gaz_kwh: gaz == null ? null : gaz * kwhParM3, eau: d('eau_m3'), jour, nuit, reseau, maison, voiture, solaire,
      solaire_toit: st, solaire_arriere: sa,
      import_hp: r.import_hp, import_hc: r.import_hc, export_hp: r.export_hp, export_hc: r.export_hc
    });
  }
  return out;
}

export const par30 = (p, champ) => (p[champ] == null ? null : (p[champ] / p.jours) * 30);

// Somme d'un champ sur [debut, fin[ en répartissant chaque période uniformément sur ses jours.
export function somme(pers, champ, debut, fin) {
  const a = toDate(debut), b = toDate(fin);
  let tot = 0, couvert = 0, vu = false;
  for (const p of pers) {
    const pa = toDate(p.debut), pb = toDate(p.date);
    const o = Math.min(b, pb) - Math.max(a, pa);
    if (o <= 0) continue;
    const jo = o / DAY;
    couvert += jo;
    if (p[champ] == null) continue;
    vu = true;
    tot += (p[champ] / p.jours) * jo;
  }
  return { valeur: vu ? tot : null, jours: Math.round(couvert) };
}

export function parAnnee(pers) {
  if (!pers.length) return [];
  const y0 = +pers[0].debut.slice(0, 4), y1 = +pers[pers.length - 1].date.slice(0, 4);
  const fin = pers[pers.length - 1].date;
  const out = [];
  for (let y = y0; y <= y1; y++) {
    const a = `${y}-01-01`, b = `${y + 1}-01-01`;
    const ligne = { annee: y };
    let jours = 0;
    for (const c of CHAMPS) { const s = somme(pers, c, a, b); ligne[c] = s.valeur; jours = Math.max(jours, s.jours); }
    ligne.jours = jours;
    ligne.complete = jours >= 365;
    ligne.enCours = b > fin && a <= fin;
    if (jours > 0) out.push(ligne);
  }
  return out;
}

// Depuis le 1er janvier jusqu'au dernier relevé, comparé à la même période l'an dernier.
// annee (facultatif) : année passée, vue en entier (1er janvier → 31 décembre), comparée à l'année d'avant.
export function depuisJanvier(pers, annee = null) {
  if (!pers.length) return null;
  const der = pers[pers.length - 1].date;
  const passee = annee != null && annee < +der.slice(0, 4);
  const fin = passee ? `${annee + 1}-01-01` : der;
  const y = passee ? annee : +der.slice(0, 4);
  const finPrec = passee ? `${y}-01-01` : (y - 1) + fin.slice(4);
  const res = { fin, annee: y, passee, champs: {} };
  for (const c of CHAMPS) {
    const cur = somme(pers, c, `${y}-01-01`, fin), prec = somme(pers, c, `${y - 1}-01-01`, finPrec);
    res.champs[c] = { valeur: cur.valeur, precedent: prec.valeur, jours: cur.jours, joursPrec: prec.jours };
  }
  return res;
}

// Filtre des périodes selon le sélecteur (12, 24, 36 mois ou tout).
export function filtrer(pers, mois) {
  if (!mois || !pers.length) return pers;
  const fin = toDate(pers[pers.length - 1].date);
  const lim = new Date(Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth() - mois, fin.getUTCDate()));
  return pers.filter((p) => toDate(p.date) > lim);
}

// Regroupement des périodes par 3, 6 ou 12 mois (trimestre, semestre, année civile), selon le mois du relevé.
export function regrouper(pers, pas) {
  if (pas <= 1) return pers;
  const g = new Map();
  for (const p of pers) {
    const y = p.mois.slice(0, 4), m = Math.floor((+p.mois.slice(5) - 1) / pas) * pas + 1;
    const k = `${y}-${String(m).padStart(2, '0')}`;
    const q = g.get(k);
    if (!q) { g.set(k, { ...p, mois: k, pas, nb: 1, dates: [p.date] }); continue; }
    for (const c of [...CHAMPS, 'dj', 'dj_ref', 'soleil', 'soleil_ref']) q[c] = q[c] == null ? p[c] : p[c] == null ? q[c] : q[c] + p[c];
    q.jours += p.jours; q.date = p.date; q.nb++; q.dates.push(p.date);
  }
  return [...g.values()];
}
// Valeur ramenée à la durée du pas : 30 jours pour un mois, 3, 6 ou 12 mois sinon.
export const parPas = (p, champ, pas = 1) => (p[champ] == null ? null : (p[champ] / p.jours) * (pas <= 1 ? 30 : (pas * 365.25) / 12));

// 12 mois avant le dernier relevé, par champ : total et jours réellement couverts (pour les comparateurs).
export function douzeMois(pers) {
  if (!pers.length) return null;
  const fin = pers[pers.length - 1].date, f = toDate(fin), deb = iso(new Date(Date.UTC(f.getUTCFullYear() - 1, f.getUTCMonth(), f.getUTCDate())));
  const champs = {};
  for (const c of CHAMPS) {
    const avec = pers.filter((p) => p[c] != null);
    const s = somme(avec, c, deb, fin);
    champs[c] = { valeur: s.valeur, jours: s.jours };
  }
  return { debut: deb, fin, champs };
}

// Entrée de pivots.js : mêmes noms de colonnes que le tableur d'origine.
export function lignesPivots(pers) {
  return pers.map((p) => ({
    'Date relevé': p.date, 'Mois': p.mois, 'Jours': p.jours, 'Solaire arrière': p.solaire_arriere, 'Remarque': p.remarque,
    'Conso maison': p.maison, 'Voiture': p.voiture, 'Solaire total': p.solaire, 'Réseau net': p.reseau,
    'Gaz (m³)': p.gaz, 'Eau (m³)': p.eau
  }));
}

// ---------- Météo (IRM, data/meteo.csv) ----------
// Index des jours : date -> { dj, soleil }.
export function indexMeteo(rows) {
  const m = new Map();
  for (const r of rows || []) if (/^\d{4}-\d{2}-\d{2}$/.test(r.date || '')) m.set(r.date, { dj: num(r.dj), soleil: num(r.soleil_h) });
  return m;
}

// Somme des degrés-jours et des heures de soleil sur [debut, fin[. null si moins de 90 % des jours connus.
function sommeMeteo(idx, debut, fin) {
  let dj = 0, soleil = 0, nDj = 0, nSol = 0, n = 0;
  for (let t = toDate(debut).getTime(); t < toDate(fin).getTime(); t += DAY) {
    const j = idx.get(iso(new Date(t))); n++;
    if (j?.dj != null) { dj += j.dj; nDj++; }
    if (j?.soleil != null) { soleil += j.soleil; nSol++; }
  }
  return { dj: n && nDj >= 0.9 * n ? (dj / nDj) * n : null, soleil: n && nSol >= 0.9 * n ? (soleil / nSol) * n : null };
}
const decaler = (d, ans) => `${+d.slice(0, 4) + ans}${d.slice(4)}`.replace(/-02-29$/, '-02-28');

// Ajoute à chaque période : dj, soleil (h), et la moyenne des mêmes dates les autres années (dj_ref, soleil_ref).
export function ajouterMeteo(pers, idx) {
  if (!idx.size) return false;
  const annees = [...new Set([...idx.keys()].map((d) => +d.slice(0, 4)))];
  for (const p of pers) {
    Object.assign(p, sommeMeteo(idx, p.debut, p.date));
    const autres = annees.map((a) => a - +p.date.slice(0, 4)).filter((k) => k !== 0)
      .map((k) => sommeMeteo(idx, decaler(p.debut, k), decaler(p.date, k)));
    const moy = (c) => { const v = autres.map((x) => x[c]).filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    p.dj_ref = moy('dj'); p.soleil_ref = moy('soleil');
  }
  return true;
}

// Proposition de raison météo pour un relevé (seuil ±20 % par défaut). null si la météo n'explique pas l'écart.
// sens : +1 si la valeur est au-dessus de la normale, −1 en dessous.
export function raisonMeteo(p, cle, sens, seuil = 20) {
  const ecart = (a, b) => (a == null || b == null || !b ? null : Math.round((a / b - 1) * 100));
  const s = ecart(p.soleil, p.soleil_ref), d = ecart(p.dj, p.dj_ref);
  const h = (x) => Math.round(x);
  if (['reseau', 'solaire', 'maison'].includes(cle) && s != null && Math.abs(s) >= seuil) {
    const moins = s < 0;
    const lien = cle === 'solaire' ? (moins ? sens < 0 : sens > 0) : cle === 'reseau' ? (moins ? sens > 0 : sens < 0) : false;
    if (lien) return { ecart: s, texte: `${moins ? 'Moins' : 'Plus'} de soleil que d'habitude : ${h(p.soleil)} h contre ${h(p.soleil_ref)} h en moyenne les autres années (${s > 0 ? '+' : '−'}${Math.abs(s)} %, IRM). ${cle === 'solaire' ? `La production solaire ${moins ? 'baisse' : 'monte'} en proportion.` : `Les panneaux produisent ${moins ? 'moins' : 'plus'}, la maison ${moins ? 'prend plus' : 'prend moins'} au réseau.`}` };
  }
  if (cle === 'gaz' && d != null && Math.abs(d) >= seuil && Math.sign(d) === sens)
    return { ecart: d, texte: `Période ${d > 0 ? 'plus froide' : 'plus douce'} que d'habitude : ${h(p.dj)} degrés-jours contre ${h(p.dj_ref)} en moyenne les autres années (${d > 0 ? '+' : '−'}${Math.abs(d)} %, IRM).` };
  return null;
}
