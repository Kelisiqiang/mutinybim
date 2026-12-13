/** @jest-environment node */
import { readStep } from "@permitzip/bim-ifc";
import { BRIDGE_DEMO_SCENARIOS, bridgeDemoText, runBridgeDemo } from "../examples/viaduct-demo";
import { BRIDGE_LINT } from "../src";

describe("curved viaduct CLI demo", () => {
  const report = runBridgeDemo();

  it("starts from a clean 3-span curved viaduct baseline with zero lint findings", () => {
    expect(report.baselineFindings).toEqual([]);
    expect(report.summary.deckSegmentCount).toBe(3);
    expect(report.summary.substructureCount).toBe(4);
    expect(report.summary.pileCount).toBe(4);
    expect(report.summary.bearingCount).toBe(4);
    expect(report.summary.tendonCount).toBe(2);
    expect(report.pileSchedule).toHaveLength(4);
    expect(report.bearingSchedule).toHaveLength(4);
  });

  it("has one defect scenario covering every bridge.* lint rule", () => {
    expect(BRIDGE_DEMO_SCENARIOS.map((s) => s.rule).sort()).toEqual(Object.values(BRIDGE_LINT).sort());
  });

  it.each(report.steps.map((s) => [s.expected, s]))("%s: catches the exact defect scenario", (rule, step) => {
    const s = step as (typeof report.steps)[number];
    expect(s.found.map((f) => f.rule)).toEqual([rule]);
    expect(s.found[0]!.message).toContain(s.expectedToken);
  });

  it("exports valid IFC 4.3 IfcBridge STEP text and formats the plain-text summary", () => {
    const step = readStep(report.ifcText);
    const types = new Set([...step.entities.values()].map((e) => e.type));
    expect(types.has("IFCBRIDGE")).toBe(true);
    expect(types.has("IFCALIGNMENT")).toBe(true);
    expect(types.has("IFCPILE")).toBe(true);
    expect(types.has("IFCBEARING")).toBe(true);
    expect(types.has("IFCTENDON")).toBe(true);

    const text = bridgeDemoText(report);
    expect(text).toContain(`${report.steps.length} of ${report.steps.length} viaduct defects were each caught by their exact bridge check.`);
  });
});
