// Search state <-> URL.
// Interpret mode: ?q=<query>&lang=<lang>
// Direct mode:    ?vq=<visual query>&filter=<cond>&filter=<cond>[&from=<original query>&from_lang=<lang>]
// `from` and `from_lang` are UI-only (for "Back to original query"); they are never sent to the API.
import { conditionToString, DEFAULT_LANG, parseCondition } from "../api/types";
import type { Condition, Filter, Lang, SearchRequest } from "../api/types";

export type SearchState =
  | { mode: "interpret"; q: string; lang: Lang }
  | { mode: "direct"; vq: string; filters: Condition[]; from: string | null; fromLang: Lang | null };

/** `fallbackLang` is used when the URL carries no `lang` (stored preference). */
export function stateFromUrl(search: string, fallbackLang: Lang): SearchState | null {
  const p = new URLSearchParams(search);
  const vq = p.get("vq");
  if (vq !== null) {
    const filters = p
      .getAll("filter")
      .map(parseCondition)
      .filter((c): c is Condition => c !== null);
    const from = p.get("from");
    const fromLang = p.get("from_lang");
    return {
      mode: "direct",
      vq,
      filters,
      from: from && from.trim() ? from : null,
      fromLang: fromLang || null,
    };
  }
  const q = p.get("q");
  if (q !== null && q.trim() !== "") return { mode: "interpret", q, lang: p.get("lang") || fallbackLang };
  return null;
}

export function stateToUrl(state: SearchState | null): string {
  if (!state) return window.location.pathname;
  const p = new URLSearchParams();
  if (state.mode === "interpret") {
    p.set("q", state.q);
    p.set("lang", state.lang);
  } else {
    p.set("vq", state.vq);
    for (const c of state.filters) p.append("filter", conditionToString(c));
    if (state.from) {
      p.set("from", state.from);
      if (state.fromLang) p.set("from_lang", state.fromLang);
    }
  }
  return `${window.location.pathname}?${p.toString()}`;
}

/** A language is sent only if it is listed in `meta.languages`; otherwise the default. */
export function resolveLang(lang: Lang | null, languages: Lang[]): Lang {
  return lang !== null && languages.includes(lang) ? lang : DEFAULT_LANG;
}

/**
 * Interpret mode: when the URL's `lang` (unsupported or missing) is not the language actually
 * used, returns the same URL with `lang` set to it; otherwise null. Other parameters are kept.
 * Returns null as well when the URL does not describe this search.
 */
export function langCorrectedUrl(pathname: string, search: string, q: string, lang: Lang): string | null {
  const p = new URLSearchParams(search);
  if (p.has("vq") || p.get("q") !== q) return null;
  if (p.getAll("lang").length === 1 && p.get("lang") === lang) return null;
  p.set("lang", lang);
  return `${pathname}?${p.toString()}`;
}

export function toRequest(state: SearchState, lang: Lang, k: number, offset: number): SearchRequest {
  return state.mode === "interpret"
    ? { mode: "interpret", q: state.q, lang, k, offset }
    : { mode: "direct", vq: state.vq, filters: state.filters, k, offset };
}

/** Turns a response filter into a direct-mode condition. */
export function filterToCondition(f: Filter): Condition {
  return { field: f.field, op: f.op, value: String(f.value) };
}
