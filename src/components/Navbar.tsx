'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PenTool, ShieldCheck, Sliders, FileText, Download, Upload } from 'lucide-react';
import type { UserHandwritingProfile } from '@/types';
import { cn } from '@/lib/utils';

interface NavbarProps {
  profile: UserHandwritingProfile | null;
  onExportProfile?: () => void;
  onImportProfile?: (file: File) => void;
}

export function Navbar({ profile, onExportProfile, onImportProfile }: NavbarProps) {
  const pathname = usePathname();

  const totalGlyphCount = profile
    ? Object.values(profile.glyphs).reduce((acc, arr) => acc + arr.length, 0)
    : 0;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-4">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shadow-sm group-hover:bg-indigo-700 transition-colors">
              <PenTool className="h-4 w-4" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-bold tracking-tight text-slate-900 leading-none">
                ScriptClone
              </span>
              <span className="text-[10px] font-medium text-slate-500 mt-0.5">
                300 DPI Handwriting Engine
              </span>
            </div>
          </Link>

          <nav className="hidden sm:flex items-center gap-1 ml-2 rounded-lg bg-slate-100 p-1">
            <Link
              href="/workspace"
              className={cn(
                'flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-all',
                pathname?.startsWith('/workspace')
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <FileText className="h-3.5 w-3.5" />
              Workspace
            </Link>
            <Link
              href="/calibrate"
              className={cn(
                'flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-all',
                pathname?.startsWith('/calibrate')
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <Sliders className="h-3.5 w-3.5" />
              Calibration
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            className="hidden md:flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800"
            title="All processing runs locally in your browser using IndexedDB. Zero server calls."
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            100% Client-Side • Local Only
          </div>

          {profile && (
            <div className="hidden lg:flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
              <span className="h-2 w-2 rounded-full bg-indigo-600" />
              <span className="font-medium text-slate-800 max-w-[150px] truncate">
                {profile.name}
              </span>
              <span className="text-slate-400">({totalGlyphCount} glyphs)</span>
            </div>
          )}

          {profile && onExportProfile && (
            <button
              type="button"
              onClick={onExportProfile}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              title="Export handwriting profile as portable .json"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export JSON</span>
            </button>
          )}

          {onImportProfile && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors">
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Import JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportProfile(file);
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </div>
      </div>
    </header>
  );
}
