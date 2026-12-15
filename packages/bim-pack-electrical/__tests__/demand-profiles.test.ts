/**
 * @jest-environment node
 *
 * Demand profiles in the Electrical add-on (#1098): the NEC profile gives the
 * same rows as `demandLoad` for the same inventory, the same loads at every
 * node of the reference building, the occupancy and optional-method rule sets
 * are registered under stable ids, and a read can ask for them.
 */
import { NEC_EDITIONS, NEC_LIGHTING_OCCUPANCIES, evaluateDemandProfile, necDemandProfile, necDwellingOptionalProfile, necEdition } from "@permitzip/bim-calc";
import { ELECTRICAL_SCRIPT_READS, ElectricalLoadEngine, demandLoad, necElectricalRules, necRuleSets, necRulesFor, profileElectricalRules, resolveModelElectricalRules, type LoadClass } from "@permitzip/bim-pack-electrical";
import { Building, distributionType, loadType, referenceBuilding } from "../../bim-kernel/__tests__/fixtures/electrical-building";

type Load = { class: LoadClass; va: number; quantity: number; label: string; continuous?: boolean };
const load = (cls: LoadClass, va: number, quantity = 1, continuous?: boolean): Load => ({ class: cls, va, quantity, label: `${cls} ${va}`, ...(continuous === undefined ? {} : { continuous }) });

const INVENTORIES: ReadonlyArray<readonly Load[]> = [
  [load("lighting", 2_500)],
  [load("lighting", 180_000), load("receptacle", 180, 400)],
  [load("receptacle", 9_999), load("other", 4_500, 1, true)],
  [load("kitchen", 20_000), load("kitchen", 1_000, 2)],
  [load("kitchen", 9_000), load("kitchen", 1_800), load("kitchen", 1_500), load("kitchen", 1_320), load("kitchen", 500, 3)],
  [load("heating", 9_000), load("cooling", 9_000)],
  [load("heating", 4_000), load("cooling", 9_000), load("motor", 2_000)],
  [load("heating", 12_000)],
  [load("cooling", 12_000), load("hvac", 24_000), load("hvac", 15_000), load("motor", 600)],
  [load("lighting", 20_000), load("receptacle", 30_000), load("kitchen", 12_000), load("kitchen", 8_000), load("kitchen", 5_000, 2), load("heating", 15_000), load("cooling", 10_000), load("motor", 5_000), load("hvac", 7_460), load("other", 2_000)],
];

describe("the NEC profile and demandLoad agree", () => {
  it.each(NEC_EDITIONS.flatMap((year) => NEC_LIGHTING_OCCUPANCIES.map((occupancy) => [year, occupancy] as const)))("NEC %s, %s occupancy", (year, occupancy) => {
    const nec = necEdition(year);
    for (const loads of INVENTORIES) {
      const calc = demandLoad(nec, { occupancy, voltage_v: 208, phases: 3, loads: [...loads] }).detail;
      const profile = evaluateDemandProfile(necDemandProfile(nec, occupancy), { loads });
      expect(profile.rows.map((r) => r.key)).toEqual(calc.rows.map((r) => r.key));
      for (const [i, row] of calc.rows.entries()) {
        const mine = profile.rows[i]!;
        expect(mine.units).toBe(row.units);
        expect(mine.connectedVa).toBeCloseTo(row.connectedVa, 6);
        expect(mine.demandVa).toBeCloseTo(row.demandVa, 6);
        expect(mine.continuousVa).toBeCloseTo(row.continuousVa, 6);
      }
      expect(profile.connectedVa).toBeCloseTo(calc.connectedVa, 6);
      expect(profile.demandVa).toBeCloseTo(calc.demandVa, 6);
      expect(profile.sizingVa).toBeCloseTo(calc.sizingVa, 6);
      expect(profile.omitted).toEqual(calc.omittedNoncoincident ? [calc.omittedNoncoincident] : []);
    }
  });
});

describe("the limits of a panel inventory", () => {
  const base = necDemandProfile(necEdition("2023"));
  const custom = (floorLargest: number) => ({
    ...base,
    lines: base.lines.map((line) => "rule" in line && line.rule.kind === "by_count"
      ? { ...line, rule: { ...line.rule, floorLargest, rows: [{ minUnits: 1, factor: 0.5 }] } }
      : line),
  });
  const loads = [1_000, 900, 800, 100].map((va) => load("kitchen", va));

  it("preserves largest-three evaluation for exact units and refuses a lossy panel adapter", () => {
    const profile = custom(3);
    expect(evaluateDemandProfile(profile, { loads }).demandVa).toBe(2_700);
    expect(() => profileElectricalRules("2023", profile)).toThrow(/kitchen.*largest 3.*2/);
  });

  it("supports a two-unit floor through a real panel with four distinct loads", () => {
    const b = new Building();
    b.place("panel", "panel208", { panel_name: "P" });
    for (const [i, item] of loads.entries()) {
      const elementId = b.place("unit-" + i, "kitchen", { load_va: item.va, load_class: item.class });
      b.ok({ type: "create_service_link", linkId: "branch-" + i, sourceId: "panel", members: [{ elementId }] });
    }
    const engine = new ElectricalLoadEngine(profileElectricalRules("2023", custom(2)));
    expect(engine.report(b.head, "panel")!.demand).toMatchObject({ connectedVa: 2_800, demandVa: 1_900 });
  });

  it("also refuses a per-unit minimum that would change after averaging", () => {
    const profile = { ...base, lines: base.lines.map((line) => line.key === "kitchen" ? { ...line, minUnitVa: 500 } : line) };
    expect(evaluateDemandProfile(profile, { loads }).demandVa).toBe(2_560);
    expect(() => profileElectricalRules("2023", profile)).toThrow(/kitchen.*per-unit minimum/);
  });
});

