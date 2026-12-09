import type { SearchResponse } from "../api/types";
import { formatCount } from "../lib/format";
import "./SummaryLine.css";

interface Props {
  response: SearchResponse;
  /** No scores in the loaded results (empty visual query): sorted by time. */
  timeOrdered: boolean;
}

/** Numbers in mono, words in sans. */
export function SummaryLine({ response, timeOrdered }: Props) {
  return (
    <p className="summary">
      <span className="summary__num num">{formatCount(response.candidates)}</span> candidates
      <span className="summary__sep">·</span>
      <span className="summary__num num">{formatCount(response.total)}</span> segments
      <span className="summary__sep">·</span>
      <span className="summary__num num">{formatCount(response.took_ms)}</span> ms
      {timeOrdered && (
        <>
          <span className="summary__sep">·</span>
          sorted by time
        </>
      )}
    </p>
  );
}
