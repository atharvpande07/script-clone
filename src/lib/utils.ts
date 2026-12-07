import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { RenderConfig } from '@/types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// A4 Paper Constants at 300 DPI (TRD Section 3C)
export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const DPI = 300;
export const CANVAS_WIDTH = 2480; // Math.round((210 / 25.4) * 300) ≈ 2480
export const CANVAS_HEIGHT = 3508; // Math.round((297 / 25.4) * 300) ≈ 3508
export const PX_PER_CM = DPI / 2.54; // ~118.11 px per cm at 300 DPI

export const DEFAULT_RENDER_CONFIG: RenderConfig = {
  paperType: 'ruled',
  lineSpacing: 88, // ~7.45mm college-ruled spacing at 300 DPI
  marginTop: 280, // ~23.7mm top header margin
  marginLeft: 295, // ~25mm left margin (red vertical rule at ~260px)
  marginRight: 140, // ~11.8mm right margin
  marginBottom: 180, // ~15.2mm bottom margin
  questionColor: '#18181b', // Black Gel Pen
  answerColor: '#1e3a5f', // Blue Ballpoint Pen
  jitterIntensity: 1.0,
  inkBleedOpacity: 0.91,
  glyphScale: 1.0,
  marginFatigue: 0.75,
  seed: 42,
};

export const SAMPLE_ASSIGNMENT_TEXT = `Q1: What are the primary laws of Thermodynamics?
A1: The First Law of Thermodynamics states that energy cannot be created or destroyed in an isolated system; it can only change from one form to another (conservation of energy). The Second Law introduces entropy, stating that the total entropy of an isolated system always increases over time.

[spacer: 3.5cm]

Q2: Define Entropy and explain its physical significance.
A2: Entropy (S) is a thermodynamic measure of the disorder or randomness of a system, and the number of microscopic configurations corresponding to a macroscopic state.
- Higher entropy implies greater molecular disorder and less available energy for mechanical work.
- In reversible processes, total entropy remains constant (dS = 0).
- In natural irreversible processes, total entropy strictly increases (dS > 0).

### Summary Formula
Boltzmann's equation connects entropy to multiplicity: S = k * ln(W).`;
