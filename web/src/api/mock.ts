// Mock data layer: serves canned responses from src/mocks/ with the same Api interface as the real client.
import { ApiError } from "./types";
import type { Api, Condition, FieldMeta, Filter, FilterValue, Meta, SearchRequest, SearchResponse } from "./types";
import { formatNumber, opSymbol, withUnit } from "../lib/format";

import interpretJson from "../mocks/search-interpret.json";
import directJson from "../mocks/search-direct.json";
import noTelemetryJson from "../mocks/search-notelemetry.json";
import noScoreJson from "../mocks/search-noscore.json";
import emptyJson from "../mocks/search-empty.json";
import error400Json from "../mocks/error-400.json";
import metaJson from "../mocks/meta.json";

// JSON imports come with wide types (string, number[]); narrowed to the contract types.
const META = metaJson as Meta;
const INTERPRET = interpretJson as SearchResponse;
const DIRECT = directJson as SearchResponse;
const NO_TELEMETRY = noTelemetryJson as SearchResponse;
const NO_SCORE = noScoreJson as SearchResponse;
const EMPTY = emptyJson as SearchResponse;
const ERROR_400 = error400Json as { error: string };

const MIN_DELAY_MS = 150;
const MAX_DELAY_MS = 400;

function delay(signal?: AbortSignal): Promise<void> {
  const ms = MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
  return new Promise((resolve, reject) => {
    const t = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(t);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

/** Pagination is plain slicing; ranks stay as in the file. */
function page(tpl: SearchResponse, k: number, offset: number): SearchResponse["results"] {
  return tpl.results.slice(offset, offset + k);
}

/**
 * Imitates the backend label in direct mode: field label + operator symbol + value + unit
 * ("Altitude ≥ 90 m"). This is the only place in the UI that builds a label.
 */
function mockLabel(field: FieldMeta, op: Condition["op"], value: FilterValue): string {
  const shown = typeof value === "number" ? withUnit(formatNumber(value, 2), field.unit) : withUnit(value, field.unit);
  return `${field.label} ${opSymbol(op)} ${shown}`;
}

function userFilter(c: Condition): Filter {
  const field = META.fields.find((f) => f.name === c.field);
  const num = Number(c.value);
  const value: FilterValue = field?.type === "number" && Number.isFinite(num) ? num : c.value;
  return {
    field: c.field,
    op: c.op,
    value,
    label: field ? mockLabel(field, c.op, value) : c.value,
    source: "user",
    span: null,
  };
}

function respond(req: SearchRequest): SearchResponse {
  // `lang` is ignored by the mock layer.
  if (req.mode === "interpret") {
    const tpl = req.q.toLowerCase().includes("runway") ? NO_TELEMETRY : INTERPRET;
    return { ...tpl, query: req.q, results: page(tpl, req.k, req.offset) };
  }

  const known = new Set(META.fields.map((f) => f.name));
  if (req.filters.some((c) => !known.has(c.field))) throw new ApiError(400, ERROR_400.error);

  let tpl = DIRECT;
  if (req.vq === "") tpl = NO_SCORE;
  else if (req.filters.some((c) => c.field === "altitude_m" && c.op === "<" && Number(c.value) === 50)) tpl = EMPTY;

  return {
    ...tpl,
    query: null,
    translated_query: null,
    visual_query: req.vq,
    filters: req.filters.map(userFilter),
    results: page(tpl, req.k, req.offset),
  };
}

export const mockApi: Api = {
  async search(req, signal) {
    await delay(signal);
    return respond(req);
  },
  async meta(signal) {
    await delay(signal);
    return META;
  },
};
