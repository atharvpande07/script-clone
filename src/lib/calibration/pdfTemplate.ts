import { jsPDF } from 'jspdf';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
} from '@/lib/utils';
import {
  CALIBRATION_CELLS,
  CELL_HEADER_MM,
  CELL_HEIGHT_MM,
  CELL_WIDTH_MM,
  GRID_ORIGIN_X_MM,
  GRID_ORIGIN_Y_MM,
  REG_MARKS_MM,
  REG_MARK_SIZE_MM,
  mmToPxX,
  mmToPxY,
} from './templateSpec';

/**
 * Generates the downloadable A4 vector Calibration Sheet PDF with:
 * - 140 character boxes (A-Z, a-z x 3, 0-9, 26 punctuation & math symbols)
 * - 4 corner registration marks (Top-Left is an asymmetric hollow target for 90/180/270 detection)
 */
export function generateCalibrationSheetPdf(): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  // Pure white page background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, 'F');

  // --- 1. Corner Registration Marks ---
  const half = REG_MARK_SIZE_MM / 2;

  // Top-Left Asymmetric Mark: Black outer square + crisp white inner square + small center dot
  // Clearly distinguishable from the 3 solid corner squares for orientation detection
  doc.setFillColor(12, 12, 12);
  doc.rect(
    REG_MARKS_MM.topLeft.x - half,
    REG_MARKS_MM.topLeft.y - half,
    REG_MARK_SIZE_MM,
    REG_MARK_SIZE_MM,
    'F'
  );
  const innerSize = REG_MARK_SIZE_MM * 0.52;
  doc.setFillColor(255, 255, 255);
  doc.rect(
    REG_MARKS_MM.topLeft.x - innerSize / 2,
    REG_MARKS_MM.topLeft.y - innerSize / 2,
    innerSize,
    innerSize,
    'F'
  );

  // Other 3 corners: Solid black squares
  doc.setFillColor(12, 12, 12);
  for (const key of ['topRight', 'bottomRight', 'bottomLeft'] as const) {
    const pt = REG_MARKS_MM[key];
    doc.rect(pt.x - half, pt.y - half, REG_MARK_SIZE_MM, REG_MARK_SIZE_MM, 'F');
  }

  // --- 2. Header Instructions ---
  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('ScriptClone  Calibration Sheet (A4)', 24, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(75, 85, 99);
  doc.text(
    'Use a black or dark blue pen. Write naturally inside each box on the light blue baseline. Keep all 4 corner squares visible when photographing.',
    24,
    20,
    { maxWidth: 162 }
  );

  // --- 3. Calibration Grid (10 cols x 14 rows) ---
  for (const cell of CALIBRATION_CELLS) {
    const x = GRID_ORIGIN_X_MM + cell.col * CELL_WIDTH_MM;
    const y = GRID_ORIGIN_Y_MM + cell.row * CELL_HEIGHT_MM;

    // Header strip fill (very light gray so thresholding ignores it cleanly)
    doc.setFillColor(244, 245, 247);
    doc.rect(x, y, CELL_WIDTH_MM, CELL_HEADER_MM, 'F');

    // Faint blue writing baseline at 72% inside writing zone
    const writingTop = y + CELL_HEADER_MM + 0.9;
    const writingHeight = CELL_HEIGHT_MM - CELL_HEADER_MM - 2.0;
    const baselineY = writingTop + writingHeight * 0.72;
    doc.setDrawColor(214, 232, 248);
    doc.setLineWidth(0.18);
    doc.line(x + 1.2, baselineY, x + CELL_WIDTH_MM - 1.2, baselineY);

    // Outer box border (light slate)
    doc.setDrawColor(196, 203, 214);
    doc.setLineWidth(0.22);
    doc.rect(x, y, CELL_WIDTH_MM, CELL_HEIGHT_MM, 'S');

    // Separator line below label strip
    doc.setDrawColor(220, 224, 232);
    doc.setLineWidth(0.15);
    doc.line(x, y + CELL_HEADER_MM, x + CELL_WIDTH_MM, y + CELL_HEADER_MM);

    // Cell character label
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(cell.label, x + 1.4, y + 2.75);
  }

  // Footer note
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(130, 138, 150);
  doc.text(
    'ScriptClone 100% Client-Side Handwriting Engine  •  300 DPI A4 Calibration Grid (10x14)',
    A4_WIDTH_MM / 2,
    284.5,
    { align: 'center' }
  );

  return doc;
}

