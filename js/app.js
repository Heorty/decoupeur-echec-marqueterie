import {
  analyzeQuad,
  bilinearPoint,
  boundingBox,
  centroid,
  nestPiecesOnSheets,
  normalizePoints,
  offsetQuad,
  preparePiece,
  subdivideGrid,
} from './geometry.js';
import {
  buildMdfSvg,
  buildVeneerSheetSvg,
  downloadTextFile,
  downloadZip,
  getTextTransformAttr,
} from './svgExport.js';

const STORAGE_KEY = 'marqueterie_echiquier_state_v3';

const DEFAULT_STATE = {
  boardName: 'demi_plateau_1',
  points: [
    { x: 8, y: 1.5 },
    { x: 288, y: 1.5 },
    { x: 288, y: 141.5 },
    { x: 8, y: 141.5 },
  ],
  mdfPoints: [
    { x: 0, y: 0 },
    { x: 296, y: 0 },
    { x: 296, y: 143 },
    { x: 0, y: 143 },
  ],
  alignMdfMode: 'same-origin',
  cols: 8,
  rows: 4,
  topLeftColor: 'light',
  kerfMdf: 0.0,
  jeuMdf: -0.2,
  marginMdf: 5,
  kerfLight: 0.1,
  kerfDark: 0.1,
  sharedSheetSize: true,
  sheetW: 300,
  sheetH: 200,
  sheetWLight: 300,
  sheetHLight: 200,
  sheetWDark: 300,
  sheetHDark: 200,
  sheetMargin: 5,
  pieceSpacing: 2,
  grainRotation: 0,
  engraveLabels: true,
  engraveMode: 'fill',
  engraveColor: '#0000FF',
  textOrientation: 'normal',
  fontSize: 4,
  mirror: false,
  engraveMdfGrid: true,
  engraveMdfLabel: false,
};

let state = loadState();
let activeTab = 'assembled';
let activeSheetIndex = 0;
let zoom = 1;
let pan = { x: 0, y: 0 };

// Cached computed model for current state
let computed = null;

