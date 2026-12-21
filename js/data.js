// Accès aux données : dépôt privé GitHub (jeton), dossier local (prototype) ou démo.
import { parseCSV } from './csv.js';

const CLE = 'conso32i.config';
const DEFAUT = { owner: 'GusMuche', repo: 'conso32i-datas', branch: 'main', token: '', mode: '' };

export function lireConfig() {
  try { return { ...DEFAUT, ...JSON.parse(localStorage.getItem(CLE) || '{}') }; } catch { return { ...DEFAUT }; }
}
export function ecrireConfig(cfg) { localStorage.setItem(CLE, JSON.stringify(cfg)); }
export function effacerConfig() { localStorage.removeItem(CLE); }

// Fichiers lus dans le dépôt de données. Seul releves.csv est obligatoire.
export const FICHIERS = {
  releves: 'data/releves.csv',
  couts: 'data/couts.csv',
  officielles: 'data/conso_officielles.csv',
  constantes: 'data/constantes.json',
  brouillon: 'data/brouillon.json',
  meteo: 'data/meteo.csv',
  explications: 'explications-tendances.md'
};

const api = (cfg, chemin) => `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${chemin}`;
const entetes = (cfg) => ({ Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28' });
const b64Decode = (b) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\n/g, '')), (c) => c.charCodeAt(0)));
const b64Encode = (t) => { const o = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000)); return btoa(s); };

function erreurGithub(status, chemin, ecriture) {
  if (status === 401) return new Error('Jeton refusé par GitHub (expiré ou invalide).');
  if (status === 403 || (ecriture && status === 404)) return new Error(ecriture ? 'Enregistrement refusé : le jeton doit avoir la permission Contents en « Read and write » sur le dépôt de données.' : 'Accès refusé : le jeton n’a pas le droit de lire ce dépôt, ou la limite de requêtes est atteinte.');
  if (status === 409 || status === 422) return new Error('Le fichier a changé entre-temps (autre appareil ?). Rechargez la page puis recommencez.');
  return new Error(`GitHub a répondu ${status} pour ${chemin}.`);
}

async function lireGithub(cfg, chemin) {
  const r = await fetch(`${api(cfg, chemin)}?ref=${encodeURIComponent(cfg.branch)}`, { headers: entetes(cfg), cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw erreurGithub(r.status, chemin, false);
  const j = await r.json();
  if (j.content == null || j.encoding !== 'base64') {
    // Fichier de plus de 1 Mo : contenu brut.
    const raw = await fetch(`${api(cfg, chemin)}?ref=${encodeURIComponent(cfg.branch)}`, { headers: { ...entetes(cfg), Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' });
    return { texte: await raw.text(), sha: j.sha };
  }
  return { texte: b64Decode(j.content), sha: j.sha };
}

async function lireLocal(base, chemin) {
  const r = await fetch(base.replace(/\/?$/, '/') + chemin, { cache: 'no-store' });
  return r.ok ? { texte: await r.text(), sha: null } : null;
}

const json = (t, defaut) => { try { return t ? JSON.parse(t) : defaut; } catch { return defaut; } };

async function charger(lire, origine, ecrivable) {
  const cles = Object.keys(FICHIERS);
  const lus = await Promise.all(cles.map((k) => lire(FICHIERS[k])));
  const f = Object.fromEntries(cles.map((k, i) => [k, lus[i]]));
  if (f.releves == null) throw new Error(`Fichier ${FICHIERS.releves} introuvable (${origine}).`);
  return {
    origine, ecrivable,
    shas: Object.fromEntries(cles.map((k) => [FICHIERS[k], f[k]?.sha || null])),
    releves: parseCSV(f.releves.texte),
    entetesReleves: f.releves.texte.split(/\r?\n/, 1)[0].replace(/^\uFEFF/, '').split(',').map((h) => h.trim()),
    couts: f.couts ? parseCSV(f.couts.texte) : [],
    officielles: f.officielles ? parseCSV(f.officielles.texte) : [],
    constantes: json(f.constantes?.texte, {}),
    brouillon: json(f.brouillon?.texte, null),
    meteo: f.meteo ? parseCSV(f.meteo.texte) : [],
    explications: f.explications?.texte || ''
  };
}

export async function chargerDonnees(cfg) {
  const params = new URLSearchParams(location.search);
  const local = params.get('donnees');
  if (local) return charger((f) => lireLocal(local, f), 'dossier local', false);
  if (cfg.mode === 'demo' || params.has('demo')) {
    const { genererDemo } = await import('./demo.js');
    const md = await lireLocal('demo', 'explications-demo.md');
    const demo = genererDemo();
    return { ...demo, entetesReleves: Object.keys(demo.releves[0]), constantes: {}, brouillon: null, shas: {}, explications: md?.texte || '', origine: 'démo', demo: true, ecrivable: false };
  }
  if (!cfg.token) return null;
  return charger((f) => lireGithub(cfg, f), `${cfg.owner}/${cfg.repo}`, true);
}

// Écrit un fichier du dépôt de données (un commit). sha = version lue, null pour un nouveau fichier.
export async function ecrireFichier(cfg, chemin, texte, message, sha) {
  const corps = { message, content: b64Encode(texte), branch: cfg.branch };
  if (sha) corps.sha = sha;
  const r = await fetch(api(cfg, chemin), { method: 'PUT', headers: { ...entetes(cfg), 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  if (!r.ok) throw erreurGithub(r.status, chemin, true);
  return (await r.json()).content.sha;
}
