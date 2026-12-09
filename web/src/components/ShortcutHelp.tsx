import { useEffect, useRef } from "react";
import "./ShortcutHelp.css";

interface Props {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["/"], label: "Focus the search box" },
  { keys: ["Enter"], label: "Search · open the focused card in the panel" },
  { keys: ["↓"], label: "Move from the search box to the results" },
  { keys: ["←", "↑", "→", "↓"], label: "Move between results" },
  { keys: ["Home", "End"], label: "First / last result" },
  { keys: ["Space"], label: "Play / pause (panel open)" },
  { keys: ["Esc"], label: "Close the panel · leave a field" },
  { keys: ["?"], label: "Show / hide this list" },
];

/** Shortcut list. Native <dialog>: focus stays inside, Esc closes it. */
export function ShortcutHelp({ open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="help"
      aria-labelledby="help-title"
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop closes the list.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="help__inner">
        <header className="help__head">
          <h2 id="help-title" className="help__title">
            Keyboard shortcuts
          </h2>
          <button type="button" className="help__close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <dl className="help__list">
          {SHORTCUTS.map((s) => (
            <div key={s.label} className="help__row">
              <dt className="help__keys">
                {s.keys.map((k) => (
                  <kbd key={k} className="help__kbd num">
                    {k}
                  </kbd>
                ))}
              </dt>
              <dd className="help__label">{s.label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </dialog>
  );
}
