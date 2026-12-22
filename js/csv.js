// Lecture et écriture CSV simples (séparateur virgule, guillemets doubles).
export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v !== '')) rows.push(row);
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

export function toCSV(objs, cols) {
  const esc = (v) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  return [cols.join(','), ...objs.map((o) => cols.map((c) => esc(o[c])).join(','))].join('\n') + '\n';
}

// CSV pour Numbers ou Excel en région française ou belge : point-virgule, virgule décimale, dates JJ/MM/AAAA, UTF-8 avec BOM.
// colonnes : [titre, (objet) => valeur, décimales].
export function csvTableur(objs, colonnes) {
  const cellule = (v, dec) => {
    if (v == null || v === '') return '';
    if (typeof v === 'number') return String(+v.toFixed(dec ?? 2)).replace('.', ',');
    const t = String(v).replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1').replace(/\s*[\r\n]+\s*/g, ' ');
    return /[";]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  const lignes = [colonnes.map(([titre]) => cellule(titre)), ...objs.map((o) => colonnes.map(([, val, dec]) => cellule(val(o), dec)))];
  return '\uFEFF' + lignes.map((l) => l.join(';')).join('\r\n') + '\r\n';
}
