/**
 * @jest-environment node
 *
 * A physical product no class takes comes in as a box of its size (`ObjectClassIfc.takesUnclassed`). One with no
 * size that can be read has no box: it stays on the linked model with a plain reason, and the import goes on. A
 * reader's box that isn't numbers (NaN, infinite) counts as no size, not as a box to build or a rule that failed.
 *
 * Fails before: a box of NaN or infinite numbers went on into the part rule, which came out with a box of NaN
 * size, or with "the parts as boxes rule failed on it".
 */
import { DEFAULT_SETTINGS, asElementId, asRevision, planIfcImport, type ImportPoint, type ImportProduct, type ImportSource, type ModelState } from "@permitzip/bim-kernel";

const model = {
  modelId: "unclassed-no-size",
  revision: asRevision(1),
  elements: { L1: { id: asElementId("L1"), kind: "level" as const, version: 1, authoredRev: {}, name: "Level 1", elevationMm: 0 } },
  connections: [],
  settings: DEFAULT_SETTINGS,
} as ModelState;

const pt = (x: number, y: number, z: number): ImportPoint => ({ x, y, z });

function member(sourceId: string, geometry: ImportProduct["geometry"]): ImportProduct {
  return {
    sourceId,
    entity: "IfcMember",
    physical: true,
    predefinedType: "MULLION",
    objectType: null,
    name: "Mullion",
    longName: null,
    tag: null,
    storeyId: "S1",
    typeId: null,
    typeName: null,
    hostId: null,
    groupIds: [],
    geometry,
    properties: {},
    overall: { width: null, height: null },
    material: null,
    ports: [],
  };
}

const plan = (products: readonly ImportProduct[]) => {
  const source: ImportSource = { id: "v1", label: "No size", disciplines: ["architecture"], storeys: [{ sourceId: "S1", name: "Level 1", elevationMm: 0 }], groups: [], products, unreadable: [] };
  return planIfcImport(source, { model, referenceId: "ref", sourceKey: "ns" });
};

describe("importing a product no class takes, with no size that can be read", () => {
  it.each([
    ["no box at all", { extrusions: [], bounds: null, unread: null }, "its size couldn't be read"],
    ["a shape the reader couldn't read", { extrusions: [], bounds: null, unread: "a curved outline" }, "its shape is a curved outline"],
    ["a box of NaN", { extrusions: [], bounds: { min: pt(0, 0, 0), max: pt(Number.NaN, 100, 3000) }, unread: null }, "its size couldn't be read"],
    ["an infinite box", { extrusions: [], bounds: { min: pt(0, 0, -Infinity), max: pt(50, 150, 3000) }, unread: null }, "its size couldn't be read"],
    ["a point", { extrusions: [], bounds: { min: pt(10, 10, 0), max: pt(10, 10, 0) }, unread: null }, "it has no size"],
  ] as const)("%s: stays linked with a plain reason", (_what, geometry, reason) => {
    const { records, report } = plan([member("m-1", geometry)]);
    expect(records.filter((r) => r.kind === "part" || r.kind === "part_type")).toEqual([]);
    expect(report.classes.find((c) => c.classId === "gen.generic_model")).toEqual({ classId: "gen.generic_model", label: "Generic models", converted: 0, linked: [{ reason, count: 1 }] });
  });

  it.each([
    ["it fills under half of its box", 0.49 * 50 * 150 * 3000, "it fills less than half of the box around it, so a box would misstate it"],
    ["how full its box is isn't known", undefined, "how much of the box around it is solid couldn't be read, so a box might misstate it"],
    ["how full its box is isn't a number", Number.NaN, "how much of the box around it is solid couldn't be read, so a box might misstate it"],
  ] as const)("%s: stays linked with that reason", (_what, solidMm3, reason) => {
    const { records, report } = plan([member("m-1", { extrusions: [], bounds: { min: pt(0, 0, 0), max: pt(50, 150, 3000) }, unread: null, ...(solidMm3 !== undefined ? { solidMm3 } : {}) })]);
    expect(records.filter((r) => r.kind === "part" || r.kind === "part_type")).toEqual([]);
    expect(report.classes.find((c) => c.classId === "gen.generic_model")?.linked).toEqual([{ reason, count: 1 }]);
  });

  it("the rest of the file still comes in", () => {
    const sized = member("m-2", { extrusions: [], bounds: { min: pt(0, 0, 0), max: pt(50, 150, 3000) }, unread: null, solidMm3: 50 * 150 * 3000 });
    const { records, report } = plan([member("m-1", { extrusions: [], bounds: { min: pt(0, 0, 0), max: pt(Number.NaN, 1, 1) }, unread: null }), sized]);
    expect(records.filter((r) => r.kind === "part")).toHaveLength(1);
    expect(report.classes.find((c) => c.classId === "gen.generic_model")).toMatchObject({ converted: 1, linked: [{ reason: "its size couldn't be read", count: 1 }] });
  });
});
