import { createNoise2D, type NoiseFunction2D } from 'simplex-noise';
import type {
  GlyphVariation,
  PageRenderMetrics,
  RenderConfig,
  UserHandwritingProfile,
} from '@/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH, PX_PER_CM } from '@/lib/utils';
import { countWords, parseAssignmentMarkdown } from './markdownParser';
import { GlyphRenderCache } from './glyphCache';
import { renderPaperBackground } from './paperRenderer';

export interface PlacedGlyphOp {
  kind: 'glyph';
  glyph: GlyphVariation;
  x: number;
  y: number;
  width: number;
  height: number;
  baselineY: number;
  angleRad: number;
  color: string;
  alpha: number;
  bold: boolean;
}

export interface PlacedSpacerOp {
  kind: 'spacer';
  yStart: number;
  heightPx: number;
  cm: number;
}

export type PageDrawOp = PlacedGlyphOp | PlacedSpacerOp;

export interface PageLayout {
  pageIndex: number;
  ops: PageDrawOp[];
  lineCount: number;
}

export interface DocumentLayout {
  pages: PageLayout[];
  metrics: PageRenderMetrics;
}

/**
 * Deterministic seeded PRNG (Mulberry32) so Simplex noise remains consistent
 * across renders without flickering on unrelated UI changes.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Computes the complete multi-page 300-DPI typesetting layout for the assignment text.
 * Applies:
 * - Dual-pen color assignment (Question vs Answer)
 * - Alternates cycling (round-robin across lowercase variations)
 * - Simplex-noise baseline jitter, character tilt (±1.5°), and spacing micro-drifts
 * - Progressive margin fatigue (2–4% inward drift toward bottom of each page)
 * - Dynamic [spacer: Xcm] diagram gaps and automatic A4 pagination
 */
