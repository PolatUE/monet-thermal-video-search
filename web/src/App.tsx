import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "./api";
import type { Condition, Filter, Lang, Meta, SearchResponse, SearchResult } from "./api";
import { filterToCondition, langCorrectedUrl, resolveLang, stateFromUrl, stateToUrl, toRequest } from "./lib/query";
import type { SearchState } from "./lib/query";
import { loadLang, saveLang } from "./lib/lang";
import { directChips } from "./lib/chips";
import type { Chip } from "./lib/chips";
import { TopBar } from "./components/TopBar";
import { SearchBox } from "./components/SearchBox";
import { QueryInterpretation } from "./components/QueryInterpretation";
import { SummaryLine } from "./components/SummaryLine";
import { LoadMore, ResultGrid, ResultGridSkeleton } from "./components/ResultGrid";
import { DetailPanel } from "./components/DetailPanel";
import type { SegmentPlayerHandle } from "./components/SegmentPlayer";
import { EmptyState, ErrorBand, InitialState } from "./components/StatusViews";
import { ShortcutHelp } from "./components/ShortcutHelp";
import "./App.css";

const PAGE_SIZE = 12;

/**
 * Outcome of one search; `state` says which search it belongs to.
 * `response` is the first page (interpretation, filters, counts); `results` accumulates
 * every loaded page. Pages are requested only on demand.
 */
interface Outcome {
  state: SearchState;
  response: SearchResponse | null;
  results: SearchResult[];
  error: ApiError | null;
  moreLoading: boolean;
  moreError: string | null;
  /** The server returned an empty page: stop asking for more. */
  exhausted: boolean;
}

function isAbort(e: unknown): boolean {
  return e instanceof DOMException && e.name === "AbortError";
}

function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError(0, "Can't reach the server");
}

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT";
}

