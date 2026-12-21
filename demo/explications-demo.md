# Explications (démo)

_Fichier de démonstration : les fiches ci-dessous sont fictives._

## Aide : comment lire l'app

### aide-conso-maison
Conso maison = électricité nette prise au réseau − recharge de la voiture + production solaire (toit et arrière). C'est ce que la maison a réellement utilisé, quelle que soit l'origine du courant.

### aide-par-30-jours
Les relevés ne tombent pas toujours le même jour. Pour comparer deux périodes, chaque consommation est ramenée à 30 jours : valeur du relevé ÷ nombre de jours × 30.

### aide-point-de-bascule
Un point de bascule est un relevé nettement différent de la normale du même mois les autres années (pic ou creux), ou le début d'un nouveau niveau durable (palier). Comparer au même mois évite de prendre l'hiver pour un changement. Les relevés de moins de 25 ou plus de 35 jours sont exclus des pics et creux.

### aide-statuts
- **Expliqué** : la cause est connue et confirmée.
- **Piste plausible** : une cause probable existe (remarque d'un relevé, événement connu) mais n'est pas confirmée.
- **À chercher** : aucune cause connue pour l'instant.

### aide-gaz-kwh
Le gaz est relevé en m³ et converti en kWh à 11,27 kWh/m³ pour être comparé à l'électricité.

### aide-compteur-numerique
Depuis novembre 2026, le compteur numérique donne l'import et l'export en heures pleines (HP) et heures creuses (HC). Les index jour et nuit sont recalculés : index précédent + import − export.

### aide-degres-jours
Les degrés-jours mesurent le froid d'une période (base 16,5 °C, standard belge). Le ratio kWh de gaz par degré-jour sépare l'effet de la météo de celui du comportement ou de l'isolation.

### aide-meteo
Courbe en tirets (axe de droite) : heures de soleil ou degrés-jours mesurés par l'IRM à Ernage (Gembloux), ramenés à 30 jours. Moins de soleil = moins de production solaire = plus d'électricité prise au réseau. Plus de degrés-jours = plus froid = plus de gaz. Quand un pic ou un creux va avec un écart de soleil ou de froid d'au moins 20 % par rapport aux mêmes dates des autres années, l'app propose une raison « Météo », à vérifier et valider. Le bouton « Masquer la météo » retire les courbes.

---

## Tendances de fond

### tendance-demo-solaire-arriere
id: solaire-2026-07
statut: explique
categorie: solaire
maj: 2026-12-01

Exemple : mise en service d'une seconde installation solaire. Sa production s'ajoute au solaire total.

---

## Points de bascule

### Exemple : eau, pic d'été
id: eau-2024-06
statut: explique
categorie: travaux
maj: 2026-12-01

Exemple de cause confirmée : remplissage d'une piscine.

### Exemple : électricité maison
id: maison-2025-01
statut: piste
categorie: appareil
maj: 2026-12-01

Exemple de piste : chauffage d'appoint utilisé pendant une vague de froid.
