'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import confetti from 'canvas-confetti';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Download,
  FileDown,
  FileUp,
  Image as ImageIcon,
  Loader2,
  PenLine,
  RefreshCw,
  Sparkles,
  UploadCloud,
  Wand2,
} from 'lucide-react';
import type {
  CalibrationCellSpec,
  CalibrationProcessingReport,
  GlyphVariation,
  UserHandwritingProfile,
} from '@/types';
import {
  CALIBRATION_CELLS,
} from '@/lib/calibration/templateSpec';
import {
  downloadCalibrationSheetPdf,
  renderSyntheticCalibrationCanvas,
} from '@/lib/calibration/pdfTemplate';
import {
  loadImageFromFile,
  processCalibrationImage,
} from '@/lib/calibration/imageProcessor';
import {
  ensureHandwritingFontLoaded,
  generateSampleHandwritingProfile,
} from '@/lib/calibration/fallbackGlyph';
import {
  exportProfileAsJson,
  loadProfileFromDB,
  parseImportedProfileJson,
  saveProfileToDB,
} from '@/lib/storage/profileStorage';
import { GlyphRenderCache } from '@/lib/engine/glyphCache';
import {
  computeDocumentLayout,
  renderPageToCanvas,
} from '@/lib/engine/typesettingEngine';
import { CANVAS_HEIGHT, CANVAS_WIDTH, DEFAULT_RENDER_CONFIG, cn } from '@/lib/utils';
import { Navbar } from './Navbar';
import { GlyphRedrawModal } from './GlyphRedrawModal';

type FilterTab = 'all' | 'lowercase' | 'uppercase' | 'numeral' | 'symbol' | 'fallback';