export function computeDocumentLayout(
  rawText: string,
  profile: UserHandwritingProfile,
  config: RenderConfig,
  cache: GlyphRenderCache
): DocumentLayout {
  const blocks = parseAssignmentMarkdown(rawText);
  const noise2D: NoiseFunction2D = createNoise2D(mulberry32(config.seed || 42));

  const scale = clamp(config.glyphScale, 0.55, 1.6);
  const letterSpacing = profile.letterSpacing * scale;
  const wordSpacing = profile.wordSpacing * scale;
  const lineSpacing = Math.max(44, config.lineSpacing);
  const maxRightX = CANVAS_WIDTH - config.marginRight;
  const maxBottomY = CANVAS_HEIGHT - config.marginBottom;
  const usablePageHeight = Math.max(200, maxBottomY - config.marginTop);

  // Per-character round-robin counter for variation cycling
  const variantPointers: Record<string, number> = {};
  const nextVariant = (char: string): GlyphVariation | null => {
    const variants = cache.getVariationsForChar(char, profile);
    if (!variants || variants.length === 0) return null;
    const key = char;
    const idx = variantPointers[key] ?? 0;
    variantPointers[key] = (idx + 1) % variants.length;
    return variants[idx];
  };

  const peekWordWidth = (word: string): number => {
    let w = 0;
    for (const ch of word) {
      const variants = cache.getVariationsForChar(ch, profile);
      if (!variants || variants.length === 0) {
        w += 18 * scale + letterSpacing;
        continue;
      }
      const g = variants[0];
      w += g.width * scale + letterSpacing;
    }
    return w;
  };

  const pages: PageLayout[] = [];
  let currentPage: PageLayout = { pageIndex: 0, ops: [], lineCount: 0 };
  pages.push(currentPage);

  let cursorY = config.marginTop;
  let globalStep = 0;
  let globalWordIdx = 0;
  let globalLineIdx = 0;
  let totalEstimatedLines = 0;

  const computeLineStartX = (y: number, indentLevel: number, lineIdx: number): number => {
    // Margin fatigue: drifts 3.2% of page width inward at bottom of page (scaled by config.marginFatigue)
    const pageProgress = clamp((y - config.marginTop) / usablePageHeight, 0, 1);
    const fatigueDrift = pageProgress * (CANVAS_WIDTH * 0.032) * config.marginFatigue;
    const organicStartJitter = noise2D(lineIdx * 0.42, 0.3) * 11 * config.jitterIntensity;
    const indentOffset = indentLevel * 58;
    return config.marginLeft + indentOffset + fatigueDrift + organicStartJitter;
  };

  const advanceLineOrPage = (indentLevel: number, extraRows = 1): number => {
    cursorY += lineSpacing * extraRows;
    globalLineIdx++;
    totalEstimatedLines++;

    if (cursorY > maxBottomY) {
      currentPage = {
        pageIndex: pages.length,
        ops: [],
        lineCount: 0,
      };
      pages.push(currentPage);
      cursorY = config.marginTop;
    }
    currentPage.lineCount++;
    return computeLineStartX(cursorY, indentLevel, globalLineIdx);
  };

  // Start first line
  let cursorX = computeLineStartX(cursorY, 0, globalLineIdx);
  currentPage.lineCount = 1;
  totalEstimatedLines = 1;

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const block = blocks[bIdx];

    if (block.type === 'blank') {
      if (bIdx > 0) {
        cursorX = advanceLineOrPage(0, 1);
      }
      continue;
    }

    if (block.type === 'spacer') {
      const requestedPx = Math.round((block.spacerCm ?? 3) * PX_PER_CM);
      // Snap spacer height to a clean multiple of lineSpacing when on ruled paper
      const spacerHeight =
        config.paperType === 'ruled'
          ? Math.max(lineSpacing, Math.ceil(requestedPx / lineSpacing) * lineSpacing)
          : requestedPx;

      // If spacer doesn't fit on current page, start fresh on next page
      if (cursorY + spacerHeight > maxBottomY && currentPage.ops.length > 0) {
        currentPage = { pageIndex: pages.length, ops: [], lineCount: 1 };
        pages.push(currentPage);
        cursorY = config.marginTop;
      }

      const yStart = cursorY - lineSpacing * 0.65;
      currentPage.ops.push({
        kind: 'spacer',
        yStart,
        heightPx: spacerHeight,
        cm: block.spacerCm ?? 3,
      });

      cursorY += spacerHeight;
      if (cursorY > maxBottomY) {
        currentPage = { pageIndex: pages.length, ops: [], lineCount: 1 };
        pages.push(currentPage);
        cursorY = config.marginTop;
      }
      globalLineIdx++;
      cursorX = computeLineStartX(cursorY, 0, globalLineIdx);
      continue;
    }

    // Question or Answer block
    const penColor =
      block.type === 'question' ? config.questionColor : config.answerColor;

    // Reset cursorX to current block's indentation on a new block line
    if (bIdx > 0 && blocks[bIdx - 1].type !== 'blank' && blocks[bIdx - 1].type !== 'spacer') {
      cursorX = advanceLineOrPage(block.indentLevel, 1);
    } else {
      cursorX = computeLineStartX(cursorY, block.indentLevel, globalLineIdx);
    }

    // Build word tokens preserving bold flags
    interface WordToken {
      chars: Array<{ char: string; bold: boolean }>;
    }
    const wordTokens: WordToken[] = [];

    if (block.bulletPrefix) {
      wordTokens.push({
        chars: block.bulletPrefix.split('').map((c) => ({ char: c, bold: false })),
      });
    }

    for (const seg of block.segments) {
      const parts = seg.text.split(/(\s+)/);
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          // Word boundary marker: push empty token to ensure separation if needed
          if (
            wordTokens.length > 0 &&
            wordTokens[wordTokens.length - 1].chars.length > 0
          ) {
            wordTokens.push({ chars: [] });
          }
        } else {
          if (
            wordTokens.length === 0 ||
            wordTokens[wordTokens.length - 1].chars.length === 0
          ) {
            if (wordTokens.length === 0) {
              wordTokens.push({ chars: [] });
            }
          }
          const current = wordTokens[wordTokens.length - 1];
          for (const ch of part) {
            current.chars.push({ char: ch, bold: seg.bold });
          }
        }
      }
    }

    const nonEmptyWords = wordTokens.filter((w) => w.chars.length > 0);
    const listHangIndent = block.bulletPrefix ? block.indentLevel + 0.65 : block.indentLevel;

    for (let wIdx = 0; wIdx < nonEmptyWords.length; wIdx++) {
      const token = nonEmptyWords[wIdx];
      const wordStr = token.chars.map((c) => c.char).join('');
      const wordWidth = peekWordWidth(wordStr);

      // Wrap to next line if word overflows right margin (unless already at start of line)
      const lineStartMin = computeLineStartX(cursorY, block.indentLevel, globalLineIdx) + 12;
      if (cursorX > lineStartMin && cursorX + wordWidth > maxRightX) {
        cursorX = advanceLineOrPage(listHangIndent, 1);
      }

      // Render each character in the word
      for (let cIdx = 0; cIdx < token.chars.length; cIdx++) {
        const { char, bold } = token.chars[cIdx];
        const glyph = nextVariant(char);
        if (!glyph) {
          cursorX += 18 * scale + letterSpacing;
          continue;
        }

        const drawW = glyph.width * scale;
        const drawH = glyph.height * scale;
        const baselineY = (glyph.baselineY ?? glyph.height * 0.74) * scale;

        // Character-level wrap guard for extraordinarily long unbroken strings (URLs, etc.)
        if (cursorX + drawW > maxRightX + 20 && cursorX > lineStartMin) {
          cursorX = advanceLineOrPage(listHangIndent, 1);
        }

        // Simplex noise wrist/hand physics:
        // 1) Continuous baseline drift
        const waveDy =
          noise2D(globalStep * 0.085, 1.3) * 4.2 * config.jitterIntensity +
          noise2D(globalLineIdx * 0.31, 7.1) * 2.8 * config.jitterIntensity;
        // 2) Subtle character tilt (±1.5 deg scaled by jitterIntensity)
        const angleDeg =
          noise2D(globalStep * 0.055, 2.7) * 1.5 * config.jitterIntensity;
        const angleRad = (angleDeg * Math.PI) / 180;
        // 3) Micro letter-spacing drift
        const spacingNoise =
          noise2D(globalStep * 0.38, 3.9) * 1.8 * config.jitterIntensity;
        // 4) Realistic ballpoint pressure / ink opacity modulation
        const alpha = clamp(
          config.inkBleedOpacity + noise2D(globalStep * 0.22, 9.1) * 0.03,
          0.82,
          0.96
        );

        currentPage.ops.push({
          kind: 'glyph',
          glyph,
          x: cursorX,
          y: cursorY + profile.baselineOffset + waveDy,
          width: drawW,
          height: drawH,
          baselineY,
          angleRad,
          color: penColor,
          alpha,
          bold,
        });

        cursorX += drawW + letterSpacing + spacingNoise;
        globalStep++;
      }

      // Word spacing with organic Simplex micro-drift
      const wordDrift =
        noise2D(globalWordIdx * 0.33, 5.2) * 5.0 * config.jitterIntensity;
      cursorX += Math.max(10 * scale, wordSpacing + wordDrift);
      globalWordIdx++;
    }
  }

  return {
    pages,
    metrics: {
      totalPages: pages.length,
      wordCount: countWords(rawText),
      charCount: rawText.length,
      estimatedLines: totalEstimatedLines,
    },
  };
}

