// Interprétation par IA (Google Gemini, clé personnelle gardée dans le navigateur).
import { par30 } from './calc.js';
import { CATEGORIES } from './explications.js';

const CLE = 'conso32i.ia';
export const lireCleIA = () => localStorage.getItem(CLE) || '';
export const ecrireCleIA = (c) => (c ? localStorage.setItem(CLE, c) : localStorage.removeItem(CLE));

// Modèle principal, puis modèles de secours si le premier est occupé, trop lent ou retiré.
export const MODELES = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.1-flash-lite'];
export const DELAI = 40; // secondes par essai
export const LOT = 6; // points par demande : une grosse demande dépasse le délai
const PAUSE = 8; // secondes avant de réessayer les modèles occupés
const OCCUPE = 'service occupé';

const VERDICTS = ['nouveau', 'garder', 'completer', 'contredire'];
const SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      id: { type: 'STRING' },
      verdict: { type: 'STRING', enum: VERDICTS },
      categorie: { type: 'STRING', enum: Object.keys(CATEGORIES) },
      texte: { type: 'STRING' },
      motif: { type: 'STRING' }
    },
    required: ['id', 'verdict', 'categorie', 'texte', 'motif']
  }
};

// Chiffres mensuels ramenés à 30 jours. Ni index, ni remarques, ni jeton.
const COLONNES = ['maison', 'voiture', 'solaire', 'reseau', 'gaz', 'eau', 'soleil', 'soleil_ref', 'dj', 'dj_ref'];
function chiffres(pers) {
  const arrondi = (v) => (v == null ? '' : Math.round(v * 10) / 10);
  return [['mois', 'jours', ...COLONNES].join(','), ...pers.map((p) => [p.mois, p.jours, ...COLONNES.map((c) => arrondi(par30(p, c)))].join(','))].join('\n');
}

// points : [{ id, detections: [{ type, valeur, reference, ecart_pct }], explication? }]
export function construireDemande({ pers, points, constantes }) {
  return `Tu analyses la consommation d'énergie d'une maison en Belgique. Réponds en français simple.

Données par mois, ramenées à 30 jours (kWh ; gaz et eau en m³ ; soleil en heures ; dj = degrés-jours, plus haut = plus froid ; _ref = moyenne des mêmes dates les autres années ; vide = inconnu) :
${chiffres(pers)}

Règles : maison = réseau − voiture + solaire. Le réseau est net (peut être négatif). Panneaux arrière depuis ${constantes.arriere_depuis}. Compteur numérique depuis ${constantes.compteur_depuis}.

Points à traiter (id = énergie-année-mois) :
${JSON.stringify(points)}

Pour chaque point, renvoie un seul objet avec le même id :
- verdict : "nouveau" si le point n'a pas d'explication ; sinon "garder" (les chiffres ne la contredisent pas), "completer" (un fait chiffré utile manque) ou "contredire" (les chiffres la contredisent).
- texte : la raison proposée, 1 à 3 phrases, avec les chiffres utiles. Pour "completer", reprends l'explication existante en entier et ajoute le fait. Pour "garder", laisse vide.
- motif : une phrase qui justifie le verdict par les chiffres.
Les explications existantes viennent de l'habitant : un fait qu'il rapporte (travaux, piscine, appareil) n'est pas contredit par la seule absence de preuve.
N'invente aucun événement. Si les chiffres ne suffisent pas, dis-le et indique quoi vérifier.`;
}

// Garde seulement les réponses utilisables : id demandé, verdict et catégorie connus.
export function nettoyer(reponse, points) {
  if (!Array.isArray(reponse)) throw new Error('réponse illisible');
  const attendus = new Map(points.map((p) => [p.id, p]));
  const out = [];
  for (const r of reponse) {
    const p = attendus.get(r?.id);
    if (!p) continue;
    const texte = String(r.texte || '').trim();
    const verdict = !p.explication ? 'nouveau' : r.verdict === 'nouveau' ? 'completer' : r.verdict;
    if (!VERDICTS.includes(verdict) || (verdict !== 'garder' && !texte)) continue;
    attendus.delete(r.id);
    out.push({ id: r.id, verdict, texte, motif: String(r.motif || '').trim(), categorie: Object.hasOwn(CATEGORIES, r.categorie) ? r.categorie : 'autre' });
  }
  if (!out.length) throw new Error('réponse vide');
  return out;
}

