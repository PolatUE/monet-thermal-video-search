import { formatValueParts } from "../lib/format";
import "./Measure.css";

interface Props {
  value: number | null;
  unit: string | null;
  maxFrac?: number;
}

/** Numeric value (mono, 500) + muted unit. Unknown value: "—" without a unit. */
export function Measure({ value, unit, maxFrac = 2 }: Props) {
  const p = formatValueParts(value, unit, maxFrac);
  return (
    <span className={`measure${value === null ? " measure--unknown" : ""}`}>
      <span className="measure__value num">{p.value}</span>
      {p.unit && (
        <span className={`measure__unit${p.attached ? " measure__unit--attached" : ""}`}>{p.unit}</span>
      )}
    </span>
  );
}
