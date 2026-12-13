/**
 * @jest-environment node
 *
 * Issue #962: two walls end at the same point on a third wall that runs
 * through the junction (a cross join). Moving one of them across the through
 * wall keeps it joined, but the opposite wall was pulled back by the same
 * amount and came off the through wall, leaving a 425 mm gap.
 *
 * A corner only carries the other end when the moved end actually went
 * somewhere. Here the moved end is pulled back onto the through wall's face,
 * so it ends where it started and the opposite wall must stay put.
 */
import {
  DEFAULT_SETTINGS,
  commandSchema,
  lineJoinsOf,
  planCommit,
  withUpgradePolicy,
  type Changeset,
  type ModelState,
} from "../src";

const NOW = () => "2026-12-13T00:00:00.000Z";

interface Line {
  start: { x: number; y: number };
  end: { x: number; y: number };
}

function model() {
  let head: ModelState = { modelId: "cross-junction", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  let seq = 0;
  const log: Changeset[] = [];
  return {
    head: () => head,
    submit(command: unknown): string | null {
      const parsed = commandSchema.safeParse(command);
      if (!parsed.success) return parsed.error.issues[0]?.message ?? "unparsed";
      const req = { idempotencyKey: `key-${++seq}-xxxxxxxx`, baseRevision: head.revision, actor: { id: "me", name: "me", kind: "human" as const }, command: parsed.data };
      const d = withUpgradePolicy(() => true, () => planCommit(head, [], req, NOW, log));
      if (!d.ok) return d.error.message;
      head = d.model;
      log.push(d.changeset);
      return null;
    },
  };
}

/** A through wall A, a wall B from the south and a wall C from the north, both ending at (3000, 0). */
function junction() {
  const m = model();
  for (const c of [
    { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 },
    { type: "create_element", elementId: "A", kind: "wall", levelId: "L1", placement: { kind: "line", start: { x: 0, y: 0 }, end: { x: 6000, y: 0 } } },
    { type: "create_element", elementId: "B", kind: "wall", levelId: "L1", placement: { kind: "line", start: { x: 3000, y: -3000 }, end: { x: 3000, y: 0 } } },
    { type: "create_element", elementId: "C", kind: "wall", levelId: "L1", placement: { kind: "line", start: { x: 3000, y: 3000 }, end: { x: 3000, y: 0 } } },
  ]) {
    const why = m.submit(c);
    if (why) throw new Error(`${c.type} refused: ${why}`);
  }
  return m;
}

const lineOf = (m: ReturnType<typeof model>, id: string): Line => m.head().elements[id] as unknown as Line;
const styleOf = (m: ReturnType<typeof model>, id: string) => lineJoinsOf(m.head().elements, id)?.cleanups[1]?.style;

describe("a wall moved across a cross junction", () => {
  it("starts with C's end on a cross join", () => {
    expect(styleOf(junction(), "C")).toBe("cross");
  });

  for (const move of [
    { name: "move_wall", command: { type: "move_wall", wallId: "B", delta: { x: 0, y: 500 } } },
    { name: "move_elements", command: { type: "move_elements", ids: ["B"], delta: { x: 0, y: 500 } } },
  ]) {
    it(`${move.name}: the opposite wall stays on the through wall`, () => {
      const m = junction();
      const why = m.submit(move.command);
      expect(why).toBeNull();
      // B keeps its tee on A, and C's end stays at the junction it never left.
      expect(lineOf(m, "B").end).toEqual({ x: 3000, y: 0 });
      expect(lineOf(m, "C").end).toEqual({ x: 3000, y: 0 });
      expect(styleOf(m, "C")).toBe("cross");
    });
  }

  it("a corner with no through wall still carries its neighbour", () => {
    const m = model();
    for (const c of [
      { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 },
      { type: "create_element", elementId: "B", kind: "wall", levelId: "L1", placement: { kind: "line", start: { x: 3000, y: -3000 }, end: { x: 3000, y: 0 } } },
      { type: "create_element", elementId: "C", kind: "wall", levelId: "L1", placement: { kind: "line", start: { x: 3000, y: 0 }, end: { x: 3000, y: 3000 } } },
    ]) {
      const why = m.submit(c);
      if (why) throw new Error(`${c.type} refused: ${why}`);
    }
    const why = m.submit({ type: "move_wall", wallId: "B", delta: { x: 0, y: -500 } });
    expect(why).toBeNull();
    expect(lineOf(m, "B").end).toEqual({ x: 3000, y: -500 });
    expect(lineOf(m, "C").start).toEqual({ x: 3000, y: -500 });
  });
});