async function appeler(modele, cle, demande, signal) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modele}:generateContent`, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cle },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: demande }] }], generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, thinkingConfig: { thinkingLevel: 'low' } } })
  });
  if (!r.ok) {
    const e = (await r.json().catch(() => null))?.error;
    if (r.status === 401 || r.status === 403 || e?.details?.some((d) => d.reason === 'API_KEY_INVALID'))
      throw Object.assign(new Error('Clé Gemini refusée. Vérifiez-la dans Réglages.'), { definitif: true });
    throw new Error(r.status === 429 ? 'quota atteint' : r.status >= 500 ? OCCUPE : `erreur ${r.status}`);
  }
  const parts = (await r.json()).candidates?.[0]?.content?.parts || [];
  return JSON.parse(parts.filter((p) => !p.thought).map((p) => p.text || '').join(''));
}

const attendre = (ms, signal) => new Promise((ok, non) => {
  const t = setTimeout(ok, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); non(new Error('annulé')); }, { once: true });
});

// Un essai, arrêté par le délai ou par le bouton Annuler.
async function essayer(modele, { cle, demande, points, signal, delai }) {
  const ctl = new AbortController(), arreter = () => ctl.abort();
  signal.addEventListener('abort', arreter);
  const t = setTimeout(arreter, delai * 1000);
  try {
    return nettoyer(await appeler(modele, cle, demande, ctl.signal), points);
  } catch (e) {
    if (signal.aborted || e.definitif) throw e;
    throw new Error(ctl.signal.aborted ? 'délai dépassé' : e instanceof TypeError ? 'connexion impossible' : e instanceof SyntaxError ? 'réponse illisible' : e.message);
  } finally {
    clearTimeout(t); signal.removeEventListener('abort', arreter);
  }
}

// Un lot : chaque modèle à tour de rôle, puis un second essai pour ceux qui étaient occupés.
async function interpreterLot(modeles, options) {
  const echecs = new Map();
  for (const tour of [1, 2]) {
    const liste = tour === 1 ? modeles : modeles.filter((m) => echecs.get(m) === OCCUPE);
    if (tour === 2 && liste.length) { options.suivi('Service occupé, nouvel essai dans quelques secondes…'); await attendre(options.pause * 1000, options.signal); }
    for (const modele of liste) {
      options.suivi(`Demande envoyée à ${modele}…`);
      try { return { modele, propositions: await essayer(modele, options) }; } catch (e) {
        if (options.signal.aborted || e.definitif) throw e;
        echecs.set(modele, e.message);
      }
    }
  }
  throw new Error(`L’IA n’a pas répondu (${[...echecs].map(([m, e]) => `${m} : ${e}`).join(' ; ')}). Réessayez plus tard.`);
}

// Envoie les points par lots. Si un lot échoue, les propositions déjà reçues sont gardées (arret = raison).
export async function interpreter({ cle, demande, points, signal, suivi = () => {}, delai = DELAI, pause = PAUSE }) {
  const propositions = [], total = Math.ceil(points.length / LOT);
  let modeles = MODELES;
  for (let n = 0; n < total; n++) {
    const lot = points.slice(n * LOT, (n + 1) * LOT);
    try {
      const r = await interpreterLot(modeles, { cle, demande: demande(lot), points: lot, signal, delai, pause, suivi: (t) => suivi(`Lot ${n + 1} sur ${total}. ${t}`) });
      propositions.push(...r.propositions.map((x) => ({ ...x, modele: r.modele })));
      // Le modèle qui vient de répondre passe en premier pour les lots suivants.
      modeles = [r.modele, ...MODELES.filter((m) => m !== r.modele)];
    } catch (e) {
      if (signal.aborted || !propositions.length) throw e;
      return { propositions, arret: e.message };
    }
  }
  return { propositions };
}
