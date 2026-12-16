/**
 * Trotec-compatible 1:1 mm SVG generator and Blob / JSZip exporter.
 */

import { bilinearPoint, boundingBox, centroid } from './geometry.js';

const fmt = (n) => Number(n.toFixed(4)).toString();

function pointsToAttr(pts) {
  return pts.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ');
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getTextTransformAttr(cx, cy, textOrientation = 'normal', mirror = false) {
  const mode = textOrientation || (mirror ? 'mirror-x' : 'normal');
  switch (mode) {
    case 'mirror-x':
      return ` transform="translate(${cx}, ${cy}) scale(-1, 1) translate(-${cx}, -${cy})"`;
    case 'rotate-180':
      return ` transform="rotate(180, ${cx}, ${cy})"`;
    case 'mirror-y':
      return ` transform="translate(${cx}, ${cy}) scale(1, -1) translate(-${cx}, -${cy})"`;
    default:
      return '';
  }
}

/**
 * Build a Trotec-compliant SVG document for the MDF base / frame quadrilateral,
 * optionally engraving the exact marquetry grid lines and cell labels (A1..H4).
 */
export function buildMdfSvg(
  mdfQuad,
  {
    margin = 5,
    boardName = 'demi_plateau',
    includeLabel = false,
    engraveGrid = false,
    gridQuad = null,
    cells = [],
    cols = 8,
    rows = 4,
    fontSize = 5,
    engraveMode = 'fill',
    engraveColor = '#0000FF',
    textOrientation = 'normal',
  }
) {
  const mdfBox = boundingBox(mdfQuad);
  const width = Math.max(1, mdfBox.width + 2 * margin);
  const height = Math.max(1, mdfBox.height + 2 * margin);

  const shiftX = margin - mdfBox.minX;
  const shiftY = margin - mdfBox.minY;
  const shiftPt = (p) => ({ x: p.x + shiftX, y: p.y + shiftY });

  const shiftedMdf = mdfQuad.map(shiftPt);

  const color = escapeXml(engraveColor || '#0000FF');
  const labelStyle =
    engraveMode === 'stroke'
      ? `fill="none" stroke="${color}" stroke-width="0.01"`
      : `fill="${color}" stroke="none"`;

  let gridGroup = '';
  if (engraveGrid && gridQuad && cells.length > 0) {
    const shiftedGrid = gridQuad.map(shiftPt);
    const lineEls = [];

    // Horizontal grid lines (rows + 1)
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const a = bilinearPoint(shiftedGrid, 0, v);
      const b = bilinearPoint(shiftedGrid, 1, v);
      lineEls.push(
        `    <line x1="${fmt(a.x)}" y1="${fmt(a.y)}" x2="${fmt(b.x)}" y2="${fmt(b.y)}" stroke="${color}" stroke-width="0.01" />`
      );
    }

    // Vertical grid lines (cols + 1)
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const a = bilinearPoint(shiftedGrid, u, 0);
      const b = bilinearPoint(shiftedGrid, u, 1);
      lineEls.push(
        `    <line x1="${fmt(a.x)}" y1="${fmt(a.y)}" x2="${fmt(b.x)}" y2="${fmt(b.y)}" stroke="${color}" stroke-width="0.01" />`
      );
    }

    const cellLabels = cells.map((cell) => {
      const c = centroid(cell.points.map(shiftPt));
      const cx = fmt(c.x);
      const cy = fmt(c.y);
      const tAttr = getTextTransformAttr(cx, cy, textOrientation, false);
      return `    <text x="${cx}" y="${cy}" font-family="Arial, Helvetica, sans-serif" font-size="${fmt(fontSize)}" text-anchor="middle" dominant-baseline="central" ${labelStyle}${tAttr}>${escapeXml(cell.label)}</text>`;
    });

    gridGroup = `\n  <g id="mdf-emplacements">\n${lineEls.join('\n')}\n${cellLabels.join('\n')}\n  </g>`;
  }

  const cx = width / 2;
  const cy = engraveGrid ? Math.max(margin * 0.5, 2.5) : height / 2;
  const transformAttr = getTextTransformAttr(fmt(cx), fmt(cy), textOrientation, false);
  const labelEl = includeLabel
    ? `\n    <text x="${fmt(cx)}" y="${fmt(cy)}" font-family="Arial, Helvetica, sans-serif" font-size="${fmt(engraveGrid ? Math.min(fontSize, 3.5) : fontSize)}" text-anchor="middle" dominant-baseline="central" ${labelStyle}${transformAttr}>${escapeXml(boardName)} - MDF</text>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}mm" height="${fmt(height)}mm" viewBox="0 0 ${fmt(width)} ${fmt(height)}">
  <!-- Trotec MDF Cut (${escapeXml(boardName)}) -->
  <g id="mdf-cut">
    <polygon points="${pointsToAttr(shiftedMdf)}" fill="none" stroke="#FF0000" stroke-width="0.01" stroke-linejoin="miter" />${labelEl}
  </g>${gridGroup}
</svg>
`;
}

