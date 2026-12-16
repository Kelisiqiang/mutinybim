/**
 * @jest-environment node
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createShowcaseDemoModel } from "@permitzip/bim-first-party/seed";
import { IMPORT_LIMITS, MeshCache, readGltf, readObj } from "@permitzip/bim-geometry";
import { nodeManifoldEngine } from "../../bim-geometry/testing/node-manifold";
import { setPartMeshProvider } from "@permitzip/bim-kernel";
import { defineScript, documents, runScript, sliceModel } from "@permitzip/bim-script";
import { exportScriptRequests } from "../src/scripts/export-files";
import { localScriptFileExporter } from "../src/local/export-files";

/** Decode the entire exported scene. The importer caps a single part, so for a
 * larger model also check the refusal and read every root in disjoint groups.
 * Only the scene root list changes. Accessors, offsets and binary bytes stay intact. */
function glbTriangleCount(glb: Uint8Array): number {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  expect(view.getUint32(0, true)).toBe(0x46546c67);
  expect(view.getUint32(8, true)).toBe(glb.byteLength);
  const jsonLength = view.getUint32(12, true);
  expect(view.getUint32(16, true)).toBe(0x4e4f534a);
  const doc = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLength))) as {
    scene: number;
    scenes: { nodes: number[] }[];
    nodes: { mesh: number }[];
    accessors: { count: number; min?: number[] }[];
    meshes: { primitives: { indices?: number; mode?: number; attributes: { POSITION: number } }[] }[];
  };
  let triangles = 0;
  for (const mesh of doc.meshes) {
    for (const prim of mesh.primitives) {
      expect(prim.mode ?? 4).toBe(4);
      triangles += (doc.accessors[prim.indices ?? prim.attributes.POSITION]?.count ?? 0) / 3;
    }
  }
  const options = { mmPerUnit: 1000, upAxis: "y" } as const;
  const scene = doc.scenes[doc.scene];
  if (!scene) throw new Error("No active scene");
  const roots = scene.nodes;
  expect(roots.map((id) => doc.nodes[id]?.mesh)).toEqual(doc.meshes.map((_, i) => i));
  if (triangles <= IMPORT_LIMITS.triangles) {
    expect(readGltf(glb, options).indices.length).toBe(triangles * 3);
    return triangles;
  }
  expect(() => readGltf(glb, options)).toThrow("more than " + IMPORT_LIMITS.triangles + " triangles");
  const batch = glb.slice();
  let decoded = 0;
  // The separate demonstration areas can also be more than one part's
  // maximum extent apart. Group nearby meshes using their metre coordinates.
  const groups = new Map<string, number[]>();
  for (const id of roots) {
    const prim = doc.meshes[id]?.primitives[0];
    const min = prim && doc.accessors[prim.attributes.POSITION]?.min;
    if (!min) throw new Error("Missing position bounds");
    const cell = min.map((v) => Math.floor(v / 100)).join(",");
    const group = groups.get(cell) ?? [];
    group.push(id);
    groups.set(cell, group);
  }
  for (const group of groups.values()) {
    scene.nodes = group;
    const json = new TextEncoder().encode(JSON.stringify(doc));
    expect(json.length).toBeLessThanOrEqual(jsonLength);
    batch.fill(0x20, 20, 20 + jsonLength);
    batch.set(json, 20);
    decoded += readGltf(batch, options).indices.length;
  }
  expect(decoded).toBe(triangles * 3);
  return decoded / 3;
}

