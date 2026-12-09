// Meta-driven field helpers: a new field appears in the UI without code changes.
import type { FieldMeta, SearchResult } from "../api/types";

/** Maximum number of numeric fields shown on a card. */
export const CARD_FIELD_LIMIT = 3;

/** Reads a result field by name. */
export function readField(r: SearchResult, name: string): unknown {
  return (r as unknown as Record<string, unknown>)[name];
}

export function readNumber(r: SearchResult, name: string): number | null {
  const v = readField(r, name);
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/**
 * Card fields: up to CARD_FIELD_LIMIT numeric fields from meta.
 * Fields used by active filters come first (in filter order), then meta order.
 */
export function selectCardFields(
  fields: FieldMeta[],
  activeFilterFields: string[],
): { shown: FieldMeta[]; hidden: number } {
  const numeric = fields.filter((f) => f.type === "number");
  const prioritized: FieldMeta[] = [];
  for (const name of activeFilterFields) {
    const f = numeric.find((x) => x.name === name);
    if (f && !prioritized.includes(f)) prioritized.push(f);
  }
  const ordered = [...prioritized, ...numeric.filter((f) => !prioritized.includes(f))];
  const shown = ordered.slice(0, CARD_FIELD_LIMIT);
  // Keep meta order inside the card so a field stays in the same column across searches.
  shown.sort((a, b) => numeric.indexOf(a) - numeric.indexOf(b));
  return { shown, hidden: numeric.length - shown.length };
}
