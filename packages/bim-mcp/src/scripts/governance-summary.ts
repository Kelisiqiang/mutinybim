import type { ScriptDecisionImpact, ScriptImpactReport } from "@permitzip/bim-script";

/**
 * What a `bim_run_script` preview says about the earlier decisions a change
 * reaches: how many, and their ids, split by whether the script supersedes
 * them, with the elements or systems they were made on.
 *
 * A preview used to repeat every such decision whole, twice (a record and a
 * one-line notice), on every call: on a model with many recorded decisions
 * that was most of the answer (#1117). The detail is one read away in a
 * script (`ctx.decisions.query`), so the preview carries the counts and ids.
 *
 * Only this is shortened. The preview's changes, checks, clashes, stale
 * detail views and any refusal are untouched: under strict provenance an edit
 * a decision blocks is still refused with each decision named in full.
 */
export interface CompactDecisionImpacts {
  readonly total: number;
  /** Impacted and not superseded by this script: review or supersede them. */
  readonly not_superseded: number;
  readonly superseded: number;
  readonly not_superseded_ids: readonly string[];
  readonly superseded_ids: readonly string[];
  /** The elements, systems or spaces the decisions were made on: what `ctx.decisions.query` takes. */
  readonly subject_ids: readonly string[];
}

/** How to read each impacted decision whole. No tool argument: the script API already has the read. */
export const GOVERNANCE_FULL_WITH =
  'For each decision\'s title, status and note, read them in a script with "determination" in reads.kinds: ctx.decisions.query({ elementIds: subject_ids }), or ctx.decisions.why(id) for one.';

/** Impacted decisions by count and id. Every id is listed: the kernel already bounds how many decisions one change reports. */
export function compactDecisionImpacts(impacts: readonly ScriptDecisionImpact[]): CompactDecisionImpacts {
  const open = impacts.filter((d) => !d.superseded).map((d) => d.id);
  const superseded = impacts.filter((d) => d.superseded).map((d) => d.id);
  return {
    total: impacts.length,
    not_superseded: open.length,
    superseded: superseded.length,
    not_superseded_ids: open,
    superseded_ids: superseded,
    subject_ids: [...new Set(impacts.map((d) => d.subjectId))],
  };
}

/** The `governance` block of a preview; nothing when the change reaches no earlier decision. */
export function compactGovernance(report: Pick<ScriptImpactReport, "decisionImpacts">): { readonly governance?: { readonly decisions: CompactDecisionImpacts; readonly full_with: string } } {
  if (report.decisionImpacts.length === 0) return {};
  return { governance: { decisions: compactDecisionImpacts(report.decisionImpacts), full_with: GOVERNANCE_FULL_WITH } };
}
