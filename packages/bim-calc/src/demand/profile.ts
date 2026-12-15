import { z } from "zod";
import type { Citation } from "../types";

/**
 * A demand profile: the rules that turn the raw inventory below one node (a
 * panel, a feeder, a switchboard, a service; equally a water main or a gas
 * meter) into a calculated load, written as data.
 *
 * The evaluator names no trade. Load classes are open strings owned by the
 * pack that contributes the profile, and every number a profile holds
 * carries the clause or the firm decision it rests on. A profile is plain
 * JSON: it can be stored on a model, published to a firm library, compared
 * and pinned by id and version.
 *
 * The input is always the raw inventory, never the demands of the nodes
 * below: a count-based or stepped rule gives a different answer at each
 * level of a distribution, so each node is evaluated from scratch on its
 * own totals.
 */

export const DEMAND_PROFILE_SCHEMA = 1;

/** Where one figure comes from. `source` defaults to "code". */
export interface DemandProfileCite {
  readonly source?: Citation["source"];
  readonly code: string;
  readonly edition: string | null;
  readonly clause: string;
  readonly detail?: string;
}

/** One band of a stepped rule: the load up to `upToVa` (null: no upper limit) counts at `factor`. */
export interface DemandProfileStep {
  readonly upToVa: number | null;
  readonly factor: number;
}

/** How one line's pooled load becomes a calculated load. */
export type DemandRule =
  /** The connected load, unchanged. */
  | { readonly kind: "full" }
  /** One factor on the whole line; with `minUnits`, only when at least that many units are present (otherwise 100%). */
  | { readonly kind: "factor"; readonly factor: number; readonly minUnits?: number }
  /** Bands of the total, each at its own factor. */
  | { readonly kind: "stepped"; readonly steps: readonly DemandProfileStep[] }
  /** A factor chosen by the number of units; `floorLargest` keeps the result at or above the sum of that many largest units. */
  | { readonly kind: "by_count"; readonly rows: readonly { readonly minUnits: number; readonly factor: number }[]; readonly floorLargest?: number }
  /** A load chosen by the number of units: `baseVa + perUnitVa x (units - overUnits)`, never more than the connected load. */
  | { readonly kind: "va_by_count"; readonly rows: readonly { readonly minUnits: number; readonly baseVa: number; readonly perUnitVa?: number; readonly overUnits?: number }[] };

/** Several load classes pooled and put through one rule. */
export interface DemandClassLine {
  readonly kind?: "classes";
  readonly key: string;
  readonly label: string;
  readonly classes: readonly string[];
  readonly rule: DemandRule;
  /** Each unit counts as at least this much in the rule (the connected column keeps the stated load). */
  readonly minUnitVa?: number;
  /** Replaces the generated wording of the rule on reports. */
  readonly basis?: string;
  readonly cite: readonly DemandProfileCite[];
}

/** A share of the largest single unit among some classes, added once (the largest motor at 25%). */
export interface DemandAdderLine {
  readonly kind: "largest_adder";
  readonly key: string;
  readonly label: string;
  readonly classes: readonly string[];
  readonly factor: number;
  readonly cite: readonly DemandProfileCite[];
}

/** Sets of loads that never run together: only the largest set counts. Ties keep the set listed first. */
export interface DemandNoncoincidentLine {
  readonly kind: "noncoincident";
  readonly key: string;
  readonly sets: readonly {
    readonly key: string;
    readonly label: string;
    readonly parts: readonly { readonly class: string; readonly label: string; readonly factor?: number; readonly cite?: readonly DemandProfileCite[] }[];
  }[];
  readonly cite: readonly DemandProfileCite[];
}

export type DemandLine = DemandClassLine | DemandAdderLine | DemandNoncoincidentLine;

/**
 * A load worked out from a fact about the node (floor area, a unit count)
 * rather than from modelled devices. `replaces` names the classes it stands
 * in for: when the fact is given, modelled loads of those classes are left
 * out so nothing is counted twice; when it is absent, they are used and the
 * result says so.
 */
export interface DemandFactLoad {
  readonly key: string;
  readonly class: string;
  readonly label: string;
  /** The fact's name, with its unit: `floor_area_m2`, `dwelling_units`. */
  readonly fact: string;
  readonly vaPerUnit: number;
  readonly replaces?: readonly string[];
  readonly continuous?: boolean;
  readonly cite: readonly DemandProfileCite[];
}

