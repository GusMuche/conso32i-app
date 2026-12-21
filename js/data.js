// Accès aux données : dépôt privé GitHub (jeton), dossier local (prototype) ou démo.
import { parseCSV } from './csv.js';

const CLE = 'conso32i.config';
const DEFAUT = { owner: 'GusMuche', repo: 'conso32i-datas', branch: 'main', token: '', mode: '', kwhParM3: 11.27 };

export function lireConfig() {
  try { return { ...DEFAUT, ...JSON.parse(localStorage.getItem(CLE) || '{}') }; } catch { return { ...DEFAUT }; }
}
export function ecrireConfig(cfg) { localStorage.setItem(CLE, JSON.stringify(cfg)); }
export function effacerConfig() { localStorage.removeItem(CLE); }

// Fichiers lus dans le dépôt de données. Seul releves.csv est obligatoire.
const FICHIERS = {
  releves: 'data/releves.csv',
  couts: 'data/couts.csv',
  officielles: 'data/conso_officielles.csv',
  explications: 'explications-tendances.md'
};

async function lireGithub(cfg, chemin) {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${chemin}?ref=${encodeURIComponent(cfg.branch)}`;
  const r = await fetch(url, { headers: { Accept: 'application/vnd.github.raw+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28' }, cache: 'no-store' });
  if (r.status === 404) return null;
  if (r.status === 401) throw new Error('Jeton refusé par GitHub (expiré ou invalide).');
  if (r.status === 403) throw new Error('Accès refusé : le jeton n’a pas le droit de lire ce dépôt, ou la limite de requêtes est atteinte.');
  if (!r.ok) throw new Error(`GitHub a répondu ${r.status} pour ${chemin}.`);
  return r.text();
}

async function lireLocal(base, chemin) {
  const r = await fetch(base.replace(/\/?$/, '/') + chemin, { cache: 'no-store' });
  return r.ok ? r.text() : null;
}

async function charger(lire, origine) {
  const [releves, couts, officielles, explications] = await Promise.all(Object.values(FICHIERS).map((f) => lire(f)));
  if (releves == null) throw new Error(`Fichier ${FICHIERS.releves} introuvable (${origine}).`);
  return {
    origine,
    releves: parseCSV(releves),
    couts: couts ? parseCSV(couts) : [],
    officielles: officielles ? parseCSV(officielles) : [],
    explications: explications || ''
  };
}

export async function chargerDonnees(cfg) {
  const params = new URLSearchParams(location.search);
  const local = params.get('donnees');
  if (local) return charger((f) => lireLocal(local, f), 'dossier local');
  if (cfg.mode === 'demo' || params.has('demo')) {
    const { genererDemo } = await import('./demo.js');
    const md = await lireLocal('demo', 'explications-demo.md');
    return { ...genererDemo(), explications: md || '', origine: 'démo', demo: true };
  }
  if (!cfg.token) return null;
  return charger((f) => lireGithub(cfg, f), `${cfg.owner}/${cfg.repo}`);
}
