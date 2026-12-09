import { useState } from "react";
import type { CSSProperties } from "react";
import type { FieldMeta, SearchResult } from "../api/types";
import { formatCaptureShort, formatScore, formatVideoRange } from "../lib/format";
import { CARD_FIELD_LIMIT, readNumber } from "../lib/fields";
import { Measure } from "./Measure";
import "./ResultCard.css";

interface Props {
  result: SearchResult;
  /** Highest score among loaded results; the bar is relative to it. */
  maxScore: number | null;
  /** Numeric fields shown on the card (`number` fields from meta.fields). */
  metricFields: FieldMeta[];
  /** Number of numeric fields not on the card (they are in the panel). */
  hiddenFields: number;
  /** Whether the sequence has no telemetry (meta.sequences). */
  noTelemetry: boolean;
  selected: boolean;
  onSelect: (rank: number) => void;
  /** Position in the grid, for arrow-key navigation. */
  index: number;
  /** Single tab stop: 0 only on the card that holds the focus slot, -1 elsewhere. */
  tabStop: boolean;
  onFocusCard: (index: number) => void;
}

export function ResultCard({
  result: r,
  maxScore,
  metricFields,
  hiddenFields,
  noTelemetry,
  selected,
  onSelect,
  index,
  tabStop,
  onFocusCard,
}: Props) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const scoreRatio =
    r.score !== null && maxScore !== null && maxScore > 0 ? Math.max(0, Math.min(1, r.score / maxScore)) : null;
  const cols = Math.max(1, Math.min(metricFields.length, CARD_FIELD_LIMIT));

  return (
    <article
      className={`card${selected ? " card--selected" : ""}`}
      role="option"
      tabIndex={tabStop ? 0 : -1}
      aria-selected={selected}
      aria-label={`Result ${r.rank}: ${r.clip}, segment ${r.seg}`}
      data-index={index}
      data-rank={r.rank}
      onFocus={() => onFocusCard(index)}
      onClick={() => onSelect(r.rank)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onSelect(r.rank);
        }
      }}
    >
      <div className="card__media">
        {thumbFailed ? (
          <div className="card__fallback">
            <span>{r.clip}</span>
            <span className="num">seg {r.seg}</span>
          </div>
        ) : (
          <img
            className="card__thumb"
            src={r.thumbnail_url}
            alt={`${r.clip}, segment ${r.seg}`}
            width={800}
            height={600}
            loading="lazy"
            decoding="async"
            onError={() => setThumbFailed(true)}
          />
        )}
        <span className="card__badge card__badge--rank num">{r.rank}</span>
        {noTelemetry && <span className="card__badge card__badge--tag">no telemetry</span>}
      </div>

      <div className="card__body">
        <div className="card__head">
          <div className="card__line">
            <span className="card__clip" title={r.clip}>
              {r.clip}
            </span>
            <span className="card__range num">{formatVideoRange(r.start_sec, r.end_sec)}</span>
          </div>

          <div className="card__line">
            <span className="card__time num">{formatCaptureShort(r.captured_at_utc, r.utc_offset_min)}</span>
            {r.score !== null && scoreRatio !== null && (
              <span className="card__score">
                <span className="card__score-value num">{formatScore(r.score)}</span>
                <span className="card__bar" aria-hidden="true">
                  <span className="card__bar-fill" style={{ width: `${scoreRatio * 100}%` }} />
                </span>
              </span>
            )}
          </div>
        </div>

        {metricFields.length > 0 && (
          <dl className="card__metrics" style={{ "--metric-cols": cols } as CSSProperties}>
            {metricFields.map((f) => (
              <div key={f.name} className="card__metric">
                <dt className="card__metric-label" title={f.label}>
                  {f.label}
                </dt>
                <dd className="card__metric-value">
                  <Measure value={readNumber(r, f.name)} unit={f.unit} />
                </dd>
              </div>
            ))}
          </dl>
        )}
        {hiddenFields > 0 && (
          <span className="card__more-fields" title="All fields are in the side panel">
            +<span className="num">{hiddenFields}</span> more fields
          </span>
        )}
      </div>
    </article>
  );
}
