/**
 * Trotec-compatible 1:1 mm SVG generator and Blob / JSZip exporter.
 */

import { boundingBox, normalizePoints } from './geometry.js';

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
 * Build a Trotec-compliant SVG document for the MDF base / frame quadrilateral.
 */
export function buildMdfSvg(
  mdfQuad,
  {
    margin = 5,
    boardName = 'demi_plateau',
    includeLabel = false,
    fontSize = 5,
    engraveMode = 'fill',
    engraveColor = '#0000FF',
    textOrientation = 'normal',
  }
) {
  const norm = normalizePoints(mdfQuad);
  const box = boundingBox(norm);
  const width = Math.max(1, box.width + 2 * margin);
  const height = Math.max(1, box.height + 2 * margin);

  const shifted = norm.map((p) => ({
    x: p.x + margin,
    y: p.y + margin,
  }));

  const cx = width / 2;
  const cy = height / 2;
  const color = escapeXml(engraveColor || '#0000FF');
  const labelStyle =
    engraveMode === 'stroke'
      ? `fill="none" stroke="${color}" stroke-width="0.01"`
      : `fill="${color}" stroke="none"`;

  const transformAttr = getTextTransformAttr(fmt(cx), fmt(cy), textOrientation, false);
  const labelEl = includeLabel
    ? `\n    <text x="${fmt(cx)}" y="${fmt(cy)}" font-family="Arial, Helvetica, sans-serif" font-size="${fmt(fontSize)}" text-anchor="middle" dominant-baseline="central" ${labelStyle}${transformAttr}>${escapeXml(boardName)} - MDF</text>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}mm" height="${fmt(height)}mm" viewBox="0 0 ${fmt(width)} ${fmt(height)}">
  <!-- Trotec MDF Cut (${escapeXml(boardName)}) -->
  <g id="mdf-cut">
    <polygon points="${pointsToAttr(shifted)}" fill="none" stroke="#FF0000" stroke-width="0.01" stroke-linejoin="miter" />${labelEl}
  </g>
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
