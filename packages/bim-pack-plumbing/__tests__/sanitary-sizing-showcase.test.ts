/**
 * @jest-environment node
 *
 * The Showcase project's own sanitary system, sized live (#1113, #1114).
 *
 * Its Level 2 header and lavatory drains were routed at 1/4 in per ft and are
 * stored a hair under it (0.24998, 0.24999). The sizing reports no drain as
 * beyond the table or needing a size up, holds the stack at 3 in., and the
 * block on sheet P-102 says so. Its typical 1-bedroom unit (load template
 * UNIT-1BR) carries its water closet's 3 in. waste connection.
 */
import { asElementId, elementsOfKind, loadPointQuantities, loadTemplateNames, resolveLoadTemplate, slopeInPerFt } from "@permitzip/bim-kernel";
import { evaluateCalcSheet } from "@permitzip/bim-kernel/calc-sheets";
import { builtinCalcRegistry } from "@permitzip/bim-calc";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { createShowcaseDemoModel } from "@permitzip/bim-first-party/seed";
import { sanitarySizingSpec, SANITARY_SIZING_TEMPLATE_ID, type PipeSystemSizing } from "../src";

installFirstPartyAddOns();

describe("Showcase sanitary system", () => {
  const model = createShowcaseDemoModel("showcase-sanitary-sizing");
  const size = () => {
    const r = builtinCalcRegistry().run({ calc: "plumbing.size_system", inputs: { system_id: "sys-san" }, model, plumbingEdition: "2021" });
    if (!r.ok) throw new Error(r.reason);
    return { run: r.run, sizing: r.run.detail as PipeSystemSizing };
  };

  it("has drains stored a hair under the 1/4 in per ft they were laid at", () => {
    const under = elementsOfKind(model.elements, "run_segment").filter((s) => s.systemId === "sys-san" && slopeInPerFt(s) < 0.25 && slopeInPerFt(s) > 0.2499);
    expect(under.length).toBeGreaterThan(0);
  });

  it("sizes with no error: nothing beyond the table, nothing told to go up", () => {
    const { run, sizing } = size();
    expect(run.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(sizing.findings.filter((f) => f.code === "no_size_fits" || f.code === "undersized_pipe")).toEqual([]);
    expect(sizing.proposals.filter((p) => p.change === "up")).toEqual([]);
  });

  it("the typical 1BR unit's template keeps its water closet's 3 in. waste connection, and the stack is 3 in.", () => {
    const lp = model.elements["lp-typical-unit-201-san"];
    if (lp?.kind !== "load_point") throw new Error("lp-typical-unit-201-san is missing");
    expect(resolveLoadTemplate(model.elements, "UNIT-1BR", { service: "sanitary" })?.bag).toEqual({ dfu: 6, sizes: { w: '3"' } });
    expect(loadPointQuantities(model.elements, lp)).toMatchObject({ dfu: 6, sizes: { w: '3"' } });
    expect(loadTemplateNames(model.elements, "UNIT-1BR", "sanitary")).toContain("Water closet waste");

    const { sizing } = size();
    // 2 water closets and 2 lavatories on each floor (10 DFU each) and the kitchen sink's 2.
    expect(sizing.totalLoad).toBe(22);
    const stack = sizing.proposals.filter((p) => p.segmentId.startsWith("san-stack-"));
    expect(stack.length).toBeGreaterThan(0);
    expect(stack.map((p) => [p.proposedIn, p.change])).toEqual(stack.map(() => [3, "same"]));
  });

  it("the live block on sheet P-102 passes", () => {
    const block = model.elements["calc-sanitary-sizing"];
    expect(block).toBeDefined();
    const spec = sanitarySizingSpec(model, { subjectId: asElementId("sys-san") });
    if ("refused" in spec) throw new Error(spec.refused);
    expect(spec.template).toBe(SANITARY_SIZING_TEMPLATE_ID);
    const evaluated = evaluateCalcSheet(model, spec, { tables: { table: () => null }, limits: {} });
    if ("refused" in evaluated) throw new Error(evaluated.refused);
    expect(evaluated.missing).toEqual([]);
    // The UNIT-1BR load points are unhosted rows in Showcase, so none is counted on this system's pipe.
    expect(evaluated.values).toMatchObject({ dfu: 22, typical_units: 0, min_below_wc: 3, undersized: 0, beyond_table: 0, passes: 1 });
  });

  it("a level drain fails the sheet even when every pipe is large enough", () => {
    const segment = elementsOfKind(model.elements, "run_segment").find((s) => s.systemId === "sys-san" && slopeInPerFt(s) > 0.2499 && slopeInPerFt(s) < 0.25);
    if (!segment) throw new Error("Showcase has no sloped header");
    const level = { ...segment, end: { ...segment.end, z: segment.start.z } };
    const changed = { ...model, elements: { ...model.elements, [segment.id]: level } };
    const spec = sanitarySizingSpec(changed, { subjectId: asElementId("sys-san") });
    if ("refused" in spec) throw new Error(spec.refused);
    const evaluated = evaluateCalcSheet(changed, spec, { tables: { table: () => null }, limits: {} });
    if ("refused" in evaluated) throw new Error(evaluated.refused);
    expect(evaluated.values).toMatchObject({ undersized: 0, beyond_table: 0, level_drains: 1, passes: 0 });
  });

  it("control: the block refuses a system that isn't sanitary", () => {
    const water = elementsOfKind(model.elements, "mep_system").find((s) => s.systemKind === "domestic_cold_water");
    if (!water) throw new Error("Showcase has no cold water system");
    expect(sanitarySizingSpec(model, { subjectId: water.id })).toEqual({ refused: "Sanitary drain sizing needs a sanitary pipe system" });
  });
});
