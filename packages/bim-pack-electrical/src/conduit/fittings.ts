import type { FittingFamily, FittingFamilyRow, RunSize } from "@permitzip/bim-kernel";
import {
  CONDUIT_BEND_METHODS,
  CONDUIT_MAX_BENDS_DEG,
  conduitProduct,
  conduitSizeIssue,
  conduitTradeInches,
  racewayBendCodeCitation,
  racewayMinBendRadiusMm,
  type ConduitBendMethod,
} from "./products";

/**
 * Conduit and service-entrance cable fittings the Electrical add-on routes with:
 * - `conduit.bend`: a raceway or cable bend up to 90° at the minimum centerline
 *   radius for its trade size (NEC 2023 Ch. 9 Table 2 for EMT/RMC/IMC/PVC/FMC,
 *   or 5×D inner-edge = 5.5×D centerline radius R_cl per NEC 2023 §338.24 for
 *   Type SER/SEU). Raceways may bend at most 360° between pull points; Type
 *   SER/SEU cable assemblies are exempt from the raceway-only 360° rule.
 * - `conduit.cable_bend`: a dedicated Type SER/SEU service-entrance cable bend
 *   (NEC 2023 §338.24, 5×D inner-edge = 5.5×D centerline radius R_cl) without
 *   the raceway-only 360° pull-box rule.
 * - `conduit.cap`: a cap or plug closing an open end.
 */

const BEND_ID = "conduit.bend";
const CABLE_BEND_ID = "conduit.cable_bend";
const CAP_ID = "conduit.cap";
const MM_PER_IN = 25.4;

const BEND: FittingFamily = {
  id: BEND_ID,
  name: "Conduit bend",
  smacnaType: "",
  domain: "conduit",
  fittingTypes: ["elbow"],
  shapes: ["conduit"],
  angles: "any",
  maxTurnDeg: 90,
  params: [
    { key: "method", label: "Bent with", kind: "choice", options: [...CONDUIT_BEND_METHODS], default: "other" },
    // Centerline radius over trade size; set per size from Table 2 (or 5.5×D centerline = 5×D inner-edge for SE cable) when placed.
    { key: "r_over_w", label: "Radius / trade size", kind: "number", unit: "ratio", default: 8, min: 1, max: 40 },
  ],
  geometry: "radius_elbow",
  loss: "not_calculated",
  description: "A field bend or factory elbow at the minimum centerline radius for its trade size (NEC 2023 Ch. 9 Table 2 for raceways; NEC 2023 §338.24 for Type SER/SEU). Turns any angle up to 90°.",
};

const CABLE_BEND: FittingFamily = {
  id: CABLE_BEND_ID,
  name: "SE cable bend",
  smacnaType: "",
  domain: "conduit",
  fittingTypes: ["elbow"],
  shapes: ["conduit"],
  angles: "any",
  maxTurnDeg: 90,
  params: [
    // NEC 2023 §338.24: minimum inner-edge bend radius >= 5×D = 5.5×D centerline radius R_cl.
    { key: "r_over_w", label: "Radius / cable diameter", kind: "number", unit: "ratio", default: 5.5, min: 1, max: 40 },
  ],
  geometry: "radius_elbow",
  loss: "not_calculated",
  description: "A Type SER/SEU service-entrance cable bend at 5×D inner-edge / 5.5×D centerline radius (NEC 2023 §338.24), without the raceway-only 360° pull-box limit.",
};

const CAP: FittingFamily = {
  id: CAP_ID,
  name: "Conduit cap",
  smacnaType: "",
  domain: "conduit",
  fittingTypes: ["cap"],
  shapes: ["conduit"],
  params: [],
  geometry: "flat_cap",
  loss: "not_calculated",
  description: "A cap or plug closing a conduit's open end (a stub-up or a spare way in a duct bank).",
};

function methodOf(given: Readonly<Record<string, number | string | boolean>> | undefined): ConduitBendMethod {
  return given?.["method"] === "one_shot" ? "one_shot" : "other";
}

function formatInches(mm: number): string {
  const inches = Math.round((mm / MM_PER_IN) * 100) / 100;
  return `${inches}"`;
}