export function downloadCalibrationSheetPdf(): void {
  const doc = generateCalibrationSheetPdf();
  doc.save('ScriptClone_Calibration_Sheet_A4.pdf');
}

/**
 * Renders a synthetic filled calibration sheet onto an HTMLCanvasElement at 300 DPI
 * (or scaled resolution) for testing/demo purposes or instant sample extraction.
 */
export function renderSyntheticCalibrationCanvas(
  scale = 0.5,
  skewDeg = 0,
  rotate90Count: 0 | 1 | 2 | 3 = 0
): HTMLCanvasElement {
  const w = Math.round(CANVAS_WIDTH * scale);
  const h = Math.round(CANVAS_HEIGHT * scale);

  const base = document.createElement('canvas');
  base.width = w;
  base.height = h;
  const ctx = base.getContext('2d')!;

  // White paper with slight warm tone
  ctx.fillStyle = '#fcfbf7';
  ctx.fillRect(0, 0, w, h);

  const sx = (mm: number) => mmToPxX(mm) * scale;
  const sy = (mm: number) => mmToPxY(mm) * scale;
  const markW = mmToPxX(REG_MARK_SIZE_MM) * scale;
  const markH = mmToPxY(REG_MARK_SIZE_MM) * scale;

  // Draw asymmetric Top-Left mark
  ctx.fillStyle = '#0c0c0c';
  ctx.fillRect(
    sx(REG_MARKS_MM.topLeft.x) - markW / 2,
    sy(REG_MARKS_MM.topLeft.y) - markH / 2,
    markW,
    markH
  );
  ctx.fillStyle = '#fcfbf7';
  ctx.fillRect(
    sx(REG_MARKS_MM.topLeft.x) - markW * 0.26,
    sy(REG_MARKS_MM.topLeft.y) - markH * 0.26,
    markW * 0.52,
    markH * 0.52
  );

  // Draw 3 solid marks
  ctx.fillStyle = '#0c0c0c';
  for (const key of ['topRight', 'bottomRight', 'bottomLeft'] as const) {
    const pt = REG_MARKS_MM[key];
    ctx.fillRect(sx(pt.x) - markW / 2, sy(pt.y) - markH / 2, markW, markH);
  }

  // Draw grid & simulated natural pen strokes
  for (const cell of CALIBRATION_CELLS) {
    const cx = sx(GRID_ORIGIN_X_MM + cell.col * CELL_WIDTH_MM);
    const cy = sy(GRID_ORIGIN_Y_MM + cell.row * CELL_HEIGHT_MM);
    const cw = sx(CELL_WIDTH_MM);
    const ch = sy(CELL_HEIGHT_MM);
    const headerH = sy(CELL_HEADER_MM);

    ctx.fillStyle = '#f4f5f7';
    ctx.fillRect(cx, cy, cw, headerH);
    ctx.strokeStyle = '#c4cbd6';
    ctx.lineWidth = Math.max(1, scale * 1.5);
    ctx.strokeRect(cx, cy, cw, ch);

    // Draw handwritten-style character inside writing zone
    const writeTop = cy + headerH + sy(0.9);
    const writeH = ch - headerH - sy(2.0);
    const baseLine = writeTop + writeH * 0.72;
    const jitterAngle = ((cell.variationIndex - 2) * 3.5 + ((cell.index % 5) - 2)) * (Math.PI / 180);
    const jitterX = ((cell.variationIndex - 2) * 2.5) * scale;

    ctx.save();
    ctx.translate(cx + cw / 2 + jitterX, baseLine);
    ctx.rotate(jitterAngle);
    ctx.fillStyle = '#111827';
    ctx.font = `italic ${Math.round(writeH * 0.74)}px "Caveat", "Comic Sans MS", cursive`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(cell.char, 0, 0);
    ctx.restore();
  }

  if (skewDeg === 0 && rotate90Count === 0) {
    return base;
  }

  // Apply optional rotation / skew for pipeline robustness testing
  const out = document.createElement('canvas');
  const swap = rotate90Count % 2 === 1;
  out.width = swap ? h : w;
  out.height = swap ? w : h;
  const octx = out.getContext('2d')!;
  octx.fillStyle = '#e5e0d8';
  octx.fillRect(0, 0, out.width, out.height);
  octx.translate(out.width / 2, out.height / 2);
  octx.rotate((rotate90Count * Math.PI) / 2 + (skewDeg * Math.PI) / 180);
  octx.drawImage(base, -w / 2, -h / 2);
  return out;
}