/** A load the rules require whether or not it is modelled (a small-appliance circuit at a fixed VA). */
export interface DemandFixedLoad {
  readonly key: string;
  readonly class: string;
  readonly label: string;
  readonly va: number;
  /** Default 1. `quantityFact` names a fact that overrides it when given. */
  readonly quantity?: number;
  readonly quantityFact?: string;
  readonly continuous?: boolean;
  readonly cite: readonly DemandProfileCite[];
}

export interface DemandProfile {
  readonly schema: typeof DEMAND_PROFILE_SCHEMA;
  /** Stable id a schedule stores ("nec-2023", "acme.dwelling-optional"). */
  readonly id: string;
  readonly label: string;
  /** Bumps whenever a value or a citation changes. */
  readonly version: string;
  /**
   * "transcribed": checked against the source it cites. "unverified": entered
   * but not yet checked; every result says so. "firm": a firm or project
   * decision, not a code value.
   */
  readonly verification: { readonly status: "transcribed" | "unverified" | "firm"; readonly note: string };
  /** Continuous loads count at `factor` for sizing; `classes` are continuous when the load doesn't say. */
  readonly continuous: { readonly factor: number; readonly classes: readonly string[] };
  readonly factLoads?: readonly DemandFactLoad[];
  readonly fixedLoads?: readonly DemandFixedLoad[];
  /** In report order. */
  readonly lines: readonly DemandLine[];
  /** Classes no line names: counted at 100% on one line, or refused. Stored class ids are open, so a profile always says which. */
  readonly unlisted: { readonly rule: "full" | "refuse"; readonly key: string; readonly label: string; readonly cite: readonly DemandProfileCite[] };
}

/** Identical loads below the node: `quantity` units of `va` each. */
export interface DemandProfileLoad {
  readonly class: string;
  /** Apparent power of one unit, VA. */
  readonly va: number;
  readonly quantity: number;
  /** Absent: the profile's default for the class. */
  readonly continuous?: boolean;
  readonly label?: string;
}

export interface DemandProfileInput {
  readonly loads: readonly DemandProfileLoad[];
  /** Facts about the node, the unit in each name (`floor_area_m2`, `dwelling_units`). */
  readonly facts?: Readonly<Record<string, number>>;
}

export interface DemandProfileRow {
  readonly key: string;
  readonly label: string;
  readonly units: number;
  readonly connectedVa: number;
  readonly demandVa: number;
  /** demand / connected, for display; 0 when nothing is connected. */
  readonly factor: number;
  readonly continuousVa: number;
  readonly basis: string;
  readonly cite: readonly Citation[];
}

export interface DemandProfileResult {
  readonly profile: { readonly id: string; readonly version: string; readonly label: string };
  readonly rows: readonly DemandProfileRow[];
  readonly connectedVa: number;
  readonly demandVa: number;
  readonly continuousVa: number;
  /** The calculated load with the continuous part at the profile's continuous factor. */
  readonly sizingVa: number;
  /** Keys of the noncoincident sets left out. */
  readonly omitted: readonly string[];
  readonly notes: readonly string[];
  /** True when the profile's values are not yet checked against their source. */
  readonly unverified: boolean;
}

/** A profile that can't be evaluated, or an input it refuses, in plain words. */
export class DemandProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DemandProfileError";
  }
}

interface Unit {
  readonly va: number;
  readonly quantity: number;
  readonly continuous: boolean;
  readonly label: string;
}

const sum = (list: readonly Unit[]): number => list.reduce((a, u) => a + u.va * u.quantity, 0);
const sumContinuous = (list: readonly Unit[]): number => list.reduce((a, u) => a + (u.continuous ? u.va * u.quantity : 0), 0);
const count = (list: readonly Unit[]): number => list.reduce((a, u) => a + u.quantity, 0);
const pct = (factor: number): string => `${Math.round(factor * 1000) / 10}%`;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
const SMALL_NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const inWords = (n: number): string => SMALL_NUMBERS[n] ?? String(n);

function kva(va: number): string {
  const k = va / 1000;
  return `${Number.isInteger(k) ? k : Math.round(k * 100) / 100} kVA`;
}

export function demandProfileCitation(c: DemandProfileCite): Citation {
  const where = `${c.code}${c.edition ? ` ${c.edition}` : ""} ${c.clause}`;
  return { source: c.source ?? "code", code: c.code, edition: c.edition, clause: c.clause, ...(c.detail ? { detail: c.detail } : {}), text: `${where}${c.detail ? `, ${c.detail}` : ""}` };
}

