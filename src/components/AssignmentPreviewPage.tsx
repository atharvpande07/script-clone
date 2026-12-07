'use client';

import { useEffect, useRef } from 'react';
import type { RenderConfig } from '@/types';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '@/lib/utils';
import type { GlyphRenderCache } from '@/lib/engine/glyphCache';
import {
  renderPageToCanvas,
  type PageLayout,
} from '@/lib/engine/typesettingEngine';

interface AssignmentPreviewPageProps {
  page: PageLayout;
  totalPages: number;
  config: RenderConfig;
  cache: GlyphRenderCache;
  renderVersion: number;
  displayWidthPx: number;
}

export function AssignmentPreviewPage({
  page,
  totalPages,
  config,
  cache,
  renderVersion,
  displayWidthPx,
}: AssignmentPreviewPageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isVisibleRef = useRef(true);

  const displayHeightPx = Math.round(displayWidthPx * (CANVAS_HEIGHT / CANVAS_WIDTH));
  // Render internally at 1.0x display DPR (capped around ~0.55x of 300-DPI canonical for sharp text & fast redraws)
  const internalScale = Math.min(0.65, Math.max(0.32, (displayWidthPx * (typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 1.5) : 1)) / CANVAS_WIDTH));

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          isVisibleRef.current = entry.isIntersecting;
          if (entry.isIntersecting && canvasRef.current) {
            const ctx = canvasRef.current.getContext('2d', { alpha: false });
            if (ctx) {
              renderPageToCanvas(ctx, page, config, cache, {
                renderScale: internalScale,
                isExport: false,
              });
            }
          }
        }
      },
      { rootMargin: '400px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [page, config, cache, internalScale, renderVersion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const targetW = Math.round(CANVAS_WIDTH * internalScale);
    const targetH = Math.round(CANVAS_HEIGHT * internalScale);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    if (!isVisibleRef.current) return;

    const rafId = requestAnimationFrame(() => {
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;
      renderPageToCanvas(ctx, page, config, cache, {
        renderScale: internalScale,
        isExport: false,
      });
    });

    return () => cancelAnimationFrame(rafId);
  }, [page, config, cache, internalScale, renderVersion]);

  return (
    <div ref={containerRef} className="flex flex-col items-center gap-2.5">
      <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-[11px] font-semibold text-slate-600 shadow-sm">
        <span>
          Page {page.pageIndex + 1} of {totalPages}
        </span>
        <span className="text-slate-300">•</span>
        <span className="text-slate-400 font-normal">A4 (210 × 297 mm)</span>
      </div>

      <div
        className="relative overflow-hidden rounded-sm border border-slate-300/80 bg-[#fdfcf8] shadow-[0_12px_36px_-10px_rgba(15,23,42,0.22)] transition-[width,height] duration-150"
        style={{
          width: `${displayWidthPx}px`,
          height: `${displayHeightPx}px`,
        }}
      >
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
          aria-label={`Handwritten assignment page ${page.pageIndex + 1}`}
        />
      </div>
    </div>
  );
}
