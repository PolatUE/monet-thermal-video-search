// Number, unit and time formatting (en-US numbers, capture time in local offset).
// The browser time zone is never used; all time math goes through UTC getters.
import type { Op } from "../api/types";

const MINUS = "−";
const EN_DASH = "–";
const EM_DASH = "—";

/** Shown for unknown values. */
export const UNKNOWN = EM_DASH;

const LOCALE = "en-US";

const nfCache = new Map<string, Intl.NumberFormat>();

function nf(minFrac: number, maxFrac: number): Intl.NumberFormat {
  const key = `${minFrac}:${maxFrac}`;
  let f = nfCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: minFrac, maximumFractionDigits: maxFrac });
    nfCache.set(key, f);
  }
  return f;
}

/** en-US number with a typographic minus sign. */
export function formatNumber(v: number, maxFrac = 2, minFrac = 0): string {
  return nf(minFrac, maxFrac).format(v).replace(/[-−]/, MINUS);
}

export function formatCount(n: number): string {
  return formatNumber(n, 0);
}

/** Whether the unit is written attached to the value (°, %) or after a space (m). */
export function unitAttached(unit: string): boolean {
  return unit === "°" || unit === "%";
}

/** "119.5 m", "−35°". */
export function withUnit(text: string, unit: string | null): string {
  if (!unit) return text;
  return unitAttached(unit) ? `${text}${unit}` : `${text} ${unit}`;
}

export interface ValueParts {
  /** Formatted number, or "—" when unknown. */
  value: string;
  /** Unit to show; null when the value is unknown. */
  unit: string | null;
  attached: boolean;
}

/** Formats value and unit separately so the unit can be styled on its own. */
export function formatValueParts(v: number | null, unit: string | null, maxFrac = 2): ValueParts {
  if (v === null) return { value: UNKNOWN, unit: null, attached: false };
  return { value: formatNumber(v, maxFrac), unit, attached: unit !== null && unitAttached(unit) };
}

/** Score with 3 decimals: 0.312. */
export function formatScore(s: number): string {
  return formatNumber(s, 3, 3);
}

/** Seconds within the clip video -> "mm:ss.s": 70.0 -> "01:10.0". */
export function formatVideoTime(sec: number): string {
  const tenths = Math.max(0, Math.round(sec * 10));
  const minutes = Math.floor(tenths / 600);
  const restTenths = tenths - minutes * 600;
  const s = Math.floor(restTenths / 10);
  const t = restTenths % 10;
  return `${String(minutes).padStart(2, "0")}:${String(s).padStart(2, "0")}.${t}`;
}

export function formatVideoRange(start: number, end: number): string {
  return `${formatVideoTime(start)}${EN_DASH}${formatVideoTime(end)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Local capture time: captured_at_utc + utc_offset_min, as a Date read with UTC getters. */
function shiftedDate(isoUtc: string, offsetMin: number): Date | null {
  const t = Date.parse(isoUtc);
  if (Number.isNaN(t)) return null;
  return new Date(t + offsetMin * 60_000);
}

/** Card: "15 Dec 15:36". */
export function formatCaptureShort(isoUtc: string, offsetMin: number): string {
  const d = shiftedDate(isoUtc, offsetMin);
  if (!d) return UNKNOWN;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

/** Panel: "15 Dec 2022 15:36:32". */
export function formatCaptureLong(isoUtc: string, offsetMin: number): string {
  const d = shiftedDate(isoUtc, offsetMin);
  if (!d) return UNKNOWN;
  return (
    `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ` +
    `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
  );
}

/** "UTC+2", "UTC+5:30", "UTC−3". */
export function formatUtcOffset(offsetMin: number): string {
  const sign = offsetMin < 0 ? MINUS : "+";
  const abs = Math.abs(offsetMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `:${pad2(m)}` : ""}`;
}

/** UTC date-time: "15 Dec 2022 13:36 UTC". */
export function formatUtcDateTime(isoUtc: string): string {
  const d = shiftedDate(isoUtc, 0);
  if (!d) return isoUtc;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} UTC`;
}

/** ISO 8601 UTC -> <input type="datetime-local"> value (read as UTC): "2022-12-15T13:36:32". */
export function isoToUtcInput(isoUtc: string): string {
  const d = shiftedDate(isoUtc, 0);
  if (!d) return "";
  return (
    `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
  );
}

/** <input type="datetime-local"> value (UTC) -> ISO 8601 UTC; null if invalid. */
export function utcInputToIso(value: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(:\d{2})?(\.\d+)?$/.exec(value);
  if (!m) return null;
  const iso = `${m[1]}T${m[2]}${m[3] ?? ":00"}Z`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

const OP_SYMBOL: Record<Op, string> = { ">=": "≥", "<=": "≤", ">": ">", "<": "<", "=": "=" };

/** Operator shown as a symbol (≥, ≤); used in the operator picker and the mock label. */
export function opSymbol(op: Op): string {
  return OP_SYMBOL[op];
}
