import { z } from "zod";
import { NEC_EDITIONS, isDerivedDemandProfile, validateDemandProfile, type DemandProfile, type StoredDemandProfile } from "@permitzip/bim-calc";
import { catalogEntryOf, catalogRecords, type BimElement, type CatalogEntryTypeRow, type ModelState } from "@permitzip/bim-kernel";

/**
 * A demand profile saved in the project (#1098): the rules that turn what is
 * connected below a panel into its calculated load, written as data, kept
 * with the model so a schedule can name it and every process that draws the
 * schedule resolves the same rules. Stored type `demand_profile`, ids
 * `etype:demand_profile:<NAME>`. The record's name is the profile's id, which
 * is what a schedule stores as its rules.
 *
 * The profile is either whole (schema 2) or derived from another profile, a
 * registered one or one saved in this project, with a reason on every line it
 * changes. A whole profile is checked when it is saved. A derived one is
 * checked against its base when it is used, because the base can change.
 */

const text = (max: number) => z.string().trim().max(max);
const key = (max: number) => z.string().trim().min(1).max(max);

// A plain record at run time (so the tool list can describe it), read as a stored profile once it has passed the checks below.
const storedProfile = z
  .record(z.string(), z.unknown())
  .superRefine((profile, ctx) => {
    const stored = profile as unknown as StoredDemandProfile;
    if (typeof profile.id !== "string" || profile.id.trim() === "") {
      ctx.addIssue({ code: "custom", message: "the profile needs an id" });
      return;
    }
    if (typeof profile.base === "string") {
      if (profile.base.trim() === "") ctx.addIssue({ code: "custom", message: "a derived profile names the profile it starts from (base)" });
      if (profile.base === profile.id) ctx.addIssue({ code: "custom", message: "a derived profile can't start from itself" });
      if (!Array.isArray(profile.overrides)) ctx.addIssue({ code: "custom", message: "a derived profile lists its overrides" });
      return;
    }
    for (const problem of validateDemandProfile(stored as DemandProfile)) ctx.addIssue({ code: "custom", message: problem });
  }) as unknown as z.ZodType<StoredDemandProfile>;

export const demandProfileEntrySchema = z
  .object({
    type: z.literal("demand_profile"),
    /** The profile's id: what a schedule stores as its rules. */
    name: key(80),
    description: text(200).default(""),
    /** The code edition whose conductor, ampacity and motor tables go with the profile. */
    edition: z.enum(NEC_EDITIONS),
    /** The profile: whole (schema 2), or derived (`base`, `overrides` with a reason each). */
    profile: storedProfile,
    /** Values for the facts the profile declares, each in its declared unit (`{ floor_area: 250 }`). */
    facts: z.record(key(60), z.number().finite()).optional(),
  })
  .refine((entry) => entry.profile.id === entry.name, { message: "the record's name must be the profile's id", path: ["name"] });

export interface DemandProfileEntry {
  readonly type: "demand_profile";
  readonly name: string;
  readonly description: string;
  readonly edition: (typeof NEC_EDITIONS)[number];
  readonly profile: StoredDemandProfile;
  readonly facts?: Readonly<Record<string, number>>;
}

export function demandProfileEntryOf(elements: Readonly<Record<string, BimElement>>, name: string): DemandProfileEntry | null {
  return catalogEntryOf(elements, "demand_profile", name);
}

export const demandProfileEntries = (model: Pick<ModelState, "elements">) => catalogRecords(model, "demand_profile");

/** The profile's label as a person reads it in a picker. */
export function demandProfileEntryLabel(entry: DemandProfileEntry): string {
  const label = (entry.profile as { label?: unknown }).label;
  return typeof label === "string" && label.trim() !== "" ? label : entry.name;
}

export const DEMAND_PROFILE_ROW: CatalogEntryTypeRow = {
  type: "demand_profile",
  idPrefix: "demand_profile",
  label: "Demand profile",
  schema: demandProfileEntrySchema,
  nameOf: (entry) => {
    const name = (entry as { readonly name?: unknown }).name;
    return typeof name === "string" ? name : "";
  },
  summary: (entry) => {
    const e = entry as DemandProfileEntry;
    return `${demandProfileEntryLabel(e)}${isDerivedDemandProfile(e.profile) ? ` (from ${e.profile.base})` : ""}, NEC ${e.edition}`;
  },
  trade: () => "electrical",
};
