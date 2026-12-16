import { storedCheckRuleOverrides, type BimElement } from "@permitzip/bim-kernel";
import type { LintConfig } from "./types";
import { mergeRuleOverrides, type RuleOverride, type RuleOverrideMap, type RuleSettingSource } from "./rules/registry";

/**
 * Per-rule settings in three layers, lowest first:
 *
 * 1. **Firm**: the model's `lint_settings` record named "Firm".
 * 2. **Project**: the model's `lint_settings` record named "Project".
 * 3. **Session**: `rule_overrides` in the settings the host keeps for a
 *    thread or a person.
 *
 * A higher layer wins rule by rule and part by part (a project that sets a
 * rule's severity keeps the firm's parameters for it). The first two travel
 * with the model, so every check of the same model, on the same branch,
 * starts from the same rules: the engine merges them itself
 * (`LintEngine.check`), never each caller.
 *
 * A stored layer turns a rule off, or back on after a lower layer turned it
 * off. It never adds a rule to a ruleset that doesn't include it: stored
 * `enabled: true` reads as "as the ruleset says". Only a session's own
 * `enabled: true` forces a rule to run.
 */

type Elements = Readonly<Record<string, BimElement>>;

/** The firm's and the project's stored settings, as kept. Empty when the model has none. */
export function storedRuleOverrides(model: { readonly elements: Elements }): { readonly firm: RuleOverrideMap; readonly project: RuleOverrideMap } {
  return { firm: storedCheckRuleOverrides(model.elements, "Firm"), project: storedCheckRuleOverrides(model.elements, "Project") };
}

const isEmpty = (map: RuleOverrideMap | undefined): boolean => map === undefined || Object.keys(map).length === 0;

/** Firm then project, with a stored "on" read as "as the ruleset says". */
function storedLayer(firm: RuleOverrideMap, project: RuleOverrideMap): RuleOverrideMap {
  const merged = mergeRuleOverrides(firm, project);
  const out: Record<string, RuleOverride> = {};
  for (const [ruleId, override] of Object.entries(merged)) {
    if (override.enabled === true) {
      const { enabled: _on, ...rest } = override;
      out[ruleId] = rest;
    } else {
      out[ruleId] = override;
    }
  }
  return out;
}

// Keyed by the firm record's rules, then the project's, then the session's settings: an unchanged model and session give the same object back.
const mergedCache = new WeakMap<object, WeakMap<object, WeakMap<object, LintConfig>>>();

/**
 * `config` with the model's stored settings under its own: what a check of
 * this model runs. Returns `config` itself when the model keeps none.
 */
export function effectiveLintConfig(model: { readonly elements: Elements }, config: LintConfig): LintConfig {
  const { firm, project } = storedRuleOverrides(model);
  if (isEmpty(firm) && isEmpty(project)) return config;
  let byProject = mergedCache.get(firm);
  if (!byProject) mergedCache.set(firm, (byProject = new WeakMap()));
  let byConfig = byProject.get(project);
  if (!byConfig) byProject.set(project, (byConfig = new WeakMap()));
  const known = byConfig.get(config);
  if (known) return known;
  const merged: LintConfig = { ...config, rule_overrides: mergeRuleOverrides(storedLayer(firm, project), config.rule_overrides) };
  byConfig.set(config, merged);
  return merged;
}

/** Which layers set something on each rule, lowest first: what a rules list shows beside a rule. */
export function ruleSettingSources(model: { readonly elements: Elements } | null, config: Pick<LintConfig, "rule_overrides" | "disabled_rules">): Readonly<Record<string, readonly RuleSettingSource[]>> {
  const out: Record<string, RuleSettingSource[]> = {};
  const add = (ruleId: string, source: RuleSettingSource) => {
    const list = (out[ruleId] ??= []);
    if (!list.includes(source)) list.push(source);
  };
  if (model) {
    const { firm, project } = storedRuleOverrides(model);
    for (const ruleId of Object.keys(firm)) add(ruleId, "firm");
    for (const ruleId of Object.keys(project)) add(ruleId, "project");
  }
  for (const ruleId of Object.keys(config.rule_overrides ?? {})) add(ruleId, "session");
  for (const ruleId of config.disabled_rules) add(ruleId, "session");
  return out;
}