export function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState(false);
  /** Stored EN | TR preference; a `lang` in the URL takes precedence for interpret searches. */
  const [prefLang, setPrefLang] = useState<Lang>(loadLang);
  const [state, setState] = useState<SearchState | null>(() => stateFromUrl(window.location.search, loadLang()));
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /** Filters of the last first-page response received (any mode); kept across errors. */
  const [lastFilters, setLastFilters] = useState<Filter[]>([]);
  const [attempt, setAttempt] = useState(0);
  /** Selected result (rank) and the search it belongs to. */
  const [selection, setSelection] = useState<{ state: SearchState; rank: number } | null>(null);
  const moreCtrl = useRef<AbortController | null>(null);
  const playerRef = useRef<SegmentPlayerHandle>(null);
  /** Index of the first card of a freshly loaded page, to be focused once it renders. */
  const focusAfterLoad = useRef<number | null>(null);

  // Browser back/forward restores the search from the URL.
  useEffect(() => {
    const onPop = () => setState(stateFromUrl(window.location.search, loadLang()));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((next: SearchState | null) => {
    const url = stateToUrl(next);
    if (url !== window.location.pathname + window.location.search) window.history.pushState(null, "", url);
    setState(next);
  }, []);

  useEffect(() => {
    if (meta) return;
    const ctrl = new AbortController();
    api.meta(ctrl.signal).then(
      (m) => {
        setMeta(m);
        setMetaError(false);
      },
      (e: unknown) => {
        if (!isAbort(e)) setMetaError(true);
      },
    );
    return () => ctrl.abort();
  }, [meta, attempt]);

  // --- Language ---
  // `lang` is sent only in interpret mode and only with a value from meta.languages,
  // so interpret searches wait for meta.
  const languages = meta?.languages ?? null;
  const trAvailable = languages?.includes("tr") ?? false;
  const requestLang: Lang | null =
    state?.mode === "interpret" && languages ? resolveLang(state.lang, languages) : null;
  const shownLang: Lang =
    state?.mode === "interpret"
      ? (requestLang ?? state.lang)
      : languages
        ? resolveLang(prefLang, languages)
        : prefLang;

  // An unsupported (or missing) `lang` in the URL is corrected in place to the language used;
  // replaceState, so no history entry is added.
  useEffect(() => {
    if (state?.mode !== "interpret" || requestLang === null) return;
    const { pathname, search, hash } = window.location;
    const url = langCorrectedUrl(pathname, search, state.q, requestLang);
    if (url !== null) window.history.replaceState(window.history.state, "", url + hash);
  }, [state, requestLang]);

  // First page. A new search also cancels a pending "load more".
  useEffect(() => {
    if (!state) return;
    if (state.mode === "interpret" && requestLang === null) return;
    const ctrl = new AbortController();
    const base = { state, moreLoading: false, moreError: null, exhausted: false };
    api.search(toRequest(state, requestLang ?? "", PAGE_SIZE, 0), ctrl.signal).then(
      (response) => {
        setOutcome({ ...base, response, results: response.results, error: null });
        setLastFilters(response.filters);
      },
      (e: unknown) => {
        if (!isAbort(e)) setOutcome({ ...base, response: null, results: [], error: toApiError(e) });
      },
    );
    return () => {
      ctrl.abort();
      moreCtrl.current?.abort();
    };
  }, [state, attempt, requestLang]);

  const retry = () => {
    setOutcome(null);
    setAttempt((n) => n + 1);
  };

  // Only the outcome of the current search is shown; otherwise it is loading.
  const current = outcome && outcome.state === state ? outcome : null;
  const response = current?.response ?? null;
  const results = current?.results ?? [];
  const error = current?.error ?? null;
  const loading = state !== null && current === null;
  const inputError = error && error.status === 400 ? error.message : null;
  const serverError = metaError || (error !== null && error.status !== 400);

  const changeLang = (lang: Lang) => {
    if (languages && !languages.includes(lang)) return;
    saveLang(lang);
    setPrefLang(lang);
    // An interpret search on screen is repeated in the new language.
    if (state?.mode === "interpret" && lang !== shownLang) navigate({ ...state, lang });
  };

  // --- Paging ---
  const loaded = results.length;
  const remaining = response ? Math.max(0, response.candidates - loaded) : 0;
  const hasMore = response !== null && remaining > 0 && !current?.exhausted;
  const nextCount = Math.min(PAGE_SIZE, remaining);

  const loadMore = () => {
    if (!state || !current?.response || current.moreLoading) return;
    const st = state;
    const offset = current.results.length;
    const update = (fn: (o: Outcome) => Outcome) => setOutcome((o) => (o && o.state === st ? fn(o) : o));
    update((o) => ({ ...o, moreLoading: true, moreError: null }));
    const ctrl = new AbortController();
    moreCtrl.current = ctrl;
    api.search(toRequest(st, requestLang ?? "", PAGE_SIZE, offset), ctrl.signal).then(
      (r) => {
        if (r.results.length > 0) focusAfterLoad.current = offset;
        update((o) => ({
          ...o,
          results: [...o.results, ...r.results],
          moreLoading: false,
          exhausted: r.results.length === 0,
        }));
      },
      (e: unknown) => {
        if (isAbort(e)) return;
        const err = toApiError(e);
        update((o) => ({ ...o, moreLoading: false, moreError: err.status === 400 ? err.message : "Couldn't load more" }));
      },
    );
  };

  // After a new page renders, focus moves to its first card.
  useEffect(() => {
    const i = focusAfterLoad.current;
    if (i === null || loaded <= i) return;
    focusAfterLoad.current = null;
    document.querySelector<HTMLElement>(`[data-results] [data-index="${i}"]`)?.focus();
  }, [loaded]);

  // --- Selection and panel ---
  const selectedRank = selection && selection.state === state ? selection.rank : null;
  const selected = selectedRank !== null ? (results.find((r) => r.rank === selectedRank) ?? null) : null;
  const siblings = useMemo(() => {
    if (!selected) return [];
    // Other loaded results from the same clip.
    return results.filter((r) => r.clip === selected.clip && r.seg !== selected.seg);
  }, [results, selected]);

  const select = useCallback(
    (rank: number) => {
      if (state) setSelection({ state, rank });
    },
    [state],
  );
  // Closing the panel returns focus to the card that was open (keyboard flow stays intact).
  const closePanel = useCallback(() => {
    const rank = selection?.rank;
    setSelection(null);
    if (rank !== undefined) document.querySelector<HTMLElement>(`[data-results] [data-rank="${rank}"]`)?.focus();
  }, [selection]);

  const focusResults = useCallback((): boolean => {
    const el = document.querySelector<HTMLElement>('[data-results] [tabindex="0"]');
    el?.focus();
    return el !== null;
  }, []);

  // "?" toggles the shortcut list (when not typing in a field).
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      e.preventDefault();
      setHelpOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Esc closes the panel; Space plays/pauses while it is open. Disabled in text fields,
  // on buttons, and while the shortcut list is open (Esc then closes only the list).
  useEffect(() => {
    if (!selected || helpOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTypingTarget(e.target)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closePanel();
      } else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        playerRef.current?.togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, closePanel, helpOpen]);

  // --- Query interpretation view model ---
  // The chip list identity must stay stable: a new list closes the open editor.
  const chips = useMemo<Chip[] | null>(() => {
    if (state?.mode === "interpret") return response ? response.filters.map((f) => ({ ...f, raw: false })) : null;
    // Unchanged filters keep the last label received; new or edited ones are raw until answered.
    if (state?.mode === "direct") return directChips(state.filters, response?.filters ?? lastFilters, response !== null);
    return null;
  }, [state, response, lastFilters]);
  let qiQuery: string | null = null;
  let qiVisual: string | null = null;
  if (state?.mode === "interpret") {
    qiQuery = response?.query ?? state.q;
    qiVisual = response?.visual_query ?? null;
  } else if (state?.mode === "direct") {
    qiQuery = state.from;
    qiVisual = state.vq;
  }
  const translatedQuery = state?.mode === "interpret" ? (response?.translated_query ?? null) : null;
  const activeFilterFields = useMemo(() => (chips ?? []).map((f) => f.field), [chips]);

  // Edits always switch to direct mode, starting from the interpretation on screen.
  const editDirect = (change: (vq: string, filters: Condition[]) => { vq: string; filters: Condition[] }) => {
    if (!state) return;
    const baseVq = state.mode === "direct" ? state.vq : (response?.visual_query ?? "");
    const baseFilters =
      state.mode === "direct" ? state.filters : (response?.filters.map(filterToCondition) ?? []);
    const from = state.mode === "direct" ? state.from : state.q;
    const fromLang = state.mode === "direct" ? state.fromLang : shownLang;
    const next = change(baseVq, baseFilters);
    navigate({ mode: "direct", vq: next.vq, filters: next.filters, from, fromLang });
  };

  const showInterpretation = state !== null && !(state.mode === "interpret" && error !== null);
  const timeOrdered = results.length > 0 && results.every((r) => r.score === null);
  const panelOpen = selected !== null;

  return (
    <div className="app">
      <TopBar meta={meta} onHelp={() => setHelpOpen(true)} />
      {serverError && <ErrorBand onRetry={retry} />}
      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
      <main className="app__main">
        <div className="app__search">
          <SearchBox
            value={state ? (state.mode === "interpret" ? state.q : (state.from ?? "")) : ""}
            error={inputError}
            onArrowDown={focusResults}
            onSubmit={(q) => navigate({ mode: "interpret", q, lang: shownLang })}
            lang={shownLang}
            trAvailable={trAvailable}
            onLangChange={changeLang}
          />
          {showInterpretation && state && (
            <QueryInterpretation
              mode={state.mode}
              query={qiQuery}
              translatedQuery={translatedQuery}
              visualQuery={qiVisual}
              filters={chips}
              meta={meta}
              onVisualSubmit={(vq) => editDirect((_, filters) => ({ vq, filters }))}
              onRemoveFilter={(i) => editDirect((vq, filters) => ({ vq, filters: filters.filter((_, j) => j !== i) }))}
              onReplaceFilter={(i, c) =>
                editDirect((vq, filters) => ({ vq, filters: filters.map((f, j) => (j === i ? c : f)) }))
              }
              onAddFilter={(c) => editDirect((vq, filters) => ({ vq, filters: [...filters, c] }))}
              onBackToInterpret={() => {
                if (state.mode === "direct" && state.from)
                  navigate({ mode: "interpret", q: state.from, lang: state.fromLang ?? shownLang });
              }}
            />
          )}
        </div>

        <div className={`app__results${panelOpen ? " app__results--with-panel" : ""}`}>
          <div className="app__list">
            {state === null ? (
              <InitialState meta={meta} onPick={(q) => navigate({ mode: "interpret", q, lang: shownLang })} />
            ) : loading ? (
              <ResultGridSkeleton count={PAGE_SIZE} panelOpen={panelOpen} />
            ) : response ? (
              <>
                <SummaryLine response={response} timeOrdered={timeOrdered} />
                {results.length === 0 ? (
                  <EmptyState filters={chips ?? response.filters} />
                ) : (
                  <>
                    <ResultGrid
                      results={results}
                      meta={meta}
                      activeFilterFields={activeFilterFields}
                      selectedRank={selectedRank}
                      onSelect={select}
                      panelOpen={panelOpen}
                      pendingCount={current?.moreLoading ? nextCount : 0}
                    />
                    {hasMore && (
                      <LoadMore
                        next={nextCount}
                        remaining={remaining}
                        loading={current?.moreLoading ?? false}
                        error={current?.moreError ?? null}
                        onLoad={loadMore}
                      />
                    )}
                  </>
                )}
              </>
            ) : null}
          </div>

          {selected && (
            <DetailPanel
              result={selected}
              siblings={siblings}
              meta={meta}
              onSelect={select}
              onClose={closePanel}
              playerRef={playerRef}
            />
          )}
        </div>
      </main>
    </div>
  );
}
