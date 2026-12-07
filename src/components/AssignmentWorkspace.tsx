'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlignLeft,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Grid3X3,
  Loader2,
  Maximize2,
  PenTool,
  Plus,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { RenderConfig, UserHandwritingProfile } from '@/types';
import {
  CANVAS_WIDTH,
  DEFAULT_RENDER_CONFIG,
  SAMPLE_ASSIGNMENT_TEXT,
  cn,
} from '@/lib/utils';
import {
  exportProfileAsJson,
  loadDraftTextFromDB,
  loadProfileFromDB,
  loadRenderConfigFromDB,
  parseImportedProfileJson,
  saveDraftTextToDB,
  saveProfileToDB,
  saveRenderConfigToDB,
} from '@/lib/storage/profileStorage';
import {
  ensureHandwritingFontLoaded,
  generateSampleHandwritingProfile,
} from '@/lib/calibration/fallbackGlyph';
import { GlyphRenderCache } from '@/lib/engine/glyphCache';
import {
  computeDocumentLayout,
  type DocumentLayout,
} from '@/lib/engine/typesettingEngine';
import {
  exportAssignmentTo300DpiPdf,
  type PdfExportProgress,
} from '@/lib/engine/pdfExporter';
import { Navbar } from './Navbar';
import { AssignmentPreviewPage } from './AssignmentPreviewPage';

const PLACEHOLDER_TEXT = `Q1: What are the primary laws of Thermodynamics?
A1: The First Law of Thermodynamics states that energy cannot be created or destroyed...

[spacer: 4cm] <!-- Leaves clean space for hand-drawn physics diagram -->

Q2: Define Entropy.
A2: Entropy is a measure of the disorder of a system...`;

const QUESTION_PEN_PRESETS = [
  { label: 'Black Gel', hex: '#18181b' },
  { label: 'Jet Charcoal', hex: '#0f172a' },
  { label: 'Dark Crimson', hex: '#7f1d1d' },
];

const ANSWER_PEN_PRESETS = [
  { label: 'Blue Ballpoint', hex: '#1e3a5f' },
  { label: 'Royal Ink', hex: '#1d4ed8' },
  { label: 'Black Gel', hex: '#18181b' },
];

