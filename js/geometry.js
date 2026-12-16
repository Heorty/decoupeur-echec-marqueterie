/**
 * 2D Geometry, Bilinear Subdivision, Exact Miter Kerf Offset, and Veneer Nesting
 * All units are in millimeters (mm).
 */

export function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function polygonSignedArea(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function boundingBox(pts) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Translate points so their bounding box starts at (0, 0).
 */
export function normalizePoints(pts) {
  const box = boundingBox(pts);
  return pts.map((p) => ({
    x: p.x - box.minX,
    y: p.y - box.minY,
  }));
}

/**
 * Compute geometric summary of a quadrilateral [P0, P1, P2, P3].
 */
export function analyzeQuad(pts) {
  const [p0, p1, p2, p3] = pts;
  const sides = {
    top: dist(p0, p1),
    right: dist(p1, p2),
    bottom: dist(p2, p3),
    left: dist(p3, p0),
  };
  const diagonals = {
    d1: dist(p0, p2), // P0-P2
    d2: dist(p1, p3), // P1-P3
  };

  const cornerAngle = (prev, curr, next) => {
    const v1 = { x: prev.x - curr.x, y: prev.y - curr.y };
    const v2 = { x: next.x - curr.x, y: next.y - curr.y };
    const l1 = Math.hypot(v1.x, v1.y);
    const l2 = Math.hypot(v2.x, v2.y);
    if (l1 < 1e-9 || l2 < 1e-9) return 0;
    const cos = Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / (l1 * l2)));
    return (Math.acos(cos) * 180) / Math.PI;
  };

  const angles = [
    cornerAngle(p3, p0, p1), // P0
    cornerAngle(p0, p1, p2), // P1
    cornerAngle(p1, p2, p3), // P2
    cornerAngle(p2, p3, p0), // P3
  ];

  const diagDiff = Math.abs(diagonals.d1 - diagonals.d2);
  const maxAngleDev = Math.max(...angles.map((a) => Math.abs(a - 90)));
  const box = boundingBox(pts);

  return {
    sides,
    diagonals,
    angles,
    diagDiff,
    maxAngleDev,
    width: box.width,
    height: box.height,
    area: Math.abs(polygonSignedArea(pts)),
  };
}

/**
 * Exact miter offset of a quadrilateral by `offset` mm.
 * Positive offset expands outward; negative offset shrinks inward.
 */
export function offsetQuad(pts, offset) {
  if (Math.abs(offset) < 1e-9) {
    return pts.map((p) => ({ x: p.x, y: p.y }));
  }

  const area = polygonSignedArea(pts);
  const sign = area >= 0 ? 1 : -1;
  const n = pts.length;

  // Build shifted edge lines: { point, dir }
  const lines = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) {
      lines.push({ point: { ...a }, dir: { x: 1, y: 0 } });
      continue;
    }
    // Outward unit normal
    const nx = (sign * dy) / len;
    const ny = (-sign * dx) / len;
    lines.push({
      point: { x: a.x + offset * nx, y: a.y + offset * ny },
      dir: { x: dx, y: dy },
    });
  }

  // Intersect adjacent shifted lines
  const result = [];
  for (let i = 0; i < n; i++) {
    const l1 = lines[(i - 1 + n) % n];
    const l2 = lines[i];
    const denom = l1.dir.x * l2.dir.y - l1.dir.y * l2.dir.x;
    if (Math.abs(denom) < 1e-9) {
      result.push({ ...l2.point });
    } else {
      const dx = l2.point.x - l1.point.x;
      const dy = l2.point.y - l1.point.y;
      const t = (dx * l2.dir.y - dy * l2.dir.x) / denom;
      result.push({
        x: l1.point.x + t * l1.dir.x,
        y: l1.point.y + t * l1.dir.y,
      });
    }
  }
  return result;
}

/**
 * Bilinear interpolation on quad [P0, P1, P2, P3] for u, v in [0, 1].
 */
export function bilinearPoint(quad, u, v) {
  const [p0, p1, p2, p3] = quad;
  const w0 = (1 - u) * (1 - v);
  const w1 = u * (1 - v);
  const w2 = u * v;
  const w3 = (1 - u) * v;
  return {
    x: w0 * p0.x + w1 * p1.x + w2 * p2.x + w3 * p3.x,
    y: w0 * p0.y + w1 * p1.y + w2 * p2.y + w3 * p3.y,
  };
}

