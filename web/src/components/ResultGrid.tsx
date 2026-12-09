import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Meta, SearchResult } from "../api/types";
import { formatCount } from "../lib/format";
import { selectCardFields } from "../lib/fields";
import { ResultCard } from "./ResultCard";
import "./ResultGrid.css";

interface Props {
  results: SearchResult[];
  meta: Meta | null;
  /** Field names of the active filters; card fields give them priority. */
  activeFilterFields: string[];
  selectedRank: number | null;
  onSelect: (rank: number) => void;
  panelOpen: boolean;
  /** Skeleton cards appended while the next page loads. */
  pendingCount: number;
}

export function ResultGrid({
  results,
  meta,
  activeFilterFields,
  selectedRank,
  onSelect,
  panelOpen,
  pendingCount,
}: Props) {
  const scores = results.map((r) => r.score).filter((s): s is number => s !== null);
  const maxScore = scores.length > 0 ? Math.max(...scores) : null;

  // Card fields come from meta: a new numeric field shows up without code changes.
  const filterKey = activeFilterFields.join("|");
  const cardFields = useMemo(
    () => selectCardFields(meta?.fields ?? [], filterKey ? filterKey.split("|") : []),
    [meta, filterKey],
  );
  const noTelemetrySeqs = useMemo(
    () => new Set(meta?.sequences.filter((s) => !s.has_telemetry).map((s) => s.name) ?? []),
    [meta],
  );

  // Single tab stop (roving tabindex): the focus slot sits on one card and moves with arrows.
  const listRef = useRef<HTMLUListElement>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  // When the selection changes from outside (timeline marker), the focus slot follows it.
  const [prevSelected, setPrevSelected] = useState(selectedRank);
  if (selectedRank !== prevSelected) {
    setPrevSelected(selectedRank);
    const i = results.findIndex((r) => r.rank === selectedRank);
    if (i >= 0) setFocusIndex(i);
  }
  const tabIndex = Math.max(0, Math.min(focusIndex, results.length - 1));

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const list = listRef.current;
    if (!list || results.length === 0) return;
    const cols = Math.max(1, getComputedStyle(list).gridTemplateColumns.split(" ").filter(Boolean).length);
    const last = results.length - 1;
    let next: number;
    switch (e.key) {
      case "ArrowRight":
        next = Math.min(last, tabIndex + 1);
        break;
      case "ArrowLeft":
        next = Math.max(0, tabIndex - 1);
        break;
      case "ArrowDown":
        next = tabIndex + cols <= last ? tabIndex + cols : tabIndex;
        break;
      case "ArrowUp":
        next = tabIndex - cols >= 0 ? tabIndex - cols : tabIndex;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default:
        return;
    }
    e.preventDefault();
    setFocusIndex(next);
    list.querySelector<HTMLElement>(`[data-index="${next}"]`)?.focus();
  };

  return (
    <ul
      ref={listRef}
      className={`grid${panelOpen ? " grid--with-panel" : ""}`}
      role="listbox"
      aria-label="Results"
      data-results=""
      onKeyDown={onKeyDown}
    >
      {results.map((r, i) => (
        <li key={r.rank} className="grid__item" role="none">
          <ResultCard
            result={r}
            maxScore={maxScore}
            metricFields={cardFields.shown}
            hiddenFields={cardFields.hidden}
            noTelemetry={noTelemetrySeqs.has(r.sequence)}
            selected={r.rank === selectedRank}
            onSelect={onSelect}
            index={i}
            tabStop={i === tabIndex}
            onFocusCard={setFocusIndex}
          />
        </li>
      ))}
      {Array.from({ length: pendingCount }, (_, i) => (
        <li key={`pending-${i}`} className="grid__item" role="none" aria-hidden="true">
          <SkeletonCard />
        </li>
      ))}
    </ul>
  );
}

function SkeletonCard() {
  return (
    <div className="skeleton-card">
      <div className="skeleton-card__media" />
      <div className="skeleton-card__body">
        <span className="skeleton-card__line skeleton-card__line--wide" />
        <span className="skeleton-card__line" />
        <span className="skeleton-card__line skeleton-card__line--wide" />
      </div>
    </div>
  );
}

/** Loading state: skeleton cards (no spinner). */
export function ResultGridSkeleton({ count = 12, panelOpen = false }: { count?: number; panelOpen?: boolean }) {
  return (
    <ul className={`grid${panelOpen ? " grid--with-panel" : ""}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="grid__item">
          <SkeletonCard />
        </li>
      ))}
    </ul>
  );
}

interface LoadMoreProps {
  /** Results in the next page: min(k, left). */
  next: number;
  /** Candidates not loaded yet. */
  remaining: number;
  loading: boolean;
  error: string | null;
  onLoad: () => void;
}

/** Single button at the end of the grid: "Load 8 more · 8 left". */
export function LoadMore({ next, remaining, loading, error, onLoad }: LoadMoreProps) {
  return (
    <div className="loadmore">
      <button type="button" className="loadmore__btn" onClick={onLoad} disabled={loading}>
        {loading ? (
          "Loading…"
        ) : (
          <>
            Load <span className="num">{formatCount(next)}</span> more
            <span className="loadmore__sep">·</span>
            <span className="num">{formatCount(remaining)}</span> left
          </>
        )}
      </button>
      {error && (
        <span className="loadmore__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
