import { formatter, PROFILE_METRIC_MM, PROFILE_US_FEET_INCHES } from "@permitzip/bim-units";
import type { UnitSystem } from "@permitzip/bim-kernel";

/** Share the existing RC calculation and its numerical tolerance with both model checks. */
export const DEFAULT_LAP_MULTIPLIER = 40;

export function requiredLapMm(diameterMm: number, multiplierD = DEFAULT_LAP_MULTIPLIER): number {
  return Math.max(diameterMm * multiplierD, 300);
}

export function meetsLapLength(providedMm: number, requiredMm: number): boolean {
  return providedMm - requiredMm >= -1e-6;
}

// Preserve the shared 1e-6 mm decision tolerance in the displayed shortfall.
const lapLength = {
  metric: formatter("length", PROFILE_METRIC_MM, { precision: { kind: "decimals", digits: 6 }, trimZeros: true }),
  imperial: formatter("length", PROFILE_US_FEET_INCHES, { unit: "in", format: "inches_fraction", precision: { kind: "decimals", digits: 8 }, trimZeros: true }),
};

export function lapText(mm: number, units: UnitSystem): string {
  return lapLength[units](mm / 1000);
}
