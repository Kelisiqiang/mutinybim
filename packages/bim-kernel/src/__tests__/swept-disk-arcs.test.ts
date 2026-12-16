/** @jest-environment node */
import { sweptDiskArcs, sweptDiskBoundsMm, sweptDiskPathLengthMm, type SweptDiskPath } from "../math/swept-disk";

function quarter(steps: number, r: number, angle = 0): SweptDiskPath {
  return {
    radiusMm: 8,
    pointsMm: Array.from({ length: steps + 1 }, (_, i) => {
      const t = angle + i * Math.PI / (steps * 2);
      return { x: r * Math.cos(t), y: 21, z: r * Math.sin(t) };
    }),
    arcs: [{ start: 0, end: steps, sweepRad: Math.PI / 2 }],
  };
}

it.each([3, 4, 5, 6, 24, 128])("measures a 1004 mm radius arc independently of its %i display chords", steps => {
  const path = quarter(steps, 1004);
  const length = 1004 * Math.PI / 2;
  expect(sweptDiskPathLengthMm(path)).toBeCloseTo(length, 8);
  expect(sweptDiskPathLengthMm({ ...path, arcs: undefined })).toBeLessThan(length);
  const reversed = [...path.pointsMm].reverse().map(p => ({ x: 4000000 + p.x, y: p.z, z: p.y }));
  expect(sweptDiskPathLengthMm({ ...path, pointsMm: reversed })).toBeCloseTo(length, 6);
});

it("includes off-station extrema and the return span on a rotated full turn", () => {
  const steps = 24;
  const pointsMm = Array.from({ length: steps }, (_, i) => {
    const t = (i + 0.5) * 2 * Math.PI / steps;
    return { x: 1000 * Math.cos(t), y: 1000 * Math.sin(t), z: 0 };
  });
  const path = { radiusMm: 8, closed: true, pointsMm, arcs: [{ start: 0, end: steps, sweepRad: 2 * Math.PI }] };
  expect(sweptDiskPathLengthMm(path)).toBeCloseTo(2000 * Math.PI, 8);
  const bounds = sweptDiskBoundsMm([path])!;
  expect(bounds.min.x).toBeCloseTo(-1008, 8);
  expect(bounds.min.y).toBeCloseTo(-1008, 8);
  expect(bounds.max.x).toBeCloseTo(1008, 8);
  expect(bounds.max.y).toBeCloseTo(1008, 8);
});

it("preserves straight leads and adjoining spans without counting their internal chords", () => {
  const a = quarter(6, 1000);
  const b = quarter(6, 1000, Math.PI / 2);
  const pointsMm = [{ x: 1000, y: 21, z: -10 }, ...a.pointsMm, ...b.pointsMm.slice(1), { x: -1000, y: 21, z: -30 }];
  const arcs = [{ start: 1, end: 7, sweepRad: Math.PI / 2 }, { start: 7, end: 13, sweepRad: Math.PI / 2 }];
  expect(sweptDiskPathLengthMm({ radiusMm: 8, pointsMm, arcs })).toBeCloseTo(1000 * Math.PI + 40, 8);
});

it("discards stale, overlapping or malformed arc claims after an edit or projection", () => {
  const path = quarter(6, 1000);
  const arc = path.arcs![0]!;
  for (const arcs of [[arc, arc], [{ ...arc, end: 7 }], [{ ...arc, start: -1 }], [{ ...arc, sweepRad: NaN }], [{ ...arc, sweepRad: Math.PI }]]) {
    expect(sweptDiskArcs({ ...path, arcs })).toHaveLength(0);
  }
  const pointsMm = path.pointsMm.map(p => ({ ...p, z: 0 }));
  expect(sweptDiskArcs({ ...path, pointsMm })).toHaveLength(0);
  expect(sweptDiskPathLengthMm({ ...path, pointsMm })).toBeCloseTo(1000, 8);
});