const cites = (list: readonly DemandProfileCite[]): Citation[] => list.map(demandProfileCitation);

/** Bands applied to a total: the first 10 kVA at 100%, the rest at 50%. */
export function steppedDemand(total: number, steps: readonly DemandProfileStep[]): number {
  let left = total;
  let from = 0;
  let out = 0;
  for (const s of steps) {
    const upTo = s.upToVa ?? Number.POSITIVE_INFINITY;
    const span = Math.min(left, upTo - from);
    if (span <= 0) break;
    out += span * s.factor;
    left -= span;
    from = upTo;
  }
  return out;
}

function steppedWords(steps: readonly DemandProfileStep[]): string {
  if (steps.length === 1) return pct(steps[0]!.factor);
  const parts: string[] = [];
  let from = 0;
  for (const [i, s] of steps.entries()) {
    if (s.upToVa === null) parts.push(`the rest at ${pct(s.factor)}`);
    else parts.push(`${i === 0 ? "first" : "next"} ${kva(s.upToVa - from)} at ${pct(s.factor)}`);
    from = s.upToVa ?? from;
  }
  return parts.join(", ");
}

/** Sum the largest units by group without expanding large quantities. */
function largestUnitTotal(list: readonly Unit[], remaining: number): number {
  let total = 0;
  for (const u of [...list].sort((a, b) => b.va - a.va)) {
    const take = Math.min(remaining, u.quantity);
    total += take * u.va;
    remaining -= take;
    if (remaining === 0) break;
  }
  return total;
}

function applyRule(rule: DemandRule, list: readonly Unit[]): { readonly demandVa: number; readonly basis: string } {
  const total = sum(list);
  const units = count(list);
  switch (rule.kind) {
    case "full":
      return { demandVa: total, basis: "100%" };
    case "factor": {
      if (rule.minUnits !== undefined && units < rule.minUnits) return { demandVa: total, basis: `100% (fewer than ${plural(rule.minUnits, "unit")})` };
      return { demandVa: total * rule.factor, basis: rule.minUnits !== undefined ? `${plural(units, "unit")} at ${pct(rule.factor)}` : pct(rule.factor) };
    }
    case "stepped":
      return { demandVa: steppedDemand(total, rule.steps), basis: steppedWords(rule.steps) };
    case "by_count": {
      const factor = rule.rows.find((r) => units >= r.minUnits)?.factor ?? 1;
      const floor = rule.floorLargest ? largestUnitTotal(list, rule.floorLargest) : 0;
      const demandVa = Math.min(total, Math.max(total * factor, floor));
      const floorGoverns = floor > total * factor + 1e-9;
      return { demandVa, basis: `${plural(units, "unit")} at ${pct(factor)}${floorGoverns ? `; held at the ${inWords(rule.floorLargest ?? 0)} largest (${Math.round(floor)} VA)` : ""}` };
    }
    case "va_by_count": {
      const row = rule.rows.find((r) => units >= r.minUnits);
      if (!row) return { demandVa: total, basis: "100% (no row for this count)" };
      const tabulated = row.baseVa + (row.perUnitVa ?? 0) * Math.max(0, units - (row.overUnits ?? 0));
      const demandVa = Math.min(total, tabulated);
      return { demandVa, basis: `${plural(units, "unit")}: ${Math.round(tabulated)} VA by count${tabulated > total ? ", held at the connected load" : ""}` };
    }
  }
}