export function CalibrationWizard() {
  const router = useRouter();

  const [profile, setProfile] = useState<UserHandwritingProfile | null>(null);
  const [profileName, setProfileName] = useState('My Handwriting');
  const [report, setReport] = useState<CalibrationProcessingReport | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [editingCell, setEditingCell] = useState<CalibrationCellSpec | null>(null);
  const [testSentence, setTestSentence] = useState(
    'Q1: The quick brown fox jumps over 13 lazy dogs! (98.5%)'
  );
  const [saving, setSaving] = useState(false);

  const testCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cacheRef = useRef<GlyphRenderCache>(new GlyphRenderCache());

  useEffect(() => {
    void (async () => {
      await ensureHandwritingFontLoaded();
      const existing = await loadProfileFromDB();
      if (existing) {
        setProfile(existing);
        setProfileName(existing.name);
      }
    })();
  }, []);

  // Re-render live test sentence preview whenever profile or testSentence changes
  useEffect(() => {
    if (!profile || !testCanvasRef.current) return;
    let cancelled = false;

    void (async () => {
      await cacheRef.current.preloadProfile(profile);
      if (cancelled || !testCanvasRef.current) return;

      const previewConfig = {
        ...DEFAULT_RENDER_CONFIG,
        marginTop: 150,
        marginLeft: 200,
        marginRight: 120,
        marginBottom: 120,
        lineSpacing: 88,
      };
      const layout = computeDocumentLayout(
        testSentence || 'Type anything above to test your handwriting...',
        profile,
        previewConfig,
        cacheRef.current
      );

      const canvas = testCanvasRef.current;
      const displayScale = 0.34; // ~843px wide crisp preview slice
      const cropHeightCanonical = 680;
      canvas.width = Math.round(CANVAS_WIDTH * displayScale);
      canvas.height = Math.round(cropHeightCanonical * displayScale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Render page 0 clipped nicely to top preview strip
      const fullTmp = document.createElement('canvas');
      fullTmp.width = canvas.width;
      fullTmp.height = Math.round(CANVAS_HEIGHT * displayScale);
      const fctx = fullTmp.getContext('2d')!;
      renderPageToCanvas(fctx, layout.pages[0], previewConfig, cacheRef.current, {
        renderScale: displayScale,
        isExport: true,
      });
      ctx.drawImage(fullTmp, 0, 0);
      fullTmp.width = 0;
      fullTmp.height = 0;
    })();

    return () => {
      cancelled = true;
    };
  }, [profile, testSentence]);

  const handleFileUpload = useCallback(
    async (file: File) => {
      setErrorMsg(null);
      setIsProcessing(true);
      try {
        const img = await loadImageFromFile(file);
        const result = await processCalibrationImage(img, profileName);
        setProfile(result.profile);
        setReport(result.report);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Could not process image. Ensure all 4 corner squares are clearly visible.'
        );
      } finally {
        setIsProcessing(false);
      }
    },
    [profileName]
  );

  const handleRunSyntheticDemo = async () => {
    setErrorMsg(null);
    setIsProcessing(true);
    try {
      await ensureHandwritingFontLoaded();
      // Deliberately rotate 90deg and tilt 3.2deg to prove real auto-deskew & adaptive thresholding!
      const syntheticCanvas = renderSyntheticCalibrationCanvas(0.75, 3.2, 1);
      const result = await processCalibrationImage(
        syntheticCanvas,
        'Demo Calibrated Sheet'
      );
      setProfile(result.profile);
      setProfileName(result.profile.name);
      setReport(result.report);
      syntheticCanvas.width = 0;
      syntheticCanvas.height = 0;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Synthetic calibration failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleLoadQuickSample = async () => {
    setIsProcessing(true);
    setErrorMsg(null);
    try {
      const sample = await generateSampleHandwritingProfile('Sample Student Profile');
      setProfile(sample);
      setProfileName(sample.name);
      setReport(null);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleImportProfile = async (file: File) => {
    setErrorMsg(null);
    try {
      const imported = await parseImportedProfileJson(file);
      setProfile(imported);
      setProfileName(imported.name);
      setReport(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid JSON profile file.');
    }
  };

  const handleUpdateSingleGlyph = (
    cell: CalibrationCellSpec,
    updated: GlyphVariation
  ) => {
    if (!profile) return;
    const existingList = [...(profile.glyphs[cell.char] ?? [])];
    const targetIdx = existingList.findIndex((g) => g.id === cell.id);
    if (targetIdx >= 0) {
      existingList[targetIdx] = updated;
    } else {
      existingList.push(updated);
    }
    const nextProfile: UserHandwritingProfile = {
      ...profile,
      glyphs: {
        ...profile.glyphs,
        [cell.char]: existingList,
      },
    };
    cacheRef.current.clear();
    setProfile(nextProfile);
    setEditingCell(null);
  };

  const handleSaveAndContinue = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const finalProfile: UserHandwritingProfile = {
        ...profile,
        name: profileName.trim() || 'My Handwriting',
      };
      await saveProfileToDB(finalProfile);
      setProfile(finalProfile);
      confetti({
        particleCount: 70,
        spread: 65,
        origin: { y: 0.7 },
      });
      setTimeout(() => {
        router.push('/workspace');
      }, 450);
    } finally {
      setSaving(false);
    }
  };

  const glyphLookup = useMemo(() => {
    const map = new Map<string, GlyphVariation>();
    if (!profile) return map;
    for (const arr of Object.values(profile.glyphs)) {
      for (const g of arr) {
        map.set(g.id, g);
      }
    }
    return map;
  }, [profile]);

  const filteredCells = useMemo(() => {
    return CALIBRATION_CELLS.filter((cell) => {
      if (activeTab === 'all') return true;
      if (activeTab === 'fallback') {
        const g = glyphLookup.get(cell.id);
        return !g || g.isFallback;
      }
      return cell.category === activeTab;
    });
  }, [activeTab, glyphLookup]);

  const stats = useMemo(() => {
    if (!profile) return { extracted: 0, fallback: 0, total: CALIBRATION_CELLS.length };
    let extracted = 0;
    let fallback = 0;
    for (const cell of CALIBRATION_CELLS) {
      const g = glyphLookup.get(cell.id);
      if (g && !g.isFallback) extracted++;
      else fallback++;
    }
    return { extracted, fallback, total: CALIBRATION_CELLS.length };
  }, [profile, glyphLookup]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar
        profile={profile}
        onExportProfile={profile ? () => exportProfileAsJson(profile) : undefined}
        onImportProfile={(f) => void handleImportProfile(f)}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-8">
        {/* Hero Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 border border-indigo-200">
              <Sparkles className="h-3.5 w-3.5" />
              Calibration Wizard
            </span>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Clone Your Handwriting Locally
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Print the A4 calibration grid, write naturally with a dark pen, and upload a photo.
              ScriptClone automatically deskews, removes shadows, and slices 140 glyphs inside your browser.
            </p>
          </div>
          {profile && (
            <button
              type="button"
              onClick={() => void handleSaveAndContinue()}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition-colors"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              )}
              Save Profile & Open Workspace
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Step 1 & Step 2 Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* State A: Download Template */}
          <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                  1
                </span>
                <h2 className="text-base font-semibold text-slate-900">
                  Download A4 Calibration Sheet
                </h2>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-2">
                <p className="font-semibold text-slate-900">Writing & Photo Tips:</p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    <strong>Use a black or dark blue pen</strong> on standard white A4 paper.
                  </li>
                  <li>
                    Write naturally inside each box along the faint blue baseline (3 variations for{' '}
                    <code className="rounded bg-slate-200 px-1">a–z</code>).
                  </li>
                  <li>
                    Leave any unused symbol blank — ScriptClone fills missing glyphs gracefully.
                  </li>
                  <li>
                    Ensure all <strong>4 corner registration squares</strong> are visible in your photo.
                  </li>
                </ul>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={downloadCalibrationSheetPdf}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition-colors"
              >
                <FileDown className="h-4 w-4" />
                Download A4 Calibration Sheet (PDF)
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleRunSyntheticDemo()}
                  disabled={isProcessing}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                  title="Tests the full deskew + 15x15 adaptive threshold + slicing pipeline on a synthetic rotated photo"
                >
                  <Wand2 className="h-3.5 w-3.5 text-indigo-600" />
                  Test Auto-Slicer Demo
                </button>
                <button
                  type="button"
                  onClick={() => void handleLoadQuickSample()}
                  disabled={isProcessing}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <PenLine className="h-3.5 w-3.5 text-emerald-600" />
                  Load Sample Font
                </button>
              </div>
            </div>
          </section>

          {/* State B: Upload Dropzone */}
          <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                  2
                </span>
                <h2 className="text-base font-semibold text-slate-900">
                  Upload Filled Template Photo or Scan
                </h2>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                <FileUp className="h-3.5 w-3.5" />
                Import Profile .json
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportProfile(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFileUpload(file);
              }}
              className={cn(
                'relative flex flex-1 min-h-[210px] flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-all',
                isDragging
                  ? 'border-indigo-500 bg-indigo-50/70'
                  : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
              )}
            >
              {isProcessing ? (
                <div className="flex flex-col items-center gap-3">
                  <Loader2 className="h-9 w-9 animate-spin text-indigo-600" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900">
                      Aligning corners & slicing 140 glyphs…
                    </p>
                    <p className="text-xs text-slate-500">
                      Running perspective deskew + 15×15 adaptive local thresholding locally
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-sm border border-slate-200 mb-3">
                    <UploadCloud className="h-6 w-6 text-indigo-600" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    Drag & drop your filled calibration photo here
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Supports PNG, JPG, WEBP — automatically rotates 90°/180°/270° and removes shadows
                  </p>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors">
                      <ImageIcon className="h-3.5 w-3.5" />
                      Choose Photo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleFileUpload(file);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                      <Camera className="h-3.5 w-3.5" />
                      Camera Capture
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleFileUpload(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                {errorMsg}
              </div>
            )}

            {report && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                <div className="space-y-0.5 text-xs">
                  <p className="font-semibold text-emerald-900">
                    Sheet Aligned & Processed Successfully
                  </p>
                  <p className="text-emerald-800">
                    Orientation: <strong>{report.rotationAppliedDeg}°</strong> • Tilt{' '}
                    <strong>{report.skewAngleDeg.toFixed(2)}°</strong> • Extracted{' '}
                    <strong>{report.extractedCount}</strong> user glyphs ({report.fallbackCount}{' '}
                    fallback)
                  </p>
                </div>
                {report.deskewedPreviewUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={report.deskewedPreviewUrl}
                    alt="Deskewed calibration sheet preview"
                    className="h-14 w-10 rounded border border-emerald-300 object-cover shadow-sm bg-white"
                  />
                )}
              </div>
            )}
          </section>
        </div>

        {/* State C: Verification Grid & Live Test Sentence */}
        {profile && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-slate-100 pb-5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                  3
                </span>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Verify Extracted Glyphs & Test Sentence
                  </h2>
                  <p className="text-xs text-slate-500">
                    Click any character tile below to redraw or fix smudged strokes.{' '}
                    <span className="font-medium text-slate-700">
                      {stats.extracted} custom / {stats.fallback} fallback
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Profile Name"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => exportProfileAsJson({ ...profile, name: profileName })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export .json
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveAndContinue()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Save Profile
                </button>
              </div>
            </div>

            {/* Live Handwriting Test Field */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-800">
                  Live Test Sentence (cycles lowercase alternates & Simplex wrist drift):
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setTestSentence(
                      'Q1: The quick brown fox jumps over 13 lazy dogs! (98.5%)'
                    )
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-800 self-start sm:self-auto"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reset Sample
                </button>
              </div>
              <input
                type="text"
                value={testSentence}
                onChange={(e) => setTestSentence(e.target.value)}
                placeholder="Type any sentence to preview your handwriting..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-inner">
                <canvas
                  ref={testCanvasRef}
                  className="block w-full max-w-[843px] h-auto mx-auto"
                />
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${CALIBRATION_CELLS.length})` },
                  { id: 'lowercase', label: 'Lowercase a–z (×3)' },
                  { id: 'uppercase', label: 'Uppercase A–Z' },
                  { id: 'numeral', label: 'Numerals 0–9' },
                  { id: 'symbol', label: 'Punctuation & Math' },
                  { id: 'fallback', label: `Fallback (${stats.fallback})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                    activeTab === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Visual Glyph Grid */}
            <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-2.5">
              {filteredCells.map((cell) => {
                const glyph = glyphLookup.get(cell.id);
                const isFb = !glyph || glyph.isFallback;
                return (
                  <button
                    key={cell.id}
                    type="button"
                    onClick={() => setEditingCell(cell)}
                    className={cn(
                      'group relative flex flex-col items-center justify-between rounded-xl border p-2 transition-all hover:shadow-md',
                      isFb
                        ? 'border-amber-200 bg-amber-50/40 hover:border-amber-400'
                        : 'border-slate-200 bg-[#fdfcf8] hover:border-indigo-400'
                    )}
                    title={`Click to redraw or replace "${cell.label}"`}
                  >
                    <div className="flex w-full items-center justify-between text-[10px] font-semibold">
                      <span className="font-mono text-slate-600">{cell.label}</span>
                      {isFb && (
                        <span className="rounded bg-amber-100 px-1 text-[9px] text-amber-800">
                          FB
                        </span>
                      )}
                    </div>
                    <div className="my-1.5 flex h-11 w-full items-center justify-center overflow-hidden">
                      {glyph?.dataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={glyph.dataUrl}
                          alt={cell.label}
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </div>
                    <span className="text-[9px] font-medium text-indigo-600 opacity-0 group-hover:opacity-100 transition-opacity">
                      Redraw
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {editingCell && (
        <GlyphRedrawModal
          cell={editingCell}
          currentGlyph={glyphLookup.get(editingCell.id) ?? null}
          onSave={handleUpdateSingleGlyph}
          onClose={() => setEditingCell(null)}
        />
      )}
    </div>
  );
}
