/** Share the existing RC calculation and its numerical tolerance with both model checks. */
export const DEFAULT_LAP_MULTIPLIER = 40;

export function requiredLapMm(diameterMm: number, multiplierD = DEFAULT_LAP_MULTIPLIER): number {
  return Math.max(diameterMm * multiplierD, 300);
}

export function meetsLapLength(providedMm: number, requiredMm: number): boolean {
  return providedMm - requiredMm >= -1e-6;
}

/** Keep a sub-millimetre shortfall visible in a finding. */
export function displayLapMm(mm: number): number {
  return Number(mm.toFixed(6));
}
