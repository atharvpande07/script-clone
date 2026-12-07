'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  FileCheck2,
  Loader2,
  PenTool,
  Printer,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  loadProfileFromDB,
  saveProfileToDB,
} from '@/lib/storage/profileStorage';
import { generateSampleHandwritingProfile } from '@/lib/calibration/fallbackGlyph';

export default function HomePage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [loadingSample, setLoadingSample] = useState(false);

  useEffect(() => {
    void (async () => {
      const existing = await loadProfileFromDB();
      if (existing) {
        router.replace('/workspace');
        return;
      }
      setChecking(false);
    })();
  }, [router]);

  const handleQuickDemo = async () => {
    setLoadingSample(true);
    try {
      const sample = await generateSampleHandwritingProfile('Sample Student Handwriting');
      await saveProfileToDB(sample);
      router.push('/workspace');
    } finally {
      setLoadingSample(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
          <p className="text-sm font-medium">Checking local handwriting profile…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 flex flex-col">
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <PenTool className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold tracking-tight text-slate-900">
              ScriptClone
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            100% Client-Side • Zero Cloud Uploads
          </span>
        </div>
      </header>

      <main className="mx-auto flex-1 flex flex-col justify-center max-w-5xl px-4 py-12 sm:px-6">
        <div className="text-center space-y-5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-semibold text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" />
            Open-Source 300 DPI Handwriting Synthesis
          </span>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900">
            Turn Typed Q&amp;A into{' '}
            <span className="text-indigo-600">Your Own Handwriting</span>
          </h1>

          <p className="mx-auto max-w-2xl text-base text-slate-600 leading-relaxed">
            Upload one photo of your filled A4 calibration sheet. ScriptClone extracts 3
            variations per lowercase letter, applies continuous Simplex wrist drift, ink
            blending, and margin fatigue, and exports print-ready 300 DPI A4 PDFs directly
            in your browser.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/calibrate"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-3.5 text-sm font-semibold text-white shadow-md hover:bg-indigo-700 transition-colors"
            >
              Start Calibration Wizard
              <ArrowRight className="h-4 w-4" />
            </Link>

            <button
              type="button"
              onClick={() => void handleQuickDemo()}
              disabled={loadingSample}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 transition-colors"
            >
              {loadingSample ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <PenTool className="h-4 w-4 text-indigo-600" />
              )}
              Try Workspace with Sample Handwriting
            </button>
          </div>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <FileCheck2 className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              Auto-Deskew &amp; Shadow Removal
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Asymmetric corner markers auto-rotate tilted phone photos and run 15×15
              adaptive local thresholding to strip paper shadows completely.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <PenTool className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              Human Physics &amp; Dual-Pen Ink
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Cycles 3 letter alternates round-robin with Simplex baseline wave, ±1.5° tilt,
              multiply ink blending, and Q:/A: pen color switching.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <Printer className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">
              Print-Ready 300 DPI A4 PDF
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Paginates long assignments onto sequential 2480×3508 px A4 sheets with diagram
              spacers and zero server dependency.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
