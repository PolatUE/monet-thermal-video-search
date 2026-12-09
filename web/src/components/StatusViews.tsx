import type { Filter, Meta } from "../api/types";
import { formatCount } from "../lib/format";
import "./StatusViews.css";

export const EXAMPLE_QUERIES = [
  "people walking on a dirt road above 90 m at low sun",
  "vehicle on the runway after sunset",
  "a person standing next to a car",
];

interface InitialProps {
  meta: Meta | null;
  onPick: (q: string) => void;
}

/** First visit: no search yet. */
export function InitialState({ meta, onPick }: InitialProps) {
  return (
    <section className="status" aria-label="Start">
      <p className="status__title">Search 5-second segments of thermal drone video.</p>
      <p className="status__text">
        Describe what you are looking for. Phrases about altitude, sun elevation or scene become filters; the rest
        becomes the visual query.
      </p>
      <ul className="status__examples">
        {EXAMPLE_QUERIES.map((q) => (
          <li key={q}>
            <button type="button" className="status__example" onClick={() => onPick(q)}>
              {q}
            </button>
          </li>
        ))}
      </ul>
      {meta && (
        <p className="status__meta">
          <span className="num">{formatCount(meta.segment_count)}</span> segments ·{" "}
          <span className="num">{formatCount(meta.sequences.length)}</span> sequences
        </p>
      )}
    </section>
  );
}

interface EmptyProps {
  filters: Filter[];
}

/** No results. */
export function EmptyState({ filters }: EmptyProps) {
  return (
    <section className="status" aria-label="No results">
      <p className="status__title">No segments match these filters</p>
      {filters.length > 0 && (
        <>
          <ul className="status__filters">
            {filters.map((f, i) => (
              <li key={`${f.field}-${i}`} className="status__filter">
                {f.label}
              </li>
            ))}
          </ul>
          <p className="status__text">Remove or loosen one of the filters above to widen the search.</p>
        </>
      )}
    </section>
  );
}

/** 500 or network error: thin band at the top. */
export function ErrorBand({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="band" role="alert">
      <span>Can't reach the server</span>
      <button type="button" className="band__retry" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}
