import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Lang } from "../api/types";
import { hasTurkishLetters } from "../lib/lang";
import "./SearchBox.css";

interface Props {
  /** Query of the current search; the box resyncs when it changes. */
  value: string;
  /** Called with a non-empty query; Enter on an empty box does nothing. */
  onSubmit: (q: string) => void;
  /** 400 message, shown right below the box. */
  error: string | null;
  /** Down arrow: focuses the results; returns true if there was something to focus. */
  onArrowDown?: () => boolean;
  lang: Lang;
  /** Whether Turkish is listed in `meta.languages`. */
  trAvailable: boolean;
  onLangChange: (lang: Lang) => void;
}

export const SEARCH_PLACEHOLDER = "people walking on a dirt road above 90 m";

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT";
}

export function SearchBox({ value, onSubmit, error, onArrowDown, lang, trAvailable, onLangChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setDraft(value);
  }

  // "/" focuses the search box (when not typing in another field).
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const q = draft.trim();
      if (q) onSubmit(q);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "ArrowDown" && onArrowDown) {
      // Raycast-style: straight from the box to the results.
      if (onArrowDown()) e.preventDefault();
    }
  };

  const showLangHint = lang === "en" && hasTurkishLetters(draft);

  return (
    <div className="searchbox">
      <div className="searchbox__field">
        <label className="visually-hidden" htmlFor="search-input">
          Natural language query
        </label>
        <input
          ref={inputRef}
          id="search-input"
          className={`searchbox__input${error ? " searchbox__input--error" : ""}`}
          type="search"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={SEARCH_PLACEHOLDER}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "search-error" : showLangHint ? "search-lang-hint" : undefined}
        />
        <div className="searchbox__tools">
          <div className="searchbox__lang" role="group" aria-label="Query language">
            <button
              type="button"
              className={`searchbox__lang-btn${lang === "en" ? " searchbox__lang-btn--on" : ""}`}
              aria-pressed={lang === "en"}
              onClick={() => onLangChange("en")}
            >
              EN
            </button>
            <button
              type="button"
              className={`searchbox__lang-btn${lang === "tr" ? " searchbox__lang-btn--on" : ""}${
                trAvailable ? "" : " searchbox__lang-btn--off"
              }`}
              aria-pressed={lang === "tr"}
              aria-disabled={!trAvailable}
              title={trAvailable ? undefined : "Turkish queries coming soon"}
              onClick={() => trAvailable && onLangChange("tr")}
            >
              TR
            </button>
          </div>
          <kbd className="searchbox__kbd num" aria-hidden="true">
            /
          </kbd>
        </div>
      </div>
      {error && (
        <p id="search-error" className="searchbox__error" role="alert">
          {error}
        </p>
      )}
      {showLangHint && (
        <p id="search-lang-hint" className="searchbox__hint">
          {trAvailable ? (
            <>
              This looks like Turkish.{" "}
              <button type="button" className="searchbox__hint-link" onClick={() => onLangChange("tr")}>
                Switch to TR
              </button>
            </>
          ) : (
            "Turkish characters detected. Search is English-only for now; results may be poor."
          )}
        </p>
      )}
    </div>
  );
}
