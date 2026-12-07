# ScriptClone

**100% Client-Side, Privacy-First Handwritten Assignment Generator (300 DPI A4 PDF)**

ScriptClone converts typed Q&A / Markdown assignments into printable, human-like handwritten A4 PDFs using your own handwriting—running entirely inside your browser with zero server uploads or external APIs.

## Key Features

- **A4 Calibration Sheet & Auto-Slicer (`/calibrate`)**:
  - Generates a downloadable vector A4 calibration grid (`140` cells: `A–Z`, `a–z × 3` variations, `0–9`, punctuation & math operators) with asymmetric corner registration marks.
  - Detects corner marks, auto-rotates (`0°/90°/180°/270°`), perspective-deskews via 3×3 homography, and strips uneven lighting/shadows using `15 × 15` adaptive local thresholding.
  - Includes per-glyph canvas redraw/re-upload and automatic fallback to `Caveat` for blank boxes.
- **Physics & Typesetting Engine (`/workspace`)**:
  - Round-robin cycling across 3 lowercase variations per letter.
  - Continuous `simplex-noise` wrist baseline wave, `±1.5°` character tilt, micro-spacing drift, and progressive bottom-of-page margin fatigue.
  - Dual-pen Markdown parser (`Q:` / `Q1:` / `###` in Black Gel Pen; `A:` / paragraphs in Blue Ballpoint Pen) with `[spacer: Xcm]` diagram space tags.
  - Realistic ink blending (`multiply` compositing) on college-ruled, grid, or plain A4 paper.
- **300 DPI Multi-Page PDF Export**:
  - Sequential offscreen `2480 × 3508` px rendering into `210 × 297` mm A4 PDFs via `jsPDF`, with memory cleanup between pages.
- **Local-Only Persistence**:
  - Profiles, drafts, and render settings stay strictly in `IndexedDB` (`idb-keyval`), with portable `.json` export/import.

## Local Development

```bash
npm install
npm run dev
```

## Static Export (GitHub Pages)

```bash
NEXT_PUBLIC_BASE_PATH=/script-clone npm run build
```
