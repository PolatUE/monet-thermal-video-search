// Filter spans -> highlighted pieces of the query text.
// A span comes from the backend as [start, end) in the shown text. Anything that does not fit
// the text is ignored silently: no highlight, no console output.
import type { Filter } from "../api/types";

export interface Piece {
  text: string;
  /** Index of the filter this highlighted piece belongs to; null for plain text. */
  filterIndex: number | null;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * Returns the span if it is a pair of integers with 0 <= start < end <= text.length that does
 * not cut a surrogate pair in half; otherwise null. Checked at runtime, whatever the type says.
 */
export function validSpan(span: unknown, text: string): [number, number] | null {
  if (!Array.isArray(span) || span.length !== 2) return null;
  const a: unknown = span[0];
  const b: unknown = span[1];
  if (typeof a !== "number" || typeof b !== "number" || !Number.isInteger(a) || !Number.isInteger(b)) return null;
  if (a < 0 || b > text.length || a >= b) return null;
  if (isLowSurrogate(text.charCodeAt(a)) || (b < text.length && isLowSurrogate(text.charCodeAt(b)))) return null;
  return [a, b];
}

/** Splits text by filter spans. Invalid spans and spans overlapping an earlier one are skipped. */
export function splitBySpans(text: string, filters: readonly Pick<Filter, "span">[]): Piece[] {
  const spans: { a: number; b: number; i: number }[] = [];
  filters.forEach((f, i) => {
    const s = validSpan(f.span, text);
    if (s) spans.push({ a: s[0], b: s[1], i });
  });
  spans.sort((x, y) => x.a - y.a || x.i - y.i);

  const pieces: Piece[] = [];
  let pos = 0;
  for (const { a, b, i } of spans) {
    if (a < pos) continue;
    if (a > pos) pieces.push({ text: text.slice(pos, a), filterIndex: null });
    pieces.push({ text: text.slice(a, b), filterIndex: i });
    pos = b;
  }
  if (pos < text.length) pieces.push({ text: text.slice(pos), filterIndex: null });
  return pieces;
}
