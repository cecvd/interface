import { clamp } from "../utils";

interface MeterProps {
  pct: number;
  label: string;
  level: "" | "warn" | "danger";
  hasThreshold?: boolean;
}

export function Meter({ pct, label, level, hasThreshold = false }: MeterProps) {
  const trackClass = hasThreshold ? "meter-track has-threshold" : "meter-track";
  const fillClass = level ? `meter-fill ${level}` : "meter-fill";

  return (
    <div className="meter">
      <span className="meter-num">{label}</span>
      <div className={trackClass} aria-hidden="true">
        <div
          className={fillClass}
          style={{ width: `${clamp(pct, 0, 100).toFixed(1)}%` }}
        />
      </div>
    </div>
  );
}