// Profiles travel as JSON. Check their shape before walking references or
// doing arithmetic. Cross-line diagnostics below retain the author's keys.
const text = z.string().regex(/\S/);
const units = z.number().int().nonnegative();
const cite = z.array(z.object({
  source: z.enum(["code", "design_criteria", "method"]).optional(),
  code: text, edition: text.nullable(), clause: text, detail: z.string().optional(),
}));
const named = { key: text, label: text, cite };
const load = { ...named, class: text, continuous: z.boolean().optional() };
const rule = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("full") }),
  z.object({ kind: z.literal("factor"), factor: z.number(), minUnits: units.optional() }),
  z.object({ kind: z.literal("stepped"), steps: z.array(z.object({ upToVa: z.number().nullable(), factor: z.number() })) }),
  z.object({ kind: z.literal("by_count"), rows: z.array(z.object({ minUnits: units, factor: z.number() })), floorLargest: units.optional() }),
  z.object({ kind: z.literal("va_by_count"), rows: z.array(z.object({
    minUnits: units, baseVa: z.number().nonnegative(), perUnitVa: z.number().nonnegative().optional(), overUnits: units.optional(),
  })) }),
]);
const part = z.object({ class: text, label: text, factor: z.number().optional(), cite: cite.min(1).optional() });
const storedProfile = z.object({
  schema: z.number(), id: z.string(), label: text, version: z.string(),
  verification: z.object({ status: z.enum(["transcribed", "unverified", "firm"]), note: z.string() }),
  continuous: z.object({ factor: z.number(), classes: z.array(text) }),
  factLoads: z.array(z.object({ ...load, fact: text, vaPerUnit: z.number(), replaces: z.array(text).optional() })).optional(),
  fixedLoads: z.array(z.object({ ...load, va: z.number(), quantity: units.optional(), quantityFact: text.optional() })).optional(),
  lines: z.array(z.discriminatedUnion("kind", [
    z.object({ ...named, kind: z.literal("classes").optional(), classes: z.array(text), rule, minUnitVa: z.number().optional(), basis: z.string().optional() }),
    z.object({ ...named, kind: z.literal("largest_adder"), classes: z.array(text), factor: z.number() }),
    z.object({ key: text, kind: z.literal("noncoincident"), sets: z.array(z.object({ key: text, label: text, parts: z.array(part) })), cite }),
  ])),
  unlisted: z.object({ ...named, rule: z.enum(["full", "refuse"]) }),
});

/** Every problem with a profile, in plain words; empty when it can be evaluated. */
export function validateDemandProfile(profile: DemandProfile): string[] {
  const parsed = storedProfile.safeParse(profile);
  if (!parsed.success) return parsed.error.issues.map((issue) => `${issue.path.join(".") || "profile"}: ${issue.message}`);
  const problems: string[] = [];
  const bad = (what: string) => problems.push(what);
  if (profile.schema !== DEMAND_PROFILE_SCHEMA) bad(`schema ${String(profile.schema)} is not ${DEMAND_PROFILE_SCHEMA}`);
  if (!profile.id.trim()) bad("the profile has no id");
  if (!profile.version.trim()) bad("the profile has no version");
  if (!(profile.continuous.factor >= 1 && profile.continuous.factor <= 2)) bad("the continuous factor must be between 1 and 2");
  const factorOk = (f: number) => Number.isFinite(f) && f >= 0 && f <= 1;
  const keys = new Set<string>();
  const pooled = new Map<string, string>();
  const key = (k: string) => {
    if (!k.trim()) bad("a line has no key");
    if (keys.has(k)) bad(`the key ${k} is used twice`);
    keys.add(k);
  };
  const needCite = (k: string, list: readonly DemandProfileCite[]) => {
    if (list.length === 0) bad(`${k} has no citation: every figure names the clause or decision it rests on`);
  };
  for (const line of profile.lines) {
    key(line.key);
    needCite(line.key, line.cite);
    if (line.kind === "largest_adder") {
      if (!factorOk(line.factor)) bad(`${line.key}: the factor must be between 0 and 1`);
      if (line.classes.length === 0) bad(`${line.key} names no class`);
    } else if (line.kind === "noncoincident") {
      if (line.sets.length < 2) bad(`${line.key} needs at least two sets`);
      const alternatives = new Set<string>();
      for (const set of line.sets) {
        if (alternatives.has(set.key)) bad(`${line.key}: the set ${set.key} is used twice`);
        alternatives.add(set.key);
        const classes = new Set<string>();
        if (set.parts.length === 0) bad(`${line.key}: the set ${set.key} is empty`);
        for (const part of set.parts) {
          if (classes.has(part.class)) bad(`${line.key}: ${set.key} counts ${part.class} twice`);
          classes.add(part.class);
          if (part.factor !== undefined && !factorOk(part.factor)) bad(`${line.key}: the factor of ${part.class} must be between 0 and 1`);
          const owner = pooled.get(part.class);
          if (owner && owner !== line.key) bad(`the class ${part.class} is on ${owner} and ${line.key}`);
          pooled.set(part.class, line.key);
        }
      }
    } else {
      if (line.classes.length === 0) bad(`${line.key} names no class`);
      for (const c of line.classes) {
        if (pooled.has(c)) bad(`the class ${c} is on ${pooled.get(c)} and ${line.key}`);
        pooled.set(c, line.key);
      }
      if (line.minUnitVa !== undefined && !(line.minUnitVa > 0)) bad(`${line.key}: the minimum unit load must be above zero`);
      const rule = line.rule;
      if (rule.kind === "factor" && !factorOk(rule.factor)) bad(`${line.key}: the factor must be between 0 and 1`);
      if (rule.kind === "stepped") {
        let last = 0;
        for (const [i, s] of rule.steps.entries()) {
          if (!factorOk(s.factor)) bad(`${line.key}: the factor of band ${i + 1} must be between 0 and 1`);
          if (s.upToVa === null && i !== rule.steps.length - 1) bad(`${line.key}: only the last band may be open-ended`);
          if (s.upToVa !== null && !(s.upToVa > last)) bad(`${line.key}: band ${i + 1} must end above the one before it`);
          last = s.upToVa ?? last;
        }
        if (rule.steps.length === 0 || rule.steps[rule.steps.length - 1]!.upToVa !== null) bad(`${line.key}: the last band must be open-ended`);
      }
      if (rule.kind === "by_count" || rule.kind === "va_by_count") {
        if (rule.rows.length === 0) bad(`${line.key} has no rows`);
        for (const [i, r] of rule.rows.entries()) {
          if (i > 0 && !(r.minUnits < rule.rows[i - 1]!.minUnits)) bad(`${line.key}: rows run from the largest count down`);
          if ("factor" in r && !factorOk(r.factor)) bad(`${line.key}: the factor at ${r.minUnits} units must be between 0 and 1`);
        }
      }
    }
  }
  for (const load of [...(profile.factLoads ?? []), ...(profile.fixedLoads ?? [])]) {
    key(load.key);
    needCite(load.key, load.cite);
  }
  for (const f of profile.factLoads ?? []) if (!(f.vaPerUnit > 0)) bad(`${f.key}: the load per unit must be above zero`);
  for (const f of profile.fixedLoads ?? []) if (!(f.va > 0)) bad(`${f.key}: the load must be above zero`);
  key(profile.unlisted.key);
  needCite(profile.unlisted.key, profile.unlisted.cite);
  return problems;
}

