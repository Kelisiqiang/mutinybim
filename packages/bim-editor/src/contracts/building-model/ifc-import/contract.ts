import { z } from "zod"

/**
 * What the Propose changes dialog and its routes say to each other (round 9
 * I9). Browser-safe: no Node imports. People only: there is no agent tool
 * for this (the round's tool-token plan).
 */

export const agreementViewSchema = z.object({
  version: z.string(),
  title: z.string(),
  body: z.string(),
  sha256: z.string(),
  acceptedAt: z.string().nullable(),
})
export type AgreementView = z.infer<typeof agreementViewSchema>

export const proposeStateSchema = z.object({
  agreement: agreementViewSchema,
  reference: z.object({ id: z.string(), label: z.string(), disciplines: z.array(z.string()), contributor: z.string().nullable() }),
  /** Why the button can't run here, in words; null when it can. */
  blocked: z.string().nullable(),
  defaultName: z.string(),
})
export type ProposeState = z.infer<typeof proposeStateSchema>

export const proposeStartBodySchema = z.object({
  agreementVersion: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(70),
})
export type ProposeStartBody = z.infer<typeof proposeStartBodySchema>

export const proposeStartedSchema = z.object({ jobId: z.string(), runId: z.string(), modelId: z.string() })
export type ProposeStarted = z.infer<typeof proposeStartedSchema>

const classLineSchema = z.object({
  classId: z.string().nullable(),
  label: z.string(),
  converted: z.number(),
  linked: z.array(z.object({ reason: z.string(), count: z.number() })),
})

const objectIdentity = { sourceId: z.string(), entity: z.string(), name: z.string().nullable() }
const fieldValueSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("length"), value: z.number(), unit: z.literal("mm") }),
  z.object({ kind: z.literal("boolean"), value: z.boolean() }),
  z.object({ kind: z.literal("global-id"), value: z.string().regex(/^[0-3][0-9A-Za-z_$]{21}$/) }),
])
const fieldCheckSchema = z.object({
  label: z.string(),
  sourceField: z.string(),
  outcome: z.enum(["preserved", "changed", "unread", "not-carried"]),
  sourceValue: fieldValueSchema.nullable(),
  branchValue: fieldValueSchema.nullable(),
})
const openingGeometryValueSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("length"), value: z.number(), unit: z.literal("mm") }),
  z.object({ kind: z.literal("angle"), value: z.number().min(0).lt(180), unit: z.literal("deg") }),
])
const openingGeometryCheckSchema = fieldCheckSchema.extend({
  sourceValue: openingGeometryValueSchema.nullable(),
  branchValue: openingGeometryValueSchema.nullable(),
})
const objectEvidenceRowSchema = z.discriminatedUnion("outcome", [
  z.object({
    ...objectIdentity, outcome: z.literal("converted"), elementId: z.string(), classLabel: z.string(),
    ambiguousSource: z.literal(true).optional(),
    fieldChecks: z.array(fieldCheckSchema).optional(), openingGeometryChecks: z.array(openingGeometryCheckSchema).optional(),
  }),
  z.object({ ...objectIdentity, outcome: z.literal("linked"), reason: z.string() }),
  z.object({ ...objectIdentity, outcome: z.literal("unreadable"), reason: z.string() }),
])

export const importReportSchema = z.object({
  source: z.object({ id: z.string(), label: z.string(), disciplines: z.array(z.string()) }),
  converted: z.number(),
  stayLinked: z.number(),
  levelsAdded: z.array(z.string()),
  classes: z.array(classLineSchema),
  notes: z.array(z.string()),
  summary: z.string(),
  objectEvidence: z.object({
    total: z.number(), rows: z.array(objectEvidenceRowSchema),
    landing: z.object({ modelId: z.string(), revision: z.number().int().nonnegative() }).optional(),
  }).optional(),
  pipeSlopeReview: z.object({
    total: z.number().int().nonnegative(),
    groups: z.array(z.object({
      sourceGroupId: z.string().regex(/^[0-3][0-9A-Za-z_$]{21}$/),
      name: z.string().max(80),
      bands: z.array(z.object({ maxNominalIn: z.number().positive().max(1000), inPerFt: z.number().min(0).max(2) })).min(1).max(20),
      status: z.enum(["not_reviewed", "planned", "not_planned"]),
    })).max(32),
  }).optional(),
})
export type ImportReportView = z.infer<typeof importReportSchema>
export type ImportObjectEvidenceView = NonNullable<ImportReportView["objectEvidence"]>

export const proposeProgressSchema = z.object({
  status: z.enum(["converting", "landing", "done", "failed", "cancelled"]),
  total: z.number(),
  landed: z.number(),
  branchId: z.string().nullable(),
  report: importReportSchema.nullable(),
  error: z.string().nullable(),
})
export type ProposeProgress = z.infer<typeof proposeProgressSchema>

export const PROPOSE_WORDS = {
  button: "向此模型提议修改",
  title: (label: string) => `向 ${label} 提议修改`,
  intro: "这会将此关联模型的副本作为您自己的分支打开。墙、门、房间、板、柱、梁，以及插件可引入的管线与构件在那里变为可编辑；其余内容继续从关联模型显示。Main 不变。",
  agree: "我接受这些条款",
  start: "作为我的分支打开",
  converting: "正在转换关联模型…",
  landing: (landed: number, total: number) => `添加到您的分支：${landed.toLocaleString()} / ${total.toLocaleString()}`,
  stop: "停止",
  openBranch: "打开分支",
  done: "您的分支已就绪。",
  stopped: "已停止。",
  notConfigured: "此项目尚未设置实时编辑，因此关联模型无法在此作为分支打开。",
  notReady: "此关联模型的当前版本尚未就绪，请等待其转换完成。",
  fixture: "项目的测试模型无法作为分支打开。",
} as const

/** A short default name for the branch: "Proposal: <model>". */
export function defaultProposalName(label: string): string {
  return `Proposal: ${label}`.slice(0, 70)
}