/**
 * Plain-language refusal when a conduit or SE cable bend violates its NEC
 * minimum centerline bend radius (NEC 2023 Ch. 9 Table 2 for raceways; NEC
 * 2023 §338.24 5×D inner-edge = 5.5×D centerline for Type SER/SEU), or null
 * when compliant.
 */
export function conduitBendRadiusIssue(
  size: RunSize,
  params?: Readonly<Record<string, number | string | boolean>>,
): string | null {
  if (size.shape !== "conduit") return null;
  const method = methodOf(params);
  const minRadiusMm = racewayMinBendRadiusMm(size, method);
  const cite = racewayBendCodeCitation(size.conduitType);
  const tradeIn = conduitTradeInches(size.tradeSizeMm);
  const label = `${tradeIn !== null ? `${tradeIn}"` : `${Math.round(size.tradeSizeMm * 10) / 10} mm`} ${size.conduitType.toUpperCase()}`;
  if (minRadiusMm === null) {
    return `${label} has no listed minimum bend radius (${cite}); pick a listed trade size`;
  }
  const rawR = params?.["r_over_w"];
  const rOverW = typeof rawR === "number" ? rawR : typeof rawR === "string" && rawR.trim() !== "" ? Number(rawR) : NaN;
  if (!Number.isFinite(rOverW) || rOverW <= 0) return null;
  const actualMm = rOverW * size.tradeSizeMm;
  if (actualMm >= minRadiusMm - 0.5) return null;
  return `${label} bend radius ${actualMm.toFixed(1)} mm (${formatInches(actualMm)}) is below minimum ${minRadiusMm.toFixed(1)} mm (${formatInches(minRadiusMm)}) per ${cite}`;
}

export const CONDUIT_FITTINGS: readonly FittingFamilyRow[] = [
  {
    family: BEND,
    defaults: [{ scope: "conduit", slot: "elbow_round", choice: { family: BEND_ID } }],
    mismatch: (_family, fitting) => {
      for (const size of fitting.sizes) {
        const why = conduitSizeIssue(size);
        if (why) return why;
        const bendWhy = conduitBendRadiusIssue(size, fitting.params);
        if (bendWhy) return bendWhy;
      }
      return null;
    },
    sizedParams: (_family, sizes, given): Readonly<Record<string, number | string>> => {
      const size = sizes[0];
      if (size?.shape !== "conduit") return {};
      const radius = racewayMinBendRadiusMm(size, methodOf(given));
      return radius === null ? {} : { r_over_w: Math.round((radius / size.tradeSizeMm) * 1000) / 1000 };
    },
    sizeIssue: conduitSizeIssue,
    runTurnLimit: {
      maxDeg: CONDUIT_MAX_BENDS_DEG,
      reason: "conduit may bend at most 360° between pull points (NEC 358.26, 344.26, 342.26, 352.26, 348.26). End the run at a pull box and route on from it",
      appliesTo: (size) => size.shape === "conduit" && !conduitProduct(size.conduitType)?.isCable,
    },
  },
  {
    family: CABLE_BEND,
    mismatch: (_family, fitting) => {
      for (const size of fitting.sizes) {
        if (size.shape === "conduit" && !conduitProduct(size.conduitType)?.isCable) {
          return `${CABLE_BEND.name} is for Type SER/SEU service-entrance cable (NEC 2023 §338.24), not ${size.conduitType.toUpperCase()} raceway`;
        }
        const why = conduitSizeIssue(size);
        if (why) return why;
        const bendWhy = conduitBendRadiusIssue(size, fitting.params);
        if (bendWhy) return bendWhy;
      }
      return null;
    },
    sizedParams: (_family, sizes, given): Readonly<Record<string, number | string>> => {
      const size = sizes[0];
      if (size?.shape !== "conduit") return {};
      const radius = racewayMinBendRadiusMm(size, methodOf(given));
      return radius === null ? {} : { r_over_w: Math.round((radius / size.tradeSizeMm) * 1000) / 1000 };
    },
    sizeIssue: conduitSizeIssue,
  },
  {
    family: CAP,
    defaults: [{ scope: "conduit", slot: "cap", choice: { family: CAP_ID } }],
    mismatch: (_family, fitting) => {
      for (const size of fitting.sizes) {
        const why = conduitSizeIssue(size);
        if (why) return why;
      }
      return null;
    },
  },
];
