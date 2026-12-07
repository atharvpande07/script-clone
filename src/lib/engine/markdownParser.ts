import type { ParsedLineBlock, TextSegment } from '@/types';

const SPACER_REGEX = /^\s*\[spacer:\s*([0-9]+(?:\.[0-9]+)?)\s*cm\s*\](?:\s*<!--[\s\S]*?-->)?\s*$/i;
const QUESTION_PREFIX_REGEX = /^(?:Q\d*\s*[:.)\-]|Question\s*\d*\s*[:.)\-]?)/i;
const HEADING_REGEX = /^(#{1,6})\s+(.*)$/;
const ANSWER_PREFIX_REGEX = /^(?:A\d*\s*[:.)\-]|Answer\s*\d*\s*[:.)\-])/i;
const BULLET_LIST_REGEX = /^(\s*)[-*•]\s+(.*)$/;
const NUMBER_LIST_REGEX = /^(\s*)(\d+[.)])\s+(.*)$/;

/**
 * Strips inline HTML comments (e.g. <!-- ... -->) from a line before parsing.
 */
function stripInlineComments(line: string): string {
  return line.replace(/<!--[\s\S]*?-->/g, '').trimEnd();
}

/**
 * Parses inline **bold** segments while preserving normal text.
 */
export function parseInlineSegments(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const regex = /\*\*(.+?)\*\*/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ text: text.slice(lastIdx, match.index), bold: false });
    }
    if (match[1].length > 0) {
      segments.push({ text: match[1], bold: true });
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    segments.push({ text: text.slice(lastIdx), bold: false });
  }

  return segments.length > 0 ? segments : [{ text, bold: false }];
}

/**
 * Parses Markdown / Q&A assignment text into typed blocks for dual-pen rendering,
 * list indentation, bolding, and [spacer: Xcm] diagram gaps.
 */
export function parseAssignmentMarkdown(input: string): ParsedLineBlock[] {
  const rawLines = input.replace(/\r\n/g, '\n').split('\n');
  const blocks: ParsedLineBlock[] = [];

  for (const rawLine of rawLines) {
    // Check diagram spacer first (even if followed by HTML comment)
    const spacerMatch = rawLine.match(SPACER_REGEX);
    if (spacerMatch) {
      const cm = Math.max(0.5, Math.min(24, parseFloat(spacerMatch[1])));
      blocks.push({
        type: 'spacer',
        rawText: rawLine,
        segments: [],
        indentLevel: 0,
        spacerCm: cm,
      });
      continue;
    }

    const cleaned = stripInlineComments(rawLine);
    const trimmed = cleaned.trim();

    if (trimmed.length === 0) {
      blocks.push({
        type: 'blank',
        rawText: '',
        segments: [],
        indentLevel: 0,
      });
      continue;
    }

    // Markdown heading (### Title) -> Black Gel Pen
    const headingMatch = trimmed.match(HEADING_REGEX);
    if (headingMatch) {
      const content = headingMatch[2].trim();
      blocks.push({
        type: 'question',
        rawText: content,
        segments: parseInlineSegments(content).map((s) => ({ ...s, bold: true })),
        indentLevel: 0,
      });
      continue;
    }

    // Question tags: Q:, Q1:, Question 1: -> Black Gel Pen
    if (QUESTION_PREFIX_REGEX.test(trimmed)) {
      blocks.push({
        type: 'question',
        rawText: trimmed,
        segments: parseInlineSegments(trimmed),
        indentLevel: 0,
      });
      continue;
    }

    // Unordered list items
    const bulletMatch = cleaned.match(BULLET_LIST_REGEX);
    if (bulletMatch) {
      const indentSpaces = bulletMatch[1].length;
      const indentLevel = Math.min(3, Math.floor(indentSpaces / 2) + 1);
      const content = bulletMatch[2].trim();
      blocks.push({
        type: 'answer',
        rawText: content,
        segments: parseInlineSegments(content),
        indentLevel,
        bulletPrefix: '-',
      });
      continue;
    }

    // Ordered list items
    const numMatch = cleaned.match(NUMBER_LIST_REGEX);
    if (numMatch) {
      const indentSpaces = numMatch[1].length;
      const indentLevel = Math.min(3, Math.floor(indentSpaces / 2) + 1);
      const prefix = numMatch[2];
      const content = numMatch[3].trim();
      blocks.push({
        type: 'answer',
        rawText: content,
        segments: parseInlineSegments(content),
        indentLevel,
        bulletPrefix: prefix,
      });
      continue;
    }

    // Answer or body paragraph -> Blue Ballpoint Pen
    void ANSWER_PREFIX_REGEX;
    blocks.push({
      type: 'answer',
      rawText: trimmed,
      segments: parseInlineSegments(trimmed),
      indentLevel: 0,
    });
  }

  return blocks;
}

export function countWords(input: string): number {
  const withoutSpacers = input
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\[spacer:\s*[0-9.]+\s*cm\s*\]/gi, ' ')
    .trim();
  if (!withoutSpacers) return 0;
  return withoutSpacers.split(/\s+/).filter(Boolean).length;
}
