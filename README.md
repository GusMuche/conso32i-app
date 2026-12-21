# Conso32i

App web de suivi de l'électricité, du gaz et de l'eau d'une maison (Belgique).

- **Code et interface publics** (ce dépôt, publié sur GitHub Pages).
- **Données privées** : elles vivent dans un dépôt GitHub privé, lu depuis le navigateur avec un jeton *fine-grained* en lecture seule. Sans jeton, la page n'affiche qu'une démo avec des données fictives.

## Utilisation

1. Ouvrir la page, aller dans **Réglages**.
2. Créer un jeton sur <https://github.com/settings/personal-access-tokens/new> : accès au seul dépôt de données, permission *Contents* en lecture seule.
3. Coller le jeton et enregistrer. Il est gardé dans le stockage local du navigateur et n'est envoyé qu'à `api.github.com`.

Options d'adresse : `?demo` force la démo ; `?donnees=<url>` lit un dossier de données servi en local (prototype, ex. `python3 -m http.server` à la racine des deux dépôts puis `?donnees=../conso32i-datas/`).

## Données attendues (dépôt privé)

- `data/releves.csv` (obligatoire) : `date, mois_ref, source, gaz_m3, eau_m3, elec_jour, elec_nuit, import_hp, import_hc, export_hp, export_hc, solaire_toit, solaire_arriere, voiture, remarque`. Gaz, eau et index jour/nuit sont cumulés ; import/export, solaire et voiture sont des valeurs de la période.
- `data/couts.csv` : `annee, gaz_eur, elec_eur, eau_eur`.
- `data/conso_officielles.csv` : consommations annuelles officielles (référence 2016–2018).
- `explications-tendances.md` : textes d'aide et fiches des points de bascule.

## Calculs

Recalculés dans le navigateur, rien n'est stocké : jours entre relevés, réseau net (Δ jour + Δ nuit), conso maison (réseau − voiture + solaire), gaz en kWh (11,27 kWh/m³), valeurs ramenées à 30 jours, cumuls par année civile au prorata des jours, points de bascule (`js/pivots.js`).

## Structure

`index.html`, `css/style.css`, `js/` (modules ES sans étape de build), `vendor/chart.umd.min.js` (Chart.js 4.6.3, licence MIT), `demo/` (fichier d'explications fictif).