export function AssignmentWorkspace() {
  const [profile, setProfile] = useState<UserHandwritingProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [text, setText] = useState<string>(SAMPLE_ASSIGNMENT_TEXT);
  const [debouncedText, setDebouncedText] = useState<string>(SAMPLE_ASSIGNMENT_TEXT);
  const [config, setConfig] = useState<RenderConfig>(DEFAULT_RENDER_CONFIG);
  const [showAdvancedControls, setShowAdvancedControls] = useState(false);

  const [zoomMode, setZoomMode] = useState<'fit' | 'custom'>('fit');
  const [zoomPercent, setZoomPercent] = useState(72);
  const [previewWidth, setPreviewWidth] = useState(640);
  const [renderVersion, setRenderVersion] = useState(0);

  const [exportProgress, setExportProgress] = useState<PdfExportProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewPaneRef = useRef<HTMLDivElement | null>(null);
  const cache = useMemo(() => new GlyphRenderCache(), []);

  // Initial load from IndexedDB
  useEffect(() => {
    void (async () => {
      try {
        await ensureHandwritingFontLoaded();
        const [storedProfile, storedDraft, storedCfg] = await Promise.all([
          loadProfileFromDB(),
          loadDraftTextFromDB(),
          loadRenderConfigFromDB<RenderConfig>(),
        ]);

        let activeProfile = storedProfile;
        if (!activeProfile) {
          activeProfile = await generateSampleHandwritingProfile(
            'Sample Student Handwriting'
          );
          await saveProfileToDB(activeProfile);
        }

        await cache.preloadProfile(activeProfile);
        setProfile(activeProfile);

        if (storedDraft !== null) {
          setText(storedDraft);
          setDebouncedText(storedDraft);
        }
        if (storedCfg) {
          setConfig({ ...DEFAULT_RENDER_CONFIG, ...storedCfg });
        }
        setRenderVersion((v) => v + 1);
      } finally {
        setLoadingProfile(false);
      }
    })();
  }, [cache]);

  // Debounce text input slightly for smooth typing on 1,000+ word essays
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedText(text);
      void saveDraftTextToDB(text);
    }, 90);
    return () => clearTimeout(timer);
  }, [text]);

  // Persist config changes
  useEffect(() => {
    void saveRenderConfigToDB(config);
  }, [config]);

  // Responsive Fit-to-Width measurement for the right preview column
  useEffect(() => {
    const el = previewPaneRef.current;
    if (!el) return;

    const updateWidth = () => {
      const available = Math.max(300, el.clientWidth - 48);
      if (zoomMode === 'fit') {
        setPreviewWidth(Math.min(760, available));
      } else {
        // 100% zoom maps cleanly to ~860px logical A4 reading size
        setPreviewWidth(Math.round((860 * zoomPercent) / 100));
      }
    };

    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [zoomMode, zoomPercent]);

  const layout: DocumentLayout | null = useMemo(() => {
    if (!profile) return null;
    return computeDocumentLayout(debouncedText, profile, config, cache);
  }, [debouncedText, profile, config, cache]);

  const updateProfileSpacing = useCallback(
    (patch: Partial<Pick<UserHandwritingProfile, 'letterSpacing' | 'wordSpacing' | 'baselineOffset'>>) => {
      setProfile((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...patch };
        void saveProfileToDB(next);
        return next;
      });
    },
    []
  );

  const insertAtCursor = (snippet: string) => {
    const ta = textareaRef.current;
    if (!ta) {
      setText((prev) => `${prev}\n${snippet}`);
      return;
    }
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    const updated = `${before}${prefix}${snippet}${after}`;
    setText(updated);
    requestAnimationFrame(() => {
      ta.focus();
      const nextPos = before.length + prefix.length + snippet.length;
      ta.setSelectionRange(nextPos, nextPos);
    });
  };

  const handleImportProfile = async (file: File) => {
    try {
      const imported = await parseImportedProfileJson(file);
      await saveProfileToDB(imported);
      cache.clear();
      await cache.preloadProfile(imported);
      setProfile(imported);
      setRenderVersion((v) => v + 1);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to import profile.');
    }
  };

  const handleDownloadPdf = async () => {
    if (!profile || exportProgress) return;
    setExportError(null);
    try {
      await exportAssignmentTo300DpiPdf(
        text,
        profile,
        config,
        (prog) => setExportProgress(prog),
        `ScriptClone_Assignment_${new Date().toISOString().slice(0, 10)}.pdf`
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setTimeout(() => setExportProgress(null), 500);
    }
  };

  const handleResetText = () => {
    setText('');
    setDebouncedText('');
    void saveDraftTextToDB('');
  };

  if (loadingProfile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
          <p className="text-sm font-medium">Loading handwriting profile from IndexedDB…</p>
        </div>
      </div>
    );
  }

  const totalPages = layout?.metrics.totalPages ?? 1;
  const wordCount = layout?.metrics.wordCount ?? 0;
  const charCount = layout?.metrics.charCount ?? 0;

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-slate-100 overflow-x-hidden">
      <Navbar
        profile={profile}
        onExportProfile={profile ? () => exportProfileAsJson(profile) : undefined}
        onImportProfile={(f) => void handleImportProfile(f)}
      />

      {/* Sample profile banner if user hasn't calibrated yet */}
      {profile?.isSampleProfile && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <span>
              You are previewing with the built-in <strong>Sample Handwriting Profile</strong>.
              Want your own real pen strokes?
            </span>
          </div>
          <Link
            href="/calibrate"
            className="inline-flex items-center gap-1 rounded-md bg-amber-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800 transition-colors"
          >
            Calibrate My Handwriting
          </Link>
        </div>
      )}

      {/* Split-Screen Workspace: Left 40% Editor / Right 60% Multi-Page Canvas */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* LEFT PANEL (40%): Styling Toolbar, Markdown Editor, Physics Sliders */}
        <section className="w-full lg:w-[40%] border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col min-h-0">
          {/* Styling Toolbar */}
          <div className="border-b border-slate-200 p-3.5 space-y-3 bg-slate-50/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Dual Pen Color Toggles */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-600">Q:</span>
                  {QUESTION_PEN_PRESETS.map((p) => (
                    <button
                      key={p.hex}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, questionColor: p.hex }))}
                      title={`Question ink: ${p.label}`}
                      className={cn(
                        'h-5 w-5 rounded-full border transition-transform',
                        config.questionColor.toLowerCase() === p.hex.toLowerCase()
                          ? 'scale-110 ring-2 ring-indigo-500 ring-offset-1 border-white'
                          : 'border-slate-300 hover:scale-105'
                      )}
                      style={{ backgroundColor: p.hex }}
                    />
                  ))}
                </div>

                <div className="h-4 w-px bg-slate-300" />

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-600">A:</span>
                  {ANSWER_PEN_PRESETS.map((p) => (
                    <button
                      key={p.hex}
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, answerColor: p.hex }))}
                      title={`Answer ink: ${p.label}`}
                      className={cn(
                        'h-5 w-5 rounded-full border transition-transform',
                        config.answerColor.toLowerCase() === p.hex.toLowerCase()
                          ? 'scale-110 ring-2 ring-indigo-500 ring-offset-1 border-white'
                          : 'border-slate-300 hover:scale-105'
                      )}
                      style={{ backgroundColor: p.hex }}
                    />
                  ))}
                </div>
              </div>

              {/* Paper Type Picker */}
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                {(
                  [
                    { id: 'ruled', label: 'Ruled', icon: AlignLeft },
                    { id: 'plain', label: 'Plain', icon: Square },
                    { id: 'grid', label: 'Grid', icon: Grid3X3 },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, paperType: id }))}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                      config.paperType === id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    <Icon className="h-3 w-3" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Insert Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => insertAtCursor('Q: \nA: ')}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3 text-slate-900" />
                  Q & A Block
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertAtCursor('[spacer: 3.5cm] <!-- Space for hand-drawn diagram -->\n')
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3 text-indigo-600" />
                  Diagram Spacer
                </button>
                <button
                  type="button"
                  onClick={() => setText(SAMPLE_ASSIGNMENT_TEXT)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <FileText className="h-3 w-3 text-emerald-600" />
                  Sample Q&A
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowAdvancedControls((s) => !s)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Physics & Layout
                {showAdvancedControls ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {/* Collapsible Layout & Physics Controls */}
            {showAdvancedControls && profile && (
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 grid grid-cols-2 gap-x-4 gap-y-2.5 text-[11px]">
                <label className="space-y-1">
                  <div className="flex justify-between font-medium text-slate-700">
                    <span>Line Height</span>
                    <span className="font-mono text-slate-500">{config.lineSpacing}px</span>
                  </div>
                  <input
                    type="range"
                    min={64}
                    max={124}
                    value={config.lineSpacing}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, lineSpacing: Number(e.target.value) }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between font-medium text-slate-700">
                    <span>Handwriting Size</span>
                    <span className="font-mono text-slate-500">
                      {config.glyphScale.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.4}
                    step={0.05}
                    value={config.glyphScale}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, glyphScale: Number(e.target.value) }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between font-medium text-slate-700">
                    <span>Left Margin</span>
                    <span className="font-mono text-slate-500">{config.marginLeft}px</span>
                  </div>
                  <input
                    type="range"
                    min={180}
                    max={440}
                    step={5}
                    value={config.marginLeft}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, marginLeft: Number(e.target.value) }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between font-medium text-slate-700">
                    <span>Jitter Intensity</span>
                    <span className="font-mono text-slate-500">
                      {config.jitterIntensity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={config.jitterIntensity}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, jitterIntensity: Number(e.target.value) }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between font-medium text-slate-700">
                    <span>Letter Spacing</span>
                    <span className="font-mono text-slate-500">{profile.letterSpacing}px</span>
                  </div>
                  <input
                    type="range"
                    min={-4}
                    max={14}
                    value={profile.letterSpacing}
                    onChange={(e) =>
                      updateProfileSpacing({ letterSpacing: Number(e.target.value) })
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between font-medium text-slate-700">
                    <span>Word Spacing</span>
                    <span className="font-mono text-slate-500">{profile.wordSpacing}px</span>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={56}
                    value={profile.wordSpacing}
                    onChange={(e) =>
                      updateProfileSpacing({ wordSpacing: Number(e.target.value) })
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between font-medium text-slate-700">
                    <span>Margin Fatigue</span>
                    <span className="font-mono text-slate-500">
                      {Math.round(config.marginFatigue * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.marginFatigue}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, marginFatigue: Number(e.target.value) }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between font-medium text-slate-700">
                    <span>Ink Opacity</span>
                    <span className="font-mono text-slate-500">
                      {config.inkBleedOpacity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.85}
                    max={0.95}
                    step={0.01}
                    value={config.inkBleedOpacity}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, inkBleedOpacity: Number(e.target.value) }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <div className="col-span-2 flex items-center justify-between pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() =>
                      setConfig((c) => ({ ...c, seed: Math.floor(Math.random() * 100000) }))
                    }
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-indigo-700 hover:text-indigo-900"
                  >
                    <Shuffle className="h-3 w-3" />
                    Shuffle Wrist Drift Seed ({config.seed})
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfig(DEFAULT_RENDER_CONFIG)}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
                  >
                    Reset Defaults
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Markdown Q&A Editor */}
          <div className="flex-1 flex flex-col min-h-[320px] p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700">
                Markdown / Q&A Input
              </span>
              <span className="text-[11px] text-slate-500">
                <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-800">Q:</code> /{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-800">###</code> =
                Question Ink •{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-800">
                  [spacer: 4cm]
                </code>{' '}
                = Diagram Gap
              </span>
            </div>

            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={PLACEHOLDER_TEXT}
              spellCheck={false}
              className="flex-1 w-full resize-none rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 font-mono text-xs sm:text-[13px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />

            <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
              <div className="flex items-center gap-3">
                <span>
                  <strong className="text-slate-800">{wordCount}</strong> words
                </span>
                <span>
                  <strong className="text-slate-800">{charCount}</strong> chars
                </span>
                <span>
                  <strong className="text-slate-800">{totalPages}</strong>{' '}
                  {totalPages === 1 ? 'page' : 'pages'} (A4)
                </span>
              </div>
              <span className="text-slate-400">Auto-saved in IndexedDB</span>
            </div>
          </div>
        </section>

        {/* RIGHT PANEL (60%): Live Multi-Page Canvas Stack & Sticky Action Bar */}
        <section className="w-full lg:w-[60%] flex flex-col min-h-0 bg-slate-200/75">
          {/* Top Preview Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/90 bg-white/90 px-4 py-2 backdrop-blur">
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Page 1 of {totalPages}
              </span>
              <span className="hidden sm:inline text-slate-500">
                300 DPI Print Geometry ({CANVAS_WIDTH} × 3508 px)
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setZoomMode('custom');
                  setZoomPercent((z) => Math.max(40, z - 10));
                }}
                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                title="Zoom Out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="w-12 text-center font-mono text-xs font-medium text-slate-700">
                {zoomMode === 'fit' ? 'Fit' : `${zoomPercent}%`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setZoomMode('custom');
                  setZoomPercent((z) => Math.min(130, z + 10));
                }}
                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                title="Zoom In"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomMode('fit')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors',
                  zoomMode === 'fit'
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                )}
              >
                <Maximize2 className="h-3 w-3" />
                Fit
              </button>
            </div>
          </div>

          {/* Scrollable Multi-Page Canvas Stack */}
          <div
            ref={previewPaneRef}
            className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 space-y-8"
          >
            {layout &&
              layout.pages.map((page) => (
                <AssignmentPreviewPage
                  key={page.pageIndex}
                  page={page}
                  totalPages={layout.pages.length}
                  config={config}
                  cache={cache}
                  renderVersion={renderVersion}
                  displayWidthPx={previewWidth}
                />
              ))}
          </div>

          {/* Sticky Bottom Action Bar */}
          <div className="border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.04)]">
            {exportProgress && (
              <div className="mb-2.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-indigo-700">
                  <span>
                    {exportProgress.phase === 'saving'
                      ? 'Finalizing A4 PDF document…'
                      : `Rendering Page ${exportProgress.currentPage} of ${exportProgress.totalPages} at 300 DPI (2480×3508)…`}
                  </span>
                  <span>
                    {Math.round(
                      (exportProgress.currentPage / Math.max(1, exportProgress.totalPages)) * 100
                    )}
                    %
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-indigo-100">
                  <div
                    className="h-full bg-indigo-600 transition-all duration-200"
                    style={{
                      width: `${Math.round(
                        (exportProgress.currentPage / Math.max(1, exportProgress.totalPages)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {exportError && (
              <p className="mb-2 text-xs text-rose-600 font-medium">{exportError}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetText}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Text
                </button>
                <Link
                  href="/calibrate"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <PenTool className="h-3.5 w-3.5" />
                  Recalibrate
                </Link>
              </div>

              <button
                type="button"
                disabled={Boolean(exportProgress)}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                {exportProgress ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Download PDF (300 DPI)
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
