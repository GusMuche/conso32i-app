// Lecture du fichier explications-tendances.md (format décrit en tête du fichier).
export function lireExplications(md) {
  const aides = {}, fiches = [];
  let section = '';
  const blocs = [];
  let cur = null;
  for (const ligne of (md || '').split(/\r?\n/)) {
    if (/^## /.test(ligne)) { section = ligne.slice(3).trim(); cur = null; continue; }
    if (/^### /.test(ligne)) { cur = { titre: ligne.slice(4).trim(), section, lignes: [] }; blocs.push(cur); continue; }
    if (/^---\s*$/.test(ligne)) { cur = null; continue; }
    if (cur) cur.lignes.push(ligne);
  }
  for (const b of blocs) {
    const champs = {};
    let i = 0;
    while (i < b.lignes.length && !b.lignes[i].trim()) i++;
    while (i < b.lignes.length && /^[a-z_]+:\s/.test(b.lignes[i])) {
      const [, k, v] = b.lignes[i].match(/^([a-z_]+):\s*(.*)$/);
      champs[k] = v.trim(); i++;
    }
    const texte = b.lignes.slice(i).join('\n').trim();
    if (champs.id) fiches.push({ ...champs, titre: b.titre, section: b.section, texte });
    else if (/^aide/i.test(b.section) || /^aide-/.test(b.titre)) aides[b.titre] = texte;
  }
  return { aides, fiches };
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/`(.+?)`/g, '<code>$1</code>');

// Markdown minimal : paragraphes, listes à puces, gras, italique, code.
export function mdEnHtml(md) {
  const out = [];
  let liste = null, para = [];
  const fin = () => { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } if (liste) { out.push('<ul>' + liste.join('') + '</ul>'); liste = null; } };
  for (const l of (md || '').split(/\r?\n/)) {
    if (/^\s*[-*] /.test(l)) { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } (liste ||= []).push('<li>' + inline(l.replace(/^\s*[-*] /, '')) + '</li>'); }
    else if (!l.trim()) fin();
    else { if (liste) { out.push('<ul>' + liste.join('') + '</ul>'); liste = null; } para.push(l.trim()); }
  }
  fin();
  return out.join('');
}

export const STATUTS = {
  explique: { libelle: 'Expliqué', icone: '✓', classe: 'ok' },
  piste: { libelle: 'Piste plausible', icone: '?', classe: 'piste' },
  'a-chercher': { libelle: 'À chercher', icone: '!', classe: 'chercher' }
};
// Statuts produits par pivots.js -> clés du fichier.
export const statutDe = (s) => ({ 'Expliqué': 'explique', 'Piste': 'piste', 'À chercher': 'a-chercher' }[s] || s);

export const CATEGORIES = { appareil: 'Appareil', absence: 'Absence', meteo: 'Météo', travaux: 'Travaux', voiture: 'Voiture', solaire: 'Solaire', compteur: 'Compteur', autre: 'Autre' };

// Repère le bloc « ### titre » qui porte « id: <id> » : [début, fin[ en index de lignes.
function bloc(lignes, id) {
  for (let i = 0; i < lignes.length; i++) {
    if (!/^### /.test(lignes[i])) continue;
    let j = i + 1;
    while (j < lignes.length && !/^(### |## |---\s*$)/.test(lignes[j])) j++;
    if (lignes.slice(i + 1, j).some((l) => l.trim() === `id: ${id}`)) return [i, j];
    i = j - 1;
  }
  return null;
}

function texteFiche(f) {
  const champs = ['id', 'statut', 'categorie', 'maj'].map((k) => `${k}: ${f[k]}`);
  if (f.manuel) champs.push('manuel: oui');
  return [`### ${f.titre}`, ...champs, '', ...(f.texte ? [f.texte.trim().replace(/^(#{1,6} |---)/gm, '\\$1'), ''] : [])];
}

// Crée ou remplace une fiche. Une nouvelle fiche va à la fin de la section « Points de bascule ».
export function ecrireFiche(md, fiche) {
  const lignes = (md || '').replace(/\s+$/, '').split(/\r?\n/);
  const f = { ...fiche, maj: new Date().toISOString().slice(0, 10) };
  const b = bloc(lignes, f.id);
  if (b) {
    lignes.splice(b[0], b[1] - b[0], ...texteFiche(f));
  } else {
    let s = lignes.findIndex((l) => /^## Points de bascule/i.test(l));
    if (s < 0) { lignes.push('', '---', '', '## Points de bascule', ''); s = lignes.length - 2; }
    let fin = s + 1;
    while (fin < lignes.length && !/^(## |---\s*$)/.test(lignes[fin])) fin++;
    while (fin > s + 1 && !lignes[fin - 1].trim()) fin--;
    lignes.splice(fin, 0, '', ...texteFiche(f));
  }
  return lignes.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s*$/, '\n');
}

export function supprimerFiche(md, id) {
  const lignes = (md || '').split(/\r?\n/);
  const b = bloc(lignes, id);
  if (b) lignes.splice(b[0], b[1] - b[0]);
  return lignes.join('\n').replace(/\n{3,}/g, '\n\n');
}
