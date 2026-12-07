import { jsPDF } from 'jspdf';
import type { RenderConfig, UserHandwritingProfile } from '@/types';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
} from '@/lib/utils';
import { GlyphRenderCache } from './glyphCache';
import { computeDocumentLayout, renderPageToCanvas } from './typesettingEngine';

export interface PdfExportProgress {
  currentPage: number;
  totalPages: number;
  phase: 'preparing' | 'rendering' | 'saving';
}

/**
 * Compiles the assignment into a print-ready 300 DPI multi-page A4 PDF (2480x3508 px).
 * Renders pages sequentially on a single offscreen canvas and resets canvas memory
 * between pages (`width = 0; height = 0`) to prevent browser tab crashes on 10+ page documents.
 */
export async function exportAssignmentTo300DpiPdf(
  text: string,
  profile: UserHandwritingProfile,
  config: RenderConfig,
  onProgress?: (progress: PdfExportProgress) => void,
  fileName = 'ScriptClone_Assignment_300DPI.pdf'
): Promise<{ totalPages: number }> {
  const cache = new GlyphRenderCache();
  await cache.preloadProfile(profile);

  const layout = computeDocumentLayout(text, profile, config, cache);
  const totalPages = Math.max(1, layout.pages.length);

  onProgress?.({ currentPage: 0, totalPages, phase: 'preparing' });

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const offscreen = document.createElement('canvas');

  try {
    for (let i = 0; i < layout.pages.length; i++) {
      onProgress?.({ currentPage: i + 1, totalPages, phase: 'rendering' });

      // Allocate exact 300 DPI A4 dimensions for this page
      offscreen.width = CANVAS_WIDTH;
      offscreen.height = CANVAS_HEIGHT;
      const ctx = offscreen.getContext('2d', { alpha: false });
      if (!ctx) {
        throw new Error('Could not initialize offscreen 2D canvas context for PDF export.');
      }

      renderPageToCanvas(ctx, layout.pages[i], config, cache, {
        renderScale: 1,
        isExport: true,
      });

      if (i > 0) {
        doc.addPage('a4', 'portrait');
      }

      const imgData = offscreen.toDataURL('image/jpeg', 0.94);
      doc.addImage(imgData, 'JPEG', 0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, undefined, 'FAST');

      // Release 300-DPI bitmap buffer immediately between pages (APP_FLOW.txt Memory Limit strategy)
      offscreen.width = 0;
      offscreen.height = 0;

      // Yield to browser UI thread so animated progress bar stays responsive
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    onProgress?.({ currentPage: totalPages, totalPages, phase: 'saving' });
    doc.save(fileName);
    return { totalPages };
  } finally {
    offscreen.width = 0;
    offscreen.height = 0;
    cache.clear();
  }
}
