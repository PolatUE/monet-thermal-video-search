// Query language preference (EN | TR switch) and the Turkish-letter hint.
import { DEFAULT_LANG } from "../api/types";
import type { Lang } from "../api/types";

const STORAGE_KEY = "monet.lang";

/** Stored preference; storage access may throw (private mode, blocked storage). */
export function loadLang(): Lang {
  try {
    return window.localStorage.getItem(STORAGE_KEY) || DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

export function saveLang(lang: Lang): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Preference is a convenience; ignore storage failures.
  }
}

/** The only place in src/ where Turkish letters appear: detection for the language hint. */
const TURKISH_LETTERS = /[çğıöşüÇĞİÖŞÜ]/;

export function hasTurkishLetters(text: string): boolean {
  return TURKISH_LETTERS.test(text);
}
