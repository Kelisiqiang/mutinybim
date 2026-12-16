import { DEFAULT_UNIT_SYSTEM, lengthText, unitSystemOf, type UnitSystem } from "../../display-units";
import { defineExtensionPoint } from "../../packs/contract";
import { activePackSet } from "../../packs/scope";
import type { BimElement, ElementId, ModelSettings } from "../../types";
import { straightPiece } from "../fittings/geometry";
import { fittingFamily, resolveFitting } from "../fittings/library";
import { segmentAxis } from "../geometry";
import { runLabel } from "../run-label";
import type { MepSystem, RunFitting, RunSegment } from "../types";
import type { RunIssue } from "../validate";
import { isGravity } from "./design";
import { jointIssue } from "./families";
import { hostedHalfLength } from "./geometry";
import { isPumpedRunElement, isVerticalLeg } from "./gravity";

type Elements = Readonly<Record<string, BimElement>>;

/**
 * A trade's checks on pipe runs (v1): slope and flow direction on a
 * gravity line, a process pipe's pressure class, … `validateRuns` runs them with the
 * shared pipe checks (hosted items' spacing, accessory placement, joints),
 * in the set's row order: a row's segment issues come before the hosted
 * spacing, its fitting issues after the accessory check and before joints.
 */
export interface PipeRunCheckDef {
  readonly id: string;
  /** When true, also runs on lifted (`flow.pumped: true`) runs in a gravity system. Absent/false: skipped on lifted runs of gravity systems. */
  readonly checkPumped?: boolean;
  segment?(elements: Elements, seg: RunSegment): readonly RunIssue[];
  fitting?(elements: Elements, fitting: RunFitting): readonly RunIssue[];
}

export const PIPE_RUN_CHECK_POINT = defineExtensionPoint<PipeRunCheckDef>({ id: "kernel.pipe_run_check", version: 1, label: "Pipe run checks", idOf: (c) => c.id });

function systemOf(elements: Elements, el: RunSegment | RunFitting): MepSystem | null {
  const s = elements[el.systemId];
  return s?.kind === "mep_system" ? s : null;
}

/** One hosted pipe item (tee, wye, valve, cleanout) on its host: where its centre sits and how far its body reaches each way (mm along the host from its start). */
export interface HostedPipeSpan {
  readonly id: ElementId;
  readonly s: number;
  readonly half: number;
  readonly name: string;
}

/** The hosted items on a pipe in order along it, and the straight pipe they have between the fittings at its ends (`lo`…`hi`, mm from its start). */
export interface HostedPipeLayout {
  readonly spans: readonly HostedPipeSpan[];
  readonly lo: number;
  readonly hi: number;
}

/** A hosted item that has to move along its host to clear the end fittings and its neighbours. `byMm` is positive toward the host's end. */
export interface HostedPipeSlide {
  readonly id: ElementId;
  readonly name: string;
  readonly fromS: number;
  readonly toS: number;
  readonly byMm: number;
}

export type HostedSlidePlan =
  | { readonly ok: true; readonly slides: readonly HostedPipeSlide[] }
  /** The items need more straight pipe than there is between the end fittings. */
  | { readonly ok: false; readonly needMm: number; readonly haveMm: number };

const SPAN_TOL = 0.5;

/** Where each hosted item sits on `seg` by its real length, and the straight pipe left between the end fittings. */
export function hostedPipeLayout(elements: Elements, seg: RunSegment): HostedPipeLayout {
  const piece = straightPiece(elements, seg);
  const total = piece.lengthMm + piece.cutStart + piece.cutEnd;
  const system = systemOf(elements, seg);
  const spans: HostedPipeSpan[] = [];
  for (const id of seg.branches) {
    const b = elements[id];
    if (b?.kind !== "run_fitting" || !b.host) continue;
    const rf = resolveFitting(system, b);
    const half = rf?.family.pipe ? hostedHalfLength(elements, b, rf) : 0;
    spans.push({ id: b.id, s: b.host.s, half, name: runLabel(elements, b) });
  }
  spans.sort((a, b) => a.s - b.s || (a.id < b.id ? -1 : 1));
  return { spans, lo: piece.cutStart, hi: total - piece.cutEnd };
}

/** A weight that keeps an item where it is unless nothing else can give. */
const FIXED_WEIGHT = 1e6;

