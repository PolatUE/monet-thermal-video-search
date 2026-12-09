import type { CSSProperties, RefObject } from "react";
import type { SearchResult } from "../api/types";
import { formatVideoRange, formatVideoTime } from "../lib/format";
import "./Timeline.css";

interface Props {
  /** Full clip duration (from the video metadata); null if unknown. */
  duration: number | null;
  failed: boolean;
  result: SearchResult;
  siblings: SearchResult[];
  /** Playhead line; the player moves it directly on every frame. */
  playheadRef: RefObject<HTMLDivElement | null>;
  /** Seek surface (slider); the player updates its aria value on every frame. */
  seekRef: RefObject<HTMLDivElement | null>;
  onSelect: (rank: number) => void;
  /** Seek to a clip position (s). */
  onSeek: (t: number) => void;
  /** Seek relative to the current position (s). */
  onSeekBy: (delta: number) => void;
}

/** Keyboard seek steps (s): arrow keys, and with Shift. */
const STEP = 1;
const STEP_LARGE = 5;

function span(start: number, end: number, duration: number): CSSProperties {
  const left = Math.max(0, Math.min(1, start / duration));
  const right = Math.max(left, Math.min(1, end / duration));
  return { left: `${left * 100}%`, width: `${(right - left) * 100}%` };
}

export function Timeline({ duration, failed, result, siblings, playheadRef, seekRef, onSelect, onSeek, onSeekBy }: Props) {
  if (duration === null) {
    return (
      <div className="tl tl--empty">
        {failed ? "Clip duration unknown" : <span className="tl__skeleton" aria-hidden="true" />}
      </div>
    );
  }

  return (
    <div className="tl">
      <div className="tl__track">
        {/* Seek surface under the markers: a click outside a marker jumps to that point of the clip. */}
        <div
          ref={seekRef}
          className="tl__seek"
          role="slider"
          tabIndex={0}
          aria-label="Clip position"
          aria-valuemin={0}
          aria-valuemax={Number(duration.toFixed(1))}
          aria-valuenow={result.start_sec}
          aria-valuetext={formatVideoTime(result.start_sec)}
          title="Click to seek in the clip; arrow keys step 1 s (Shift: 5 s)"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const box = e.currentTarget.getBoundingClientRect();
            if (box.width <= 0) return;
            const ratio = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
            onSeek(ratio * duration);
          }}
          onKeyDown={(e) => {
            const step = e.shiftKey ? STEP_LARGE : STEP;
            if (e.key === "ArrowRight" || e.key === "ArrowUp") onSeekBy(step);
            else if (e.key === "ArrowLeft" || e.key === "ArrowDown") onSeekBy(-step);
            else if (e.key === "Home") onSeek(result.start_sec);
            else return;
            e.preventDefault();
          }}
        />
        {siblings.map((s) => (
          <button
            key={s.rank}
            type="button"
            className="tl__marker"
            style={span(s.start_sec, s.end_sec, duration)}
            title={`#${s.rank} · seg ${s.seg} · ${formatVideoRange(s.start_sec, s.end_sec)}`}
            aria-label={`Result ${s.rank}, segment ${s.seg}`}
            onClick={() => onSelect(s.rank)}
          />
        ))}
        <div
          className="tl__segment"
          style={span(result.start_sec, result.end_sec, duration)}
          title={`seg ${result.seg} · ${formatVideoRange(result.start_sec, result.end_sec)}`}
        />
        <div ref={playheadRef} className="tl__playhead" aria-hidden="true" />
      </div>
      <div className="tl__scale num">
        <span>{formatVideoTime(0)}</span>
        <span>{formatVideoTime(duration)}</span>
      </div>
    </div>
  );
}
