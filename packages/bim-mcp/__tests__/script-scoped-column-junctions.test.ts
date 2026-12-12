/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { defineScript, RUNNER_CONTRACT, runScript, type ScriptRunRequest } from "@permitzip/bim-script";
import { twoLevels } from "../../bim-kernel/__tests__/a13a-fixtures";
import { createBimToolServer, LOCAL_SCHEMAS } from "../src";
import { createLocalHost, startInMemoryModelServer } from "../src/local";

installFirstPartyAddOns();

function place(elementId: string, x: number, gap: number) {
  // The column head is 1,000 mm above Level 1. Level 2 is at 4,000 mm.
  return { type: "set_element_placement", elementId, placement: {
    kind: "line", levelId: "L2", start: { x, y: -500 }, end: { x, y: 500 },
    startOffsetMm: gap - 3000, endOffsetMm: gap - 3000, lateral: "center", vertical: "bottom",
  } } as const;
}

async function open(scenario: "raise" | "remove-beam" | "missing-post" = "raise") {
  const m = twoLevels("scoped-column-junctions");
  m.ok({ type: "set_model_unit_system", unitSystem: "metric", expected: "imperial" });
  for (const [suffix, x, gap] of [["", 0, 0], ["-other", 2000, 80]] as const) {
    const columnId = "post" + suffix, targetId = "beam" + suffix;
    m.ok({ type: "create_element", kind: "column", elementId: columnId, levelId: "L1",
      placement: { kind: "point", position: { x, y: 0 } }, size: { widthMm: 80, depthMm: 120, heightMm: 1000 } });
    m.ok({ type: "create_element", kind: "beam", elementId: targetId, levelId: "L2",
      placement: { kind: "line", start: { x, y: -500 }, end: { x, y: 500 } }, size: { widthMm: 80, depthMm: 160 } });
    m.ok(place(targetId, x, gap));
    m.ok({ type: "struct.create_column_head_contact", id: "joint" + suffix, columnId, targetId });
  }
  if (scenario === "missing-post") m.ok({ type: "delete_elements", ids: ["post"], policy: "disconnect" });
  const models = startInMemoryModelServer();
  const elements = { ...m.head.elements };
  for (const id of ["post-other", "joint-other"]) {
    const el = elements[id]!;
    elements[id] = { ...el, partition: { ...el.partition!, zone: "Z2" } };
  }
  await models.seed({ ...m.head, elements });
  const edit = scenario === "remove-beam" ? { type: "delete_elements", ids: ["beam"], policy: "disconnect" } as const : place("beam", 0, 30);
  const reads = { levels: true, kinds: ["beam"] };
  const source = `import { defineScript } from "@permitzip/bim-script";
export default defineScript({ kind: "layout", reads: ${JSON.stringify(reads)}, parameters: {},
  run(ctx) { ctx.edit(${JSON.stringify(edit)}); } });`;
  const script = defineScript({ kind: "layout", reads, parameters: {}, run(ctx) { ctx.edit(edit); } });
  const run = jest.fn(async (request: ScriptRunRequest) => ({ ok: true as const, output: await runScript(script, request), ms: 1, bytes: 100 }));
  const host = createLocalHost({ server: models, repoRoot: process.cwd(), runner: { id: "column", limits: RUNNER_CONTRACT, run } });
  const access = jest.spyOn(host, "withModel");
  const server = createBimToolServer({ host, schemas: LOCAL_SCHEMAS });
  const client = new Client({ name: "scoped-column", version: "1.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(a), server.connect(b)]);
  return {
    access, run,
    async report(level?: string, checkLevel?: string, options: { scope?: string; types?: string[]; zone?: string } = {}) {
      const { scope = "touched", types = ["junctions"], zone } = options;
      const { content } = await client.callTool({ name: "bim_run_script", arguments: {
        project_id: "local", model_id: m.head.modelId, level, zone, script: { source },
        clashes: { scope, types, detail: "full", level: checkLevel },
      } });
      const response = JSON.parse((content as { text: string }[])[0]!.text);
      expect(response.status).toBe("previewed");
      return response.clashes;
    },
    async close() { await client.close(); host.dispose(); await models.close(); },
  };
}

it("checks only the changed beam's contact on the requested storey without expanding the script read", async () => {
  const env = await open();
  try {
    const full = await env.report(undefined, "Level 1");
    expect(full).toMatchObject({ total: 1, findings: [{
      subject: "joint/high", elementIds: ["beam", "joint", "post"], message: expect.stringMatching(/gap of 30 mm/),
    }] });
    expect(await env.report("Level 2", "L1")).toEqual(full);
    expect(Object.keys(env.run.mock.calls[1]![0].slice.elements).sort()).toEqual(["L1", "L2", "beam", "beam-other"]);
    for (const scope of ["level", "all"]) {
      const all = await env.report(undefined, "Level 1", { scope });
      expect(all.total).toBe(2);
      expect(await env.report("Level 2", "Level 1", { scope })).toEqual(all);
    }
  } finally { await env.close(); }
});

it("preserves the zone filter when requesting another storey", async () => {
  const env = await open();
  try {
    const report = await env.report("Level 2", "Level 1", { scope: "all", zone: "Z1" });
    expect(report).toMatchObject({ total: 1, findings: [{ subject: "joint/high" }] });
  } finally { await env.close(); }
});

it.each(["remove-beam", "missing-post"] as const)("keeps a missing member on the contact's storey (%s)", async scenario => {
  const env = await open(scenario);
  try {
    const full = await env.report(undefined, "Level 1");
    expect(full).toMatchObject({ total: 1, findings: [{ subject: "joint/missing", at: { level: "Level 1" } }] });
    expect(await env.report("Level 2", "Level 1")).toEqual(full);
  } finally { await env.close(); }
});

it("does no extra read for the default storey or a report without junctions", async () => {
  const env = await open();
  try {
    expect(await env.report("Level 2")).toMatchObject({ total: 0 });
    expect(await env.report("Level 2", "l2")).toMatchObject({ total: 0 });
    await env.report("Level 2", "Level 1", { types: ["hard"] });
    expect(env.access.mock.calls.map(([, args]) => args.level)).toEqual(["Level 2", "Level 2", "Level 2"]);
  } finally { await env.close(); }
});
