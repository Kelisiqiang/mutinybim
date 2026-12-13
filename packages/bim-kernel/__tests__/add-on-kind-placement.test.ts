/**
 * @jest-environment node
 *
 * Idea #254 from Mike's idea bank: a later step can change an element an
 * add-on made. `set_element_placement` on a stair was refused ("types,
 * placements and locks are for walls, …"), so the only fix for a stair drawn
 * with the wrong run was delete and create under the same id. It now places
 * the record again through the kind's own `create.make`, so the add-on's
 * rules check the move as they check a new stair, and the id stays.
 */
import { asRailing, asRoof, asStair, railingPath, stairGeometry } from "@permitzip/bim-pack-architecture";
import type { BimElement } from "../src";
import { element, Log, twoLevels } from "./a13a-fixtures";

const line = (start: { x: number; y: number }, end: { x: number; y: number }) => ({ kind: "line" as const, levelId: "L1", start, end, startOffsetMm: 0, endOffsetMm: 0, lateral: "center" as const, vertical: "bottom" as const });

function withStair() {
  const m = twoLevels();
  m.ok({ type: "create_element", elementId: "repro-stair", kind: "architecture.stair", levelId: "L1", size: { widthMm: 1200 }, values: { "architecture.risers": 24 }, placement: { kind: "line", start: { x: 0, y: 0 }, end: { x: 6160, y: 0 } } });
  return m;
}

