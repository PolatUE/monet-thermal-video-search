// Filter chips shown in the query interpretation.
// The UI never builds a label; it only reuses labels the backend has already sent.
import type { Condition, Filter, FilterValue, Op } from "../api/types";

/**
 * A filter chip. `raw` chips have no backend label yet (new or edited filter while the request
 * is in flight, or a 400): their `label` is the raw condition text, e.g. `altitude_m > 50`.
 */
export interface Chip extends Filter {
  raw: boolean;
}

const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T/;

/** Value in a comparable form: numbers by value ("90.0" = 90), datetimes by instant. */
function normalizeValue(v: FilterValue): string {
  if (typeof v === "number") return String(v);
  const s = v.trim();
  const n = Number(s);
  if (s !== "" && Number.isFinite(n)) return String(n);
  if (ISO_DATETIME.test(s)) {
    const t = Date.parse(s);
    if (Number.isFinite(t)) return new Date(t).toISOString();
  }
  return s;
}

/** Filter identity: field + operator + normalized value. */
export function filterKey(field: string, op: Op, value: FilterValue): string {
  return `${field}\u0000${op}\u0000${normalizeValue(value)}`;
}

/** Raw condition text for a chip without a backend label. */
export function rawConditionText(c: Condition): string {
  return `${c.field} ${c.op} ${c.value}`;
}

/**
 * Direct-mode chips, built from the request conditions (the URL is the source of truth).
 *
 * `known` are the filters of the last response received (any mode). A condition whose key
 * (field + op + value) appears there keeps that label, so unchanged filters keep their label
 * while a new search is in flight. A condition not found there is a raw chip.
 *
 * `answered`: `known` is the response to exactly these conditions. Then a condition the key
 * did not match (e.g. the backend wrote the value differently) takes the label at the same
 * index if field and op agree there, since the backend returns the request conditions in order.
 */
export function directChips(conditions: readonly Condition[], known: readonly Filter[], answered: boolean): Chip[] {
  const labels = new Map<string, string>();
  for (const f of known) {
    if (typeof f.label === "string" && f.label !== "") labels.set(filterKey(f.field, f.op, f.value), f.label);
  }
  const sameList = answered && known.length === conditions.length;
  return conditions.map((c, i) => {
    const base = { field: c.field, op: c.op, value: c.value, source: "user" as const, span: null };
    let label = labels.get(filterKey(c.field, c.op, c.value));
    if (label === undefined && sameList) {
      const at = known[i];
      if (at && at.field === c.field && at.op === c.op && typeof at.label === "string" && at.label !== "") {
        label = at.label;
      }
    }
    return label === undefined
      ? { ...base, label: rawConditionText(c), raw: true }
      : { ...base, label, raw: false };
  });
}
