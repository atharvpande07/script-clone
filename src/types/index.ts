// Global Data Models for ScriptClone (TRD Section 2)

export interface GlyphVariation {
  id: string; // e.g., "e_1", "e_2", "e_3"
  char: string; // e.g., "e"
  dataUrl: string; // Base64 transparent PNG (pure black ink with alpha)
  width: number; // Canonical 300-DPI glyph width in px
  height: number; // Canonical 300-DPI glyph height in px
  baselineY?: number; // Distance from top of glyph image to baseline in px
  isFallback?: boolean; // True if generated from fallback handwritten font
}

export interface UserHandwritingProfile {
  id: string;
  name: string;
  createdAt: number;
  baselineOffset: number; // Base pixel alignment at 300 DPI
  letterSpacing: number; // Space between characters in 300-DPI px
  wordSpacing: number; // Space between words in 300-DPI px
  glyphs: Record<string, GlyphVariation[]>; // Char -> array of variations
  isSampleProfile?: boolean; // True when loaded from built-in procedural sample
}

export interface RenderConfig {
  paperType: 'ruled' | 'plain' | 'grid';
  lineSpacing: number; // Canonical 300-DPI line height in px (e.g., 88px ~ 7.5mm college ruled)
  marginTop: number; // Top margin in 300-DPI px
  marginLeft: number; // Left margin in 300-DPI px
  marginRight: number; // Right margin in 300-DPI px
  marginBottom: number; // Bottom margin in 300-DPI px
  questionColor: string; // Hex (e.g., "#18181b")
  answerColor: string; // Hex (e.g., "#1e3a5f")
  jitterIntensity: number; // Scaling factor for Simplex drift (0.0 - 2.0)
  inkBleedOpacity: number; // 0.85 - 0.95
  glyphScale: number; // Multiplier for handwritten character size (0.6 - 1.5)
  marginFatigue: number; // 0.0 - 1.0 (scales 2-4% progressive right-drift toward bottom of page)
  seed: number; // Deterministic noise seed
}

export interface CalibrationCellSpec {
  index: number;
  row: number;
  col: number;
  id: string; // e.g., "A_1", "a_1", "a_2", "a_3", "plus_1"
  char: string;
  variationIndex: number; // 1, 2, or 3
  label: string; // Display label in cell header e.g., "a (1)"
  category: 'uppercase' | 'lowercase' | 'numeral' | 'symbol';
}

export interface CalibrationProcessingReport {
  detectedCorners: {
    topLeft: { x: number; y: number };
    topRight: { x: number; y: number };
    bottomRight: { x: number; y: number };
    bottomLeft: { x: number; y: number };
  };
  rotationAppliedDeg: number; // 0, 90, 180, or 270
  skewAngleDeg: number;
  extractedCount: number;
  fallbackCount: number;
  deskewedPreviewUrl: string;
}

export interface ParsedLineBlock {
  type: 'question' | 'answer' | 'spacer' | 'blank';
  rawText: string;
  segments: TextSegment[];
  indentLevel: number;
  bulletPrefix?: string;
  spacerCm?: number;
}

export interface TextSegment {
  text: string;
  bold: boolean;
}

export interface PageRenderMetrics {
  totalPages: number;
  wordCount: number;
  charCount: number;
  estimatedLines: number;
}
