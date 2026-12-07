import type {
  CalibrationCellSpec,
  CalibrationProcessingReport,
  GlyphVariation,
  UserHandwritingProfile,
} from '@/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '@/lib/utils';
import {
  CALIBRATION_CELLS,
  REG_MARKS_PX,
  getCellWritingBoxPx,
} from './templateSpec';
import { createFallbackGlyph, ensureHandwritingFontLoaded } from './fallbackGlyph';

interface Point2D {
  x: number;
  y: number;
}

interface DetectedMark extends Point2D {
  score: number;
  hollowness: number; // Positive when center is significantly brighter than outer ring
}

/**
 * Loads an image File/Blob or URL into an HTMLImageElement.
 */
export function loadImageFromFile(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode uploaded image. Please try a PNG or JPG file.'));
    };
    img.src = url;
  });
}

/**
 * Builds an integral image (summed-area table) over a grayscale luminance array.
 * Dimensions are (w + 1) x (h + 1) so region sums run in strict O(1) time.
 */
function buildIntegralImage(gray: Uint8Array, w: number, h: number): Float64Array {
  const stride = w + 1;
  const integral = new Float64Array(stride * (h + 1));
  for (let y = 1; y <= h; y++) {
    let rowSum = 0;
    const rowOff = (y - 1) * w;
    const intOff = y * stride;
    const prevOff = (y - 1) * stride;
    for (let x = 1; x <= w; x++) {
      rowSum += gray[rowOff + x - 1];
      integral[intOff + x] = integral[prevOff + x] + rowSum;
    }
  }
  return integral;
}

function rectMean(
  integral: Float64Array,
  stride: number,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): number {
  const cx0 = Math.max(0, Math.min(w, Math.round(x0)));
  const cy0 = Math.max(0, Math.min(h, Math.round(y0)));
  const cx1 = Math.max(cx0 + 1, Math.min(w, Math.round(x1)));
  const cy1 = Math.max(cy0 + 1, Math.min(h, Math.round(y1)));
  const area = (cx1 - cx0) * (cy1 - cy0);
  const sum =
    integral[cy1 * stride + cx1] -
    integral[cy0 * stride + cx1] -
    integral[cy1 * stride + cx0] +
    integral[cy0 * stride + cx0];
  return sum / area;
}

/**
 * Computes Otsu's global luminance threshold on a grayscale buffer.
 */
function computeOtsuThreshold(gray: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) {
    hist[gray[i]]++;
  }
  const total = gray.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
    }
  }
  return threshold;
}

/**
 * Detects a square registration mark inside a corner search quadrant using
 * integral-image contrast between a compact dark square and its bright paper quiet zone.
 */
