import type { GlyphVariation, UserHandwritingProfile } from '@/types';
import { createFallbackGlyph } from '@/lib/calibration/fallbackGlyph';

export interface TintedGlyphAsset {
  variation: GlyphVariation;
  canvas: HTMLCanvasElement;
}

/**
 * Manages pre-decoded HTMLImageElements and pen-color-tinted offscreen canvases
 * so multi-page rendering runs at 60fps without re-decoding base64 PNGs per frame.
 */
export class GlyphRenderCache {
  private decodedImages = new Map<string, HTMLImageElement>();
  private tintedCanvases = new Map<string, HTMLCanvasElement>();
  private runtimeFallbacks = new Map<string, GlyphVariation>();

  /**
   * Preloads all glyph dataUrls in the profile into decoded HTMLImageElements.
   */
  async preloadProfile(profile: UserHandwritingProfile): Promise<void> {
    const promises: Promise<void>[] = [];
    for (const variants of Object.values(profile.glyphs)) {
      for (const glyph of variants) {
        if (!glyph.dataUrl || this.decodedImages.has(glyph.dataUrl)) continue;
        promises.push(this.loadImage(glyph.dataUrl));
      }
    }
    await Promise.all(promises);
  }

  private loadImage(dataUrl: string): Promise<void> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.decodedImages.set(dataUrl, img);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = dataUrl;
    });
  }

  /**
   * Resolves variations for a character, falling back to case-insensitive match
   * or generating an on-the-fly handwritten fallback glyph for unsupported characters.
   */
  getVariationsForChar(
    char: string,
    profile: UserHandwritingProfile
  ): GlyphVariation[] {
    const exact = profile.glyphs[char];
    if (exact && exact.length > 0) return exact;

    const lower = profile.glyphs[char.toLowerCase()];
    if (lower && lower.length > 0) return lower;

    const upper = profile.glyphs[char.toUpperCase()];
    if (upper && upper.length > 0) return upper;

    // On-the-fly fallback for accented characters or exotic symbols
    let fb = this.runtimeFallbacks.get(char);
    if (!fb) {
      fb = createFallbackGlyph(char, 1, `runtime_${char.charCodeAt(0)}`, false);
      this.runtimeFallbacks.set(char, fb);
      if (fb.dataUrl && !this.decodedImages.has(fb.dataUrl)) {
        void this.loadImage(fb.dataUrl);
      }
    }
    return [fb];
  }

  /**
   * Returns a pen-color-tinted offscreen HTMLCanvasElement for the given glyph.
   * Uses `source-in` compositing to cleanly recolor pure-black transparent PNGs
   * into Black Gel (#18181b) or Blue Ballpoint (#1e3a5f) ink.
   */
  getTintedCanvas(glyph: GlyphVariation, hexColor: string): HTMLCanvasElement | null {
    if (!glyph.dataUrl) return null;
    const key = `${glyph.id}::${glyph.dataUrl.slice(-24)}::${hexColor}`;
    const existing = this.tintedCanvases.get(key);
    if (existing) return existing;

    const img = this.decodedImages.get(glyph.dataUrl);
    if (!img || !img.complete || img.naturalWidth === 0) {
      // Trigger lazy load for runtime fallbacks
      if (!this.decodedImages.has(glyph.dataUrl)) {
        void this.loadImage(glyph.dataUrl);
      }
      return null;
    }

    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = hexColor;
    ctx.fillRect(0, 0, c.width, c.height);

    // Keep cache bounded so switching pen colors repeatedly doesn't leak memory
    if (this.tintedCanvases.size > 1200) {
      this.tintedCanvases.clear();
    }
    this.tintedCanvases.set(key, c);
    return c;
  }

  clear(): void {
    this.tintedCanvases.clear();
  }
}