/**
 * Build a Trotec-compliant SVG document for a single veneer sheet of marquetry pieces.
 * Note: The veneer sheet border is intentionally excluded from the exported SVG
 * so the laser does not cut the outer sheet boundary by mistake.
 */
export function buildVeneerSheetSvg(
  sheet,
  {
    engraveLabels = true,
    fontSize = 4,
    engraveMode = 'fill',
    engraveColor = '#0000FF',
    textOrientation = 'normal',
    mirror = false,
    boardName = 'demi_plateau',
    colorLabel = 'clair',
  }
) {
  const width = sheet.width;
  const height = sheet.height;

  const color = escapeXml(engraveColor || '#0000FF');
  const textStyle =
    engraveMode === 'stroke'
      ? `fill="none" stroke="${color}" stroke-width="0.01"`
      : `fill="${color}" stroke="none"`;

  const cutLines = [];
  const engraveLines = [];

  for (const item of sheet.placements) {
    cutLines.push(
      `    <polygon id="cut-${escapeXml(item.label)}" points="${pointsToAttr(item.points)}" fill="none" stroke="#FF0000" stroke-width="0.01" stroke-linejoin="miter" />`
    );

    if (engraveLabels) {
      const cx = fmt(item.center.x);
      const cy = fmt(item.center.y);
      const transformAttr = getTextTransformAttr(cx, cy, textOrientation, mirror);
      engraveLines.push(
        `    <text id="label-${escapeXml(item.label)}" x="${cx}" y="${cy}" font-family="Arial, Helvetica, sans-serif" font-size="${fmt(fontSize)}" text-anchor="middle" dominant-baseline="central" ${textStyle}${transformAttr}>${escapeXml(item.label)}</text>`
      );
    }
  }

  const engraveGroup =
    engraveLabels && engraveLines.length > 0
      ? `\n  <g id="gravure-reperage">\n${engraveLines.join('\n')}\n  </g>`
      : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}mm" height="${fmt(height)}mm" viewBox="0 0 ${fmt(width)} ${fmt(height)}">
  <!-- Trotec Marqueterie ${escapeXml(colorLabel)} - ${escapeXml(boardName)} - Planche ${sheet.index} -->
  <g id="decoupe">
${cutLines.join('\n')}
  </g>${engraveGroup}
</svg>
`;
}

/**
 * Trigger browser file download via Blob.
 */
export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadTextFile(filename, content, mimeType = 'image/svg+xml;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  downloadBlob(filename, blob);
}

/**
 * Bundle multiple text/SVG/JSON files into a single ZIP using JSZip.
 */
export async function downloadZip(zipFilename, files) {
  if (typeof window === 'undefined' || !window.JSZip) {
    throw new Error('JSZip est indisponible (vérifiez votre connexion internet pour le CDN).');
  }
  const zip = new window.JSZip();
  for (const file of files) {
    zip.file(file.name, file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(zipFilename, blob);
}