/**
 * Renders a single page of a computed DocumentLayout onto a CanvasRenderingContext2D.
 * Assumes target canvas dimensions are `CANVAS_WIDTH * renderScale` by `CANVAS_HEIGHT * renderScale`.
 */
export function renderPageToCanvas(
  ctx: CanvasRenderingContext2D,
  page: PageLayout,
  config: RenderConfig,
  cache: GlyphRenderCache,
  options: {
    renderScale?: number;
    isExport?: boolean;
  } = {}
): void {
  const renderScale = options.renderScale ?? 1;
  const isExport = options.isExport ?? false;

  ctx.save();
  ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);

  // 1. Draw paper texture & notebook rules
  renderPaperBackground(ctx, config);

  // 2. Render page operations (glyphs & spacers)
  for (const op of page.ops) {
    if (op.kind === 'spacer') {
      if (!isExport) {
        // Subtle editor-only visual guide for physical diagram area
        ctx.save();
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
        ctx.fillStyle = 'rgba(241, 245, 249, 0.42)';
        ctx.lineWidth = 3;
        ctx.setLineDash([14, 10]);
        const boxX = config.marginLeft;
        const boxW = CANVAS_WIDTH - config.marginLeft - config.marginRight;
        ctx.fillRect(boxX, op.yStart, boxW, op.heightPx);
        ctx.strokeRect(boxX, op.yStart, boxW, op.heightPx);

        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(71, 85, 105, 0.72)';
        ctx.font = '600 32px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          `Diagram Space (${op.cm.toFixed(1)} cm — blank on PDF export)`,
          boxX + boxW / 2,
          op.yStart + op.heightPx / 2
        );
        ctx.restore();
      }
      continue;
    }

    const tinted = cache.getTintedCanvas(op.glyph, op.color);
    if (!tinted) continue;

    ctx.save();
    ctx.translate(op.x, op.y);
    ctx.rotate(op.angleRad);
    ctx.globalAlpha = op.alpha;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(tinted, 0, -op.baselineY, op.width, op.height);

    // Bold emphasis: subtle double-pass ink stroke
    if (op.bold) {
      ctx.globalAlpha = op.alpha * 0.55;
      ctx.drawImage(tinted, 1.4, -op.baselineY + 0.5, op.width, op.height);
    }
    ctx.restore();
  }

  ctx.restore();
}
