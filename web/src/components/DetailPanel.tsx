import type { ReactNode, Ref } from "react";
import type { FieldMeta, Meta, SearchResult } from "../api/types";
import {
  formatCaptureLong,
  formatCount,
  formatScore,
  formatUtcDateTime,
  formatUtcOffset,
  formatVideoRange,
  UNKNOWN,
} from "../lib/format";
import { readField } from "../lib/fields";
import { Measure } from "./Measure";
import { SegmentPlayer } from "./SegmentPlayer";
import type { SegmentPlayerHandle } from "./SegmentPlayer";
import "./DetailPanel.css";

interface Props {
  result: SearchResult;
  /** Other loaded results from the same clip. */
  siblings: SearchResult[];
  meta: Meta | null;
  onSelect: (rank: number) => void;
  onClose: () => void;
  playerRef?: Ref<SegmentPlayerHandle>;
}

/** Fields with a fixed row of their own; every other meta field is appended automatically. */
const FIXED_FIELDS = new Set(["sequence", "scene", "clip", "seg", "captured_at_utc"]);

function fieldValue(f: FieldMeta, r: SearchResult): ReactNode {
  const v = readField(r, f.name);
  if (f.type === "number") return <Measure value={typeof v === "number" ? v : null} unit={f.unit} />;
  if (typeof v !== "string" || v === "") return <span className="dp__unknown">{UNKNOWN}</span>;
  if (f.type === "datetime") return <span className="num">{formatUtcDateTime(v)}</span>;
  return v;
}

export function DetailPanel({ result: r, siblings, meta, onSelect, onClose, playerRef }: Props) {
  // Keys of filterable fields come from meta labels.
  const metaLabel = (name: string, fallback: string) => meta?.fields.find((f) => f.name === name)?.label ?? fallback;
  const extraFields = meta?.fields.filter((f) => !FIXED_FIELDS.has(f.name)) ?? [];

  const rows: { key: string; label: string; value: ReactNode }[] = [
    { key: "sequence", label: "Sequence", value: r.sequence },
    {
      key: "scene",
      label: metaLabel("scene", "Scene"),
      value: r.scene ? r.scene : <span className="dp__unknown">{UNKNOWN}</span>,
    },
    { key: "clip", label: "Clip", value: r.clip },
    { key: "seg", label: "Segment", value: <span className="num">{r.seg}</span> },
    {
      key: "range",
      label: "Video range",
      value: <span className="num">{formatVideoRange(r.start_sec, r.end_sec)}</span>,
    },
    {
      key: "captured",
      label: metaLabel("captured_at_utc", "Captured at"),
      value: (
        <span className="dp__time">
          <span className="num">{formatCaptureLong(r.captured_at_utc, r.utc_offset_min)}</span>
          <span className="dp__offset num">{formatUtcOffset(r.utc_offset_min)}</span>
        </span>
      ),
    },
    ...extraFields.map((f) => ({ key: f.name, label: f.label, value: fieldValue(f, r) })),
    {
      key: "score",
      label: "Score",
      value:
        r.score === null ? (
          <span className="dp__unknown">{UNKNOWN}</span>
        ) : (
          <span className="num">{formatScore(r.score)}</span>
        ),
    },
    { key: "rank", label: "Rank", value: <span className="num">{formatCount(r.rank)}</span> },
  ];

  return (
    <aside className="dp" aria-label="Segment details">
      <header className="dp__head">
        <span className="dp__title">
          {r.clip}
          <span className="dp__seg num">seg {r.seg}</span>
        </span>
        <button type="button" className="dp__close" onClick={onClose} aria-label="Close panel" title="Close (Esc)">
          ×
        </button>
      </header>

      <div className="dp__body">
        <SegmentPlayer key={r.video_url} ref={playerRef} result={r} siblings={siblings} onSelect={onSelect} />

        <dl className="dp__table">
          {rows.map((row) => (
            <div key={row.key} className="dp__row">
              <dt className="dp__key">{row.label}</dt>
              <dd className="dp__value">{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </aside>
  );
}