/** The lower weighted median: the place a block of items shares at the least total movement. */
function weightedMedian(values: readonly number[], weights: readonly number[]): number {
  const order = values.map((_, i) => i).sort((i, j) => (values[i] ?? 0) - (values[j] ?? 0));
  const half = weights.reduce((sum, w) => sum + w, 0) / 2;
  let run = 0;
  for (const i of order) {
    run += weights[i] ?? 0;
    if (run >= half - 1e-9) return values[i] ?? 0;
  }
  return values[order[order.length - 1] ?? 0] ?? 0;
}

/**
 * The slides that clear every hosted item of the end fittings and of its
 * neighbours with the least total movement, keeping their order. An item
 * that already fits stays put, and so does one in `fixed` (a branch that
 * can't follow, because it runs straight to a fixture) whenever the others
 * can make the room instead; when they can't, its slide is still returned
 * and the caller's move is what refuses.
 *
 * Measured from where each item would sit packed against its neighbour, the
 * stations only have to stay in order: an order-keeping fit to the least
 * total distance (pooling neighbours out of order onto their median), then
 * held inside the straight pipe. A host's own items only; no model reads.
 */
export function hostedSlidePlan(layout: HostedPipeLayout, fixed: ReadonlySet<string> = new Set()): HostedSlidePlan {
  const { spans, lo, hi } = layout;
  const needMm = spans.reduce((sum, s) => sum + 2 * s.half, 0);
  if (needMm > hi - lo + SPAN_TOL) return { ok: false, needMm, haveMm: Math.max(0, hi - lo) };
  if (spans.length === 0) return { ok: true, slides: [] };
  // offset[i]: the least distance from the first item's centre to item i's.
  const offset: number[] = [];
  spans.forEach((span, i) => {
    const prev = spans[i - 1];
    offset.push(i === 0 || !prev ? 0 : (offset[i - 1] ?? 0) + prev.half + span.half);
  });
  interface Block { values: number[]; weights: number[]; at: number }
  const blocks: Block[] = [];
  spans.forEach((span, i) => {
    let block: Block = { values: [span.s - (offset[i] ?? 0)], weights: [fixed.has(span.id) ? FIXED_WEIGHT : 1], at: span.s - (offset[i] ?? 0) };
    for (let prev = blocks[blocks.length - 1]; prev && prev.at > block.at + 1e-9; prev = blocks[blocks.length - 1]) {
      blocks.pop();
      const values = [...prev.values, ...block.values];
      const weights = [...prev.weights, ...block.weights];
      block = { values, weights, at: weightedMedian(values, weights) };
    }
    blocks.push(block);
  });
  const first = spans[0];
  const last = spans[spans.length - 1];
  const least = lo + (first?.half ?? 0);
  const most = hi - (last?.half ?? 0) - (offset[spans.length - 1] ?? 0);
  const slides: HostedPipeSlide[] = [];
  let i = 0;
  for (const block of blocks) {
    const at = Math.min(Math.max(block.at, least), Math.max(least, most));
    for (let k = 0; k < block.values.length; k++, i++) {
      const span = spans[i];
      if (!span) continue;
      const toS = Math.round((at + (offset[i] ?? 0)) * 1000) / 1000;
      // Within the tolerance the checks allow, it stays.
      if (Math.abs(toS - span.s) <= SPAN_TOL) continue;
      slides.push({ id: span.id, name: span.name, fromS: span.s, toS, byMm: toS - span.s });
    }
  }
  return { ok: true, slides };
}

/** "at least 0'-3 1/2\" toward the start of the pipe (to 8'-2\" from its start)": which way and how far, for a person and for a script. */
export function hostedSlideWords(slide: HostedPipeSlide, units: UnitSystem = DEFAULT_UNIT_SYSTEM): string {
  return `at least ${lengthText(Math.abs(slide.byMm), units, { round: "up" })} toward the ${slide.byMm < 0 ? "start" : "end"} of the pipe (to ${lengthText(slide.toS, units)} from its start)`;
}