/** Refuse unusable stored data before a caller reads even the profile metadata. */
export function assertDemandProfile(profile: DemandProfile): void {
  const problems = validateDemandProfile(profile);
  if (problems.length > 0) throw new DemandProfileError(`The demand profile ${profile?.id || "(no id)"} can't be used: ${problems.join("; ")}.`);
}

/**
 * The calculated load of one node under a profile. Deterministic: the same
 * profile and inventory give the same rows in the same order.
 */
export function evaluateDemandProfile(profile: DemandProfile, input: DemandProfileInput): DemandProfileResult {
  assertDemandProfile(profile);
  const facts = input.facts ?? {};
  const notes: string[] = [];
  const continuousByDefault = new Set(profile.continuous.classes);
  const byClass = new Map<string, Unit[]>();
  const add = (loadClass: string, unit: Unit) => {
    const list = byClass.get(loadClass) ?? [];
    list.push(unit);
    byClass.set(loadClass, list);
  };
  for (const [i, l] of input.loads.entries()) {
    if (!(l.va > 0) || !(l.quantity >= 1)) continue;
    add(l.class, { va: l.va, quantity: l.quantity, continuous: l.continuous ?? continuousByDefault.has(l.class), label: l.label ?? `${l.class} ${i + 1}` });
  }

  // Loads worked out from facts stand in for the modelled loads they replace.
  for (const f of profile.factLoads ?? []) {
    const value = facts[f.fact];
    if (value === undefined || !(value > 0)) {
      if (f.replaces?.length) notes.push(`${f.label}: ${f.fact} was not given, so the modelled ${f.replaces.join(" and ")} loads were used instead.`);
      continue;
    }
    for (const replaced of f.replaces ?? []) {
      const dropped = byClass.get(replaced);
      if (dropped?.length) notes.push(`${f.label} stands in for ${Math.round(sum(dropped))} VA of modelled ${replaced} load.`);
      byClass.delete(replaced);
    }
    add(f.class, { va: f.vaPerUnit * value, quantity: 1, continuous: f.continuous ?? continuousByDefault.has(f.class), label: f.label });
  }
  for (const f of profile.fixedLoads ?? []) {
    const given = f.quantityFact ? facts[f.quantityFact] : undefined;
    const quantity = Math.floor(given !== undefined && given >= 0 ? given : (f.quantity ?? 1));
    if (quantity >= 1) add(f.class, { va: f.va, quantity, continuous: f.continuous ?? continuousByDefault.has(f.class), label: f.label });
  }

  const rows: DemandProfileRow[] = [];
  const used = new Set<string>();
  const omitted: string[] = [];
  const omittedClasses = new Set<string>();
  let omittedVa = 0;
  const pool = (classes: readonly string[]): Unit[] => classes.flatMap((c) => byClass.get(c) ?? []);
  const row = (key: string, label: string, list: readonly Unit[], demandVa: number, basis: string, cite: readonly DemandProfileCite[]) => {
    const connectedVa = sum(list);
    const share = connectedVa > 0 ? sumContinuous(list) / connectedVa : 0;
    rows.push({ key, label, units: count(list), connectedVa, demandVa, factor: connectedVa > 0 ? demandVa / connectedVa : 0, continuousVa: demandVa * share, basis, cite: cites(cite) });
  };

  // Noncoincident sets are settled first, so an adder never counts a unit that was left out.
  const kept = new Map<string, string | null>();
  for (const line of profile.lines) {
    if (line.kind !== "noncoincident") continue;
    let best: { readonly key: string; readonly value: number } | null = null;
    const present = line.sets.filter((set) => set.parts.some((p) => (byClass.get(p.class) ?? []).length > 0));
    for (const set of present) {
      const value = set.parts.reduce((a, p) => a + sum(byClass.get(p.class) ?? []) * (p.factor ?? 1), 0);
      if (!best || value > best.value) best = { key: set.key, value };
    }
    kept.set(line.key, best?.key ?? null);
    if (!best) continue;
    const keptSet = line.sets.find((s) => s.key === best.key)!;
    const keptClasses = new Set(keptSet.parts.map((p) => p.class));
    const dropped = new Set<string>();
    for (const set of present) {
      if (set.key === best.key) continue;
      omitted.push(set.key);
      for (const p of set.parts) if (!keptClasses.has(p.class)) dropped.add(p.class);
    }
    for (const c of dropped) {
      omittedClasses.add(c);
      omittedVa += sum(byClass.get(c) ?? []);
    }
    if (present.length > 1) notes.push(`${keptSet.label} (${Math.round(best.value)} VA) is the largest of ${present.map((s) => s.label.toLowerCase()).join(", ")}; the others are left out.`);
  }

  for (const line of profile.lines) {
    if (line.kind === "largest_adder") {
      const candidates = pool(line.classes.filter((c) => !omittedClasses.has(c)));
      if (candidates.length === 0) continue;
      const largest = candidates.reduce((a, u) => (u.va > a.va ? u : a));
      rows.push({ key: line.key, label: line.label, units: 1, connectedVa: 0, demandVa: largest.va * line.factor, factor: 0, continuousVa: 0, basis: `${pct(line.factor)} of ${largest.label} (${Math.round(largest.va)} VA)`, cite: cites(line.cite) });
      continue;
    }
    if (line.kind === "noncoincident") {
      const keptKey = kept.get(line.key);
      const set = line.sets.find((s) => s.key === keptKey);
      for (const p of line.sets.flatMap((s) => s.parts)) used.add(p.class);
      if (!set) continue;
      const alone = line.sets.filter((s) => s.parts.some((p) => (byClass.get(p.class) ?? []).length > 0)).length <= 1;
      for (const p of set.parts) {
        const list = byClass.get(p.class) ?? [];
        if (list.length === 0) continue;
        const factor = p.factor ?? 1;
        row(p.class, p.label, list, sum(list) * factor, pct(factor), [...(alone ? [] : line.cite), ...(p.cite ?? (alone ? line.cite : []))]);
      }
      continue;
    }
    for (const c of line.classes) used.add(c);
    const list = pool(line.classes);
    if (list.length === 0) continue;
    const ruled = line.minUnitVa === undefined ? list : list.map((u) => (u.va < line.minUnitVa! ? { ...u, va: line.minUnitVa! } : u));
    const out = applyRule(line.rule, ruled);
    const raised = sum(ruled) - sum(list);
    row(line.key, line.label, list, out.demandVa, `${line.basis ?? out.basis}${raised > 0 ? `; each unit counted at ${Math.round(line.minUnitVa!)} VA or more` : ""}`, line.cite);
  }

  const unlisted = [...byClass.keys()].filter((c) => !used.has(c)).sort();
  if (unlisted.length > 0) {
    if (profile.unlisted.rule === "refuse") throw new DemandProfileError(`The demand profile ${profile.id} has no rule for ${unlisted.join(", ")}. Add the class to a line, or choose a profile that covers it.`);
    row(profile.unlisted.key, profile.unlisted.label, pool(unlisted), sum(pool(unlisted)), "100%", profile.unlisted.cite);
    if (unlisted.some((c) => c !== profile.unlisted.key)) notes.push(`${profile.label} has no rule for ${unlisted.join(", ")}; counted at 100%.`);
  }

  const connectedVa = rows.reduce((a, r) => a + r.connectedVa, 0) + omittedVa;
  const demandVa = rows.reduce((a, r) => a + r.demandVa, 0);
  const continuousVa = rows.reduce((a, r) => a + r.continuousVa, 0);
  const unverified = profile.verification.status === "unverified";
  if (unverified) notes.push(`${profile.label} is not yet checked against its source: ${profile.verification.note}`);
  return {
    profile: { id: profile.id, version: profile.version, label: profile.label },
    rows,
    connectedVa,
    demandVa,
    continuousVa,
    sizingVa: demandVa + continuousVa * (profile.continuous.factor - 1),
    omitted,
    notes,
    unverified,
  };
}

