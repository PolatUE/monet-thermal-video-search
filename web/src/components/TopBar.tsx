import type { Meta } from "../api/types";
import { formatCount } from "../lib/format";
import "./TopBar.css";

interface Props {
  meta: Meta | null;
  onHelp: () => void;
}

export function TopBar({ meta, onHelp }: Props) {
  return (
    <header className="topbar">
      <span className="topbar__name">MONET Thermal Search</span>
      <span className="topbar__right">
        <span className="topbar__status">
          {meta ? (
            <>
              <span className="num">{formatCount(meta.segment_count)}</span> segments
              <span className="topbar__sep">·</span>
              {meta.model}
            </>
          ) : (
            <span className="topbar__placeholder" aria-hidden="true" />
          )}
        </span>
        <button type="button" className="topbar__help" onClick={onHelp} title="Keyboard shortcuts (?)">
          Shortcuts
          <kbd className="topbar__kbd num">?</kbd>
        </button>
      </span>
    </header>
  );
}