/** Hosted pipe items (tees, valves, cleanouts) clear of the fittings at the ends and of each other, by their real lengths. */
export function hostedPipeIssues(elements: Elements, seg: RunSegment, issues: RunIssue[], units: UnitSystem = DEFAULT_UNIT_SYSTEM): void {
  if (seg.branches.length === 0) return;
  const layout = hostedPipeLayout(elements, seg);
  const spans = layout.spans.map((s) => ({ id: s.id, lo: s.s - s.half, hi: s.s + s.half, name: s.name }));
  const segName = runLabel(elements, seg);
  let plan: HostedSlidePlan | null = null;
  for (const s of spans) {
    if (s.lo < layout.lo - SPAN_TOL || s.hi > layout.hi + SPAN_TOL) {
      plan ??= hostedSlidePlan(layout);
      const slide = plan.ok ? plan.slides.find((x) => x.id === s.id) : undefined;
      const which = s.lo < layout.lo - SPAN_TOL ? "start" : "end";
      const fix = slide
        ? `Slide it (${s.id}) ${hostedSlideWords(slide, units)}`
        : plan.ok
          ? `Slide it (${s.id}) along`
          : `Sliding won't help: the fittings on this pipe need ${lengthText(plan.needMm, units, { round: "up" })} of it and it has ${lengthText(plan.haveMm, units)} between its end fittings. Make the pipe longer, or move a branch (${s.id}) off it`;
      issues.push({ code: "outside_host", message: `The ${s.name} needs ${lengthText(s.hi - s.lo, units, { round: "up" })} of straight ${segName}; it runs into the fitting at the ${which}. ${fix}`, elementIds: [s.id, seg.id] });
    }
  }
  spans.sort((a, b) => a.lo - b.lo);
  for (let i = 1; i < spans.length; i++) {
    const a = spans[i - 1];
    const b = spans[i];
    if (a && b && b.lo < a.hi - SPAN_TOL) issues.push({ code: "tap_spacing", message: `The ${a.name} and the ${b.name} overlap on the ${segName} by ${lengthText(a.hi - b.lo, units)}; move one along`, elementIds: [a.id, b.id] });
  }
}

/** Accessories: on the right kind of pipe (a test tee on a stack, a trap on a level arm) and with a joint that pipe takes. */
export function accessoryIssue(elements: Elements, f: RunFitting): string | null {
  if (f.fittingType !== "accessory") return null;
  const host = f.host ? elements[f.host.segmentId] : undefined;
  if (host?.kind !== "run_segment") return `${f.label} isn't on a pipe`;
  if (f.ports.length !== 0) return `${f.label} sits inline on its pipe and has no openings of its own`;
  const system = systemOf(elements, f);
  const rf = resolveFitting(system, f);
  const place = rf?.family.pipe?.placement;
  const vertical = isVerticalLeg(segmentAxis(host));
  if (place === "vertical" && !vertical) return `A ${rf?.family.name.toLowerCase()} goes on vertical pipe; ${runLabel(elements, host)} is level`;
  if (place === "horizontal" && vertical) return `A ${rf?.family.name.toLowerCase()} goes on level pipe; ${runLabel(elements, host)} is vertical`;
  return null;
}

/** Pipe-only checks run with the routing checks. */
export function pipeRoutingIssues(elements: Elements, el: RunSegment | RunFitting, settings: ModelSettings, issues: RunIssue[]): void {
  if (el.domain !== "pipe") return;
  const checks = activePackSet().items(PIPE_RUN_CHECK_POINT);
  const system = systemOf(elements, el);
  const skipGravityChecks = system !== null && isGravity(system.systemKind) && isPumpedRunElement(elements, el);
  if (el.kind === "run_segment") {
    for (const c of checks) if (c.segment && (!skipGravityChecks || c.checkPumped)) issues.push(...c.segment(elements, el));
    hostedPipeIssues(elements, el, issues, unitSystemOf(settings));
    return;
  }
  const acc = accessoryIssue(elements, el);
  if (acc) issues.push({ code: "unsupported_geometry", message: acc, elementIds: [el.id] });
  for (const c of checks) if (c.fitting && (!skipGravityChecks || c.checkPumped)) issues.push(...c.fitting(elements, el));
  if (el.family) {
    const family = fittingFamily(el.family);
    const size = el.fittingType === "accessory" && el.host ? (elements[el.host.segmentId] as RunSegment | undefined)?.size : el.ports[0]?.size;
    const joint = family ? jointIssue(family, el.params ?? {}, size) : null;
    if (joint) issues.push({ code: "profile_incompatible", message: joint, elementIds: [el.id] });
  }
}
