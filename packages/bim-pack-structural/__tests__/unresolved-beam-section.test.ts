import type { BimElement, ModelState } from "@permitzip/bim-kernel/types";
import { STEEL_BEAM_BODY } from "../src/bodies";
import { frameOf } from "../src/frame";
import { beamSectionUnresolved } from "../src/lint";
import { BEAM_SECTION_UNRESOLVED_RULE } from "../src/pack";
import { BEAM_TYPE, twoBayFrame } from "./two-bay-frame";

const beam = {
  id: "sample",
  kind: "beam",
  classId: "struct.beam_steel",
  sectionName: "SYNTHETIC-UNKNOWN-260x310",
  start: { x: 0, y: 0 },
  end: { x: 6000, y: 0 },
  levelId: "L1",
} as unknown as BimElement;

const model = {
  elements: { sample: beam, L1: { id: "L1", kind: "level", name: "Level 1" } },
} as unknown as ModelState;

describe("unresolved steel beam sections", () => {
  it("omits clash geometry instead of guessing section dimensions", () => {
    const solids = STEEL_BEAM_BODY.solids(beam, { elements: model.elements, floorMm: 0 });
    expect(solids).toEqual([]);
  });

  it("warns with the beam and unresolved section name", () => {
    expect(beamSectionUnresolved(model, beam)).toMatchObject({
      rule: "struct.beam_section_unresolved",
      severity: "warning",
      elementIds: ["sample"],
      message: expect.stringContaining('SYNTHETIC-UNKNOWN-260x310'),
    });
  });

  it("emits the warning from the registered pack lint rule", () => {
    const emit = jest.fn();
    BEAM_SECTION_UNRESOLVED_RULE.run({ model, emit } as never, beam);
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({
      fix: { tool: "bim_set_element", hint: expect.stringContaining("struct.section") },
      rule: "struct.beam_section_unresolved",
      severity: "warning",
      elementIds: ["sample"],
      message: expect.stringContaining("SYNTHETIC-UNKNOWN-260x310"),
    }));
  });

  it.each(["instance", "type"])("rejects a stale W16X26 when the %s section is unknown", (source) => {
    const unknown = "UNKNOWN-SECTION";
    const frame = twoBayFrame({ beamSection: source === "type" ? unknown : "W14X22" });
    const original = frame.elements.B1;
    if (original?.kind !== "beam") throw new Error("missing B1");
    const member = source === "type" ? original : { ...original, values: { ...original.values, "struct.section": unknown } };
    const current = { ...frame, elements: { ...frame.elements, B1: member } };

    expect(frameOf(current).beams.find((b) => b.id === "B1")).toMatchObject({ sectionName: unknown, section: null });
    expect(STEEL_BEAM_BODY.solids(member, { elements: current.elements, floorMm: 0 })).toEqual([]);
    expect(beamSectionUnresolved(current, member)).toMatchObject({ elementIds: ["B1"], message: expect.stringContaining(unknown) });
  });

  it.each(["instance", "type"])("keeps a numeric %s section unresolved despite the legacy W16X26", (source) => {
    const frame = twoBayFrame();
    const member = frame.elements.B1;
    const type = frame.elements[BEAM_TYPE];
    if (member?.kind !== "beam" || type?.kind !== "element_type") throw new Error("missing beam or type");
    const owner = source === "instance" ? member : type;
    const changed = { ...owner, values: { ...owner.values, "struct.section": 42 } };
    const current = { ...frame, elements: { ...frame.elements, [owner.id]: changed } };
    const beamToCheck = current.elements.B1;
    if (beamToCheck?.kind !== "beam") throw new Error("missing B1");

    expect(frameOf(current).beams.find((b) => b.id === "B1")?.section).toBeNull();
    expect(STEEL_BEAM_BODY.solids(beamToCheck, { elements: current.elements, floorMm: 0 })).toEqual([]);
    expect(beamSectionUnresolved(current, beamToCheck)).toMatchObject({ elementIds: ["B1"] });
  });

  it("uses the resolved type depth even when the legacy name is unknown", () => {
    const frame = twoBayFrame({ beamSection: "W14X22" });
    const original = frame.elements.B1;
    if (original?.kind !== "beam") throw new Error("missing B1");
    const member = { ...original, sectionName: "UNKNOWN-LEGACY" };
    const current = { ...frame, elements: { ...frame.elements, B1: member } };
    const shape = STEEL_BEAM_BODY.solids(member, { elements: current.elements, floorMm: 0 })?.[0]?.shape;

    if (shape?.form !== "prisms") throw new Error("expected a wide-flange beam");
    expect(shape.blocks[2]?.z0).toBeCloseTo(-13.7 * 25.4);
    expect(beamSectionUnresolved(current, member)).toBeNull();
  });

  it("keeps catalogue sections' normal clash body", () => {
    const known = { ...beam, sectionName: "W14X22" } as BimElement;
    const solids = STEEL_BEAM_BODY.solids(known, { elements: { ...model.elements, sample: known }, floorMm: 0 });
    const shape = solids?.[0]?.shape;
    expect(shape?.form).toBe("prisms");
    if (shape?.form === "prisms") expect(shape.blocks).toHaveLength(3);
    expect(beamSectionUnresolved({ ...model, elements: { ...model.elements, sample: known } }, known)).toBeNull();
  });
});