/**
 * Convert 0-based column index to spreadsheet-style label (A, B, ..., Z, AA, ...).
 */
export function colToLabel(col) {
  let label = '';
  let n = col;
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

/**
 * Subdivide normalized quad into N x M cells.
 */
export function subdivideGrid(quad, cols, rows, topLeftColor) {
  const cells = [];
  for (let r = 0; r < rows; r++) {
    const v0 = r / rows;
    const v1 = (r + 1) / rows;
    for (let c = 0; c < cols; c++) {
      const u0 = c / cols;
      const u1 = (c + 1) / cols;
      const points = [
        bilinearPoint(quad, u0, v0),
        bilinearPoint(quad, u1, v0),
        bilinearPoint(quad, u1, v1),
        bilinearPoint(quad, u0, v1),
      ];
      const isEven = (c + r) % 2 === 0;
      const color = isEven ? topLeftColor : topLeftColor === 'light' ? 'dark' : 'light';
      const label = `${colToLabel(c)}${r + 1}`;
      cells.push({
        col: c,
        row: r,
        label,
        color,
        points,
      });
    }
  }
  return cells;
}

/**
 * Compute centroid of a 4-point polygon.
 */
export function centroid(pts) {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  return { x: x / pts.length, y: y / pts.length };
}

/**
 * Prepare a single marquetry piece: apply kerf offset, optional horizontal mirror,
 * optional 90° global rotation, and normalize to its local (0,0) bounding box.
 */
export function preparePiece(cell, { kerf = 0, mirror = false, rotation = 0 }) {
  let pts = offsetQuad(cell.points, kerf);

  if (mirror) {
    pts = pts.map((p) => ({ x: -p.x, y: p.y }));
  }

  if (rotation === 90) {
    pts = pts.map((p) => ({ x: -p.y, y: p.x }));
  }

  const box = boundingBox(pts);
  const localPts = pts.map((p) => ({
    x: p.x - box.minX,
    y: p.y - box.minY,
  }));
  const center = centroid(localPts);

  return {
    label: cell.label,
    color: cell.color,
    points: localPts,
    center,
    width: box.width,
    height: box.height,
  };
}

/**
 * Nest prepared pieces onto one or more veneer sheets of size (sheetW x sheetH)
 * with safety margin and spacing between pieces. No arbitrary per-piece rotation.
 */
export function nestPiecesOnSheets(pieces, { sheetW, sheetH, margin, spacing }) {
  const usableW = sheetW - 2 * margin;
  const usableH = sheetH - 2 * margin;

  const sheets = [];
  let currentSheet = {
    index: 1,
    width: sheetW,
    height: sheetH,
    margin,
    placements: [],
  };

  let cursorX = margin;
  let cursorY = margin;
  let rowMaxH = 0;
  let oversized = false;

  for (const piece of pieces) {
    if (piece.width > usableW + 1e-6 || piece.height > usableH + 1e-6) {
      oversized = true;
    }

    // Wrap to next row if needed
    if (currentSheet.placements.length > 0 && cursorX + piece.width > sheetW - margin + 1e-6) {
      cursorX = margin;
      cursorY += rowMaxH + spacing;
      rowMaxH = 0;
    }

    // Start new sheet if vertical space exceeded
    if (currentSheet.placements.length > 0 && cursorY + piece.height > sheetH - margin + 1e-6) {
      sheets.push(currentSheet);
      currentSheet = {
        index: sheets.length + 1,
        width: sheetW,
        height: sheetH,
        margin,
        placements: [],
      };
      cursorX = margin;
      cursorY = margin;
      rowMaxH = 0;
    }

    const translatedPts = piece.points.map((p) => ({
      x: p.x + cursorX,
      y: p.y + cursorY,
    }));
    const translatedCenter = {
      x: piece.center.x + cursorX,
      y: piece.center.y + cursorY,
    };

    currentSheet.placements.push({
      label: piece.label,
      color: piece.color,
      points: translatedPts,
      center: translatedCenter,
      x: cursorX,
      y: cursorY,
      width: piece.width,
      height: piece.height,
    });

    cursorX += piece.width + spacing;
    if (piece.height > rowMaxH) {
      rowMaxH = piece.height;
    }
  }

  if (currentSheet.placements.length > 0 || sheets.length === 0) {
    sheets.push(currentSheet);
  }

  return {
    sheets,
    overflow: sheets.length > 1,
    oversized,
    totalPieces: pieces.length,
  };
}
