import { cliGrant, permitsTool } from "../src/cli-grant";

test("CLI writers must select one copy and may only submit inline scripts", () => {
  for (const scope of ["cli:branch", "cli:branch:abc", "cli:branch:abc~", "cli:branch:a~b~c", "cli:unknown", "cli:read:list"]) {
    expect(cliGrant(scope)).toBeNull();
  }
  const grant = cliGrant("cli:branch:abc~option")!;
  const args = { model_id: "abc~option", script: { source: "example" } };
  expect(permitsTool(grant, "bim_apply_output", args)).toBe(true);
  expect(permitsTool(grant, "bim_apply_output", { ...args, branch: "other" })).toBe(false);
  expect(permitsTool(grant, "bim_apply_output", { ...args, model_id: "abc" })).toBe(false);
  expect(permitsTool(grant, "bim_apply_output", { ...args, script: { id: "other" } })).toBe(false);
  expect(permitsTool(grant, "bim_enable_pack", args)).toBe(false);
  expect(permitsTool(cliGrant("cli:read")!, "bim_apply_output", args)).toBe(false);
});
