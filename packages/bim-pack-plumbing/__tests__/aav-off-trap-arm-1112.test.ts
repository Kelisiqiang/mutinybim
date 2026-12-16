/**
 * @jest-environment node
 *
 * #1112: an air admittance valve could not be joined to the trap arm it vents.
 * A vent run branching off the sanitary trap arm was refused ("branch it on
 * that system"), and a sanitary run ending on the valve's vent connector is
 * (rightly) refused, so the valve's inlet stayed open and the trap unvented.
 *
 * The plumbing add-on now names the drains a vent may take off (a
 * `SERVICE_BRANCH_POINT` row), so the kernel's own `route_run` places the
 * takeoff on the trap arm and the short vent riser up into the valve.
 */
import { DEFAULT_SETTINGS, elementsOfKind, executeCommand, openEndsOf, runNeighbours, validateModel, withUpgradePolicy, type Command, type DiagramNode, type MepSystem, type ModelState, type PartTypeDefinition, type RunSize } from "@permitzip/bim-kernel";
import { builtinCalcRegistry } from "@permitzip/bim-calc";
import type { PipeSystemSizing } from "../src";
import { checkTrapVenting } from "../src/checks/venting";
import { plumbingTrees } from "../src/diagrams/plumbing-topology";

const IN = 25.4;
const FT = 304.8;
const PVC = (inches: number): RunSize => ({ shape: "pipe", nominalMm: inches * IN, material: "pvc" });
const SAN = { id: "san-1", kind: "sanitary" as const, name: "Sanitary" };
const VENT = { id: "vent-1", kind: "vent" as const, name: "Vent" };

/** An island sink: a waste outlet and no vent port of its own. */
const SINK: PartTypeDefinition = {
  familyName: "Kitchen sink",
  typeName: "Island",
  category: "plumbing_fixture",
  typeParams: [{ name: "dfu", label: "DFU", kind: "number", unit: "none" }],
  typeValues: { dfu: 2 },
  instanceParams: [],
  tagFields: ["mark"],
  connectors: [{ id: "waste", label: "Waste", domain: "pipe", systemKind: "sanitary", position: [0, 0, 0], direction: [0, 0, -1], shape: "round", diameter: 2 * IN, flowDirection: "out" }],
  geometry: [{ kind: "box", center: [0, 0, 100], size: [600, 450, 200] }],
  symbol: [{ kind: "rect", center: [0, 0], size: [600, 450] }],
  source: { kind: "builtin", libraryVersion: "test" },
};

const AAV: PartTypeDefinition = {
  familyName: "Air Admittance Valve",
  typeName: "2 in.",
  category: "generic",
  typeParams: [],
  typeValues: {},
  instanceParams: [],
  tagFields: ["mark"],
  connectors: [{ id: "vent_in", label: "Vent inlet", domain: "pipe", systemKind: "vent", position: [0, 0, 0], direction: [0, 0, -1], shape: "round", diameter: 2 * IN, flowDirection: "in" }],
  geometry: [{ kind: "box", center: [0, 0, 40], size: [80, 80, 80] }],
  symbol: [{ kind: "circle", center: [0, 0], radius: 40 }],
  source: { kind: "builtin", libraryVersion: "test" },
};

/** Every peer reads this release's routing (top and bottom takeoffs). */
const run = (model: ModelState, command: Command) => withUpgradePolicy(() => true, () => executeCommand(model, command));

function commit(model: ModelState, command: Command): ModelState {
  const result = run(model, command);
  if (!result.ok) throw new Error(`${command.type}: ${result.error.message}`);
  return result.model;
}

