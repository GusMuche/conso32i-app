// Graphiques (Chart.js) : couleurs lues dans les variables CSS, survol avec info-bulle.
const instances = new Map();
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
export const couleur = (cle) => css(`--s-${cle}`) || css('--s-1');
const fmt = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 0 });

// Valeur de chaque moyenne, écrite à droite du graphe, à hauteur de sa ligne.
const fmtMoy = (v) => 'moy. ' + new Intl.NumberFormat('fr-BE', { maximumFractionDigits: Math.abs(v) < 100 ? 1 : 0 }).format(v);
const policeMoy = () => `600 11px ${window.Chart.defaults.font.family}`;
const largeurMoy = (ctx, ds) => { ctx.save(); ctx.font = policeMoy(); const l = Math.max(...ds.map((d) => ctx.measureText(fmtMoy(d.data[0])).width)); ctx.restore(); return Math.ceil(l) + 14; };
const valeursMoy = {
  id: 'valeursMoy',
  afterDatasetsDraw(ch) {
    const { ctx, chartArea: z, scales: { y } } = ch, H = 14;
    const l = ch.data.datasets.filter((d, i) => d.moy && ch.isDatasetVisible(i))
      .map((d) => ({ d, y: y.getPixelForValue(d.data[0]) })).sort((a, b) => a.y - b.y);
    // Moyennes proches : on écarte les textes, sans sortir du graphe.
    l.forEach((e, i) => { e.y = Math.max(e.y, i ? l[i - 1].y + H : z.top + H / 2); });
    for (let i = l.length - 1; i >= 0; i--) l[i].y = Math.min(l[i].y, i < l.length - 1 ? l[i + 1].y - H : z.bottom - H / 2);
    ctx.save();
    ctx.font = policeMoy(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (const e of l) {
      ctx.fillStyle = e.d.borderColor; ctx.fillRect(z.right + 4, e.y - 5, 3, 10);
      ctx.fillStyle = css('--ink'); ctx.fillText(fmtMoy(e.d.data[0]), z.right + 10, e.y);
    }
    ctx.restore();
  }
};

function base(unite) {
  const ink2 = css('--ink-2'), grid = css('--grid'), axe = css('--axe');
  return {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { position: 'top', align: 'start', labels: { color: ink2, boxWidth: 12, boxHeight: 12, usePointStyle: true, pointStyle: 'rectRounded', filter: (it, d) => !d.datasets[it.datasetIndex].moy, sort: (a, b) => a.datasetIndex - b.datasetIndex } },
      tooltip: { callbacks: { label: (c) => `${c.dataset.label} : ${c.parsed.y == null ? '–' : fmt.format(c.parsed.y)} ${unite}` } }
    },
    scales: {
      x: { ticks: { color: ink2, maxRotation: 0, autoSkip: true, autoSkipPadding: 16 }, grid: { display: false }, border: { color: axe } },
      y: { beginAtZero: true, ticks: { color: ink2, callback: (v) => fmt.format(v) }, grid: { color: grid }, border: { display: false }, title: { display: true, text: unite, color: ink2 } }
    }
  };
}

export function graphique(canvas, { type = 'line', labels, series, unite, empile = false, legende = true, onClic = null }) {
  instances.get(canvas)?.destroy();
  const opts = base(unite);
  opts.plugins.legend.display = legende && series.length > 1;
  if (empile) { opts.scales.x.stacked = true; opts.scales.y.stacked = true; }
  const surface = css('--surface');
  const ds = series.map((s) => {
    const c = s.couleur || couleur(s.cle);
    if (s.repere) return { type: 'line', label: s.nom, data: s.data, showLine: false, borderColor: c, backgroundColor: c, pointStyle: s.repere, pointRadius: s.taille || 12, pointHoverRadius: (s.taille || 12) + 2, pointBorderWidth: 3, pointBackgroundColor: c, pointBorderColor: s.repere === 'line' ? c : surface, order: -1 };
    return (s.type || type) === 'bar'
      ? { type: 'bar', label: s.nom, data: s.data, backgroundColor: s.couleurs || c, order: 1, borderColor: surface, borderWidth: empile ? { top: 2 } : 0, borderRadius: 4, borderSkipped: 'start', maxBarThickness: 28, categoryPercentage: 0.8, barPercentage: 0.9 }
      : { type: 'line', label: s.nom, data: s.data, yAxisID: s.axe || 'y', borderColor: c, backgroundColor: c, borderWidth: 2, borderDash: s.tirets ? [5, 4] : [], cubicInterpolationMode: 'monotone', spanGaps: !s.trous,
          pointRadius: s.points || 0, pointHoverRadius: 5, pointBorderColor: surface, pointBorderWidth: 2, pointStyle: s.style || 'circle', showLine: s.ligne !== false };
  });
  // Ligne de moyenne (tirets) de la période affichée, pour chaque série marquée moyenne.
  for (const s of series.filter((x) => x.moyenne)) {
    const v = s.data.filter((x) => x != null);
    if (v.length) ds.push({ type: 'line', label: `Moyenne ${s.nom}`, moy: true, src: series.indexOf(s), data: labels.map(() => v.reduce((a, b) => a + b, 0) / v.length),
      borderColor: s.couleur || couleur(s.cle), borderWidth: 2, borderDash: [2, 3], pointRadius: 0, pointHoverRadius: 0, order: 0 });
  }
  // Place réservée à droite pour les valeurs, avant le deuxième axe éventuel.
  const moys = ds.filter((d) => d.moy);
  if (moys.length) opts.scales.moy = { axis: 'y', position: 'right', weight: 0, grid: { display: false }, border: { display: false }, ticks: { display: false }, afterFit: (a) => { a.width = largeurMoy(a.ctx, moys); } };
  // Deuxième axe (à droite) pour une série d'une autre unité (ex. heures de soleil).
  const s2 = series.find((s) => s.axe === 'y2');
  if (s2) opts.scales.y2 = { position: 'right', weight: 1, beginAtZero: true, grid: { display: false }, border: { display: false }, ticks: { color: css('--ink-2'), callback: (v) => fmt.format(v) }, title: { display: true, text: s2.unite, color: css('--ink-2') } };
  if (s2) opts.plugins.tooltip.callbacks.label = (c) => `${c.dataset.label} : ${c.parsed.y == null ? '–' : fmt.format(c.parsed.y)} ${series[c.datasetIndex]?.unite || unite}`;
  // Masquer une série (clic sur la légende) masque aussi sa moyenne.
  opts.plugins.legend.onClick = (e, it, lg) => {
    window.Chart.defaults.plugins.legend.onClick(e, it, lg);
    const c = lg.chart;
    c.data.datasets.forEach((d, i) => { if (d.moy) c.setDatasetVisibility(i, c.isDatasetVisible(d.src)); });
    c.update();
  };
  if (onClic) opts.onClick = (_, els) => { if (els.length) onClic(els[0].index); };
  const ch = new window.Chart(canvas, { type, data: { labels, datasets: ds }, options: opts, plugins: [valeursMoy] });
  instances.set(canvas, ch);
  return ch;
}

export function toutDetruire() { for (const c of instances.values()) c.destroy(); instances.clear(); }