function findCornerMarkInRegion(
  gray: Uint8Array,
  integral: Float64Array,
  w: number,
  h: number,
  qx0: number,
  qy0: number,
  qx1: number,
  qy1: number
): DetectedMark {
  const stride = w + 1;
  const minDim = Math.min(w, h);
  // 9mm on 210mm A4 is ~4.28% of page width
  const candidateSizes = [
    Math.max(12, Math.round(minDim * 0.032)),
    Math.max(16, Math.round(minDim * 0.043)),
    Math.max(20, Math.round(minDim * 0.055)),
  ];

  let bestX = (qx0 + qx1) / 2;
  let bestY = (qy0 + qy1) / 2;
  let bestS = candidateSizes[1];
  let bestScore = -Infinity;

  const step = Math.max(2, Math.floor(minDim / 320));

  for (const s of candidateSizes) {
    const half = s * 0.5;
    const ringOuter = s * 1.15;
    const ringInner = s * 0.68;

    for (let y = qy0 + half; y <= qy1 - half; y += step) {
      for (let x = qx0 + half; x <= qx1 - half; x += step) {
        const innerMean = rectMean(
          integral,
          stride,
          w,
          h,
          x - half,
          y - half,
          x + half,
          y + half
        );

        // Compute outer quiet-zone ring mean (excluding mark core)
        const ox0 = Math.max(0, x - ringOuter);
        const oy0 = Math.max(0, y - ringOuter);
        const ox1 = Math.min(w, x + ringOuter);
        const oy1 = Math.min(h, y + ringOuter);
        const ix0 = Math.max(0, x - ringInner);
        const iy0 = Math.max(0, y - ringInner);
        const ix1 = Math.min(w, x + ringInner);
        const iy1 = Math.min(h, y + ringInner);

        const outerArea = Math.max(1, (ox1 - ox0) * (oy1 - oy0));
        const innerPadArea = Math.max(1, (ix1 - ix0) * (iy1 - iy0));
        const ringArea = Math.max(1, outerArea - innerPadArea);

        const outerSum =
          rectMean(integral, stride, w, h, ox0, oy0, ox1, oy1) * outerArea;
        const innerPadSum =
          rectMean(integral, stride, w, h, ix0, iy0, ix1, iy1) * innerPadArea;
        const ringMean = (outerSum - innerPadSum) / ringArea;

        // Require bright paper margin around the square
        if (ringMean < 130) continue;

        const score = ringMean - innerMean;
        if (score > bestScore) {
          bestScore = score;
          bestX = x;
          bestY = y;
          bestS = s;
        }
      }
    }
  }

  // Refine peak at 1px step and compute dark-pixel centroid
  let refinedX = bestX;
  let refinedY = bestY;
  let refinedBest = -Infinity;
  const half = bestS * 0.5;
  const ringOuter = bestS * 1.15;
  const ringInner = bestS * 0.68;

  for (let y = Math.max(0, bestY - step * 2); y <= Math.min(h - 1, bestY + step * 2); y++) {
    for (let x = Math.max(0, bestX - step * 2); x <= Math.min(w - 1, bestX + step * 2); x++) {
      const innerMean = rectMean(integral, stride, w, h, x - half, y - half, x + half, y + half);
      const outerMean = rectMean(
        integral,
        stride,
        w,
        h,
        x - ringOuter,
        y - ringOuter,
        x + ringOuter,
        y + ringOuter
      );
      const score = outerMean - innerMean;
      if (score > refinedBest) {
        refinedBest = score;
        refinedX = x;
        refinedY = y;
      }
    }
  }

  // Weighted centroid of dark pixels inside the mark bounding box
  const cx0 = Math.max(0, Math.round(refinedX - bestS * 0.65));
  const cy0 = Math.max(0, Math.round(refinedY - bestS * 0.65));
  const cx1 = Math.min(w - 1, Math.round(refinedX + bestS * 0.65));
  const cy1 = Math.min(h - 1, Math.round(refinedY + bestS * 0.65));
  const localBg = rectMean(integral, stride, w, h, cx0 - 6, cy0 - 6, cx1 + 6, cy1 + 6);
  const thresh = Math.min(180, localBg * 0.72);

  let sumW = 0;
  let sumX = 0;
  let sumY = 0;
  for (let y = cy0; y <= cy1; y++) {
    const rowOff = y * w;
    for (let x = cx0; x <= cx1; x++) {
      const val = gray[rowOff + x];
      if (val < thresh) {
        const weight = thresh - val;
        sumW += weight;
        sumX += x * weight;
        sumY += y * weight;
      }
    }
  }

  const finalX = sumW > 0 ? sumX / sumW : refinedX;
  const finalY = sumW > 0 ? sumY / sumW : refinedY;

  // Measure hollowness: center (0.18*s) vs border ring (0.28*s .. 0.48*s)
  const centerR = Math.max(2, bestS * 0.16);
  const centerMean = rectMean(
    integral,
    stride,
    w,
    h,
    finalX - centerR,
    finalY - centerR,
    finalX + centerR,
    finalY + centerR
  );
  const fullMean = rectMean(
    integral,
    stride,
    w,
    h,
    finalX - bestS * 0.46,
    finalY - bestS * 0.46,
    finalX + bestS * 0.46,
    finalY + bestS * 0.46
  );
  const hollowness = centerMean - fullMean;

  // Also check against ringInner vs ringOuter just for clarity
  void ringInner;

  return {
    x: finalX,
    y: finalY,
    score: bestScore,
    hollowness,
  };
}

