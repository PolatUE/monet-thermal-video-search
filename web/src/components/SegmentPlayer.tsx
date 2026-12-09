import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Ref } from "react";
import type { SearchResult } from "../api/types";
import { formatVideoRange, formatVideoTime } from "../lib/format";
import { Timeline } from "./Timeline";
import "./SegmentPlayer.css";

interface Props {
  result: SearchResult;
  /** Other loaded results from the same clip (grey markers on the timeline). */
  siblings: SearchResult[];
  onSelect: (rank: number) => void;
  ref?: Ref<SegmentPlayerHandle>;
}

export interface SegmentPlayerHandle {
  togglePlay: () => void;
}

/** Backward slack tolerated before jumping back to the segment start (s). */
const BEFORE_START_TOLERANCE = 0.05;

/**
 * Plays the clip video from the segment start and loops within the segment range.
 * Checked on every animation frame (timeupdate fires only every ~250 ms, too coarse):
 * once the position reaches `end_sec` it jumps back to `start_sec`; drift is one frame.
 * Seeking on the timeline outside the segment suspends the loop (free playback of the clip,
 * served with HTTP Range requests); "Loop segment" or seeking back into the segment resumes it.
 * The component is keyed by `video_url`, so a new clip mounts a fresh player.
 */
export function SegmentPlayer({ result, siblings, onSelect, ref }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const seekRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const loopRef = useRef(true);
  const [looping, setLooping] = useState(true);
  const [duration, setDuration] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);

  const start = result.start_sec;
  const end = result.end_sec;

  const setLoop = (on: boolean) => {
    loopRef.current = on;
    setLooping(on);
  };

  // Another segment of the same clip: seek to its start, loop it and play.
  useEffect(() => {
    loopRef.current = true;
    setLooping(true);
    const v = videoRef.current;
    if (!v || v.readyState < HTMLMediaElement.HAVE_METADATA) return;
    v.currentTime = start;
    void v.play().catch(() => undefined);
  }, [start]);

  // Loop check and playhead.
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v && v.readyState >= HTMLMediaElement.HAVE_METADATA && !v.seeking) {
        const t = v.currentTime;
        if (loopRef.current && (t >= end || t < start - BEFORE_START_TOLERANCE)) v.currentTime = start;
        const d = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null;
        if (playheadRef.current && d) playheadRef.current.style.left = `${(Math.min(t, d) / d) * 100}%`;
        if (clockRef.current) clockRef.current.textContent = formatVideoTime(t);
        if (seekRef.current) {
          seekRef.current.setAttribute("aria-valuenow", t.toFixed(1));
          seekRef.current.setAttribute("aria-valuetext", formatVideoTime(t));
        }
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [start, end]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v || failed) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  };

  useImperativeHandle(ref, () => ({ togglePlay }));

  /** Seek anywhere in the clip; the loop stays on only inside the segment. */
  const seek = (t: number) => {
    const v = videoRef.current;
    if (!v || failed || v.readyState < HTMLMediaElement.HAVE_METADATA) return;
    const d = Number.isFinite(v.duration) ? v.duration : t;
    const target = Math.max(0, Math.min(d, t));
    setLoop(target >= start && target < end);
    v.currentTime = target;
  };

  const seekBy = (delta: number) => {
    const v = videoRef.current;
    if (v) seek(v.currentTime + delta);
  };

  const toggleLoop = () => {
    const v = videoRef.current;
    if (!v || failed) return;
    if (looping) {
      setLoop(false);
      return;
    }
    setLoop(true);
    v.currentTime = start;
    void v.play().catch(() => undefined);
  };

  return (
    <div className="player">
      <div className="player__screen">
        {failed ? (
          <div className="player__fallback">
            <span>Video unavailable</span>
            <span className="player__fallback-sub num">
              {result.clip} · {formatVideoRange(start, end)}
            </span>
          </div>
        ) : (
          <video
            ref={videoRef}
            className="player__video"
            src={result.video_url}
            muted
            autoPlay
            playsInline
            preload="auto"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setDuration(Number.isFinite(v.duration) ? v.duration : null);
              v.currentTime = start;
              void v.play().catch(() => undefined);
            }}
            onEnded={(e) => {
              // A segment at the very end of the clip can let the video end: jump back.
              // In free playback the clip simply stops at its end.
              if (!loopRef.current) return;
              e.currentTarget.currentTime = start;
              void e.currentTarget.play().catch(() => undefined);
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setFailed(true)}
          />
        )}
      </div>

      <div className="player__controls">
        <span className="player__buttons">
          <button type="button" className="player__toggle" onClick={togglePlay} disabled={failed}>
            {playing ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            className="player__loop"
            onClick={toggleLoop}
            disabled={failed}
            aria-pressed={looping}
            title={looping ? "Looping the segment; click to play the whole clip" : "Jump back to the segment and loop it"}
          >
            Loop segment
          </button>
        </span>
        <span className="player__time num">
          <span ref={clockRef} className="player__clock">
            {formatVideoTime(start)}
          </span>
          <span className="player__range">{formatVideoRange(start, end)}</span>
        </span>
      </div>

      <Timeline
        duration={duration}
        failed={failed}
        result={result}
        siblings={siblings}
        playheadRef={playheadRef}
        seekRef={seekRef}
        onSelect={onSelect}
        onSeek={seek}
        onSeekBy={seekBy}
      />
    </div>
  );
}
