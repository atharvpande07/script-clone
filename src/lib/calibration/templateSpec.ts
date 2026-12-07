import type { CalibrationCellSpec } from '@/types';
import { A4_HEIGHT_MM, A4_WIDTH_MM, CANVAS_HEIGHT, CANVAS_WIDTH } from '@/lib/utils';

// Canonical A4 Template Geometry (all measurements in mm, mapped to 300 DPI px)
export const TEMPLATE_COLS = 10;
export const TEMPLATE_ROWS = 14;
export const TOTAL_TEMPLATE_CELLS = TEMPLATE_COLS * TEMPLATE_ROWS; // 140 cells

export const REG_MARK_SIZE_MM = 9; // 9mm x 9mm high-contrast corner mark
export const REG_MARK_INSET_MM = 12; // Center at 12mm from page edge

export const REG_MARKS_MM = {
  topLeft: { x: REG_MARK_INSET_MM, y: REG_MARK_INSET_MM },
  topRight: { x: A4_WIDTH_MM - REG_MARK_INSET_MM, y: REG_MARK_INSET_MM },
  bottomRight: { x: A4_WIDTH_MM - REG_MARK_INSET_MM, y: A4_HEIGHT_MM - REG_MARK_INSET_MM },
  bottomLeft: { x: REG_MARK_INSET_MM, y: A4_HEIGHT_MM - REG_MARK_INSET_MM },
} as const;

export const GRID_ORIGIN_X_MM = 15;
export const GRID_ORIGIN_Y_MM = 31;
export const GRID_WIDTH_MM = 180; // 10 cols * 18mm
export const GRID_HEIGHT_MM = 245; // 14 rows * 17.5mm
export const CELL_WIDTH_MM = GRID_WIDTH_MM / TEMPLATE_COLS; // 18.0 mm
export const CELL_HEIGHT_MM = GRID_HEIGHT_MM / TEMPLATE_ROWS; // 17.5 mm
export const CELL_HEADER_MM = 3.8; // Top label band height

export function mmToPxX(mm: number): number {
  return (mm / A4_WIDTH_MM) * CANVAS_WIDTH;
}

export function mmToPxY(mm: number): number {
  return (mm / A4_HEIGHT_MM) * CANVAS_HEIGHT;
}

export const REG_MARKS_PX = {
  topLeft: { x: mmToPxX(REG_MARKS_MM.topLeft.x), y: mmToPxY(REG_MARKS_MM.topLeft.y) },
  topRight: { x: mmToPxX(REG_MARKS_MM.topRight.x), y: mmToPxY(REG_MARKS_MM.topRight.y) },
  bottomRight: { x: mmToPxX(REG_MARKS_MM.bottomRight.x), y: mmToPxY(REG_MARKS_MM.bottomRight.y) },
  bottomLeft: { x: mmToPxX(REG_MARKS_MM.bottomLeft.x), y: mmToPxY(REG_MARKS_MM.bottomLeft.y) },
};

const SYMBOL_LIST: Array<{ char: string; name: string }> = [
  { char: '.', name: 'dot' },
  { char: ',', name: 'comma' },
  { char: '?', name: 'qmark' },
  { char: '!', name: 'exclam' },
  { char: ':', name: 'colon' },
  { char: ';', name: 'semi' },
  { char: "'", name: 'squote' },
  { char: '"', name: 'dquote' },
  { char: '-', name: 'minus' },
  { char: '+', name: 'plus' },
  { char: '=', name: 'eq' },
  { char: '(', name: 'lparen' },
  { char: ')', name: 'rparen' },
  { char: '%', name: 'pct' },
  { char: '/', name: 'slash' },
  { char: '*', name: 'star' },
  { char: '<', name: 'lt' },
  { char: '>', name: 'gt' },
  { char: '[', name: 'lbrack' },
  { char: ']', name: 'rbrack' },
  { char: '#', name: 'hash' },
  { char: '&', name: 'amp' },
  { char: '_', name: 'under' },
  { char: '@', name: 'at' },
  { char: '$', name: 'dollar' },
  { char: '^', name: 'caret' },
];

export function buildCalibrationCells(): CalibrationCellSpec[] {
  const cells: CalibrationCellSpec[] = [];
  let index = 0;

  const pushCell = (
    char: string,
    variationIndex: number,
    id: string,
    label: string,
    category: CalibrationCellSpec['category']
  ) => {
    const row = Math.floor(index / TEMPLATE_COLS);
    const col = index % TEMPLATE_COLS;
    cells.push({
      index,
      row,
      col,
      id,
      char,
      variationIndex,
      label,
      category,
    });
    index++;
  };

  // 1. Uppercase A-Z (26)
  for (let i = 0; i < 26; i++) {
    const ch = String.fromCharCode(65 + i);
    pushCell(ch, 1, `${ch}_1`, ch, 'uppercase');
  }

  // 2. Lowercase a-z x 3 variations (78)
  for (let i = 0; i < 26; i++) {
    const ch = String.fromCharCode(97 + i);
    for (let v = 1; v <= 3; v++) {
      pushCell(ch, v, `${ch}_${v}`, `${ch} (${v})`, 'lowercase');
    }
  }

  // 3. Numerals 0-9 (10)
  for (let i = 0; i < 10; i++) {
    const ch = String(i);
    pushCell(ch, 1, `num_${ch}_1`, ch, 'numeral');
  }

  // 4. Standard punctuation & mathematical operators (26)
  for (const sym of SYMBOL_LIST) {
    if (index >= TOTAL_TEMPLATE_CELLS) break;
    pushCell(sym.char, 1, `sym_${sym.name}_1`, sym.char, 'symbol');
  }

  return cells;
}

export const CALIBRATION_CELLS: CalibrationCellSpec[] = buildCalibrationCells();

/**
 * Returns the exact writing-box bounding rectangle (in 300-DPI canonical A4 px)
 * inset safely inside the cell borders and below the header label strip.
 */
export function getCellWritingBoxPx(cell: CalibrationCellSpec): {
  x: number;
  y: number;
  width: number;
  height: number;
  baselineRatio: number;
} {
  const cellXmm = GRID_ORIGIN_X_MM + cell.col * CELL_WIDTH_MM;
  const cellYmm = GRID_ORIGIN_Y_MM + cell.row * CELL_HEIGHT_MM;

  // Inset to strictly exclude printed cell lines and label header
  const padXmm = 1.4;
  const padTopMm = CELL_HEADER_MM + 0.9;
  const padBottomMm = 1.1;

  const x = Math.round(mmToPxX(cellXmm + padXmm));
  const y = Math.round(mmToPxY(cellYmm + padTopMm));
  const width = Math.round(mmToPxX(CELL_WIDTH_MM - padXmm * 2));
  const height = Math.round(mmToPxY(CELL_HEIGHT_MM - padTopMm - padBottomMm));

  // Baseline guide sits 72% down the writing zone
  return { x, y, width, height, baselineRatio: 0.72 };
}