describe("bim_run_script 3D model & object export (GLB, OBJ, STL)", () => {
  afterEach(() => setPartMeshProvider(null));

  it("exports a single showcase equipment object (by mark) and the full showcase model to fine-detail GLB, OBJ, and STL", async () => {
    const engine = await nodeManifoldEngine();
    setPartMeshProvider(new MeshCache(engine));

    const model = createShowcaseDemoModel("showcase-export-3d-test");
    const firstPart = Object.values(model.elements).find((e) => e.kind === "part" && e.mark.trim().length > 0);
    expect(firstPart).toBeDefined();
    if (!firstPart || firstPart.kind !== "part") return;

    const script = defineScript({
      kind: "layout",
      reads: { levels: true, kinds: ["part", "part_type"] },
      parameters: {},
      run(ctx) {
        documents.exportModel(ctx, {
          format: "glb",
          scope: { elements: [firstPart.mark] },
          detail: "fine",
          centerAtOrigin: true,
          fileName: `${firstPart.mark}.glb`,
          label: `${firstPart.mark} (GLB)`,
        });
        documents.exportModel(ctx, {
          format: "obj",
          scope: { elements: [firstPart.mark] },
          detail: "fine",
          unit: "in",
          fileName: `${firstPart.mark}.obj`,
        });
        documents.exportModel(ctx, {
          format: "stl",
          scope: { elements: [firstPart.mark] },
          detail: "fine",
          unit: "mm",
        });
        documents.exportModel(ctx, {
          format: "glb",
          scope: "model",
          detail: "fine",
          fileName: "showcase-full.glb",
        });
      },
    });

    const output = await runScript(script, {
      slice: sliceModel(model, script.manifest.reads),
      values: {},
      scriptHash: "export-3d-test",
    });
    expect(output.kind).toBe("edits");
    if (output.kind !== "edits") return;
    expect(output.steps).toBe(0);
    expect(output.exports).toHaveLength(4);
    expect(output.exports![0]!.scope).toEqual({ kind: "elements", ids: [firstPart.id] });

    const outDir = await mkdtemp(path.join(tmpdir(), "mutinybim-export-test-"));
    try {
      const exporter = localScriptFileExporter(outDir);
      const exported = await exporter(null, { project_id: "local", model_id: model.modelId }, model, output.exports!);
      expect(exported).toHaveLength(4);

      const glbSingle = exported[0]!;
      const objSingle = exported[1]!;
      const stlSingle = exported[2]!;
      const glbFull = exported[3]!;

      expect(glbSingle.mime).toBe("model/gltf-binary");
      expect(glbSingle.metadata?.mesh_manifest).toMatchObject({ unit: "m", upAxis: "y", centered: true, included: { count: 1, ids: [firstPart.id] } });
      expect(glbSingle.filePath).toBeTruthy();
      expect(glbSingle.sizeBytes).toBeGreaterThan(200);
      const glbBytes = new Uint8Array(await readFile(glbSingle.filePath!));
      const parsedGlb = readGltf(glbBytes, { mmPerUnit: 1000, upAxis: "y" });
      expect(parsedGlb.indices.length / 3).toBeGreaterThan(10);

      expect(objSingle.mime).toBe("model/obj");
      expect(objSingle.metadata?.mesh_manifest).toMatchObject({ unit: "in", upAxis: "y", included: { count: 1, ids: [firstPart.id] } });
      expect(objSingle.filePath).toBeTruthy();
      const objText = await readFile(objSingle.filePath!, "utf8");
      const parsedObj = readObj(objText, { mmPerUnit: 25.4, upAxis: "y" });
      expect(parsedObj.indices.length / 3).toBeGreaterThan(10);

      expect(stlSingle.mime).toBe("model/stl");
      expect(stlSingle.metadata?.mesh_manifest).toMatchObject({ unit: "mm", upAxis: "z", included: { count: 1, ids: [firstPart.id] } });
      expect(stlSingle.filePath).toBeTruthy();
      const stlBytes = new Uint8Array(await readFile(stlSingle.filePath!));
      const triCount = new DataView(stlBytes.buffer, stlBytes.byteOffset, stlBytes.byteLength).getUint32(80, true);
      expect(triCount).toBeGreaterThan(10);
      expect(stlBytes.byteLength).toBe(84 + triCount * 50);

      expect(glbFull.mime).toBe("model/gltf-binary");
      expect(glbFull.sizeBytes).toBeGreaterThan(glbSingle.sizeBytes);
      const fullGlbBytes = new Uint8Array(await readFile(glbFull.filePath!));
      expect(() => readGltf(fullGlbBytes.subarray(0, -1), { mmPerUnit: 1000, upAxis: "y" })).toThrow("cut short");
      const fullTriangles = glbTriangleCount(fullGlbBytes);
      expect(fullTriangles).toBeGreaterThan(parsedGlb.indices.length / 3);
      expect(fullTriangles).toBeGreaterThan(100_000);
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });

  it("supports host persistence callbacks returning download URLs", async () => {
    const model = createShowcaseDemoModel("showcase-export-url-test");
    const saved: string[] = [];
    let receipt: unknown;
    const results = await exportScriptRequests(
      model,
      [{ target: "glb", scope: { kind: "model" }, label: "Full Showcase GLB", detail: "medium", fileName: "showcase.glb" }],
      {
        async persist(artifact) {
          saved.push(`${artifact.fileName}:${artifact.bytes.byteLength}`);
          expect(artifact.artifact.row.revision).toBe(model.revision);
          receipt = artifact.artifact.row.meshManifest;
          return { downloadUrl: `https://app.mutinybim.com/files/f-${artifact.sha256.slice(0, 32)}` };
        },
      },
    );
    expect(saved).toHaveLength(1);
    expect(results).toHaveLength(1);
    expect(results[0]!.downloadUrl).toMatch(/^https:\/\/app\.mutinybim\.com\/files\/f-[0-9a-f]{32}$/);
    expect(results[0]!.sizeBytes).toBeGreaterThan(500);
    expect(receipt).toMatchObject({ sourceFrame: "model", centered: false, originMm: [0, 0, 0] });
    expect(results[0]!.metadata?.mesh_manifest).toEqual(receipt);
  });
});
