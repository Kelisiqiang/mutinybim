import type { ImportPoint } from "@permitzip/bim-kernel";
import type { ReadEntity, StepToken } from "../read";
import type { Frame, GeometryReader } from "./geometry";

/**
 * How much solid a product's shape holds, in cubic millimetres, so a rule that stands a box in for it can tell
 * whether the box is a fair one (`ImportGeometry.solidMm3`). Null unless every solid of the shape could be measured:
 * a cut, an outline that can't be followed, an open surface or a bare bounding box says nothing about how full it is.
 *
 * Solids are added up one by one, so two that overlap count twice.
 */

/** Corners are the same to this many to the millimetre. */
const CORNERS_PER_MM = 100;
/** A mesh with more corners than this, counted face by face, isn't measured. */
const MAX_CORNERS = 200_000;
/** Mapped shapes nested deeper than this aren't followed. */
const MAX_DEPTH = 8;

type P2 = { readonly x: number; readonly y: number };

const cross = (a: ImportPoint, b: ImportPoint): ImportPoint => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot = (a: ImportPoint, b: ImportPoint): number => a.x * b.x + a.y * b.y + a.z * b.z;
const less = (a: ImportPoint, b: ImportPoint): ImportPoint => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const listOf = (t: StepToken | undefined): readonly StepToken[] => (t?.kind === "list" ? t.items : []);

function outlineArea(points: readonly P2[]): number {
  let twice = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length] as P2;
    twice += p.x * q.y - q.x * p.y;
  });
  return Math.abs(twice) / 2;
}

/** The volume inside faces that close round a solid, all turning the same way out: each edge run once each way. Null: they don't. */
function closedVolume(faces: readonly (readonly (readonly ImportPoint[])[])[]): number | null {
  const origin = faces[0]?.[0]?.[0];
  if (!origin) return null;
  const key = (p: ImportPoint): string => `${Math.round(p.x * CORNERS_PER_MM)},${Math.round(p.y * CORNERS_PER_MM)},${Math.round(p.z * CORNERS_PER_MM)}`;
  // Keep paired edges, too. Removing them would let repeated faces count the same volume twice.
  const directions = new Map<string, number>();
  let six = 0;
  for (const loops of faces) {
    for (const loop of loops) {
      const keys = loop.map(key);
      for (const [i, k] of keys.entries()) {
        const next = keys[(i + 1) % keys.length] as string;
        if (k === next) continue;
        const [edge, way] = k < next ? [`${k}|${next}`, 1] : [`${next}|${k}`, 2];
        const seen = directions.get(edge) ?? 0;
        if (seen & way) return null;
        directions.set(edge, seen | way);
      }
      const a = less(loop[0] as ImportPoint, origin);
      for (let i = 1; i + 1 < loop.length; i++) six += dot(a, cross(less(loop[i] as ImportPoint, origin), less(loop[i + 1] as ImportPoint, origin)));
    }
  }
  for (const seen of directions.values()) if (seen !== 3) return null;
  return Math.abs(six) / 6;
}

export class SolidMeter {
  /** What each mapped shape holds at its own size: a type's shape is measured once for all its products. */
  private readonly maps = new Map<ReadEntity, number | null>();

  constructor(
    private readonly geo: GeometryReader,
    private readonly scale: number,
  ) {}

  /** The solid in a product's own shape (its Body), or null. */
  ofShape(representation: StepToken | undefined): number | null {
    const reps = this.geo.bodyFirst(listOf(this.geo.entity(representation)?.args[2]));
    return this.sum(reps.flatMap((rep) => listOf(this.geo.entity(rep)?.args[3])), 0);
  }

  /** The solid in a type's shapes (its representation maps), for a product with none of its own. */
  ofMaps(maps: readonly (ReadEntity | undefined)[]): number | null {
    return this.add(maps.map((map) => (map ? this.map(map, 0) : null)));
  }

  private add(volumes: readonly (number | null)[]): number | null {
    let total = 0;
    for (const v of volumes) {
      if (v === null) return null;
      total += v;
    }
    return total > 0 && Number.isFinite(total) ? total : null;
  }

  private sum(items: readonly StepToken[], depth: number): number | null {
    // A repeated shape item would contribute its volume twice without occupying any more space.
    if (items.length > 1) {
      const seen = new Set<number>();
      for (const item of items) {
        if (item.kind !== "ref" || seen.has(item.id)) return null;
        seen.add(item.id);
      }
    }
    return this.add(items.map((item) => this.item(this.geo.entity(item), depth)));
  }

  private map(map: ReadEntity, depth: number): number | null {
    let v = this.maps.get(map);
    if (v === undefined) this.maps.set(map, (v = this.sum(listOf(this.geo.entity(map.args[1])?.args[3]), depth + 1)));
    return v;
  }

  private item(e: ReadEntity | null, depth: number): number | null {
    if (!e || depth > MAX_DEPTH) return null;
    switch (e.type) {
      case "IFCEXTRUDEDAREASOLID": {
        const area = this.area(this.geo.entity(e.args[0]));
        const length = (this.geo.num(e.args[3]) ?? 0) * this.scale;
        const along = this.geo.direction(e.args[2], { x: 0, y: 0, z: 1 });
        return area === null ? null : area * Math.abs(length * along.z);
      }
      case "IFCMAPPEDITEM": {
        const map = this.geo.entity(e.args[0]);
        const held = map ? this.map(map, depth) : null;
        const f: Frame = this.geo.operator(e.args[1]);
        return held === null ? null : held * Math.abs(dot(cross(f.x, f.y), f.z));
      }
      case "IFCFACETEDBREP":
        return this.shell(e.args[0]);
      case "IFCFACEBASEDSURFACEMODEL":
      case "IFCSHELLBASEDSURFACEMODEL":
        return this.add(listOf(e.args[0]).map((set) => this.shell(set)));
      case "IFCTRIANGULATEDFACESET":
      case "IFCPOLYGONALFACESET":
        return this.faceSet(e);
      default:
        return null;
    }
  }