describe("the reference building through a profile", () => {
  const b = referenceBuilding();
  const coded = new ElectricalLoadEngine(necElectricalRules("2023"));
  const profiled = new ElectricalLoadEngine(profileElectricalRules("2023", necDemandProfile(necEdition("2023"))));

  it.each(["l1", "t1", "h1", "mdp"])("%s: the same demand, sizing and smallest device at every node", (id) => {
    const a = coded.report(b.head, id)!;
    const p = profiled.report(b.head, id)!;
    expect(p.demand.lines.map((l) => [l.key, l.units])).toEqual(a.demand.lines.map((l) => [l.key, l.units]));
    for (const [i, line] of a.demand.lines.entries()) {
      expect(p.demand.lines[i]!.connectedVa).toBeCloseTo(line.connectedVa, 6);
      expect(p.demand.lines[i]!.demandVa).toBeCloseTo(line.demandVa, 6);
    }
    expect(p.demand.demandVa).toBeCloseTo(a.demand.demandVa, 6);
    expect(p.demand.sizingVa).toBeCloseTo(a.demand.sizingVa, 6);
    expect(p.demand.minimumDeviceA).toBe(a.demand.minimumDeviceA);
    expect(p.demand.largestMotor?.adderVa).toBeCloseTo(a.demand.largestMotor?.adderVa ?? Number.NaN, 6);
  });

  it("the switchboard's kitchen demand comes from its own count, not its panels' demands", () => {
    // MDP: 13,620 VA of kitchen equipment, 4 units at 80% = 10,896, not 4,158 + 9,000.
    expect(profiled.report(b.head, "mdp")!.demand.lines.find((l) => l.key === "kitchen")!.demandVa).toBeCloseTo(10_896, 6);
  });
});

describe("registered rule sets", () => {
  it("keeps the plain edition ids first and adds one per occupancy and the optional dwelling method", () => {
    const ids = necRuleSets().map((r) => r.id);
    expect(ids.slice(0, 2)).toEqual(["nec-2020", "nec-2023"]);
    expect(ids).toEqual(expect.arrayContaining(["nec-2023-dwelling", "nec-2023-hospital", "nec-2023-hotel", "nec-2023-warehouse", "nec-2020-dwelling", "nec-2023-dwelling-optional", "nec-2020-dwelling-optional"]));
    expect(new Set(ids).size).toBe(ids.length);
    expect(necRuleSets()).toBe(necRuleSets());
  });

  it("labels the unverified method on every schedule that uses it, and says why in the notes", () => {
    const rules = necRulesFor("2023", { method: "dwelling_optional" });
    expect(rules.id).toBe("nec-2023-dwelling-optional");
    expect(rules.label).toBe("NEC 2023 220.82 optional method, one dwelling unit (UNVERIFIED)");
    expect(rules.placeholder).toBe(false);
    const out = rules.demand({ node: "MP", system: { lineToLine: 240, lineToNeutral: 120, phases: 1, wires: 3 }, loads: [{ label: "Range", loadClass: "other", va: 12_000, quantity: 1, continuous: false }, { label: "Heat pump", loadClass: "hvac", va: 5_800, quantity: 1, continuous: false }, { label: "Heat", loadClass: "heating", va: 9_600, quantity: 1, continuous: true }] });
    // General: 12,000 + 2 x 1,500 + 1,500 = 16,500 → 10,000 + 6,500 x 40% = 12,600. HVAC: 5,800 + 9,600 x 65% = 12,040.
    expect(out.demandVa).toBeCloseTo(12_600 + 12_040, 6);
    expect(out.sizingVa).toBeCloseTo(out.demandVa, 6);
    expect(out.minimumDeviceA).toBe(110);
    expect(out.notes.some((n) => n.includes("not yet checked against its source"))).toBe(true);
    expect(necDwellingOptionalProfile(necEdition("2023")).verification.status).toBe("unverified");
  });

  it("resolves the occupancy and the method a read asks for, and refuses a pair that can't apply", () => {
    const b = referenceBuilding();
    const pick = (choice: Parameters<typeof resolveModelElectricalRules>[2]) => resolveModelElectricalRules(b.head, "2023", choice);
    expect(pick({})).toMatchObject({ rules: { id: "nec-2023" }, source: "explicit" });
    expect(pick({ occupancy: "dwelling" })).toMatchObject({ rules: { id: "nec-2023-dwelling", label: "NEC 2023 Article 220 (dwelling lighting)" } });
    expect(pick({ occupancy: "other" })).toMatchObject({ rules: { id: "nec-2023" } });
    expect(pick({ method: "dwelling_optional" })).toMatchObject({ rules: { id: "nec-2023-dwelling-optional" } });
    expect(pick({ method: "dwelling_optional", occupancy: "dwelling" })).toMatchObject({ rules: { id: "nec-2023-dwelling-optional" } });
    expect(pick({ method: "dwelling_optional", occupancy: "hospital" })).toEqual({ refused: 'The optional dwelling method applies to a dwelling unit, not to hospital occupancy. Leave occupancy out, or use method "standard".' });
  });
});

