import type { GlyphVariation, UserHandwritingProfile } from '@/types';
import { CALIBRATION_CELLS } from './templateSpec';

// Canonical 300-DPI glyph target metrics (aligned with 88px college-ruled lineSpacing)
export const CANONICAL_GLYPH_BOX_HEIGHT = 96;
export const CANONICAL_BASELINE_Y = 70; // ~73% from top, leaving 26px for descenders (g, y, p, q, j)

let fontLoadedPromise: Promise<void> | null = null;

/**
 * Ensures the open-source handwritten fallback font (Caveat) is loaded in the browser
 * before rendering fallback glyphs on Canvas.
 */
export async function ensureHandwritingFontLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  if (!fontLoadedPromise) {
    fontLoadedPromise = (async () => {
      try {
        await document.fonts.ready;
        await document.fonts.load('500 64px "Caveat"');
      } catch {
        // Ignore font load errors in headless/offline environments; falls back to cursive
      }
    })();
  }
  await fontLoadedPromise;
}

/**
 * Renders a single character using the pre-packaged handwritten fallback font
 * into a pure-black transparent PNG data URL with accurate baseline metrics.
 */
export function createFallbackGlyph(
  char: string,
  variationIndex = 1,
  id?: string,
  isSample = false
): GlyphVariation {
  const glyphId = id ?? `${char}_fallback_${variationIndex}`;

  // Fallback for non-DOM environments (should not occur in browser execution)
  if (typeof document === 'undefined') {
    return {
      id: glyphId,
      char,
      dataUrl: '',
      width: 34,
      height: CANONICAL_GLYPH_BOX_HEIGHT,
      baselineY: CANONICAL_BASELINE_Y,
      isFallback: !isSample,
    };
  }

  const tempW = 140;
  const tempH = 140;
  const canvas = document.createElement('canvas');
  canvas.width = tempW;
  canvas.height = tempH;
  const ctx = canvas.getContext('2d')!;

  const fontSize = 72;
  const baseLine = 94;

  // Subtle organic variation for multi-variation sample or fallback glyphs
  const tiltDeg = (variationIndex - 2) * 2.2 + ((char.charCodeAt(0) % 5) - 2) * 0.6;
  const scaleX = 1 + (variationIndex - 2) * 0.035;
  const scaleY = 1 - (variationIndex - 2) * 0.025;

  ctx.save();
  ctx.translate(tempW / 2, baseLine);
  ctx.rotate((tiltDeg * Math.PI) / 180);
  ctx.scale(scaleX, scaleY);
  ctx.fillStyle = '#000000';
  ctx.font = `500 ${fontSize}px "Caveat", "Segoe Script", "Comic Sans MS", cursive`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(char, 0, 0);
  ctx.restore();

  // Compute tight bounding box around non-transparent ink pixels
  const imgData = ctx.getImageData(0, 0, tempW, tempH);
  const { data } = imgData;
  let minX = tempW;
  let maxX = -1;
  let minY = tempH;
  let maxY = -1;

  for (let y = 0; y < tempH; y++) {
    for (let x = 0; x < tempW; x++) {
      const a = data[(y * tempW + x) * 4 + 3];
      if (a > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Punctuation / thin glyphs fallback bounds
  if (maxX < minX || maxY < minY) {
    return {
      id: glyphId,
      char,
      dataUrl: canvas.toDataURL('image/png'),
      width: 24,
      height: 60,
      baselineY: 48,
      isFallback: !isSample,
    };
  }

  const padX = 4;
  const padY = 4;
  const cropX = Math.max(0, minX - padX);
  const cropY = Math.max(0, minY - padY);
  const cropW = Math.min(tempW - cropX, maxX - minX + 1 + padX * 2);
  const cropH = Math.min(tempH - cropY, maxY - minY + 1 + padY * 2);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = cropW;
  outCanvas.height = cropH;
  const octx = outCanvas.getContext('2d')!;
  octx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

  // Baseline distance from the cropped top edge
  const baselineY = baseLine - cropY;

  return {
    id: glyphId,
    char,
    dataUrl: outCanvas.toDataURL('image/png'),
    width: cropW,
    height: cropH,
    baselineY,
    isFallback: !isSample,
  };
}

/**
 * Generates a full built-in sample handwriting profile so users can immediately
 * preview the workspace or populate missing glyphs.
 */
export async function generateSampleHandwritingProfile(
  name = 'Sample Student Handwriting'
): Promise<UserHandwritingProfile> {
  await ensureHandwritingFontLoaded();

  const glyphs: Record<string, GlyphVariation[]> = {};
  for (const cell of CALIBRATION_CELLS) {
    const variation = createFallbackGlyph(cell.char, cell.variationIndex, cell.id, true);
    if (!glyphs[cell.char]) {
      glyphs[cell.char] = [];
    }
    glyphs[cell.char].push(variation);
  }

  return {
    id: `profile_sample_${Date.now()}`,
    name,
    createdAt: Date.now(),
    baselineOffset: 0,
    letterSpacing: 3,
    wordSpacing: 28,
    glyphs,
    isSampleProfile: true,
  };
}
