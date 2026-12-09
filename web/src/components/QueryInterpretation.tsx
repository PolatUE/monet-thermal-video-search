import { useCallback, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Condition, Meta } from "../api/types";
import type { Chip } from "../lib/chips";
import { splitBySpans } from "../lib/spans";
import type { Piece } from "../lib/spans";
import { FilterEditor } from "./FilterEditor";
import "./QueryInterpretation.css";

export type { Chip };

interface Props {
  mode: "interpret" | "direct";
  /** Interpret mode: the sent query. Direct mode: the original query, if any. */
  query: string | null;
  /** English translation of the query (interpret mode); spans then refer to it. */
  translatedQuery: string | null;
  /** null: interpretation not received yet. */
  visualQuery: string | null;
  /** null: interpretation not received yet (skeleton chips). */
  filters: Chip[] | null;
  meta: Meta | null;
  onVisualSubmit: (vq: string) => void;
  onRemoveFilter: (index: number) => void;
  onReplaceFilter: (index: number, c: Condition) => void;
  onAddFilter: (c: Condition) => void;
  onBackToInterpret: () => void;
}

type Editing = { kind: "edit"; index: number } | { kind: "add" } | null;

const chipId = (i: number) => `filter-chip-${i}`;
const ADD_ID = "filter-add";

export function QueryInterpretation(props: Props) {
  const { mode, query, translatedQuery, visualQuery, filters, meta } = props;
  const [hovered, setHovered] = useState<number | null>(null);
  const [editing, setEditing] = useState<Editing>(null);

  // Visual query draft; resyncs when the value from outside changes.
  const [draft, setDraft] = useState(visualQuery ?? "");
  const [prevVisual, setPrevVisual] = useState(visualQuery);
  if (visualQuery !== prevVisual) {
    setPrevVisual(visualQuery);
    setDraft(visualQuery ?? "");
  }

  // A new filter list closes the open editor and clears the hover link.
  const [prevFilters, setPrevFilters] = useState(filters);
  if (filters !== prevFilters) {
    setPrevFilters(filters);
    setEditing(null);
    setHovered(null);
  }

  const ready = visualQuery !== null && filters !== null;
  const interpreting = mode === "interpret";

  const closeEditor = useCallback(
    (reason: "cancel" | "outside") => {
      const target = editing?.kind === "edit" ? chipId(editing.index) : ADD_ID;
      setEditing(null);
      if (reason === "cancel") document.getElementById(target)?.focus();
    },
    [editing],
  );

  const onVisualKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const next = draft.trim();
      if (next !== (visualQuery ?? "")) props.onVisualSubmit(next);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setDraft(visualQuery ?? "");
      e.currentTarget.blur();
    }
  };

  // Highlighted text (interpret mode only): the translation if there is one, otherwise the query.
  // Spans that do not fit this text are dropped by splitBySpans; only filters with a
  // highlighted piece are linked to their chip on hover.
  const highlightText = interpreting ? (translatedQuery ?? query) : null;
  const pieces: Piece[] | null =
    highlightText === null ? null : filters ? splitBySpans(highlightText, filters) : [{ text: highlightText, filterIndex: null }];
  const highlighted = new Set((pieces ?? []).map((p) => p.filterIndex).filter((i): i is number => i !== null));

  const renderHighlighted = () => (
    <p className="qi__query">
      {(pieces ?? []).map((p, idx) =>
        p.filterIndex === null ? (
          <span key={idx}>{p.text}</span>
        ) : (
          <mark
            key={idx}
            className={`qi__span${hovered === p.filterIndex ? " qi__span--active" : ""}`}
            onMouseEnter={() => setHovered(p.filterIndex)}
            onMouseLeave={() => setHovered(null)}
          >
            {p.text}
          </mark>
        ),
      )}
    </p>
  );

  return (
    <section className="qi" aria-label="Query interpretation">
      {query !== null && (
        <div className="qi__row">
          <span className="qi__label">Query</span>
          <div className="qi__query-line">
            {interpreting && translatedQuery === null && renderHighlighted()}
            {interpreting && translatedQuery !== null && <p className="qi__query qi__query--stale">{query}</p>}
            {!interpreting && (
              <>
                <p className="qi__query qi__query--stale">{query}</p>
                <button type="button" className="qi__link" onClick={props.onBackToInterpret}>
                  Back to original query
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {interpreting && translatedQuery !== null && (
        <div className="qi__row">
          <span className="qi__label">Translated</span>
          <div className="qi__query-line">{renderHighlighted()}</div>
        </div>
      )}

      <div className="qi__row">
        <label className="qi__label" htmlFor="visual-query">
          Visual query
        </label>
        {ready ? (
          <input
            id="visual-query"
            className="qi__visual"
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onVisualKey}
            placeholder="empty: sorted by time"
            spellCheck={false}
            autoComplete="off"
            title="Enter: search again with this phrase"
          />
        ) : (
          <span className="qi__skeleton qi__skeleton--input" aria-hidden="true" />
        )}
      </div>

      <div className="qi__row">
        <span className="qi__label">Filters</span>
        <ul className="qi__chips">
          {filters === null ? (
            <>
              <li className="qi__skeleton qi__skeleton--chip" aria-hidden="true" />
              <li className="qi__skeleton qi__skeleton--chip" aria-hidden="true" />
            </>
          ) : (
            filters.map((f, i) => {
              const editable = meta !== null && meta.fields.some((m) => m.name === f.field);
              const linked = interpreting && hovered === i;
              const open = editing?.kind === "edit" && editing.index === i;
              return (
                <li
                  key={`${f.field}${f.op}${String(f.value)}-${i}`}
                  className={`chip chip--${interpreting ? f.source : "user"}${linked ? " chip--linked" : ""}`}
                  onMouseEnter={() => {
                    if (highlighted.has(i)) setHovered(i);
                  }}
                  onMouseLeave={() => setHovered(null)}
                >
                  <button
                    id={chipId(i)}
                    type="button"
                    className={`chip__label${f.raw ? " chip__label--raw num" : ""}`}
                    disabled={!editable}
                    aria-expanded={open}
                    aria-haspopup="dialog"
                    title={editable ? "Edit" : undefined}
                    onClick={() => setEditing(open ? null : { kind: "edit", index: i })}
                  >
                    {f.label}
                  </button>
                  <button
                    type="button"
                    className="chip__remove"
                    aria-label={`Remove filter ${f.label}`}
                    onClick={() => props.onRemoveFilter(i)}
                  >
                    ×
                  </button>
                  {open && meta && (
                    <FilterEditor
                      meta={meta}
                      initial={{ field: f.field, op: f.op, value: f.value }}
                      onSubmit={(c) => props.onReplaceFilter(i, c)}
                      onClose={closeEditor}
                    />
                  )}
                </li>
              );
            })
          )}
          <li className="qi__add-wrap">
            <button
              id={ADD_ID}
              type="button"
              className="qi__add"
              disabled={!ready || meta === null || meta.fields.length === 0}
              aria-expanded={editing?.kind === "add"}
              aria-haspopup="dialog"
              onClick={() => setEditing(editing?.kind === "add" ? null : { kind: "add" })}
            >
              + Filter
            </button>
            {editing?.kind === "add" && meta && (
              <FilterEditor meta={meta} onSubmit={props.onAddFilter} onClose={closeEditor} />
            )}
          </li>
        </ul>
      </div>
    </section>
  );
}
