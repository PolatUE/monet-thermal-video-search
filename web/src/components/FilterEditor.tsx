import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import type { Condition, FieldMeta, FilterValue, Meta, Op } from "../api/types";
import { formatNumber, formatUtcDateTime, isoToUtcInput, opSymbol, utcInputToIso, withUnit } from "../lib/format";
import "./FilterEditor.css";

interface Props {
  meta: Meta;
  /** Filter being edited; when absent a new filter is added and a field is picked. */
  initial?: { field: string; op: Op; value: FilterValue };
  onSubmit: (c: Condition) => void;
  onClose: (reason: "cancel" | "outside") => void;
}

function initialRaw(field: FieldMeta, value: FilterValue | undefined): string {
  if (field.type === "category") {
    if (typeof value === "string" && (field.values ?? []).includes(value)) return value;
    return field.values?.[0] ?? "";
  }
  if (field.type === "datetime") {
    const iso = typeof value === "string" ? value : typeof field.min === "string" ? field.min : null;
    return iso ? isoToUtcInput(iso) : "";
  }
  return value === undefined ? "" : String(value);
}

/** Operator choices come only from the field's `ops` list. */
function initialOp(field: FieldMeta, op: Op | undefined): Op | null {
  if (op !== undefined && field.ops.includes(op)) return op;
  return field.ops[0] ?? null;
}

function rangeText(field: FieldMeta): string | null {
  if (field.type === "number" && typeof field.min === "number" && typeof field.max === "number") {
    return `range ${withUnit(`${formatNumber(field.min)}–${formatNumber(field.max)}`, field.unit)}`;
  }
  if (field.type === "datetime" && typeof field.min === "string" && typeof field.max === "string") {
    return `range ${formatUtcDateTime(field.min)} – ${formatUtcDateTime(field.max)}`;
  }
  return null;
}

export function FilterEditor({ meta, initial, onSubmit, onClose }: Props) {
  const id = useId();
  const rootRef = useRef<HTMLFormElement>(null);

  const [fieldName, setFieldName] = useState<string>(initial?.field ?? meta.fields[0]?.name ?? "");
  const field = meta.fields.find((f) => f.name === fieldName) ?? null;

  const [op, setOp] = useState<Op | null>(field ? initialOp(field, initial?.op) : null);
  const [raw, setRaw] = useState<string>(field ? initialRaw(field, initial?.value) : "");
  const [error, setError] = useState<string | null>(null);

  // Closes on an outside click. The host (chip or "+ Filter" button) counts as inside,
  // so clicking the opener toggles it instead of closing and reopening.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const host = rootRef.current?.parentElement ?? rootRef.current;
      if (host && e.target instanceof Node && !host.contains(e.target)) onClose("outside");
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose]);

  // Focus the first enabled control.
  useEffect(() => {
    rootRef.current?.querySelector<HTMLElement>("select:not(:disabled), input:not(:disabled)")?.focus();
  }, []);

  const changeField = (name: string) => {
    const f = meta.fields.find((x) => x.name === name);
    setFieldName(name);
    setError(null);
    if (f) {
      setOp(initialOp(f, undefined));
      setRaw(initialRaw(f, undefined));
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!field || op === null) return;
    let value: string | null = null;
    if (field.type === "number") {
      const n = Number(raw);
      value = raw.trim() !== "" && Number.isFinite(n) ? String(n) : null;
      if (value === null) return setError("Enter a valid number");
    } else if (field.type === "datetime") {
      value = utcInputToIso(raw);
      if (value === null) return setError("Enter a valid date and time");
    } else {
      value = raw;
      if (value === "") return setError("Pick a value");
    }
    onSubmit({ field: field.name, op, value });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose("cancel");
    }
  };

  const range = field ? rangeText(field) : null;

  return (
    <form
      ref={rootRef}
      className="fe"
      onSubmit={submit}
      onKeyDown={onKeyDown}
      aria-label={initial ? "Edit filter" : "Add filter"}
    >
      {initial ? (
        <div className="fe__title">{field?.label ?? initial.field}</div>
      ) : (
        <div className="fe__row">
          <label className="fe__label" htmlFor={`${id}-field`}>
            Field
          </label>
          <select
            id={`${id}-field`}
            className="fe__control"
            value={fieldName}
            onChange={(e) => changeField(e.target.value)}
          >
            {meta.fields.map((f) => (
              <option key={f.name} value={f.name}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {field && op !== null && (
        <>
          <div className="fe__row">
            <label className="fe__label" htmlFor={`${id}-op`}>
              Operator
            </label>
            <select
              id={`${id}-op`}
              className="fe__control fe__control--op num"
              value={op}
              onChange={(e) => setOp(e.target.value as Op)}
              disabled={field.ops.length <= 1}
            >
              {field.ops.map((o) => (
                <option key={o} value={o}>
                  {opSymbol(o)}
                </option>
              ))}
            </select>
          </div>

          <div className="fe__row">
            <label className="fe__label" htmlFor={`${id}-value`}>
              Value
            </label>
            <div className="fe__value">
              {field.type === "category" ? (
                <select
                  id={`${id}-value`}
                  className="fe__control"
                  value={raw}
                  onChange={(e) => setRaw(e.target.value)}
                >
                  {(field.values ?? []).map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              ) : field.type === "datetime" ? (
                <input
                  id={`${id}-value`}
                  className="fe__control num"
                  type="datetime-local"
                  step={1}
                  value={raw}
                  min={typeof field.min === "string" ? isoToUtcInput(field.min) : undefined}
                  max={typeof field.max === "string" ? isoToUtcInput(field.max) : undefined}
                  onChange={(e) => {
                    setRaw(e.target.value);
                    setError(null);
                  }}
                />
              ) : (
                <input
                  id={`${id}-value`}
                  className="fe__control num"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={raw}
                  onChange={(e) => {
                    setRaw(e.target.value);
                    setError(null);
                  }}
                />
              )}
              {field.type === "datetime" ? (
                <span className="fe__unit">UTC</span>
              ) : (
                field.unit && <span className="fe__unit">{field.unit}</span>
              )}
            </div>
          </div>

          {range && <div className="fe__hint num">{range}</div>}
        </>
      )}

      {field && op === null && <div className="fe__error">This field has no operators</div>}

      {error && (
        <div className="fe__error" role="alert">
          {error}
        </div>
      )}

      <div className="fe__actions">
        <button type="button" className="fe__btn" onClick={() => onClose("cancel")}>
          Cancel
        </button>
        <button type="submit" className="fe__btn fe__btn--primary" disabled={!field || op === null}>
          {initial ? "Apply" : "Add"}
        </button>
      </div>
    </form>
  );
}
