/**
 * @jest-environment node
 *
 * Turning emergency on for a fixture writes the same power source from a
 * script (`equipment.controlZone`) as from the editor's Controls dialog and
 * Inspector (idea bank #21). Both call the electrical pack's
 * `emergencyModeOnEnable`. Synthetic fixtures only.
 *
 * Before: the kit kept a stated generator or inverter and wrote a battery pack
 * for everything else, so a fixture on a lighting inverter's branch got a
 * battery pack from a script but was left to its circuit by the editor.
 */
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS, builtinPartType, executeCommand, withUpgradePolicy, type Command, type ModelState, type ParamValue, type Revision } from "@permitzip/bim-kernel";
import { collectPlacedLuminaires } from "@permitzip/bim-pack-electrical";
import { SERVER_FEATURES } from "@permitzip/bim-sync";
import { syncLuminaireEmergencyEdits } from "../../bim-editor/src/editor/electrical/emergency-sync";
import { defineScript, equipment, runScript, sliceModel, type ScriptOutput } from "../src";

installFirstPartyAddOns();

const FT = 304.8;

/** A source part feeding one troffer on an electrical branch circuit. */
function build(source: { family: string; mark: string }, stated?: string): ModelState {
  const panel = builtinPartType("builtin:panelboard-225@1")!;
  const troffer = builtinPartType("builtin:troffer-2x4-led@1")!;
  const values: Record<string, ParamValue> = { "electrical.egress_fixture": false, ...(stated ? { "electrical.emergency_mode": stated } : {}) };
  const commands: Command[] = [
    { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 },
    { type: "save_part_types", types: [{ typeId: "type-src", definition: { ...panel.definition, familyName: source.family, typeName: "277/480 V", typeValues: { ...panel.definition.typeValues, voltage: 480 } } }, { typeId: troffer.id, definition: troffer.definition }] },
    { type: "place_part", partId: "src-1", typeId: "type-src", levelId: "L1", position: { x: 0, y: 0 }, mark: source.mark },
    { type: "place_part", partId: "lt-1", typeId: troffer.id, levelId: "L1", position: { x: 10 * FT, y: 3 * FT }, offsetMm: 9 * FT, mark: "F1", values },
    { type: "create_service_link", linkId: "src-1-c1", sourceId: "src-1", members: [{ elementId: "lt-1" }] },
  ];
  return withUpgradePolicy(
    () => true,
    () => {
      let m: ModelState = { modelId: "em-kit-editor", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS };
      for (const cmd of commands) {
        const r = executeCommand(m, cmd);
        if (!r.ok) throw new Error(`${cmd.type} failed: ${r.error.message}`);
        m = r.model;
      }
      return m;
    },
  );
}

/** What the editor writes to `electrical.emergency_mode` when the fixture is set to switched EM. */
function editorWrites(model: ModelState): ParamValue | null | undefined {
  const part = model.elements["lt-1"];
  if (part?.kind !== "part") throw new Error("missing fixture");
  const type = model.elements[part.typeId];
  const synced = syncLuminaireEmergencyEdits(part, type?.kind === "part_type" ? type.definition : null, { emergency_mode: "switched" }, {}, model.elements);
  return synced.packValues["electrical.emergency_mode"];
}

/** What the kit writes, and the model after applying it. */
async function kitWrites(model: ModelState, ids?: string[]): Promise<{ mode: ParamValue | null | undefined; after: ModelState }> {
  const script = defineScript({
    kind: "layout",
    reads: ids ? { ids } : { kinds: ["part", "part_type", "service_link"] },
    parameters: {},
    run(ctx) {
      equipment.controlZone(ctx, { leg: "a", controllers: [], loads: ["lt-1"], emergencyMode: "switched" });
    },
  });
  const output: ScriptOutput = await runScript(script, { slice: sliceModel(model, script.manifest.reads, [], SERVER_FEATURES), values: {}, scriptHash: "em-kit-editor" });
  if (output.kind !== "edits") throw new Error(`expected edits, got ${output.kind}`);
  let mode: ParamValue | null | undefined;
  let after = model;
  for (const batch of output.batches) {
    for (const cmd of batch.commands) {
      if (cmd.type === "set_element_values" && cmd.values && "electrical.emergency_mode" in cmd.values) mode = cmd.values["electrical.emergency_mode"];
    }
    const r = withUpgradePolicy(() => true, () => executeCommand(after, batch));
    if (!r.ok) throw new Error(`${batch.type} failed: ${r.error.message}`);
    after = r.model;
  }
  return { mode, after };
}

const modeOf = (model: ModelState) => collectPlacedLuminaires(model).find((l) => l.id === "lt-1")?.photo.emergencyMode;

describe("emergency power source on enable: kit and editor agree", () => {
  it("a PV inverter is not emergency backing: both write a battery pack", async () => {
    const model = build({ family: "Solar PV inverter", mark: "INV-1" });
    const kit = await kitWrites(model);
    expect({ kit: kit.mode, editor: editorWrites(model) }).toEqual({ kit: "battery_pack", editor: "battery_pack" });
    expect(modeOf(kit.after)).toBe("battery_pack");
  });

  it("a mark of INV-1 on an ordinary panel is not proof of an inverter: both write a battery pack", async () => {
    const model = build({ family: "Panelboard", mark: "INV-1" });
    const kit = await kitWrites(model);
    expect({ kit: kit.mode, editor: editorWrites(model) }).toEqual({ kit: "battery_pack", editor: "battery_pack" });
    expect(modeOf(kit.after)).toBe("battery_pack");
  });

  it("a lighting inverter on a branch link: both leave the source to the circuit, which reads as inverter", async () => {
    const model = build({ family: "Lighting inverter", mark: "LI-1" });
    const kit = await kitWrites(model);
    expect({ kit: kit.mode, editor: editorWrites(model) }).toEqual({ kit: null, editor: null });
    expect(modeOf(kit.after)).toBe("inverter");
  });

  it("asks for the omitted source before falling back to battery on a fixture-only slice", async () => {
    const model = build({ family: "Lighting inverter", mark: "LI-1" });
    await expect(kitWrites(model, ["lt-1"])).rejects.toThrow(/src-1.*reads\.ids/);
    const kit = await kitWrites(model, ["lt-1", "src-1"]);
    expect(kit.mode).toBeNull();
    expect(modeOf(kit.after)).toBe("inverter");
  });

  it("a stated power source is kept by both, even on a lighting inverter", async () => {
    const model = build({ family: "Lighting inverter", mark: "LI-1" }, "generator_circuit");
    const kit = await kitWrites(model);
    expect({ kit: kit.mode, editor: editorWrites(model) }).toEqual({ kit: "generator_circuit", editor: "generator_circuit" });
    expect(modeOf(kit.after)).toBe("generator_circuit");
  });
});