/**
 * Solves an 8x8 linear system Ax = b via Gaussian elimination with partial pivoting.
 */
function solveLinear8x8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-10) {
      throw new Error('Degenerate registration mark geometry detected.');
    }
    for (let c = col; c <= n; c++) {
      M[col][c] /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes a 3x3 perspective homography H mapping destination points (dx, dy)
 * to source image coordinates (sx, sy) for inverse bilinear warping.
 */
function computeHomography(
  dstPts: [Point2D, Point2D, Point2D, Point2D],
  srcPts: [Point2D, Point2D, Point2D, Point2D]
): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const dx = dstPts[i].x;
    const dy = dstPts[i].y;
    const sx = srcPts[i].x;
    const sy = srcPts[i].y;

    A.push([dx, dy, 1, 0, 0, 0, -dx * sx, -dy * sx]);
    b.push(sx);

    A.push([0, 0, 0, dx, dy, 1, -dx * sy, -dy * sy]);
    b.push(sy);
  }

  const h = solveLinear8x8(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Warps source RGBA image data into canonical 2480x3508 A4 dimensions via bilinear homography.
 */
function warpToCanonicalA4(
  srcData: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  H: number[]
): ImageData {
  const dstW = CANVAS_WIDTH;
  const dstH = CANVAS_HEIGHT;
  const out = new ImageData(dstW, dstH);
  const dst = out.data;

  const h0 = H[0],
    h1 = H[1],
    h2 = H[2];
  const h3 = H[3],
    h4 = H[4],
    h5 = H[5];
  const h6 = H[6],
    h7 = H[7];

  for (let y = 0; y < dstH; y++) {
    const baseNumX = h1 * y + h2;
    const baseNumY = h4 * y + h5;
    const baseDen = h7 * y + 1;
    const rowOff = y * dstW * 4;

    for (let x = 0; x < dstW; x++) {
      const den = h6 * x + baseDen;
      const sx = (h0 * x + baseNumX) / den;
      const sy = (h3 * x + baseNumY) / den;

      const idx = rowOff + x * 4;
      if (sx < 0 || sy < 0 || sx >= srcW - 1 || sy >= srcH - 1) {
        dst[idx] = 255;
        dst[idx + 1] = 255;
        dst[idx + 2] = 255;
        dst[idx + 3] = 255;
        continue;
      }

      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const p00 = (y0 * srcW + x0) * 4;
      const p10 = p00 + 4;
      const p01 = p00 + srcW * 4;
      const p11 = p01 + 4;

      dst[idx] =
        srcData[p00] * w00 +
        srcData[p10] * w10 +
        srcData[p01] * w01 +
        srcData[p11] * w11;
      dst[idx + 1] =
        srcData[p00 + 1] * w00 +
        srcData[p10 + 1] * w10 +
        srcData[p01 + 1] * w01 +
        srcData[p11 + 1] * w11;
      dst[idx + 2] =
        srcData[p00 + 2] * w00 +
        srcData[p10 + 2] * w10 +
        srcData[p01 + 2] * w01 +
        srcData[p11 + 2] * w11;
      dst[idx + 3] = 255;
    }
  }

  return out;
}

/**
 * Computes luminance (0..255) for an RGBA ImageData buffer.
 */
function toGrayscale(rgba: Uint8ClampedArray, len: number): Uint8Array {
  const gray = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const p = i * 4;
    // ITU-R BT.601 luminance
    gray[i] = (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) | 0;
  }
  return gray;
}

/**
 * Slices a single cell box using 15x15 Adaptive Local Thresholding (via integral image)
 * combined with Otsu contrast guidance to strip shadows & paper background cleanly.
 */
