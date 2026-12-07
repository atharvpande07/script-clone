import type { RenderConfig } from '@/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '@/lib/utils';

// Cache subtle procedural paper grain tile (256x256) so rendering stays ultra-fast
let cachedPaperGrainPattern: CanvasPattern | null = null;
let cachedPaperGrainCanvas: HTMLCanvasElement | null = null;

function getPaperGrainCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedPaperGrainCanvas) return cachedPaperGrainCanvas;

  const size = 256;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const ctx = tile.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Deterministic LCG PRNG for subtle natural paper fiber noise
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < data.length; i += 4) {
    const n = (nextRand() - 0.5) * 10;
    const base = 253 + n;
    data[i] = Math.min(255, Math.max(244, base));
    data[i + 1] = Math.min(255, Math.max(243, base - 1));
    data[i + 2] = Math.min(255, Math.max(238, base - 4));
    data[i + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  cachedPaperGrainCanvas = tile;
  return tile;
}

/**
 * Draws realistic 300-DPI A4 paper background (ruled notebook, engineering grid, or plain)
 * onto the given CanvasRenderingContext2D assumed to be in canonical 2480x3508 coordinates.
 */
export function renderPaperBackground(
  ctx: CanvasRenderingContext2D,
  config: RenderConfig
): void {
  // Base warm paper fill
  ctx.save();
  ctx.fillStyle = '#fdfcf8';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const grain = getPaperGrainCanvas();
  if (grain) {
    if (!cachedPaperGrainPattern) {
      cachedPaperGrainPattern = ctx.createPattern(grain, 'repeat');
    }
    if (cachedPaperGrainPattern) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = cachedPaperGrainPattern;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.globalAlpha = 1;
    }
  }

  if (config.paperType === 'ruled') {
    const startY = config.marginTop;
    const endY = CANVAS_HEIGHT - config.marginBottom;
    const step = Math.max(40, config.lineSpacing);

    // Header double-rule above first writing line
    const headerRuleY = startY - step;
    if (headerRuleY > 80) {
      ctx.strokeStyle = 'rgba(130, 175, 218, 0.72)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, headerRuleY);
      ctx.lineTo(CANVAS_WIDTH, headerRuleY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(130, 175, 218, 0.42)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, headerRuleY - 8);
      ctx.lineTo(CANVAS_WIDTH, headerRuleY - 8);
      ctx.stroke();
    }

    // Horizontal ruled lines (each line is the writing baseline)
    ctx.strokeStyle = 'rgba(148, 189, 226, 0.75)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    for (let y = startY; y <= endY; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_WIDTH, y);
    }
    ctx.stroke();

    // Vertical red/pink left margin rule
    const marginRuleX = Math.max(90, config.marginLeft - 38);
    ctx.strokeStyle = 'rgba(232, 130, 130, 0.78)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(marginRuleX, 0);
    ctx.lineTo(marginRuleX, CANVAS_HEIGHT);
    ctx.stroke();

    // Subtle 3-hole punch marks on extreme left edge for college loose-leaf realism
    const holePositions = [420, CANVAS_HEIGHT / 2, CANVAS_HEIGHT - 420];
    for (const hy of holePositions) {
      ctx.fillStyle = 'rgba(226, 224, 218, 0.85)';
      ctx.beginPath();
      ctx.arc(72, hy, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(195, 192, 185, 0.9)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  } else if (config.paperType === 'grid') {
    // 5mm engineering graph grid (~59 px at 300 DPI)
    const minorStep = 59;
    const majorEvery = 5;

    ctx.strokeStyle = 'rgba(166, 200, 228, 0.42)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let x = 0, col = 0; x <= CANVAS_WIDTH; x += minorStep, col++) {
      if (col % majorEvery !== 0) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CANVAS_HEIGHT);
      }
    }
    for (let y = 0, row = 0; y <= CANVAS_HEIGHT; y += minorStep, row++) {
      if (row % majorEvery !== 0) {
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_WIDTH, y);
      }
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(130, 174, 214, 0.65)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let x = 0, col = 0; x <= CANVAS_WIDTH; x += minorStep, col++) {
      if (col % majorEvery === 0) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CANVAS_HEIGHT);
      }
    }
    for (let y = 0, row = 0; y <= CANVAS_HEIGHT; y += minorStep, row++) {
      if (row % majorEvery === 0) {
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_WIDTH, y);
      }
    }
    ctx.stroke();
  }

  ctx.restore();
}
