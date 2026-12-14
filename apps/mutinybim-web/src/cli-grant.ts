import { parseBranchModelId } from "@permitzip/bim-kernel";

export interface CliGrant {
  readonly target?: string;
  readonly write: boolean;
}

/** One OAuth scope per grant. A delegated writer always names an existing copy. */
export function cliGrant(scope: string): CliGrant | null {
  if (scope === "cli:read") return { write: false };
  const match = /^cli:(read|branch):([a-z0-9-]{1,100}(?:~[A-Za-z0-9_-]{1,64})?)$/.exec(scope);
  const target = match?.[2];
  if (!target || target === "list") return null;
  const write = match?.[1] === "branch";
  if (write && !parseBranchModelId(target)) return null;
  return { target, write };
}

const reads = new Set(["bim_model_summary", "bim_query_elements", "bim_inspect_network", "bim_validation_issues"]);
const scripts = new Set(["bim_check_output", "bim_run_script", "bim_apply_output"]);

export function permitsTool(grant: CliGrant, name: string, args: Record<string, unknown>): boolean {
  if (typeof args.model_id !== "string" || args.branch !== undefined || args.model_id === "list") return false;
  if (grant.target && args.model_id !== grant.target) return false;
  if (reads.has(name)) return true;
  if (!grant.write || !scripts.has(name)) return false;
  // Never resolve a saved script or kept preview belonging to a different grant.
  return !!args.script && typeof args.script === "object" && "source" in args.script;
}