/** A sink whose 2 in. trap arm runs 6 ft east, 18 in. below the sink, and a valve 12 in. above the arm, 2 ft along it. */
function sinkAndValve(): ModelState {
  let m: ModelState = { modelId: "aav-1112", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  m = commit(m, { type: "create_level", levelId: "lvl-1", name: "Level 1", elevationMm: 0 });
  m = commit(m, { type: "place_part", partId: "sink-1", typeId: "pt-sink", partType: SINK, levelId: "lvl-1", position: { x: 0, y: 0 }, offsetMm: 3 * FT, rotationDeg: 0, mark: "KS-1", values: {} });
  m = commit(m, { type: "route_run", idPrefix: "arm", levelId: "lvl-1", domain: "pipe", size: PVC(2), elevationMm: 1.5 * FT, system: SAN, from: { kind: "part", partId: "sink-1", connectorId: "waste" }, points: [{ x: 0, y: 0, elevationMm: 1.5 * FT }, { x: 6 * FT, y: 0 }] });
  m = commit(m, { type: "place_part", partId: "aav-1", typeId: "pt-aav", partType: AAV, levelId: "lvl-1", position: { x: 2 * FT, y: 0 }, offsetMm: 2.5 * FT, rotationDeg: 0, mark: "AAV-1", values: {} });
  return m;
}

const trapArm = (m: ModelState): string => {
  const seg = elementsOfKind(m.elements, "run_segment").find((s) => s.id.startsWith("arm-") && Math.abs(s.end.x - s.start.x) > 3 * FT);
  if (!seg) throw new Error("no trap arm");
  return seg.id;
};
const ventRiser = (m: ModelState, system: typeof SAN | typeof VENT): Command => ({
  type: "route_run", idPrefix: "aav", levelId: "lvl-1", domain: "pipe", size: PVC(2), elevationMm: 2 * FT, system, points: [],
  from: { kind: "run_branch", segmentId: trapArm(m), face: "top" }, to: { kind: "part", partId: "aav-1", connectorId: "vent_in" },
});
const unventedTraps = (m: ModelState) => checkTrapVenting(m).filter((f) => f.code === "unvented_fixture_trap").map((f) => f.anchorId);
const openOn = (m: ModelState, id: string) => openEndsOf(m.elements).filter((e) => e.elementId === id).map((e) => e.port);

const sizing = (m: ModelState, systemId: string): PipeSystemSizing => {
  const r = builtinCalcRegistry().run({ calc: "plumbing.size_system", inputs: { system_id: systemId }, model: m, state: "VA" });
  if (!r.ok) throw new Error(r.reason);
  return r.run.detail as PipeSystemSizing;
};
/** The riser of a system, as indented names. */
const riser = (m: ModelState, systemId: string): string[] => {
  const walk = (n: DiagramNode, depth: number): string[] => [`${"  ".repeat(depth)}${n.name}`, ...n.children.flatMap((c) => walk(c, depth + 1))];
  return plumbingTrees(m.elements, m.elements[systemId] as MepSystem).flatMap((t) => walk(t.root, 0));
};

describe("an air admittance valve joins the trap arm it vents (#1112)", () => {
  it("before the vent riser: the valve's inlet is open and the sink's trap is unvented", () => {
    const m = sinkAndValve();
    expect(openOn(m, "aav-1")).toEqual(["vent_in"]);
    expect(unventedTraps(m)).toEqual(["sink-1"]);
  });

  it("a vent run branches off the top of the sanitary trap arm and ends on the valve", () => {
    const before = sinkAndValve();
    const m = commit(before, ventRiser(before, VENT));
    const takeoff = m.elements["aav-f1"];
    expect(takeoff).toMatchObject({ kind: "run_fitting", systemId: "vent-1", host: { segmentId: trapArm(m), face: "top" } });
    expect(m.elements["aav-s1"]).toMatchObject({ kind: "run_segment", systemId: "vent-1", links: { start: { elementId: "aav-f1", port: "branch" }, end: { elementId: "aav-1", port: "vent_in" } } });
    // The trap arm stays one sanitary pipe; it now carries the takeoff.
    expect(m.elements[trapArm(m)]).toMatchObject({ systemId: "san-1", branches: ["aav-f1"] });
    expect(validateModel(m)).toEqual([]);
    expect(openOn(m, "aav-1")).toEqual([]);
    expect(unventedTraps(m)).toEqual([]);
  });

  it("still refuses a sanitary run ending on the valve's vent connector", () => {
    const m = sinkAndValve();
    const r = run(m, ventRiser(m, SAN));
    expect(r).toMatchObject({ ok: false, error: { code: "profile_incompatible", message: expect.stringMatching(/vent inlet is vent; this run is Sanitary/) } });
  });

  it("still refuses a branch of a service that names no trunk of that kind: cold water off the trap arm", () => {
    const m = sinkAndValve();
    const r = run(m, { type: "route_run", idPrefix: "cw", levelId: "lvl-1", domain: "pipe", size: { shape: "pipe", nominalMm: 0.5 * IN, material: "copper" }, elevationMm: 1.5 * FT, system: { id: "cw-1", kind: "domestic_cold_water" }, from: { kind: "run_branch", segmentId: trapArm(m) }, points: [{ x: 3 * FT, y: 0 }, { x: 3 * FT, y: 3 * FT }] });
    expect(r).toMatchObject({ ok: false, error: { code: "profile_incompatible", message: expect.stringMatching(/is on Sanitary; branch it on that system/) } });
  });

  it("still refuses a drain branching off a vent: the allowance runs one way", () => {
    let m = sinkAndValve();
    m = commit(m, { type: "route_run", idPrefix: "vh", levelId: "lvl-1", domain: "pipe", size: PVC(2), elevationMm: 8 * FT, system: VENT, points: [{ x: 0, y: 5 * FT }, { x: 10 * FT, y: 5 * FT }] });
    const r = run(m, { type: "route_run", idPrefix: "d2", levelId: "lvl-1", domain: "pipe", size: PVC(2), elevationMm: 8 * FT, system: SAN, from: { kind: "run_branch", segmentId: "vh-s1" }, points: [{ x: 5 * FT, y: 5 * FT }, { x: 5 * FT, y: 8 * FT }] });
    expect(r).toMatchObject({ ok: false, error: { code: "profile_incompatible", message: expect.stringMatching(/is on Vent; branch it on that system/) } });
  });

  describe("each system's readers stop at the takeoff; vent readers follow it onto the drain", () => {
    const before = sinkAndValve();
    const m = commit(before, ventRiser(before, VENT));

    it("the run graph keeps the vent off the drain's walk unless a reader asks to cross", () => {
      expect(runNeighbours(m.elements, trapArm(m))).not.toContain("aav-f1");
      expect(runNeighbours(m.elements, "aav-f1")).toEqual(["aav-s1"]);
      expect(runNeighbours(m.elements, trapArm(m), { acrossSystems: true })).toContain("aav-f1");
      expect(runNeighbours(m.elements, "aav-f1", { acrossSystems: true })).toEqual(["aav-s1", trapArm(m)]);
    });

    it("drain sizing is what it was: the vent riser is not sized as a drain", () => {
      expect(sizing(m, "san-1").proposals).toEqual(sizing(before, "san-1").proposals);
      expect(sizing(m, "san-1").totalLoad).toBe(2);
    });

    it("vent sizing reads the 2 DFU the valve's riser vents (906.2: half the drain, 1-1/4 in. least)", () => {
      const vent = sizing(m, "vent-1");
      expect(vent.totalLoad).toBe(2);
      expect(vent.proposals).toEqual([expect.objectContaining({ segmentId: "aav-s1", role: "branch_vent", proposedIn: 1.25, carries: expect.stringMatching(/^2 DFU vented/) })]);
    });

    it("the vent riser starts at the valve and ends on the drain; the sanitary riser is unchanged", () => {
      expect(riser(m, "vent-1")).toEqual(["AAV-1", "  TO DRAIN"]);
      expect(riser(m, "vent-1").join(" ")).not.toMatch(/NO SOURCE CONNECTED|OPEN END/);
      expect(riser(m, "san-1")).toEqual(riser(before, "san-1"));
    });
  });
});