/** One change a project or firm makes to a profile it otherwise keeps: another rule on one line, and why. */
export interface DemandProfileOverride {
  readonly line: string;
  readonly rule: DemandRule;
  /** Why, in the engineer's words. Printed with the line. */
  readonly reason: string;
  /** Who decided ("J. Rivera, PE"). */
  readonly by?: string;
}

/**
 * A profile with a project's or firm's overrides laid over it. The result is
 * a new profile with its own id, marked as a firm decision (it stays unverified
 * when its base is), and each changed
 * line cites the reason instead of the clause it replaced. An override with
 * no reason, or of a line the profile doesn't have, is refused.
 */
export function overrideDemandProfile(base: DemandProfile, change: { readonly id: string; readonly label: string; readonly version: string; readonly overrides: readonly DemandProfileOverride[] }): DemandProfile {
  assertDemandProfile(base);
  if (!change.id.trim() || change.id === base.id) throw new DemandProfileError("An overridden profile needs an id of its own.");
  const byLine = new Map<string, DemandProfileOverride>();
  for (const o of change.overrides) {
    const target = base.lines.find((l) => l.key === o.line);
    if (!target) throw new DemandProfileError(`${base.label} has no line ${o.line}. Its lines: ${base.lines.map((l) => l.key).join(", ")}.`);
    if (target.kind === "largest_adder" || target.kind === "noncoincident") throw new DemandProfileError(`${o.line} is not a class line; only a class line's rule can be overridden.`);
    if (!o.reason.trim()) throw new DemandProfileError(`The override of ${o.line} gives no reason. Say why the line departs from ${base.label}.`);
    if (byLine.has(o.line)) throw new DemandProfileError(`${o.line} is overridden twice.`);
    byLine.set(o.line, o);
  }
  const lines = base.lines.map((line): DemandLine => {
    const o = byLine.get(line.key);
    if (!o || line.kind === "largest_adder" || line.kind === "noncoincident") return line;
    const { basis: _generated, ...rest } = line;
    return { ...rest, rule: o.rule, cite: [{ source: "design_criteria", code: change.label, edition: change.version, clause: `override of ${base.label}`, detail: `${o.reason.trim()}${o.by ? ` (${o.by.trim()})` : ""}` }] };
  });
  const out: DemandProfile = { ...base, id: change.id, label: change.label, version: change.version, verification: { status: base.verification.status === "unverified" ? "unverified" : "firm", note: `Overrides ${[...byLine.keys()].join(", ")} of ${base.label} (${base.version}).${base.verification.status === "unverified" ? ` The base profile is itself unverified: ${base.verification.note}` : ""}` }, lines };
  const problems = validateDemandProfile(out);
  if (problems.length > 0) throw new DemandProfileError(`That override can't be used: ${problems.join("; ")}.`);
  return out;
}
