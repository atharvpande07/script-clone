'use client';

import { useEffect, useRef, useState } from 'react';
import { X, Eraser, RotateCcw, Upload, Check, Sparkles } from 'lucide-react';
import type { CalibrationCellSpec, GlyphVariation } from '@/types';
import { createFallbackGlyph } from '@/lib/calibration/fallbackGlyph';
import { loadImageFromFile } from '@/lib/calibration/imageProcessor';

interface GlyphRedrawModalProps {
  cell: CalibrationCellSpec;
  currentGlyph: GlyphVariation | null;
  onSave: (cell: CalibrationCellSpec, updated: GlyphVariation) => void;
  onClose: () => void;
}

const PAD_SIZE = 280;
const BASELINE_PAD_Y = 200; // ~71.4% down the 280px drawing pad

export function GlyphRedrawModal({
  cell,
  currentGlyph,
  onSave,
  onClose,
}: GlyphRedrawModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [strokeWidth, setStrokeWidth] = useState(8);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, PAD_SIZE, PAD_SIZE);
    setHasStrokes(false);
  }, [cell.id]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = PAD_SIZE / rect.width;
    const scaleY = PAD_SIZE / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = getPos(e);
    lastPointRef.current = pos;
    setIsDrawing(true);
    setHasStrokes(true);

    const ctx = e.currentTarget.getContext('2d')!;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, strokeWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !lastPointRef.current) return;
    const pos = getPos(e);
    const ctx = e.currentTarget.getContext('2d')!;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    lastPointRef.current = pos;
  };

  const handlePointerUp = () => {
    setIsDrawing(false);
    lastPointRef.current = null;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')!.clearRect(0, 0, PAD_SIZE, PAD_SIZE);
    setHasStrokes(false);
  };

  const handleSaveDrawing = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.getImageData(0, 0, PAD_SIZE, PAD_SIZE);
    const { data } = img;

    let minX = PAD_SIZE;
    let maxX = -1;
    let minY = PAD_SIZE;
    let maxY = -1;

    for (let y = 0; y < PAD_SIZE; y++) {
      for (let x = 0; x < PAD_SIZE; x++) {
        if (data[(y * PAD_SIZE + x) * 4 + 3] > 10) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      return;
    }

    const pad = 4;
    const cropX = Math.max(0, minX - pad);
    const cropY = Math.max(0, minY - pad);
    const cropW = Math.min(PAD_SIZE - cropX, maxX - minX + 1 + pad * 2);
    const cropH = Math.min(PAD_SIZE - cropY, maxY - minY + 1 + pad * 2);

    // Scale from 280px pad down to canonical 300-DPI line height (~92px)
    const scaleToCanonical = 92 / PAD_SIZE;
    const outW = Math.max(8, Math.round(cropW * scaleToCanonical));
    const outH = Math.max(8, Math.round(cropH * scaleToCanonical));

    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const octx = out.getContext('2d')!;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

    const baselineY = Math.max(4, Math.round((BASELINE_PAD_Y - cropY) * scaleToCanonical));

    onSave(cell, {
      id: cell.id,
      char: cell.char,
      dataUrl: out.toDataURL('image/png'),
      width: outW,
      height: outH,
      baselineY,
      isFallback: false,
    });
  };

  const handleUploadSingleCell = async (file: File) => {
    try {
      const img = await loadImageFromFile(file);
      const canvas = document.createElement('canvas');
      canvas.width = PAD_SIZE;
      canvas.height = PAD_SIZE;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, PAD_SIZE, PAD_SIZE);

      const scale = Math.min((PAD_SIZE * 0.85) / img.naturalWidth, (PAD_SIZE * 0.85) / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (PAD_SIZE - dw) / 2, (PAD_SIZE - dh) / 2, dw, dh);

      // Threshold paper background to transparent black ink
      const imgData = ctx.getImageData(0, 0, PAD_SIZE, PAD_SIZE);
      const d = imgData.data;
      let minX = PAD_SIZE, maxX = -1, minY = PAD_SIZE, maxY = -1;

      for (let y = 0; y < PAD_SIZE; y++) {
        for (let x = 0; x < PAD_SIZE; x++) {
          const i = (y * PAD_SIZE + x) * 4;
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          if (lum < 175) {
            const alpha = Math.min(255, Math.round(((175 - lum) / 110) * 255));
            d[i] = 0;
            d[i + 1] = 0;
            d[i + 2] = 0;
            d[i + 3] = Math.max(50, alpha);
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          } else {
            d[i + 3] = 0;
          }
        }
      }
      ctx.putImageData(imgData, 0, 0);
      if (maxX < minX || maxY < minY) return;

      const pad = 4;
      const cropX = Math.max(0, minX - pad);
      const cropY = Math.max(0, minY - pad);
      const cropW = Math.min(PAD_SIZE - cropX, maxX - minX + 1 + pad * 2);
      const cropH = Math.min(PAD_SIZE - cropY, maxY - minY + 1 + pad * 2);
      const scaleToCanonical = 84 / Math.max(cropW, cropH, 60);
      const outW = Math.max(8, Math.round(cropW * scaleToCanonical));
      const outH = Math.max(8, Math.round(cropH * scaleToCanonical));

      const out = document.createElement('canvas');
      out.width = outW;
      out.height = outH;
      out.getContext('2d')!.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

      onSave(cell, {
        id: cell.id,
        char: cell.char,
        dataUrl: out.toDataURL('image/png'),
        width: outW,
        height: outH,
        baselineY: Math.round(outH * 0.78),
        isFallback: false,
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleUseFallback = () => {
    const fb = createFallbackGlyph(cell.char, cell.variationIndex, cell.id, false);
    onSave(cell, fb);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Fix Glyph: <span className="font-mono text-indigo-600">{cell.label}</span>
            </h3>
            <p className="text-xs text-slate-500">
              Draw cleanly along the blue baseline or upload a cropped image.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span>Current:</span>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-1">
                {currentGlyph?.dataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={currentGlyph.dataUrl}
                    alt={cell.label}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span>Pen Size:</span>
              <input
                type="range"
                min={4}
                max={16}
                value={strokeWidth}
                onChange={(e) => setStrokeWidth(Number(e.target.value))}
                className="w-20 accent-indigo-600"
              />
            </div>
          </div>

          <div className="relative mx-auto w-[280px] h-[280px] rounded-xl border-2 border-dashed border-slate-300 bg-[#fdfcf8] overflow-hidden select-none touch-none">
            {/* Baseline guide */}
            <div
              className="pointer-events-none absolute left-0 right-0 border-t border-sky-300"
              style={{ top: `${BASELINE_PAD_Y}px` }}
            />
            <span
              className="pointer-events-none absolute right-2 text-[10px] font-medium text-sky-400"
              style={{ top: `${BASELINE_PAD_Y - 14}px` }}
            >
              baseline
            </span>
            <canvas
              ref={canvasRef}
              width={PAD_SIZE}
              height={PAD_SIZE}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="relative z-10 h-full w-full cursor-crosshair"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Eraser className="h-3.5 w-3.5" />
                Clear
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5" />
                Image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadSingleCell(f);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={handleUseFallback}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                title="Reset to fallback handwritten font glyph"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Fallback
              </button>
            </div>

            <button
              type="button"
              disabled={!hasStrokes}
              onClick={handleSaveDrawing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Check className="h-3.5 w-3.5" />
              Save Drawn Glyph
            </button>
          </div>
          <p className="flex items-center gap-1 text-[11px] text-slate-400">
            <Sparkles className="h-3 w-3 text-indigo-500" />
            Stored locally in IndexedDB as a pure-black transparent PNG.
          </p>
        </div>
      </div>
    </div>
  );
}
