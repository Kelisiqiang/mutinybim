/**
 * @jest-environment node
 *
 * A beam or column whose section is a rolled steel shape written as an outline (Revit and Tekla write a W, H, channel
 * or angle as an IfcCompositeCurve of polylines and trimmed circles, its fillets the arcs) converts as the box around
 * its section, as a parametric IfcIShapeProfileDef already does, and the report says so once per section. A section
 * whose arcs make one circle reads as that circle. Synthetic STEP only.
 *
 * Fails on main: every such member stayed linked as "its shape is a curved outline".
 */
import type { Beam, Column } from "@permitzip/bim-kernel";
import { importIfc } from "../src";
import { hostModel, IfcText } from "./i9-fixtures";

const opts = { model: hostModel(), referenceId: "ref", sourceKey: "v1", sourceId: "ver-1", label: "Steel", disciplines: ["structure"] };

/** W250×67: 257 deep, 204 wide, web 8.9, flanges 15.7, root fillets 12.7 (radians: the file assigns no angle unit). */
const D = 257;
const B = 204;
const TW = 8.9;
const TF = 15.7;
const R = 12.7;

function line(f: IfcText, points: readonly (readonly [number, number])[]): number {
  return f.add("IFCPOLYLINE", `(${points.map(([x, y]) => `#${f.pt(x, y)}`).join(",")})`);
}

/** A fillet: the arc of radius `R` about `centre`, clockwise from angle `from` to `to` (degrees), as Revit writes it. */
function fillet(f: IfcText, centre: readonly [number, number], from: number, to: number): number {
  const circle = f.add("IFCCIRCLE", `#${f.axis2(centre)},${R}`);
  const rad = (deg: number) => ((deg % 360) * Math.PI) / 180;
  return f.add("IFCTRIMMEDCURVE", `#${circle},(IFCPARAMETERVALUE(${rad(from)})),(IFCPARAMETERVALUE(${rad(to)})),.F.,.PARAMETER.`);
}

/** The I section centred on its own origin, anticlockwise, with a fillet at each of the four web roots. */
function iSection(f: IfcText): number {
  const [b, d, w, t] = [B / 2, D / 2, TW / 2, TF];
  const curves = [
    line(f, [[-b, -d], [b, -d], [b, -d + t], [w + R, -d + t]]),
    fillet(f, [w + R, -d + t + R], 270, 180),
    line(f, [[w, -d + t + R], [w, d - t - R]]),
    fillet(f, [w + R, d - t - R], 180, 90),
    line(f, [[w + R, d - t], [b, d - t], [b, d], [-b, d], [-b, d - t], [-w - R, d - t]]),
    fillet(f, [-w - R, d - t - R], 90, 0),
    line(f, [[-w, d - t - R], [-w, -d + t + R]]),
    fillet(f, [-w - R, -d + t + R], 360, 270),
    line(f, [[-w - R, -d + t], [-b, -d + t], [-b, -d]]),
  ];
  const segs = curves.map((c) => f.add("IFCCOMPOSITECURVESEGMENT", `.CONTINUOUS.,.T.,#${c}`));
  const curve = f.add("IFCCOMPOSITECURVE", `(${segs.map((s) => `#${s}`).join(",")}),.F.`);
  return f.add("IFCARBITRARYCLOSEDPROFILEDEF", `.AREA.,'W250X67',#${curve}`);
}

/** A round section of radius 150 written as two half circles. */
function roundSection(f: IfcText): number {
  const circle = f.add("IFCCIRCLE", `#${f.axis2([0, 0])},150.`);
  const halves = [[0, Math.PI], [Math.PI, 2 * Math.PI]].map(([a, b]) => f.add("IFCTRIMMEDCURVE", `#${circle},(IFCPARAMETERVALUE(${a})),(IFCPARAMETERVALUE(${b})),.T.,.PARAMETER.`));
  const segs = halves.map((c) => f.add("IFCCOMPOSITECURVESEGMENT", `.CONTINUOUS.,.T.,#${c}`));
  return f.add("IFCARBITRARYCLOSEDPROFILEDEF", `.AREA.,$,#${f.add("IFCCOMPOSITECURVE", `(${segs.map((s) => `#${s}`).join(",")}),.F.`)}`);
}

function linkedReasons(plan: ReturnType<typeof importIfc>): string[] {
  return plan.report.classes.flatMap((c) => c.linked.flatMap((l) => Array<string>(l.count).fill(l.reason))).sort();
}

function start(): IfcText {
  const f = IfcText.start();
  f.storey("Level 1", 0);
  return f;
}

describe("a member whose section is a rolled shape with fillet arcs", () => {
  it("a beam converts as the box around its section, and the report says so", () => {
    const f = start();
    // Along +x, the section's y up, its top at 3000.
    f.product("Level 1", "IFCBEAM", "B1", [0, 0, 3000 - D / 2], f.body([f.extrude(iSection(f), 6000, f.axis3([0, 0, 0], [1, 0, 0], [0, 1, 0]))]), ".BEAM.");
    const plan = importIfc(f.text(), opts);
    expect(linkedReasons(plan)).toEqual([]);
    const beams = plan.records.filter((r): r is Beam => r.kind === "beam");
    expect(beams).toHaveLength(1);
    expect(beams[0]?.widthMm).toBeCloseTo(B, 1);
    expect(beams[0]?.depthMm).toBeCloseTo(D, 1);
    expect(beams[0]?.start).toEqual({ x: 0, y: 0 });
    expect(beams[0]?.end).toEqual({ x: 6000, y: 0 });
    expect(plan.report.notes.filter((n) => /isn't a rectangle in the file/.test(n))).toHaveLength(1);
  });

  it("a column converts as the box around its section", () => {
    const f = start();
    f.product("Level 1", "IFCCOLUMN", "C1", [1000, 2000, 0], f.body([f.extrude(iSection(f), 3000)]), ".COLUMN.");
    f.product("Level 1", "IFCCOLUMN", "C2", [5000, 2000, 0], f.body([f.extrude(iSection(f), 3000)]), ".COLUMN.");
    const plan = importIfc(f.text(), opts);
    expect(linkedReasons(plan)).toEqual([]);
    const columns = plan.records.filter((r): r is Column => r.kind === "column");
    expect(columns.map((c) => c.position)).toEqual([{ x: 1000, y: 2000 }, { x: 5000, y: 2000 }]);
    for (const c of columns) {
      expect(c.size.x).toBeCloseTo(B, 1);
      expect(c.size.y).toBeCloseTo(D, 1);
      expect(c.height).toBe(3000);
    }
    // Once per section, not once per column.
    expect(plan.report.notes.filter((n) => /isn't a rectangle in the file/.test(n))).toHaveLength(1);
  });

  it("a column whose arcs make one circle reads as that circle, not a box", () => {
    const f = start();
    f.product("Level 1", "IFCCOLUMN", "Round", [0, 0, 0], f.body([f.extrude(roundSection(f), 3000)]), ".COLUMN.");
    const plan = importIfc(f.text(), opts);
    expect(plan.records.filter((r) => r.kind === "column")).toEqual([]);
    expect(linkedReasons(plan)).toEqual(["its section isn't a rectangle"]);
  });

  it("a tube with rounded corners (a section with a void) stays linked: a native column is solid, so the hole would be lost", () => {
    const f = start();
    // 200 x 200 outside, corners rounded to R about (+-(100 - R), +-(100 - R)), anticlockwise; a 160 x 160 hole.
    const c = 100 - R;
    const corner = (cx: number, cy: number, from: number) => {
      const circle = f.add("IFCCIRCLE", `#${f.axis2([cx, cy])},${R}`);
      const rad = (deg: number) => (deg * Math.PI) / 180;
      return f.add("IFCTRIMMEDCURVE", `#${circle},(IFCPARAMETERVALUE(${rad(from)})),(IFCPARAMETERVALUE(${rad(from + 90)})),.T.,.PARAMETER.`);
    };
    const curves = [
      line(f, [[-c, -100], [c, -100]]), corner(c, -c, 270),
      line(f, [[100, -c], [100, c]]), corner(c, c, 0),
      line(f, [[c, 100], [-c, 100]]), corner(-c, c, 90),
      line(f, [[-100, c], [-100, -c]]), corner(-c, -c, 180),
    ];
    const segs = curves.map((x) => f.add("IFCCOMPOSITECURVESEGMENT", `.CONTINUOUS.,.T.,#${x}`));
    const outer = f.add("IFCCOMPOSITECURVE", `(${segs.map((x) => `#${x}`).join(",")}),.F.`);
    const hole = line(f, [[-80, -80], [-80, 80], [80, 80], [80, -80], [-80, -80]]);
    const profile = f.add("IFCARBITRARYPROFILEDEFWITHVOIDS", `.AREA.,$,#${outer},(#${hole})`);
    f.product("Level 1", "IFCCOLUMN", "Tube", [0, 0, 0], f.body([f.extrude(profile, 3000)]), ".COLUMN.");
    const plan = importIfc(f.text(), opts);
    expect(plan.records.filter((r) => r.kind === "column")).toEqual([]);
    expect(linkedReasons(plan)).toEqual(["its shape is an outline with holes"]);
  });

  it("a slab or wall with the same outline isn't read as a box: its outline is its plan", () => {
    const f = start();
    f.product("Level 1", "IFCWALL", "W", [0, 0, 0], f.body([f.extrude(iSection(f), 3000)]));
    const plan = importIfc(f.text(), opts);
    expect(plan.records.filter((r) => r.kind === "wall")).toEqual([]);
    expect(linkedReasons(plan)).toEqual([expect.stringMatching(/^its footprint isn't one straight piece/)]);
  });
});
