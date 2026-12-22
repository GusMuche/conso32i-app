# Conso32i

App web de suivi de l'électricité, du gaz et de l'eau d'une maison (Belgique).

- **Code et interface publics** (ce dépôt, publié sur GitHub Pages).
- **Données privées** : elles vivent dans un dépôt GitHub privé, lu depuis le navigateur avec un jeton *fine-grained* en lecture seule. Sans jeton, la page n'affiche qu'une démo avec des données fictives.

## Utilisation

1. Ouvrir la page, aller dans **Réglages**.
2. Créer un jeton sur <https://github.com/settings/personal-access-tokens/new> : accès au seul dépôt de données, permission *Contents* en lecture seule.
3. Coller le jeton et enregistrer. Il est gardé dans le stockage local du navigateur et n'est envoyé qu'à `api.github.com`.

Avec la permission *Contents* en **Read and write**, l'app enregistre directement dans le dépôt de données (un commit par action) : nouveau relevé, brouillon, correction, coûts annuels, raisons des points de bascule et événements ajoutés, constantes.

Options d'adresse : `?demo` force la démo ; `?donnees=<url>` lit un dossier de données servi en local (prototype, ex. `python3 -m http.server` à la racine des deux dépôts puis `?donnees=../conso32i-datas/`).

## Interprétation par IA (facultatif)

Clé [Google AI Studio](https://aistudio.google.com/apikey) à coller dans Réglages (gardée dans le navigateur). Écran Tendances : « IA » propose une raison pour les points sans explication, « Réinterpréter tout » revoit aussi les explications existantes. Rien n'est écrit sans validation. Modèles et délai : `js/ia.js`.

## Export pour Numbers

Réglages › « Export pour Numbers » : relevés, par année (avec coûts) et météo, en CSV (point-virgule, virgule décimale, dates JJ/MM/AAAA). Ouvrir le fichier dans Numbers, région France ou Belgique.

## Données attendues (dépôt privé)

- `data/releves.csv` (obligatoire) : `date, mois_ref, source, gaz_m3, eau_m3, elec_jour, elec_nuit, import_hp, import_hc, export_hp, export_hc, solaire_toit, solaire_arriere, voiture, remarque`. Gaz, eau et index jour/nuit sont cumulés ; import/export, solaire et voiture sont des valeurs de la période.
- `data/couts.csv` : `annee, gaz_eur, elec_eur, eau_eur, remarque` (factures annuelles saisies à la main).
- `data/constantes.json` (facultatif) : `kwh_m3`, `base_dj`, `jours_min`, `jours_max`, `arriere_depuis` (AAAA-MM), `compteur_depuis` (AAAA-MM-JJ).
- `data/brouillon.json` (facultatif) : relevé en cours de saisie.
- Colonne `sources` de `releves.csv` (facultative) : source des champs non manuels, ex. `gaz_m3:photo;voiture:auto`.
- `data/meteo.csv` (facultatif) : météo IRM par jour (`date, temp_moy, temp_min, temp_max, dj, soleil_h, rayonnement_wm2`), écrite chaque jour par GitHub Actions dans le dépôt de données. Sert aux courbes de soleil et de degrés-jours, au gaz par degré-jour et aux propositions de raisons météo (à valider).
- `data/conso_officielles.csv` : consommations annuelles officielles (référence 2016–2018).
- `explications-tendances.md` : textes d'aide et fiches des points de bascule.

## Calculs

Recalculés dans le navigateur, rien n'est stocké : jours entre relevés, réseau net (Δ jour + Δ nuit), conso maison (réseau − voiture + solaire), gaz en kWh (11,27 kWh/m³), valeurs ramenées à 30 jours, cumuls par année civile au prorata des jours, points de bascule (`js/pivots.js`).

## Structure

`index.html`, `css/style.css`, `js/` (modules ES sans étape de build), `vendor/chart.umd.min.js` (Chart.js 4.6.3, licence MIT), `demo/` (fichier d'explications fictif).