  /** A profile's own area: what a hollow or rolled section leaves out of the box around it is left out here too. */
  private area(profile: ReadEntity | null): number | null {
    if (!profile) return null;
    const size = (i: number): number => (this.geo.num(profile.args[i]) ?? Number.NaN) * this.scale;
    let area: number;
    switch (profile.type) {
      case "IFCRECTANGLEPROFILEDEF":
        area = size(3) * size(4);
        break;
      case "IFCRECTANGLEHOLLOWPROFILEDEF": {
        const width = size(3), height = size(4), wall = size(5);
        const inner = profile.args[6]?.kind === "null" ? 0 : size(6);
        const outer = profile.args[7]?.kind === "null" ? 0 : size(7);
        const half = Math.min(width, height) / 2;
        if (!(wall > 0 && wall < half && inner >= 0 && inner <= half - wall && outer >= 0 && outer <= half)) return null;
        // Each rounded corner replaces a square by a quarter circle. The inner corners reduce the void.
        area = width * height - (width - 2 * wall) * (height - 2 * wall) - (4 - Math.PI) * (outer ** 2 - inner ** 2);
        break;
      }
      case "IFCCIRCLEPROFILEDEF":
        area = Math.PI * size(3) ** 2;
        break;
      case "IFCCIRCLEHOLLOWPROFILEDEF": {
        const radius = size(3), wall = size(4);
        if (!(wall > 0 && wall < radius)) return null;
        area = Math.PI * (radius ** 2 - (radius - wall) ** 2);
        break;
      }
      case "IFCARBITRARYCLOSEDPROFILEDEF":
      case "IFCARBITRARYPROFILEDEFWITHVOIDS": {
        const outer = this.geo.closedCurvePoints(this.geo.entity(profile.args[2]));
        const voids = profile.type === "IFCARBITRARYPROFILEDEFWITHVOIDS" ? listOf(profile.args[3]).map((c) => this.geo.closedCurvePoints(this.geo.entity(c))) : [];
        if (!outer || voids.some((v) => !v)) return null;
        area = outlineArea(outer) - voids.reduce((sum, v) => sum + outlineArea(v ?? []), 0);
        break;
      }
      default:
        return null;
    }
    return area > 0 ? area : null;
  }

  /** A shell of IfcPolyLoop faces, each loop turned as its bound says. */
  private shell(ref: StepToken | undefined): number | null {
    const faces: ImportPoint[][][] = [];
    let corners = 0;
    const shell = this.geo.entity(ref);
    if (shell?.type !== "IFCCLOSEDSHELL" && shell?.type !== "IFCCONNECTEDFACESET") return null;
    for (const f of listOf(shell.args[0])) {
      const loops: ImportPoint[][] = [];
      for (const b of listOf(this.geo.entity(f)?.args[0])) {
        const bound = this.geo.entity(b);
        const loop = this.geo.entity(bound?.args[0]);
        const points = loop?.type === "IFCPOLYLOOP" ? this.points(listOf(loop.args[0]).map((p) => this.geo.point(p))) : null;
        if (!points || (corners += points.length) > MAX_CORNERS) return null;
        loops.push(bound?.args[1]?.kind === "enum" && bound.args[1].value.toUpperCase() === "F" ? points.reverse() : points);
      }
      if (loops.length === 0) return null;
      faces.push(loops);
    }
    return closedVolume(faces);
  }

  private faceSet(e: ReadEntity): number | null {
    const triangles = e.type === "IFCTRIANGULATEDFACESET";
    // Closed is optional. Only an omitted value or true permits a topology check.
    const closed = e.args[triangles ? 2 : 1];
    if (closed?.kind !== "null" && !(closed?.kind === "enum" && closed.value.toUpperCase() === "T")) return null;
    const coords = listOf(this.geo.entity(e.args[0])?.args[0]).map((c) => {
      const [x, y, z] = listOf(c).map((v) => this.geo.num(v));
      return typeof x === "number" && typeof y === "number" && typeof z === "number" ? { x: x * this.scale, y: y * this.scale, z: z * this.scale } : null;
    });
    const index = e.args[triangles ? 4 : 3];
    const through = index?.kind === "list" ? index.items.map((i) => this.geo.num(i)) : null;
    let corners = 0;
    const loopOf = (t: StepToken | undefined): ImportPoint[] | null => {
      const refs = listOf(t);
      if ((corners += refs.length) > MAX_CORNERS) return null;
      return this.points(refs.map((r) => {
        const i = this.geo.num(r);
        const at = i === null ? null : through ? through[i - 1] : i;
        return typeof at === "number" ? (coords[at - 1] ?? null) : null;
      }));
    };
    const faces: ImportPoint[][][] = [];
    for (const f of listOf(e.args[triangles ? 3 : 2])) {
      const face = triangles ? null : this.geo.entity(f);
      const loops = triangles ? [loopOf(f)] : [loopOf(face?.args[0]), ...(face?.type === "IFCINDEXEDPOLYGONALFACEWITHVOIDS" ? listOf(face.args[1]).map(loopOf) : [])];
      if (loops.some((l) => !l)) return null;
      faces.push(loops as ImportPoint[][]);
    }
    return closedVolume(faces);
  }

  private points(read: readonly (ImportPoint | null)[]): ImportPoint[] | null {
    return read.length >= 3 && read.every((p): p is ImportPoint => p !== null) ? [...read] : null;
  }
}
