// Données fictives pour la page publique : mêmes colonnes que releves.csv, valeurs inventées.
import { iso } from './calc.js';

function alea(graine) { let s = graine >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export function genererDemo() {
  const r = alea(32);
  const bruit = (a) => 1 + (r() - 0.5) * 2 * a;
  const saison = (m) => Math.cos(((m - 0.5) / 12) * 2 * Math.PI); // +1 en janvier, −1 en juillet
  const soleil = (m) => Math.max(0.12, Math.sin(((m - 2.5) / 12) * 2 * Math.PI) * 0.5 + 0.5);
  const lignes = [];
  let gaz = 41200, eau = 512, jour = 31800, nuit = 27400;
  const debut = Date.UTC(2021, 10, 3);
  const auj = new Date();
  let d = new Date(debut);
  lignes.push({ date: iso(d), source: 'demo', gaz_m3: gaz, eau_m3: eau, elec_jour: jour, elec_nuit: nuit, remarque: 'Relevé de départ (démo)' });
  let prec = d;
  for (let k = 1; ; k++) {
    d = new Date(Date.UTC(2021, 10 + k, 1 + Math.floor(r() * 7)));
    if (d > auj) break;
    const jours = Math.round((d - prec) / 86400000);
    const m = new Date(prec.getTime() + (jours / 2) * 86400000).getUTCMonth() + 1;
    const f = jours / 30;
    const dGaz = Math.max(4, (95 + 85 * saison(m)) * bruit(0.15) * f);
    const dEau = 5.5 * bruit(0.25) * f;
    const dMaison = (380 + 110 * saison(m)) * bruit(0.12) * f;
    const avecSolaire = d >= new Date(Date.UTC(2022, 11, 1));
    const avecArriere = d >= new Date(Date.UTC(2026, 6, 15));
    const toit = avecSolaire ? 720 * soleil(m) * bruit(0.2) * f : null;
    const arriere = avecArriere ? 160 * soleil(m) * bruit(0.2) * f : null;
    const voiture = avecSolaire ? 520 * bruit(0.25) * f : null;
    const reseau = dMaison + (voiture || 0) - (toit || 0) - (arriere || 0);
    const numerique = d >= new Date(Date.UTC(2026, 10, 1));
    const l = { date: iso(d), source: 'demo', remarque: '' };
    gaz += dGaz; eau += dEau;
    l.gaz_m3 = +gaz.toFixed(2); l.eau_m3 = +eau.toFixed(2);
    if (numerique) {
      const sol = (toit || 0) + (arriere || 0);
      const exp = sol * 0.55, imp = reseau + exp;
      l.import_hp = +(imp * 0.35).toFixed(1); l.import_hc = +(imp * 0.65).toFixed(1);
      l.export_hp = +(exp * 0.8).toFixed(1); l.export_hc = +(exp * 0.2).toFixed(1);
      jour += l.import_hp - l.export_hp; nuit += l.import_hc - l.export_hc;
    } else {
      jour += reseau * 0.25; nuit += reseau * 0.75;
    }
    l.elec_jour = +jour.toFixed(1); l.elec_nuit = +nuit.toFixed(1);
    l.solaire_toit = toit == null ? '' : Math.round(toit);
    l.solaire_arriere = arriere == null ? '' : Math.round(arriere);
    l.voiture = voiture == null ? '' : Math.round(voiture);
    lignes.push(l);
    prec = d;
  }
  const couts = [2022, 2023, 2024, 2025].map((a) => ({ annee: String(a), gaz_eur: String(Math.round(1400 * bruit(0.2))), elec_eur: String(Math.round(1100 * bruit(0.2))), eau_eur: '' }));
  const officielles = [2016, 2017, 2018].map((a) => ({ annee: String(a), jours: '365', gaz_m3: String(Math.round(1250 * bruit(0.1))), elec_jour_kwh: String(Math.round(1600 * bruit(0.1))), elec_nuit_kwh: String(Math.round(2100 * bruit(0.1))) }))
    .map((o) => ({ ...o, elec_total_kwh: String(+o.elec_jour_kwh + +o.elec_nuit_kwh) }));
  // Météo fictive : température et soleil saisonniers, avec du bruit.
  const meteo = [];
  for (let t = Date.UTC(2021, 9, 1); t < auj.getTime() - 86400000; t += 86400000) {
    const j = new Date(t), m = j.getUTCMonth() + 1;
    const temp = 10.5 + 7.5 * -saison(m) + (r() - 0.5) * 8;
    meteo.push({ date: iso(j), temp_moy: temp.toFixed(1), dj: Math.max(0, 16.5 - temp).toFixed(1), soleil_h: Math.max(0, 9 * soleil(m) * (r() * 1.4)).toFixed(1) });
  }
  return { meteo, releves: lignes.map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v == null ? '' : String(v)]))), couts, officielles };
}