describe("profile selection across direct and script callers", () => {
  const building = referenceBuilding().head;
  const optional = { method: "dwelling_optional", nec_edition: "2023", panel: "H1" } as const;
  const read = (id: string, input: unknown) => ELECTRICAL_SCRIPT_READS.find((entry) => entry.id === id)!.run(building, input);

  it("refuses contradictory occupancy in the rule selector and all three reads", () => {
    const bad = { ...optional, occupancy: "hospital" } as const;
    expect(() => necRulesFor("2023", bad)).toThrow("hospital occupancy");
    for (const id of ["electrical.loads", "electrical.check", "electrical.feeder_proposal"]) {
      expect(read(id, bad)).toMatchObject({ refused: expect.stringContaining("hospital occupancy") });
    }
  });

  it("identifies the selected unverified rules even on the feeder proposal", () => {
    expect(read("electrical.feeder_proposal", optional)).toMatchObject({
      rules: { id: "nec-2023-dwelling-optional", label: expect.stringContaining("UNVERIFIED") },
    });
  });

  it("reports the optional demand and the independent feeder sizing basis on the same panel", () => {
    const b = new Building();
    const panel = distributionType("Panelboard", "120/240 V", 240, "1", 24, 225, "MLO", { voltage_system: "120/240 1PH 3W" });
    b.ok({ type: "place_part", partId: "mp", typeId: "mp-type", partType: panel, levelId: "lvl-1", position: { x: 0, y: 0 }, values: { panel_name: "MP" } });
    for (const [i, [name, cls, va, continuous]] of ([
      ["Range", "other", 12_000, false],
      ["Heat pump", "hvac", 5_800, false],
      ["Heat", "heating", 9_600, true],
    ] as const).entries()) {
      const type = loadType(name, "mechanical_equipment", 2);
      const partType = { ...type, connectors: type.connectors.map((c) => ({ ...c, continuous })) };
      const id = "member-" + i;
      b.ok({ type: "place_part", partId: id, typeId: id + "-type", partType, levelId: "lvl-1", position: { x: (i + 1) * 1000, y: 0 }, values: { voltage: 240, load_va: va, load_class: cls } });
      b.ok({ type: "create_service_link", linkId: "c-" + i, sourceId: "mp", members: [{ elementId: id }] });
    }
    const ask = (id: string) => ELECTRICAL_SCRIPT_READS.find((entry) => entry.id === id)!.run(b.head, { ...optional, panel: "MP" });
    const basis = { demandVa: 24_640, continuousVa: 6_240, sizingVa: 24_640 };
    expect(ask("electrical.loads")).toMatchObject({ demand: basis });
    // Preserve the two existing paths pending licensed review. Both round to the same 110 A device.
    expect(ask("electrical.feeder_proposal")).toMatchObject({
      entry: { ratingA: 110 },
      loadBasis: { ...basis, feederSizingVa: expect.closeTo(26_200, 6), notes: expect.arrayContaining([expect.stringContaining("not yet checked")]) },
    });
  });

  it("evaluates fixed and fact loads even when no devices are modelled", () => {
    const profile = necDwellingOptionalProfile(necEdition("2023"));
    const facts = { floor_area_m2: 100, small_appliance_circuits: 3, laundry_circuits: 0 };
    const input = { node: "MP", system: { lineToLine: 240, lineToNeutral: 120, phases: 1, wires: 3 }, loads: [] } as const;
    const answer = profileElectricalRules("2023", profile, { facts }).demand(input);
    expect(answer.connectedVa).toBe(3_300 + 4_500);
    expect(answer.notes.some((n) => n.includes("not yet checked"))).toBe(true);
    expect(profileElectricalRules("2023", necDemandProfile(necEdition("2023"))).demand(input).minimumDeviceA).toBeNull();
  });
});