describe("set_element_placement on an add-on kind", () => {
  it("moves a stair through the add-on's own rules, keeping its id, width and values", () => {
    const m = withStair();
    const before = element(m.head, "repro-stair");
    m.ok({ type: "set_element_placement", elementId: "repro-stair", placement: line({ x: 1000, y: 2000 }, { x: 1000, y: 8440 }) });
    const after = element(m.head, "repro-stair");
    const stair = asStair(after);
    expect(stair).toMatchObject({ id: "repro-stair", start: { x: 1000, y: 2000 }, end: { x: 1000, y: 8440 }, widthMm: 1200, risers: 24 });
    expect(after.version).toBeGreaterThan(before.version);
    expect(stair && stairGeometry(stair, m.head.elements)?.risers).toBe(24);
  });

  it("runs the add-on's checks: a run too short for its treads is stretched as on create", () => {
    const m = withStair();
    m.ok({ type: "set_element_placement", elementId: "repro-stair", placement: line({ x: 0, y: 0 }, { x: 2000, y: 0 }) });
    const stair = asStair(element(m.head, "repro-stair"));
    const g = stair && stairGeometry(stair, m.head.elements);
    expect(g?.treadMm).toBeGreaterThanOrEqual(240);
    expect(stair?.end.x).toBeGreaterThan(2000);
  });

  it("refuses what the add-on does not take, in words", () => {
    const m = withStair();
    expect(m.refused({ type: "set_element_placement", elementId: "repro-stair", placement: { kind: "area", levelId: "L1", outline: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], offsetMm: 0, vertical: "bottom" } })).toBe("A stair is placed as a line, not an area");
    expect(m.refused({ type: "set_element_placement", elementId: "repro-stair", placement: line({ x: 0, y: 0 }, { x: 6160, y: 0 }), heightMm: 3000 })).toBe(
      "A stair's height, offsets and slope are set by the add-on that defines it; give only its level and plan points here",
    );
    expect(m.refused({ type: "set_element_placement", elementId: "repro-stair", placement: { ...line({ x: 0, y: 0 }, { x: 6160, y: 0 }), levelId: "L2" } })).toMatch(/rises to the level above/);
    expect(asStair(element(m.head, "repro-stair"))?.end).toEqual({ x: 6160, y: 0 });
  });

  it("keeps the stair's group and phases: a move is not a new element", () => {
    const m = withStair();
    m.ok({ type: "create_group", groupId: "g-core", name: "Core" });
    m.ok({ type: "assign_elements_to_group", ids: ["repro-stair"], groupId: "g-core" });
    m.ok({ type: "create_phase", phaseId: "ph-new", name: "New" });
    m.ok({ type: "create_phase", phaseId: "ph-later", name: "Later" });
    m.ok({ type: "set_element_phases", ids: ["repro-stair"], phaseCreated: "ph-new", phaseDemolished: "ph-later" });
    m.ok({ type: "set_element_placement", elementId: "repro-stair", placement: line({ x: 1000, y: 2000 }, { x: 1000, y: 8440 }) });
    expect(element(m.head, "repro-stair")).toMatchObject({ start: { x: 1000, y: 2000 }, groupId: "g-core", phaseCreated: "ph-new", phaseDemolished: "ph-later" });
  });

  it("keeps settings an IFC import stored on the record itself, not in its values", () => {
    // As ROOF_IMPORT_RULE and STAIR_IMPORT_RULE write them: flat fields, no creation values.
    const stamp = { version: 0, authoredRev: {}, provenance: { ifcGlobalId: "0Imported00000000000001", source: "ifc" } };
    const stair = { ...stamp, id: "ifc-stair", kind: "architecture.stair", levelId: "L1", partition: { level: "Level 1", zone: "*", discipline: "architecture" }, start: { x: 0, y: 0 }, end: { x: 6440, y: 0 }, widthMm: 1100, risers: 24 };
    const roof = { ...stamp, id: "ifc-roof", kind: "architecture.roof", levelId: "L2", partition: { level: "Level 2", zone: "*", discipline: "architecture" }, outline: [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 4000 }, { x: 0, y: 4000 }], thicknessMm: 300, baseOffsetMm: 1500 };
    const start = twoLevels().head;
    const m = new Log({ ...start, elements: { ...start.elements, "ifc-stair": stair as unknown as BimElement, "ifc-roof": roof as unknown as BimElement } });

    m.ok({ type: "set_element_placement", elementId: "ifc-stair", placement: line({ x: 0, y: 3000 }, { x: 6440, y: 3000 }) });
    const moved = asStair(element(m.head, "ifc-stair"));
    expect(moved).toMatchObject({ start: { x: 0, y: 3000 }, widthMm: 1100, risers: 24 });
    expect(moved && stairGeometry(moved, m.head.elements)?.risers).toBe(24);

    const outline = [{ x: 1000, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 4000 }, { x: 1000, y: 4000 }];
    m.ok({ type: "set_element_placement", elementId: "ifc-roof", placement: { kind: "area", levelId: "L2", outline, offsetMm: 0, vertical: "bottom" } });
    expect(asRoof(element(m.head, "ifc-roof"))).toMatchObject({ outline, thicknessMm: 300, baseOffsetMm: 1500 });
    for (const id of ["ifc-stair", "ifc-roof"]) expect(element(m.head, id)).toMatchObject({ provenance: stamp.provenance });
  });
  it("refuses a level that isn't one before the add-on draws anything", () => {
    const m = twoLevels();
    const outline = [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 4000 }, { x: 0, y: 4000 }];
    m.ok({ type: "create_element", elementId: "roof-1", kind: "architecture.roof", levelId: "L2", placement: { kind: "area", outline } });
    const area = (levelId: string) => ({ type: "set_element_placement", elementId: "roof-1", placement: { kind: "area", levelId, outline, offsetMm: 0, vertical: "bottom" } });
    expect(m.refused(area("L9"))).toBe("A roof can't be placed on L9: it isn't a level in this model");
    expect(m.refused(area("roof-1"))).toBe("A roof can't be placed on roof-1: it isn't a level in this model");
    expect(element(m.head, "roof-1")).toMatchObject({ levelId: "L2" });
  });
  it("moves a railing drawn through several points as a whole", () => {
    const m = twoLevels();
    const path = "0,0;0,-1000;3000,-1000;3000,0";
    m.ok({ type: "create_element", elementId: "rail-1", kind: "architecture.railing", levelId: "L1", placement: { kind: "line", start: { x: 0, y: 0 }, end: { x: 3000, y: 0 } }, values: { "architecture.railing_path": path } });
    const pathOf = () => railingPath(asRailing(element(m.head, "rail-1"))!);

    m.ok({ type: "set_element_placement", elementId: "rail-1", placement: line({ x: 1000, y: 2000 }, { x: 4000, y: 2000 }) });
    expect(pathOf()).toEqual([{ x: 1000, y: 2000 }, { x: 1000, y: 1000 }, { x: 4000, y: 1000 }, { x: 4000, y: 2000 }]);
    expect(asRailing(element(m.head, "rail-1"))).toMatchObject({ start: { x: 1000, y: 2000 }, end: { x: 4000, y: 2000 } });

    m.ok({ type: "set_element_placement", elementId: "rail-1", placement: line({ x: 0, y: 0 }, { x: 0, y: 3000 }) });
    expect(pathOf()).toEqual([{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 3000 }, { x: 0, y: 3000 }]);

    expect(m.refused({ type: "set_element_placement", elementId: "rail-1", placement: line({ x: 0, y: 0 }, { x: 0, y: 5000 }) })).toBe(
      "A railing drawn through several points moves as a whole: give a start and end 3000 mm apart, as its ends are now, or draw it again",
    );
    expect(pathOf()[3]).toEqual({ x: 0, y: 3000 });
  });
});