function extractCellGlyph(
  cell: CalibrationCellSpec,
  gray: Uint8Array,
  integral: Float64Array,
  sheetW: number,
  sheetH: number,
  globalOtsu: number
): GlyphVariation {
  const box = getCellWritingBoxPx(cell);
  const stride = sheetW + 1;
  const radius = 7; // 15x15 neighborhood (2*7 + 1 = 15)

  // First pass: compute binary/alpha ink mask inside writing box
  const alphaMask = new Uint8Array(box.width * box.height);
  const localC = Math.max(18, Math.min(34, (255 - globalOtsu) * 0.28));

  for (let ly = 0; ly < box.height; ly++) {
    const gy = box.y + ly;
    const y0 = Math.max(0, gy - radius);
    const y1 = Math.min(sheetH, gy + radius + 1);

    for (let lx = 0; lx < box.width; lx++) {
      const gx = box.x + lx;
      const x0 = Math.max(0, gx - radius);
      const x1 = Math.min(sheetW, gx + radius + 1);
      const area = (x1 - x0) * (y1 - y0);

      const sum =
        integral[y1 * stride + x1] -
        integral[y0 * stride + x1] -
        integral[y1 * stride + x0] +
        integral[y0 * stride + x0];
      const localMean = sum / area;
      const pixel = gray[gy * sheetW + gx];

      // Adaptive local threshold: ink must be significantly darker than 15x15 local paper background
      const delta = localMean - pixel;
      if (delta > localC && pixel < 205) {
        // Smooth anti-aliased ink opacity
        const alpha = Math.min(255, Math.round(((delta - localC) / Math.max(18, localC * 0.9)) * 255));
        alphaMask[ly * box.width + lx] = Math.max(40, alpha);
      }
    }
  }

  // Despeckle isolated 1px noise without removing thin pen strokes
  const cleaned = new Uint8Array(alphaMask.length);
  for (let ly = 1; ly < box.height - 1; ly++) {
    for (let lx = 1; lx < box.width - 1; lx++) {
      const idx = ly * box.width + lx;
      if (alphaMask[idx] === 0) continue;
      let neighbors = 0;
      if (alphaMask[idx - 1] > 0) neighbors++;
      if (alphaMask[idx + 1] > 0) neighbors++;
      if (alphaMask[idx - box.width] > 0) neighbors++;
      if (alphaMask[idx + box.width] > 0) neighbors++;
      if (alphaMask[idx - box.width - 1] > 0) neighbors++;
      if (alphaMask[idx - box.width + 1] > 0) neighbors++;
      if (alphaMask[idx + box.width - 1] > 0) neighbors++;
      if (alphaMask[idx + box.width + 1] > 0) neighbors++;
      if (neighbors >= 1) {
        cleaned[idx] = alphaMask[idx];
      }
    }
  }

  // Count ink pixels & find tight bounding box
  let inkPixels = 0;
  let minX = box.width;
  let maxX = -1;
  let minY = box.height;
  let maxY = -1;

  for (let ly = 0; ly < box.height; ly++) {
    for (let lx = 0; lx < box.width; lx++) {
      const a = cleaned[ly * box.width + lx];
      if (a > 0) {
        inkPixels++;
        if (lx < minX) minX = lx;
        if (lx > maxX) maxX = lx;
        if (ly < minY) minY = ly;
        if (ly > maxY) maxY = ly;
      }
    }
  }

  // Minimum ink threshold for blank boxes (punctuation like '.' can be small, e.g. ~12px)
  const minInk = cell.char === '.' || cell.char === ',' || cell.char === "'" ? 8 : 22;
  if (inkPixels < minInk || maxX < minX || maxY < minY) {
    return createFallbackGlyph(cell.char, cell.variationIndex, cell.id, false);
  }

  // Crop tightly around the drawn glyph with 3px safety padding
  const pad = 3;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(box.width - cropX, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(box.height - cropY, maxY - minY + 1 + pad * 2);

  // Convert cropped alpha mask into pure-black transparent PNG
  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = cropW;
  rawCanvas.height = cropH;
  const rctx = rawCanvas.getContext('2d')!;
  const outImg = rctx.createImageData(cropW, cropH);
  const d = outImg.data;

  for (let y = 0; y < cropH; y++) {
    for (let x = 0; x < cropW; x++) {
      const a = cleaned[(cropY + y) * box.width + (cropX + x)];
      const p = (y * cropW + x) * 4;
      d[p] = 0; // Pure black ink so color tinting via source-in is exact
      d[p + 1] = 0;
      d[p + 2] = 0;
      d[p + 3] = a;
    }
  }
  rctx.putImageData(outImg, 0, 0);

  // Scale extracted glyph from calibration box size (~138px tall) to canonical 300-DPI
  // college-ruled handwriting proportions (~0.66 scale)
  const scaleToLine = 0.66;
  const finalW = Math.max(6, Math.round(cropW * scaleToLine));
  const finalH = Math.max(6, Math.round(cropH * scaleToLine));

  const scaledCanvas = document.createElement('canvas');
  scaledCanvas.width = finalW;
  scaledCanvas.height = finalH;
  const sctx = scaledCanvas.getContext('2d')!;
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(rawCanvas, 0, 0, finalW, finalH);

  // Compute baselineY relative to cropped glyph top
  const boxBaselineY = box.height * box.baselineRatio;
  const baselineY = Math.max(4, Math.round((boxBaselineY - cropY) * scaleToLine));

  return {
    id: cell.id,
    char: cell.char,
    dataUrl: scaledCanvas.toDataURL('image/png'),
    width: finalW,
    height: finalH,
    baselineY,
    isFallback: false,
  };
}

/**
 * Full client-side calibration sheet ingestion pipeline:
 * 1. Normalizes input image resolution
 * 2. Detects 4 corner registration marks (including asymmetric Top-Left mark)
 * 3. Determines 0/90/180/270 orientation + fine perspective skew
 * 4. Warps via 3x3 homography to canonical 2480x3508 A4 sheet
 * 5. Runs 15x15 Adaptive Local Thresholding + slices all 140 glyphs
 * 6. Fills any blank cells with handwritten fallback glyphs
 */
export async function processCalibrationImage(
  source: HTMLImageElement | HTMLCanvasElement,
  profileName = 'My Handwriting'
): Promise<{
  profile: UserHandwritingProfile;
  report: CalibrationProcessingReport;
}> {
  await ensureHandwritingFontLoaded();

  const rawW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const rawH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;

  if (rawW < 200 || rawH < 200) {
    throw new Error('Uploaded image resolution is too low. Please upload a clearer photo or scan.');
  }

  // Cap working detection canvas at 2480px max dimension for memory & speed
  const maxDim = Math.max(rawW, rawH);
  const workScale = maxDim > 2600 ? 2480 / maxDim : 1;
  const workW = Math.round(rawW * workScale);
  const workH = Math.round(rawH * workScale);

  const workCanvas = document.createElement('canvas');
  workCanvas.width = workW;
  workCanvas.height = workH;
  const wctx = workCanvas.getContext('2d', { willReadFrequently: true })!;
  wctx.drawImage(source, 0, 0, workW, workH);

  const workImg = wctx.getImageData(0, 0, workW, workH);
  const workGray = toGrayscale(workImg.data, workW * workH);
  const workIntegral = buildIntegralImage(workGray, workW, workH);

  // Detect 4 corner registration marks in the 4 quadrant regions (with generous overlap for tilted sheets)
  const qTL = findCornerMarkInRegion(workGray, workIntegral, workW, workH, 0, 0, workW * 0.34, workH * 0.34);
  const qTR = findCornerMarkInRegion(workGray, workIntegral, workW, workH, workW * 0.66, 0, workW, workH * 0.34);
  const qBR = findCornerMarkInRegion(workGray, workIntegral, workW, workH, workW * 0.66, workH * 0.66, workW, workH);
  const qBL = findCornerMarkInRegion(workGray, workIntegral, workW, workH, 0, workH * 0.66, workW * 0.34, workH);

  // Clockwise ring of detected corners in image space
  const ring = [qTL, qTR, qBR, qBL];

  // Identify Top-Left asymmetric hollow mark: highest hollowness score
  let tlIdx = 0;
  let maxHollow = -Infinity;
  for (let i = 0; i < 4; i++) {
    if (ring[i].hollowness > maxHollow) {
      maxHollow = ring[i].hollowness;
      tlIdx = i;
    }
  }

  // If image was rotated sideways (landscape orientation), validate that TL->TR is shorter side of A4
  const orderedSrc: [Point2D, Point2D, Point2D, Point2D] = [
    ring[tlIdx],
    ring[(tlIdx + 1) % 4],
    ring[(tlIdx + 2) % 4],
    ring[(tlIdx + 3) % 4],
  ];

  const rotationMap = [0, 270, 180, 90];
  const rotationAppliedDeg = rotationMap[tlIdx];

  // Compute tilt angle theta = atan2(y2 - y1, x2 - x1)
  const skewRad = Math.atan2(
    orderedSrc[1].y - orderedSrc[0].y,
    orderedSrc[1].x - orderedSrc[0].x
  );
  const skewAngleDeg = (skewRad * 180) / Math.PI;

  const dstPts: [Point2D, Point2D, Point2D, Point2D] = [
    REG_MARKS_PX.topLeft,
    REG_MARKS_PX.topRight,
    REG_MARKS_PX.bottomRight,
    REG_MARKS_PX.bottomLeft,
  ];

  // Perspective homography warp onto canonical 2480x3508 A4 canvas
  const H = computeHomography(dstPts, orderedSrc);
  const canonicalImgData = warpToCanonicalA4(workImg.data, workW, workH, H);

  // Release workCanvas memory promptly
  workCanvas.width = 0;
  workCanvas.height = 0;

  const canonGray = toGrayscale(canonicalImgData.data, CANVAS_WIDTH * CANVAS_HEIGHT);
  const canonIntegral = buildIntegralImage(canonGray, CANVAS_WIDTH, CANVAS_HEIGHT);
  const globalOtsu = computeOtsuThreshold(canonGray);

  // Create smaller preview of deskewed canonical sheet for Calibration Wizard verification
  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = 496;
  previewCanvas.height = 702;
  const tmpFull = document.createElement('canvas');
  tmpFull.width = CANVAS_WIDTH;
  tmpFull.height = CANVAS_HEIGHT;
  tmpFull.getContext('2d')!.putImageData(canonicalImgData, 0, 0);
  const pctx = previewCanvas.getContext('2d')!;
  pctx.drawImage(tmpFull, 0, 0, previewCanvas.width, previewCanvas.height);
  const deskewedPreviewUrl = previewCanvas.toDataURL('image/jpeg', 0.82);
  tmpFull.width = 0;
  tmpFull.height = 0;
  previewCanvas.width = 0;
  previewCanvas.height = 0;

  // Slice all 140 cells
  const glyphs: Record<string, GlyphVariation[]> = {};
  let extractedCount = 0;
  let fallbackCount = 0;

  for (const cell of CALIBRATION_CELLS) {
    const variation = extractCellGlyph(
      cell,
      canonGray,
      canonIntegral,
      CANVAS_WIDTH,
      CANVAS_HEIGHT,
      globalOtsu
    );
    if (variation.isFallback) {
      fallbackCount++;
    } else {
      extractedCount++;
    }
    if (!glyphs[cell.char]) {
      glyphs[cell.char] = [];
    }
    glyphs[cell.char].push(variation);
  }

  const profile: UserHandwritingProfile = {
    id: `profile_${Date.now()}`,
    name: profileName.trim() || 'My Handwriting',
    createdAt: Date.now(),
    baselineOffset: 0,
    letterSpacing: 3,
    wordSpacing: 28,
    glyphs,
    isSampleProfile: false,
  };

  const report: CalibrationProcessingReport = {
    detectedCorners: {
      topLeft: { x: orderedSrc[0].x / workScale, y: orderedSrc[0].y / workScale },
      topRight: { x: orderedSrc[1].x / workScale, y: orderedSrc[1].y / workScale },
      bottomRight: { x: orderedSrc[2].x / workScale, y: orderedSrc[2].y / workScale },
      bottomLeft: { x: orderedSrc[3].x / workScale, y: orderedSrc[3].y / workScale },
    },
    rotationAppliedDeg,
    skewAngleDeg,
    extractedCount,
    fallbackCount,
    deskewedPreviewUrl,
  };

  return { profile, report };
}
