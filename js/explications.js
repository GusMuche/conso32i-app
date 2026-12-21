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