function cloneDefault() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneDefault();
    const parsed = JSON.parse(raw);
    return {
      ...cloneDefault(),
      ...parsed,
      points: Array.isArray(parsed.points) && parsed.points.length === 4
        ? parsed.points.map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
        : cloneDefault().points,
      mdfPoints: Array.isArray(parsed.mdfPoints) && parsed.mdfPoints.length === 4
        ? parsed.mdfPoints.map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
        : cloneDefault().mdfPoints,
    };
  } catch {
    return cloneDefault();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function sanitizeFilename(name) {
  return (name || 'demi_plateau').trim().replace(/[^a-zA-Z0-9_-]+/g, '_');
}

const fmt = (n, dec = 2) => Number(n).toFixed(dec);

/* =========================================================
   COMPUTE PIPELINE
   ========================================================= */
function computeAll() {
  const normQuad = normalizePoints(state.points);
  const analysis = analyzeQuad(normQuad);

  const normMdf = normalizePoints(state.mdfPoints);
  const mdfAnalysis = analyzeQuad(normMdf);

  const mdfNetOffset = state.kerfMdf + state.jeuMdf;
  const mdfQuad = offsetQuad(state.mdfPoints, mdfNetOffset);

  let gridOnMdfQuad;
  if (state.alignMdfMode === 'center') {
    const mdfBox = boundingBox(mdfQuad);
    const gridBox = boundingBox(normQuad);
    const dx = mdfBox.minX + (mdfBox.width - gridBox.width) / 2;
    const dy = mdfBox.minY + (mdfBox.height - gridBox.height) / 2;
    gridOnMdfQuad = normQuad.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  } else {
    gridOnMdfQuad = state.points.map((p) => ({ x: p.x, y: p.y }));
  }

  const mdfBox = boundingBox(mdfQuad);
  const gridMdfBox = boundingBox(gridOnMdfQuad);
  const mdfGridOverflow =
    gridMdfBox.minX < mdfBox.minX - 1e-4 ||
    gridMdfBox.maxX > mdfBox.maxX + 1e-4 ||
    gridMdfBox.minY < mdfBox.minY - 1e-4 ||
    gridMdfBox.maxY > mdfBox.maxY + 1e-4;

  const cells = subdivideGrid(normQuad, state.cols, state.rows, state.topLeftColor);
  const mdfCells = subdivideGrid(gridOnMdfQuad, state.cols, state.rows, state.topLeftColor);

  const lightCells = cells.filter((c) => c.color === 'light');
  const darkCells = cells.filter((c) => c.color === 'dark');

  const lightPieces = lightCells.map((c) =>
    preparePiece(c, {
      kerf: state.kerfLight,
      mirror: state.mirror,
      rotation: state.grainRotation,
    })
  );

  const darkPieces = darkCells.map((c) =>
    preparePiece(c, {
      kerf: state.kerfDark,
      mirror: state.mirror,
      rotation: state.grainRotation,
    })
  );

  const lightSheetDims = state.sharedSheetSize
    ? { w: state.sheetW, h: state.sheetH }
    : { w: state.sheetWLight, h: state.sheetHLight };

  const darkSheetDims = state.sharedSheetSize
    ? { w: state.sheetW, h: state.sheetH }
    : { w: state.sheetWDark, h: state.sheetHDark };

  const lightNesting = nestPiecesOnSheets(lightPieces, {
    sheetW: lightSheetDims.w,
    sheetH: lightSheetDims.h,
    margin: state.sheetMargin,
    spacing: state.pieceSpacing,
  });

  const darkNesting = nestPiecesOnSheets(darkPieces, {
    sheetW: darkSheetDims.w,
    sheetH: darkSheetDims.h,
    margin: state.sheetMargin,
    spacing: state.pieceSpacing,
  });

  computed = {
    normQuad,
    analysis,
    mdfAnalysis,
    mdfNetOffset,
    mdfQuad,
    gridOnMdfQuad,
    mdfGridOverflow,
    cells,
    mdfCells,
    lightNesting,
    darkNesting,
  };
}

/* =========================================================
   DOM BINDING
   ========================================================= */
const el = (id) => document.getElementById(id);

function syncInputsFromState() {
  el('boardName').value = state.boardName;
  el('p0x').value = state.points[0].x;
  el('p0y').value = state.points[0].y;
  el('p1x').value = state.points[1].x;
  el('p1y').value = state.points[1].y;
  el('p2x').value = state.points[2].x;
  el('p2y').value = state.points[2].y;
  el('p3x').value = state.points[3].x;
  el('p3y').value = state.points[3].y;

  el('m0x').value = state.mdfPoints[0].x;
  el('m0y').value = state.mdfPoints[0].y;
  el('m1x').value = state.mdfPoints[1].x;
  el('m1y').value = state.mdfPoints[1].y;
  el('m2x').value = state.mdfPoints[2].x;
  el('m2y').value = state.mdfPoints[2].y;
  el('m3x').value = state.mdfPoints[3].x;
  el('m3y').value = state.mdfPoints[3].y;
  el('alignMdfMode').value = state.alignMdfMode;

  el('cols').value = state.cols;
  el('rows').value = state.rows;
  el('topLeftColor').value = state.topLeftColor;

  el('kerfMdf').value = state.kerfMdf;
  el('jeuMdf').value = state.jeuMdf;
  el('marginMdf').value = state.marginMdf;

  el('kerfLight').value = state.kerfLight;
  el('kerfDark').value = state.kerfDark;

  el('sharedSheetSize').checked = state.sharedSheetSize;
  el('sheetW').value = state.sheetW;
  el('sheetH').value = state.sheetH;
  el('sheetWLight').value = state.sheetWLight;
  el('sheetHLight').value = state.sheetHLight;
  el('sheetWDark').value = state.sheetWDark;
  el('sheetHDark').value = state.sheetHDark;
  el('sheetMargin').value = state.sheetMargin;
  el('pieceSpacing').value = state.pieceSpacing;
  el('grainRotation').value = String(state.grainRotation);

  el('engraveLabels').checked = state.engraveLabels;
  el('engraveMode').value = state.engraveMode;
  el('engraveColor').value = state.engraveColor;
  syncColorPresetSelect(state.engraveColor);
  el('textOrientation').value = state.textOrientation;
  el('fontSize').value = state.fontSize;
  el('mirror').checked = state.mirror;
  el('engraveMdfGrid').checked = state.engraveMdfGrid;
  el('engraveMdfLabel').checked = state.engraveMdfLabel;

  updateEngraveLegend();
  toggleSheetSizeVisibility();
}

function syncColorPresetSelect(hex) {
  const presetEl = el('engraveColorPreset');
  const upper = String(hex || '#0000FF').toUpperCase();
  const hasOption = Array.from(presetEl.options).some((opt) => opt.value === upper);
  presetEl.value = hasOption ? upper : 'custom';
}

function updateEngraveLegend() {
  const upper = String(state.engraveColor || '#0000FF').toUpperCase();
  el('legend-engrave-dot').style.background = upper;
  el('legend-engrave-text').textContent = `Gravure : ${upper}`;
}

function toggleSheetSizeVisibility() {
  const shared = state.sharedSheetSize;
  el('shared-sheet-inputs').classList.toggle('hidden', !shared);
  el('independent-sheet-inputs').classList.toggle('hidden', shared);
}

function readStateFromInputs() {
  const num = (id, fallback) => {
    const v = parseFloat(el(id).value);
    return Number.isFinite(v) ? v : fallback;
  };
  const intVal = (id, min, max, fallback) => {
    const v = parseInt(el(id).value, 10);
    if (!Number.isFinite(v)) return fallback;
    return Math.max(min, Math.min(max, v));
  };

  state.boardName = el('boardName').value || 'demi_plateau_1';
  state.points = [
    { x: num('p0x', 8), y: num('p0y', 1.5) },
    { x: num('p1x', 288), y: num('p1y', 1.5) },
    { x: num('p2x', 288), y: num('p2y', 141.5) },
    { x: num('p3x', 8), y: num('p3y', 141.5) },
  ];
  state.mdfPoints = [
    { x: num('m0x', 0), y: num('m0y', 0) },
    { x: num('m1x', 296), y: num('m1y', 0) },
    { x: num('m2x', 296), y: num('m2y', 143) },
    { x: num('m3x', 0), y: num('m3y', 143) },
  ];
  state.alignMdfMode = el('alignMdfMode').value === 'center' ? 'center' : 'same-origin';

  state.cols = intVal('cols', 1, 26, 8);
  state.rows = intVal('rows', 1, 26, 4);
  state.topLeftColor = el('topLeftColor').value === 'dark' ? 'dark' : 'light';

  state.kerfMdf = num('kerfMdf', 0);
  state.jeuMdf = num('jeuMdf', -0.2);
  state.marginMdf = Math.max(0, num('marginMdf', 5));

  state.kerfLight = num('kerfLight', 0.1);
  state.kerfDark = num('kerfDark', 0.1);

  state.sharedSheetSize = el('sharedSheetSize').checked;
  state.sheetW = Math.max(20, num('sheetW', 300));
  state.sheetH = Math.max(20, num('sheetH', 200));
  state.sheetWLight = Math.max(20, num('sheetWLight', 300));
  state.sheetHLight = Math.max(20, num('sheetHLight', 200));
  state.sheetWDark = Math.max(20, num('sheetWDark', 300));
  state.sheetHDark = Math.max(20, num('sheetHDark', 200));
  state.sheetMargin = Math.max(0, num('sheetMargin', 5));
  state.pieceSpacing = Math.max(0, num('pieceSpacing', 2));
  state.grainRotation = parseInt(el('grainRotation').value, 10) === 90 ? 90 : 0;

  state.engraveLabels = el('engraveLabels').checked;
  state.engraveMode = el('engraveMode').value === 'stroke' ? 'stroke' : 'fill';
  state.engraveColor = (el('engraveColor').value || '#0000FF').toUpperCase();
  state.textOrientation = el('textOrientation').value || 'normal';
  state.fontSize = Math.max(1, num('fontSize', 4));
  state.mirror = el('mirror').checked;
  state.engraveMdfGrid = el('engraveMdfGrid').checked;
  state.engraveMdfLabel = el('engraveMdfLabel').checked;

  updateEngraveLegend();
  toggleSheetSizeVisibility();
}

/* =========================================================
   UI RENDERING (SUMMARY, ALERTS, PREVIEWS)
   ========================================================= */
function formatGeoSummaryHtml(title, a) {
  const isOk = a.diagDiff < 0.5 && a.maxAngleDev < 0.5;
  const badgeClass = isOk ? 'ok' : 'warn';
  const badgeText = isOk
    ? `Équerrage bon (Δ diag ${fmt(a.diagDiff)} mm)`
    : `Défaut d'équerrage : Δ diag ${fmt(a.diagDiff)} mm · ${fmt(a.maxAngleDev)}°`;

  return `
    <div class="geo-row">
      <strong>${title}</strong>
      <span class="geo-badge ${badgeClass}">${badgeText}</span>
    </div>
    <div class="geo-row">
      <span>Haut : <b>${fmt(a.sides.top)}</b> mm</span>
      <span>Bas : <b>${fmt(a.sides.bottom)}</b> mm</span>
    </div>
    <div class="geo-row">
      <span>Gauche : <b>${fmt(a.sides.left)}</b> mm</span>
      <span>Droite : <b>${fmt(a.sides.right)}</b> mm</span>
    </div>
    <div class="geo-row">
      <span>Diag 0-2 : <b>${fmt(a.diagonals.d1)}</b> mm</span>
      <span>Diag 1-3 : <b>${fmt(a.diagonals.d2)}</b> mm</span>
    </div>
    <div class="geo-row">
      <span>Angles : 0 ${fmt(a.angles[0], 1)}° · 1 ${fmt(a.angles[1], 1)}° · 2 ${fmt(a.angles[2], 1)}° · 3 ${fmt(a.angles[3], 1)}°</span>
    </div>
  `;
}

function renderGeoSummary() {
  el('geo-summary').innerHTML = formatGeoSummaryHtml('Résumé Marqueterie', computed.analysis);
  el('mdf-geo-summary').innerHTML = formatGeoSummaryHtml('Résumé Fond MDF', computed.mdfAnalysis);

  const sign = computed.mdfNetOffset >= 0 ? '+' : '';
  el('mdf-offset-note').textContent = `Décalage net MDF : ${sign}${fmt(computed.mdfNetOffset)} mm`;
}

function renderBadgesAndAlerts() {
  el('badge-light').textContent = computed.lightNesting.sheets.length;
  el('badge-dark').textContent = computed.darkNesting.sheets.length;

  const banner = el('alert-banner');
  banner.classList.remove('danger');

  if (activeTab === 'mdf' && state.engraveMdfGrid && computed.mdfGridOverflow) {
    banner.textContent =
      'Attention : la grille de marqueterie (P0..P3) dépasse de la découpe MDF (M0..M3). Vérifiez les coordonnées M0..M3 ou l\'alignement.';
    banner.classList.add('danger');
    banner.classList.remove('hidden');
    return;
  }

  if (
    (activeTab === 'light' && computed.lightNesting.oversized) ||
    (activeTab === 'dark' && computed.darkNesting.oversized)
  ) {
    banner.textContent =
      'Attention : au moins une pièce dépasse la zone utile de la feuille de placage (largeur/hauteur insuffisante ou marge trop grande).';
    banner.classList.add('danger');
    banner.classList.remove('hidden');
    return;
  }

  if (activeTab === 'light' && computed.lightNesting.overflow) {
    banner.textContent = `Le placage Clair nécessite ${computed.lightNesting.sheets.length} planches SVG. Utilisez le sélecteur ci-dessus pour inspecter chaque planche.`;
    banner.classList.remove('hidden');
    return;
  }

  if (activeTab === 'dark' && computed.darkNesting.overflow) {
    banner.textContent = `Le placage Foncé nécessite ${computed.darkNesting.sheets.length} planches SVG. Utilisez le sélecteur ci-dessus pour inspecter chaque planche.`;
    banner.classList.remove('hidden');
    return;
  }

  banner.classList.add('hidden');
}

function renderSheetSelector() {
  const selectorWrap = el('sheet-selector');
  const select = el('activeSheetIndex');

  let nesting = null;
  if (activeTab === 'light') nesting = computed.lightNesting;
  if (activeTab === 'dark') nesting = computed.darkNesting;

  if (!nesting || nesting.sheets.length <= 1) {
    selectorWrap.classList.add('hidden');
    activeSheetIndex = 0;
    return;
  }

  if (activeSheetIndex >= nesting.sheets.length) {
    activeSheetIndex = 0;
  }

  select.innerHTML = nesting.sheets
    .map(
      (s, idx) =>
        `<option value="${idx}">Planche ${s.index} / ${nesting.sheets.length} (${s.placements.length} pièces)</option>`
    )
    .join('');
  select.value = String(activeSheetIndex);
  selectorWrap.classList.remove('hidden');
}

function ptsAttr(pts) {
  return pts.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(' ');
}

function buildAssembledPreviewSvg() {
  const quad = computed.normQuad;
  const a = computed.analysis;
  const pad = 28;
  const vbW = a.width + pad * 2;
  const vbH = a.height + pad * 2;

  const shiftedQuad = quad.map((p) => ({ x: p.x + pad, y: p.y + pad }));

  const cellPolys = computed.cells
    .map((cell) => {
      const shifted = cell.points.map((p) => ({ x: p.x + pad, y: p.y + pad }));
      const fill = cell.color === 'light' ? '#f3dec0' : '#5e3c24';
      const textFill = cell.color === 'light' ? '#4a3220' : '#f7ead7';
      const c = centroid(shifted);
      const labelEl = state.engraveLabels
        ? `<text x="${c.x.toFixed(2)}" y="${c.y.toFixed(2)}" font-size="${Math.max(3, state.fontSize)}" font-family="Arial, sans-serif" font-weight="600" fill="${textFill}" text-anchor="middle" dominant-baseline="central">${cell.label}</text>`
        : '';
      return `<polygon points="${ptsAttr(shifted)}" fill="${fill}" stroke="#2c1d12" stroke-width="0.35" />${labelEl}`;
    })
    .join('\n');

  const [p0, p1, p2, p3] = shiftedQuad;
  const mid = (u, v) => ({ x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 });
  const mTop = mid(p0, p1);
  const mRight = mid(p1, p2);
  const mBot = mid(p2, p3);
  const mLeft = mid(p3, p0);

  return `
    <svg viewBox="0 0 ${vbW.toFixed(2)} ${vbH.toFixed(2)}" xmlns="http://www.w3.org/2000/svg">
      <!-- Diagonales -->
      <line x1="${p0.x}" y1="${p0.y}" x2="${p2.x}" y2="${p2.y}" stroke="#94a3b8" stroke-width="0.4" stroke-dasharray="3,2" />
      <line x1="${p1.x}" y1="${p1.y}" x2="${p3.x}" y2="${p3.y}" stroke="#94a3b8" stroke-width="0.4" stroke-dasharray="3,2" />

      <!-- Cases du damier -->
      ${cellPolys}

      <!-- Contour quadrilatère -->
      <polygon points="${ptsAttr(shiftedQuad)}" fill="none" stroke="#ff0000" stroke-width="0.7" />

      <!-- Sommets & Angles -->
      ${shiftedQuad
        .map((p, idx) => {
          const ox = idx === 0 || idx === 3 ? -4 : 4;
          const oy = idx === 0 || idx === 1 ? -5 : 7;
          const anchor = idx === 0 || idx === 3 ? 'end' : 'start';
          return `
            <circle cx="${p.x}" cy="${p.y}" r="1.8" fill="#2563eb" />
            <text x="${p.x + ox}" y="${p.y + oy}" font-size="5.5" font-weight="700" font-family="Arial, sans-serif" fill="#1e293b" text-anchor="${anchor}">P${idx} (${fmt(a.angles[idx], 1)}°)</text>
          `;
        })
        .join('')}

      <!-- Cotes des 4 côtés -->
      <text x="${mTop.x}" y="${mTop.y - 5}" font-size="5.5" font-weight="700" fill="#0f172a" text-anchor="middle">${fmt(a.sides.top)} mm</text>
      <text x="${mBot.x}" y="${mBot.y + 9}" font-size="5.5" font-weight="700" fill="#0f172a" text-anchor="middle">${fmt(a.sides.bottom)} mm</text>
      <text x="${mLeft.x - 5}" y="${mLeft.y}" font-size="5.5" font-weight="700" fill="#0f172a" text-anchor="end" dominant-baseline="central">${fmt(a.sides.left)} mm</text>
      <text x="${mRight.x + 5}" y="${mRight.y}" font-size="5.5" font-weight="700" fill="#0f172a" text-anchor="start" dominant-baseline="central">${fmt(a.sides.right)} mm</text>
    </svg>
  `;
}

function buildMdfPreviewSvg() {
  const mdfBox = boundingBox(computed.mdfQuad);
  const m = state.marginMdf;
  const vbW = Math.max(1, mdfBox.width + 2 * m);
  const vbH = Math.max(1, mdfBox.height + 2 * m);

  const shiftX = m - mdfBox.minX;
  const shiftY = m - mdfBox.minY;
  const shiftPt = (p) => ({ x: p.x + shiftX, y: p.y + shiftY });

  const shiftedMdf = computed.mdfQuad.map(shiftPt);
  const shiftedGrid = computed.gridOnMdfQuad.map(shiftPt);
  const color = state.engraveColor || '#0000FF';

  let gridPreview = '';
  if (state.engraveMdfGrid) {
    const lineEls = [];
    for (let r = 0; r <= state.rows; r++) {
      const v = r / state.rows;
      const a = bilinearPoint(shiftedGrid, 0, v);
      const b = bilinearPoint(shiftedGrid, 1, v);
      lineEls.push(`<line x1="${a.x.toFixed(2)}" y1="${a.y.toFixed(2)}" x2="${b.x.toFixed(2)}" y2="${b.y.toFixed(2)}" stroke="${color}" stroke-width="0.35" />`);
    }
    for (let c = 0; c <= state.cols; c++) {
      const u = c / state.cols;
      const a = bilinearPoint(shiftedGrid, u, 0);
      const b = bilinearPoint(shiftedGrid, u, 1);
      lineEls.push(`<line x1="${a.x.toFixed(2)}" y1="${a.y.toFixed(2)}" x2="${b.x.toFixed(2)}" y2="${b.y.toFixed(2)}" stroke="${color}" stroke-width="0.35" />`);
    }
    const labelEls = computed.mdfCells.map((cell) => {
      const c = centroid(cell.points.map(shiftPt));
      const cx = c.x.toFixed(2);
      const cy = c.y.toFixed(2);
      const tAttr = getTextTransformAttr(cx, cy, state.textOrientation, false);
      return `<text x="${cx}" y="${cy}" font-size="${state.fontSize}" font-family="Arial, sans-serif" fill="${state.engraveMode === 'stroke' ? 'none' : color}" stroke="${state.engraveMode === 'stroke' ? color : 'none'}" stroke-width="0.2" text-anchor="middle" dominant-baseline="central"${tAttr}>${cell.label}</text>`;
    });
    gridPreview = lineEls.join('\n') + '\n' + labelEls.join('\n');
  }

  const oakHint = `<polygon points="${ptsAttr(shiftedGrid)}" fill="none" stroke="#92400e" stroke-width="0.35" stroke-dasharray="2.5,2" />`;

  const cyLabel = state.engraveMdfGrid ? Math.max(m * 0.5, 2.5) : vbH / 2;
  const mdfTransform = getTextTransformAttr(vbW / 2, cyLabel, state.textOrientation, false);
  const labelEl = state.engraveMdfLabel
    ? `<text x="${vbW / 2}" y="${cyLabel}" font-size="${state.engraveMdfGrid ? Math.min(state.fontSize, 3.5) : state.fontSize}" font-family="Arial, sans-serif" fill="${state.engraveMode === 'stroke' ? 'none' : color}" stroke="${state.engraveMode === 'stroke' ? color : 'none'}" stroke-width="0.25" text-anchor="middle" dominant-baseline="central"${mdfTransform}>${state.boardName} - MDF</text>`
    : '';

  return `
    <svg viewBox="0 0 ${vbW.toFixed(2)} ${vbH.toFixed(2)}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0.2" y="0.2" width="${(vbW - 0.4).toFixed(2)}" height="${(vbH - 0.4).toFixed(2)}" fill="none" stroke="#cbd5e1" stroke-width="0.5" stroke-dasharray="3,2" />
      <polygon points="${ptsAttr(shiftedMdf)}" fill="#e5d3b3" fill-opacity="0.45" stroke="#FF0000" stroke-width="0.6" />
      ${oakHint}
      ${gridPreview}
      ${labelEl}
    </svg>
  `;
}

function buildVeneerPreviewSvg(sheet, isDark) {
  const w = sheet.width;
  const h = sheet.height;
  const m = sheet.margin;
  const woodFill = isDark ? '#5e3c24' : '#f3dec0';
  const woodOpacity = isDark ? '0.88' : '0.92';

  const color = state.engraveColor || '#0000FF';
  const piecesSvg = sheet.placements
    .map((item) => {
      const cx = item.center.x.toFixed(2);
      const cy = item.center.y.toFixed(2);
      const transform = getTextTransformAttr(cx, cy, state.textOrientation, state.mirror);
      const labelEl = state.engraveLabels
        ? `<text x="${cx}" y="${cy}" font-family="Arial, sans-serif" font-size="${state.fontSize}" fill="${state.engraveMode === 'stroke' ? 'none' : color}" stroke="${state.engraveMode === 'stroke' ? color : 'none'}" stroke-width="0.25" text-anchor="middle" dominant-baseline="central"${transform}>${item.label}</text>`
        : '';

      return `
        <polygon points="${ptsAttr(item.points)}" fill="${woodFill}" fill-opacity="${woodOpacity}" stroke="#FF0000" stroke-width="0.45" />
        ${labelEl}
      `;
    })
    .join('\n');

  return `
    <svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
      <!-- Bordure réelle de la feuille de placage (non exportée dans le SVG Trotec) -->
      <rect x="0.3" y="0.3" width="${w - 0.6}" height="${h - 0.6}" fill="#ffffff" stroke="#64748b" stroke-width="0.6" stroke-dasharray="4,3" />
      <!-- Marge de sécurité -->
      <rect x="${m}" y="${m}" width="${Math.max(0, w - 2 * m)}" height="${Math.max(0, h - 2 * m)}" fill="none" stroke="#cbd5e1" stroke-width="0.4" stroke-dasharray="2,2" />
      ${piecesSvg}
    </svg>
  `;
}

function renderPreview() {
  const viewport = el('svg-viewport');
  const pill = el('preview-info-pill');

  if (activeTab === 'assembled') {
    viewport.innerHTML = buildAssembledPreviewSvg();
    const total = computed.cells.length;
    const lightCount = computed.lightNesting.totalPieces;
    const darkCount = computed.darkNesting.totalPieces;
    pill.textContent = `${total} cases (${lightCount} claires / ${darkCount} foncées) · ${fmt(computed.analysis.width, 1)} × ${fmt(computed.analysis.height, 1)} mm`;
  } else if (activeTab === 'mdf') {
    viewport.innerHTML = buildMdfPreviewSvg();
    const box = boundingBox(computed.mdfQuad);
    pill.textContent = `Fond MDF · ${fmt(box.width, 2)} × ${fmt(box.height, 2)} mm (décalage ${fmt(computed.mdfNetOffset, 2)} mm)`;
  } else if (activeTab === 'light') {
    const sheet = computed.lightNesting.sheets[activeSheetIndex] || computed.lightNesting.sheets[0];
    viewport.innerHTML = buildVeneerPreviewSvg(sheet, false);
    pill.textContent = `Placage Clair · Planche ${sheet.index}/${computed.lightNesting.sheets.length} · ${sheet.placements.length} pièces · Feuille ${sheet.width}×${sheet.height} mm`;
  } else if (activeTab === 'dark') {
    const sheet = computed.darkNesting.sheets[activeSheetIndex] || computed.darkNesting.sheets[0];
    viewport.innerHTML = buildVeneerPreviewSvg(sheet, true);
    pill.textContent = `Placage Foncé · Planche ${sheet.index}/${computed.darkNesting.sheets.length} · ${sheet.placements.length} pièces · Feuille ${sheet.width}×${sheet.height} mm`;
  }

  applyZoomPan();
}

function applyZoomPan() {
  el('svg-viewport').style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
}

function updateAll() {
  computeAll();
  saveState();
  renderGeoSummary();
  renderSheetSelector();
  renderBadgesAndAlerts();
  renderPreview();
}

/* =========================================================
   EXPORT HANDLERS
   ========================================================= */
function getMdfSvgContent() {
  return buildMdfSvg(computed.mdfQuad, {
    margin: state.marginMdf,
    boardName: state.boardName,
    includeLabel: state.engraveMdfLabel,
    engraveGrid: state.engraveMdfGrid,
    gridQuad: computed.gridOnMdfQuad,
    cells: computed.mdfCells,
    cols: state.cols,
    rows: state.rows,
    fontSize: state.fontSize,
    engraveMode: state.engraveMode,
    engraveColor: state.engraveColor,
    textOrientation: state.textOrientation,
  });
}

function getVeneerSvgContents(nesting, colorLabel) {
  return nesting.sheets.map((sheet) => ({
    index: sheet.index,
    content: buildVeneerSheetSvg(sheet, {
      engraveLabels: state.engraveLabels,
      fontSize: state.fontSize,
      engraveMode: state.engraveMode,
      engraveColor: state.engraveColor,
      textOrientation: state.textOrientation,
      mirror: state.mirror,
      boardName: state.boardName,
      colorLabel,
    }),
  }));
}

function exportVeneerColor(nesting, colorSlug) {
  const base = sanitizeFilename(state.boardName);
  const docs = getVeneerSvgContents(nesting, colorSlug);
  if (docs.length === 1) {
    downloadTextFile(`${base}_marqueterie_${colorSlug}.svg`, docs[0].content);
  } else {
    docs.forEach((doc, idx) => {
      setTimeout(() => {
        downloadTextFile(`${base}_marqueterie_${colorSlug}_planche_${doc.index}.svg`, doc.content);
      }, idx * 150);
    });
  }
}

async function exportAllZip() {
  const base = sanitizeFilename(state.boardName);
  const files = [];

  files.push({
    name: `${base}_mdf.svg`,
    content: getMdfSvgContent(),
  });

  const lightDocs = getVeneerSvgContents(computed.lightNesting, 'clair');
  lightDocs.forEach((doc) => {
    const suffix = lightDocs.length > 1 ? `_planche_${doc.index}` : '';
    files.push({
      name: `${base}_marqueterie_clair${suffix}.svg`,
      content: doc.content,
    });
  });

  const darkDocs = getVeneerSvgContents(computed.darkNesting, 'fonce');
  darkDocs.forEach((doc) => {
    const suffix = darkDocs.length > 1 ? `_planche_${doc.index}` : '';
    files.push({
      name: `${base}_marqueterie_fonce${suffix}.svg`,
      content: doc.content,
    });
  });

  files.push({
    name: `${base}_config.json`,
    content: JSON.stringify(state, null, 2),
  });

  try {
    await downloadZip(`${base}_trotec.zip`, files);
  } catch (err) {
    alert(err.message);
  }
}

/* =========================================================
   EVENT LISTENERS
   ========================================================= */
function setupEvents() {
  // Color preset <-> color picker sync
  el('engraveColorPreset').addEventListener('change', (e) => {
    if (e.target.value !== 'custom') {
      el('engraveColor').value = e.target.value;
      readStateFromInputs();
      updateAll();
    }
  });
  el('engraveColor').addEventListener('input', () => {
    syncColorPresetSelect(el('engraveColor').value);
  });

  // Real-time form input updates
  document.querySelector('.panel-left').addEventListener('input', () => {
    readStateFromInputs();
    updateAll();
  });
  document.querySelector('.panel-left').addEventListener('change', () => {
    readStateFromInputs();
    updateAll();
  });

  // Board preset pills (1 / 2)
  document.querySelectorAll('[data-board-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.boardName = btn.dataset.boardPreset;
      el('boardName').value = state.boardName;
      updateAll();
    });
  });

  // Preview Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeTab = btn.dataset.tab;
      activeSheetIndex = 0;
      renderSheetSelector();
      renderBadgesAndAlerts();
      renderPreview();
    });
  });

  // Sheet selector
  el('activeSheetIndex').addEventListener('change', (e) => {
    activeSheetIndex = parseInt(e.target.value, 10) || 0;
    renderPreview();
  });

  // Zoom & Pan controls
  el('btn-zoom-in').addEventListener('click', () => {
    zoom = Math.min(8, zoom * 1.25);
    applyZoomPan();
  });
  el('btn-zoom-out').addEventListener('click', () => {
    zoom = Math.max(0.25, zoom / 1.25);
    applyZoomPan();
  });
  el('btn-zoom-fit').addEventListener('click', () => {
    zoom = 1;
    pan = { x: 0, y: 0 };
    applyZoomPan();
  });

  const stage = el('preview-stage');
  let dragging = false;
  let dragStart = { x: 0, y: 0 };

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    zoom = Math.max(0.25, Math.min(8, zoom * factor));
    applyZoomPan();
  });

  stage.addEventListener('mousedown', (e) => {
    dragging = true;
    dragStart = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    pan = { x: e.clientX - dragStart.x, y: e.clientY - dragStart.y };
    applyZoomPan();
  });
  window.addEventListener('mouseup', () => {
    dragging = false;
  });

  // Copy P0..P3 -> M0..M3
  el('btn-copy-p-to-m').addEventListener('click', () => {
    state.mdfPoints = state.points.map((p) => ({ x: p.x, y: p.y }));
    syncInputsFromState();
    updateAll();
  });

  // Header actions
  el('btn-load-skew-example').addEventListener('click', () => {
    state.boardName = 'demi_plateau_1_biais';
    state.mdfPoints = [
      { x: 6.0, y: 8.5 },
      { x: 303.2, y: 10.2 },
      { x: 301.8, y: 153.6 },
      { x: 4.9, y: 151.8 },
    ];
    state.points = [
      { x: 14.2, y: 10.5 },
      { x: 295.0, y: 12.1 },
      { x: 293.4, y: 152.6 },
      { x: 12.8, y: 150.9 },
    ];
    syncInputsFromState();
    updateAll();
  });

  el('btn-export-json').addEventListener('click', () => {
    const base = sanitizeFilename(state.boardName);
    downloadTextFile(`${base}_config.json`, JSON.stringify(state, null, 2), 'application/json;charset=utf-8');
  });

  el('input-import-json').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        state = {
          ...cloneDefault(),
          ...parsed,
          points: Array.isArray(parsed.points) && parsed.points.length === 4
            ? parsed.points.map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
            : cloneDefault().points,
          mdfPoints: Array.isArray(parsed.mdfPoints) && parsed.mdfPoints.length === 4
            ? parsed.mdfPoints.map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
            : cloneDefault().mdfPoints,
        };
        syncInputsFromState();
        updateAll();
      } catch {
        alert('Fichier JSON invalide.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  el('btn-reset').addEventListener('click', () => {
    state = cloneDefault();
    syncInputsFromState();
    updateAll();
  });

  // Export buttons
  el('btn-dl-mdf').addEventListener('click', () => {
    const base = sanitizeFilename(state.boardName);
    downloadTextFile(`${base}_mdf.svg`, getMdfSvgContent());
  });

  el('btn-dl-light').addEventListener('click', () => {
    exportVeneerColor(computed.lightNesting, 'clair');
  });

  el('btn-dl-dark').addEventListener('click', () => {
    exportVeneerColor(computed.darkNesting, 'fonce');
  });

  el('btn-dl-zip').addEventListener('click', exportAllZip);
}

/* =========================================================
   INIT
   ========================================================= */
syncInputsFromState();
setupEvents();
updateAll();
