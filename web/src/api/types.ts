// API contract types (see docs/api_contract.md). This file changes only when the contract does.

export type Op = ">=" | "<=" | ">" | "<" | "=";

export type FilterValue = number | string;

export type FilterSource = "query" | "user";

/** Query language code, as listed in `meta.languages` ("en", "tr"). */
export type Lang = string;

export const DEFAULT_LANG: Lang = "en";

/** An applied filter, as returned by the backend. */
export interface Filter {
  field: string;
  op: Op;
  value: FilterValue;
  /** Human-readable label produced by the backend ("Altitude ≥ 110 m"); shown as is. */
  label: string;
  source: FilterSource;
  /** [start, end) in `translated_query` if set, otherwise in `query`; null when source is "user". */
  span: [number, number] | null;
}

export interface SearchResult {
  /** offset + i + 1 */
  rank: number;
  /** Cosine similarity; null when the visual query is empty. */
  score: number | null;
  clip: string;
  seg: number;
  video_url: string;
  start_sec: number;
  end_sec: number;
  thumbnail_url: string;
  /** ISO 8601 UTC, always set. */
  captured_at_utc: string;
  utc_offset_min: number;
  sequence: string;
  /** Scene label of the sequence; null when the data set has none. */
  scene: string | null;
  altitude_m: number | null;
  pitch_deg: number | null;
  sun_elev_deg: number;
}

export interface SearchResponse {
  /** The `q` sent in interpret mode; null in direct mode. */
  query: string | null;
  /** English translation when the query was translated (tr -> en), otherwise null. */
  translated_query: string | null;
  /** Phrase sent to CLIP; may be empty. */
  visual_query: string;
  filters: Filter[];
  /** Segments in the index. */
  total: number;
  /** Segments that pass the filters. */
  candidates: number;
  took_ms: number;
  results: SearchResult[];
}

export type FieldType = "number" | "category" | "datetime";

export interface FieldMeta {
  name: string;
  label: string;
  type: FieldType;
  unit: string | null;
  /** Number for `number`, ISO 8601 UTC for `datetime`, otherwise null. */
  min: number | string | null;
  max: number | string | null;
  values: string[] | null;
  /** Allowed operators for this field; binding. */
  ops: Op[];
}

export interface SequenceMeta {
  name: string;
  /** null when the data set has no scene label. */
  scene: string | null;
  has_telemetry: boolean;
  segment_count: number;
}

export interface Meta {
  segment_count: number;
  model: string;
  /** Supported query languages. */
  languages: Lang[];
  sequences: SequenceMeta[];
  fields: FieldMeta[];
}

/** One request condition: `<field><op><value>`. */
export interface Condition {
  field: string;
  op: Op;
  /** Encoded value: number "90", datetime ISO 8601 UTC, category "runway". */
  value: string;
}

export type SearchRequest =
  | { mode: "interpret"; q: string; lang: Lang; k: number; offset: number }
  | { mode: "direct"; vq: string; filters: Condition[]; k: number; offset: number };

/** status 0: network error (server unreachable). */
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export interface Api {
  search(req: SearchRequest, signal?: AbortSignal): Promise<SearchResponse>;
  meta(signal?: AbortSignal): Promise<Meta>;
}

export function conditionToString(c: Condition): string {
  return `${c.field}${c.op}${c.value}`;
}

const CONDITION_RE = /^([A-Za-z_][A-Za-z0-9_]*)(>=|<=|>|<|=)(.+)$/;

export function parseCondition(s: string): Condition | null {
  const m = CONDITION_RE.exec(s);
  if (!m || m[1] === undefined || m[2] === undefined || m[3] === undefined) return null;
  return { field: m[1], op: m[2] as Op, value: m[3] };
}

/** Builds the contract query string. `lang` is sent only in interpret mode. */
export function searchParams(req: SearchRequest): URLSearchParams {
  const p = new URLSearchParams();
  if (req.mode === "interpret") {
    p.set("q", req.q);
    p.set("lang", req.lang);
  } else {
    p.set("vq", req.vq);
    for (const c of req.filters) p.append("filter", conditionToString(c));
  }
  p.set("k", String(req.k));
  p.set("offset", String(req.offset));
  return p;
}
