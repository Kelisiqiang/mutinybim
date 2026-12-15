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
import { referenceBuilding } from "../../bim-kernel/__tests__/fixtures/electrical-building";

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
      const profile = evaluateDemandProfile(necDemandProfile(nec, occupancy), { loads: loads.map(({ va, ...l }) => ({ ...l, value: va })) });
      expect(profile.rows.map((r) => r.key)).toEqual(calc.rows.map((r) => r.key));
      for (const [i, row] of calc.rows.entries()) {
        const mine = profile.rows[i]!;
        expect(mine.units).toBe(row.units);
        expect(mine.connected).toBeCloseTo(row.connectedVa, 6);
        expect(mine.demand).toBeCloseTo(row.demandVa, 6);
        expect(mine.continuous).toBeCloseTo(row.continuousVa, 6);
      }
      expect(profile.connected).toBeCloseTo(calc.connectedVa, 6);
      expect(profile.demand).toBeCloseTo(calc.demandVa, 6);
      expect(profile.sizing).toBeCloseTo(calc.sizingVa, 6);
      expect(profile.omitted).toEqual(calc.omittedNoncoincident ? [calc.omittedNoncoincident] : []);
    }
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

  it("runs a profile given with the read: derived from a registered one, with the reason on the line", () => {
    const standard = read("electrical.loads", { panel: "H1", nec_edition: "2023" }) as { demand: { demandVa: number; lines: { key: string; demandVa: number; connectedVa: number; cite: string[] }[] }; rules: { id: string } };
    const derived = { id: "project.h1", label: "H1 lab demand", version: "1", base: "nec-2023", overrides: [{ line: "receptacle", rule: { kind: "factor", factor: 0.5 }, reason: "Metered diversity on the bench circuits", by: "A. Engineer, PE" }] };
    const out = read("electrical.loads", { panel: "H1", nec_edition: "2023", profile: derived }) as typeof standard;
    expect(out.rules.id).toBe("project.h1");
    const before = standard.demand.lines.find((l) => l.key === "receptacle");
    const after = out.demand.lines.find((l) => l.key === "receptacle");
    if (before && after) {
      expect(after.demandVa).toBeCloseTo(after.connectedVa * 0.5, 6);
      expect(after.cite[0]).toContain("Metered diversity on the bench circuits (A. Engineer, PE)");
    }
    // Every other line is the standard method's.
    for (const line of standard.demand.lines.filter((l) => l.key !== "receptacle")) expect(out.demand.lines.find((l) => l.key === line.key)?.demandVa).toBeCloseTo(line.demandVa, 6);
    expect(read("electrical.check", { nec_edition: "2023", profile: derived })).toMatchObject({ rules: { id: "project.h1" } });
    expect(read("electrical.feeder_proposal", { panel: "H1", nec_edition: "2023", profile: derived })).toMatchObject({ rules: { id: "project.h1" } });
  });

  it("runs a whole profile written for the project, formula rule and fact included", () => {
    const cite = [{ source: "design_criteria", code: "Project criteria", edition: null, clause: "made-up figure for a test" }];
    const whole = {
      schema: 2, id: "project.flat", label: "Project flat demand", version: "1",
      verification: { status: "firm", note: "A test fixture." },
      loadUnit: { kind: "power_apparent", unit: "VA" },
      continuous: { factor: 1, classes: [] },
      facts: [{ name: "floor_area", label: "Floor area", kind: "area", unit: "m2" }],
      lines: [{ key: "everything", label: "Everything", classes: ["lighting", "receptacle", "kitchen", "motor", "hvac", "heating", "cooling", "other"], rule: { kind: "formula", expression: "{total} * 0.5 + {fact.floor_area} * 10 VA/m2" }, cite }],
      unlisted: { rule: "refuse", key: "unlisted", label: "Unlisted", cite },
    };
    const out = read("electrical.loads", { panel: "H1", nec_edition: "2023", profile: whole, facts: { floor_area: 100 } }) as { demand: { connectedVa: number; demandVa: number; notes: string[] } };
    expect(out.demand.demandVa).toBeCloseTo(out.demand.connectedVa * 0.5 + 1_000, 6);
    expect(out.demand.notes).toContain("Floor area: 100 m2.");
    // Without the fact the formula can't be worked: said in words, not thrown.
    expect(read("electrical.loads", { panel: "H1", nec_edition: "2023", profile: whole })).toMatchObject({ refused: expect.stringContaining("needs floor_area, which this node doesn't give") });
  });

  it("refuses in words: a broken profile, one not in VA, a profile with a method, facts the method doesn't read", () => {
    const loads = (extra: object) => read("electrical.loads", { panel: "H1", nec_edition: "2023", ...extra });
    expect(loads({ profile: { id: "x", label: "X", version: "1", base: "nec-1999", overrides: [] } })).toMatchObject({ refused: expect.stringContaining("There is no demand profile nec-1999 (the base of x)") });
    expect(loads({ profile: { id: "x", schema: 2 } })).toMatchObject({ refused: expect.stringContaining("can't be used") });
    const cite = [{ code: "T", edition: null, clause: "t" }];
    const water = { schema: 2, id: "w", label: "Water", version: "1", verification: { status: "firm", note: "" }, loadUnit: { kind: "fixture_units_supply", unit: "WSFU" }, continuous: { factor: 1, classes: [] }, lines: [{ key: "a", label: "A", classes: ["a"], rule: { kind: "full" }, cite }], unlisted: { rule: "refuse", key: "u", label: "U", cite } };
    expect(loads({ profile: water })).toMatchObject({ refused: expect.stringContaining("An electrical panel's loads and its calculated load are in VA") });
    expect(loads({ profile: { id: "y", label: "Y", version: "1", base: "nec-2023", overrides: [] }, method: "standard" })).toMatchObject({ refused: expect.stringContaining("not both") });
    expect(loads({ facts: { floor_area: 100 } })).toMatchObject({ refused: expect.stringContaining("The standard method reads no facts") });
    expect(read("electrical.loads", { panel: "H1", profile: { id: "y", label: "Y", version: "1", base: "nec-2023", overrides: [] } })).toMatchObject({ refused: expect.stringContaining("needs an NEC edition") });
  });

  it("passes facts to the optional dwelling method through the read", () => {
    const out = read("electrical.loads", { ...optional, facts: { floor_area: 100 } }) as { demand: { notes: string[] }; rules: { label: string } };
    expect(out.rules.label).toContain("UNVERIFIED");
    expect(out.demand.notes).toContain("Floor area of the dwelling unit: 100 m2.");
  });

  it("evaluates fixed and fact loads even when no devices are modelled", () => {
    const profile = necDwellingOptionalProfile(necEdition("2023"));
    const facts = { floor_area: 100, small_appliance_circuits: 3, laundry_circuits: 0 };
    const input = { node: "MP", system: { lineToLine: 240, lineToNeutral: 120, phases: 1, wires: 3 }, loads: [] } as const;
    const answer = profileElectricalRules("2023", profile, { facts }).demand(input);
    expect(answer.connectedVa).toBe(3_300 + 4_500);
    expect(answer.notes.some((n) => n.includes("not yet checked"))).toBe(true);
    expect(profileElectricalRules("2023", necDemandProfile(necEdition("2023"))).demand(input).minimumDeviceA).toBeNull();
  });
});
