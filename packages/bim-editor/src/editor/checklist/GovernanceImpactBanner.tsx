'use client'

import { useState } from 'react'
import { AlertTriangle, FileWarning, Scale, ShieldAlert } from 'lucide-react'
import { isDeterminationRecord, type Command, type ModelState } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'

/**
 * Governance impact banner for pending agent/script merges across standalone
 * MutinyBIM, BYO-AI (Grok/OpenAI/Anthropic), and the host app.
 *
 * Surfaces three independent governance checks on a pending merge:
 *   1. `self_clashes`     — hard/soft self-clashes introduced by the change
 *   2. `decision_impacts` — active prior determinations affected by the change,
 *                           with a 1-click "Supersede prior decision" action
 *   3. `detail_impacts`   — linked drafting/detail views that may now be stale
 */

export interface GovernanceSelfClashItem {
  readonly id?: string
  readonly rule?: string
  readonly severity?: 'error' | 'warning' | 'info'
  readonly message: string
  readonly elementIds?: readonly string[]
}

export interface GovernanceDecisionImpact {
  readonly id: string
  readonly kind?: 'determination' | 'rule' | 'requirement_state'
  readonly subjectId: string
  readonly key: string
  readonly title: string
  readonly status?: string
  readonly publicNote?: string
  readonly superseded?: boolean
  readonly supersededBy?: string
}

export interface GovernanceDetailImpact {
  readonly viewId: string
  readonly viewName: string
  readonly matchedElementIds?: readonly string[]
  readonly matchedSystemIds?: readonly string[]
  readonly deletedElementIds?: readonly string[]
  readonly notice: string
}

export interface GovernanceImpactData {
  readonly self_clashes?: readonly GovernanceSelfClashItem[]
  readonly decision_impacts?: readonly GovernanceDecisionImpact[]
  readonly detail_impacts?: readonly GovernanceDetailImpact[]
  /** CamelCase aliases matching `@permitzip/bim-script` output shapes directly. */
  readonly selfClashes?: readonly GovernanceSelfClashItem[]
  readonly decisionImpacts?: readonly GovernanceDecisionImpact[]
  readonly detailImpacts?: readonly GovernanceDetailImpact[]
}

export interface GovernanceImpactBannerProps {
  readonly impacts: GovernanceImpactData | null | undefined
  /** Called when the reviewer clicks "Supersede prior decision" on an impacted determination. */
  readonly onSupersedeDecision?: (impact: GovernanceDecisionImpact) => void | Promise<void>
  /** Optional callback to select clashing or impacted model elements. */
  readonly onSelectElements?: (ids: readonly string[]) => void
  /** Optional callback to open a stale linked detail view. */
  readonly onOpenView?: (viewId: string) => void
  /** Optional open model + command submit fallback for standalone 1-click supersede. */
  readonly model?: ModelState | null
  readonly submit?: (command: Command, undoLabel: string) => string | null
  readonly actorName?: string
  readonly busy?: boolean
}

function normalizedImpacts(data: GovernanceImpactData | null | undefined): {
  readonly selfClashes: readonly GovernanceSelfClashItem[]
  readonly decisionImpacts: readonly GovernanceDecisionImpact[]
  readonly detailImpacts: readonly GovernanceDetailImpact[]
} {
  if (!data) return { selfClashes: [], decisionImpacts: [], detailImpacts: [] }
  return {
    selfClashes: data.self_clashes ?? data.selfClashes ?? [],
    decisionImpacts: data.decision_impacts ?? data.decisionImpacts ?? [],
    detailImpacts: data.detail_impacts ?? data.detailImpacts ?? [],
  }
}

export function hasGovernanceImpacts(data: GovernanceImpactData | null | undefined): boolean {
  const { selfClashes, decisionImpacts, detailImpacts } = normalizedImpacts(data)
  return selfClashes.length > 0 || decisionImpacts.length > 0 || detailImpacts.length > 0
}

export function GovernanceImpactBanner({
  impacts,
  onSupersedeDecision,
  onSelectElements,
  onOpenView,
  model = null,
  submit,
  actorName = 'Reviewer',
  busy = false,
}: GovernanceImpactBannerProps) {
  const { selfClashes, decisionImpacts, detailImpacts } = normalizedImpacts(impacts)
  const [supersededIds, setSupersededIds] = useState<ReadonlySet<string>>(() => new Set())
  const [workingId, setWorkingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  if (selfClashes.length === 0 && decisionImpacts.length === 0 && detailImpacts.length === 0) {
    return null
  }

  const handleSupersede = async (impact: GovernanceDecisionImpact) => {
    setActionError(null)
    setWorkingId(impact.id)
    try {
      if (onSupersedeDecision) {
        await onSupersedeDecision(impact)
        setSupersededIds((prev) => new Set([...prev, impact.id]))
        return
      }
      if (submit && model) {
        const existing = model.elements[impact.id]
        const det = existing && isDeterminationRecord(existing) ? existing.determination : null
        const newDeterminationId = `${impact.id}:superseded:${Date.now()}`
        const confidence: 'high' | 'medium' | 'low' =
          det?.confidence === 'low' ? 'low' : det?.confidence === 'medium' ? 'medium' : 'high'
        const refusal = submit(
          {
            type: 'supersede_determination',
            determinationId: impact.id,
            newDeterminationId,
            value: det?.value ?? impact.title,
            ...(det?.unit ? { unit: det.unit } : {}),
            ...(det?.title ? { title: det.title } : { title: impact.title }),
            reasoning: `在合并审查时取代了先前决定 "${impact.title}"。`,
            decidedBy: actorName,
            decidedAt: new Date().toISOString(),
            confidence,
          },
          `取代决定 ${impact.title}`,
        )
        if (refusal) {
          setActionError(refusal)
          return
        }
        setSupersededIds((prev) => new Set([...prev, impact.id]))
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '无法取代先前决定。')
    } finally {
      setWorkingId(null)
    }
  }

  const canSupersede = Boolean(onSupersedeDecision || (submit && model))

  return (
    <div className="mt-2 flex flex-col gap-2" data-testid="governance-impact-banner">
      {actionError ? (
        <Alert variant="destructive" data-testid="governance-action-error">
          <AlertDescription className="text-xs">{actionError}</AlertDescription>
        </Alert>
      ) : null}

      {selfClashes.length > 0 ? (
        <Alert variant="destructive" data-testid="governance-self-clashes">
          <ShieldAlert className="size-4" aria-hidden />
          <AlertTitle className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span>检测到自冲突</span>
            <Badge variant="destructive" data-testid="governance-self-clashes-count">
              {selfClashes.length} {selfClashes.length === 1 ? '项自冲突' : '项自冲突'}
            </Badge>
          </AlertTitle>
          <AlertDescription>
            <ul className="mt-1 flex flex-col gap-1 text-xs">
              {selfClashes.slice(0, 6).map((clash, idx) => (
                <li key={clash.id ?? `self-clash-${idx}`} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{clash.message}</span>
                  {onSelectElements && clash.elementIds && clash.elementIds.length > 0 ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onSelectElements(clash.elementIds!)}
                      data-testid="governance-self-clash-select"
                    >
                      选择
                    </Button>
                  ) : null}
                </li>
              ))}
              {selfClashes.length > 6 ? (
                <li className="text-muted-foreground">还有 {selfClashes.length - 6} 项自冲突</li>
              ) : null}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {decisionImpacts.length > 0 ? (
        <Alert data-testid="governance-decision-impacts">
          <Scale className="size-4" aria-hidden />
          <AlertTitle className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span>受影响的先前工程决定</span>
            <Badge variant="secondary" data-testid="governance-decision-impacts-count">
              {decisionImpacts.length}
            </Badge>
          </AlertTitle>
          <AlertDescription>
            <ul className="mt-1 flex flex-col gap-2 text-xs">
              {decisionImpacts.map((impact) => {
                const isSuperseded = Boolean(impact.superseded || supersededIds.has(impact.id))
                const isDetermination = (impact.kind ?? 'determination') === 'determination'
                return (
                  <li
                    key={impact.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-2"
                    data-testid={`governance-decision-item-${impact.id}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{impact.title}</span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {impact.id}
                        </Badge>
                        {isSuperseded ? (
                          <Badge variant="secondary" data-testid={`governance-decision-superseded-${impact.id}`}>
                            已取代
                          </Badge>
                        ) : (
                          <Badge variant="destructive">生效中</Badge>
                        )}
                      </div>
                      {impact.publicNote ? (
                        <p className="mt-0.5 text-muted-foreground">{impact.publicNote}</p>
                      ) : null}
                    </div>
                    {isDetermination && !isSuperseded ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || workingId === impact.id || !canSupersede}
                        title={canSupersede ? `取代决定 ${impact.id}` : '请提供取代处理逻辑或打开模型以取代此决定'}
                        onClick={() => void handleSupersede(impact)}
                        data-testid="governance-supersede-decision"
                      >
                        <AlertTriangle data-icon="inline-start" className="size-3.5" aria-hidden />
                        取代先前决定
                      </Button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {detailImpacts.length > 0 ? (
        <Alert data-testid="governance-detail-impacts">
          <FileWarning className="size-4" aria-hidden />
          <AlertTitle className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span>关联详图可能已过期</span>
            <Badge variant="outline" data-testid="governance-detail-impacts-count">
              {detailImpacts.length}
            </Badge>
          </AlertTitle>
          <AlertDescription>
            <ul className="mt-1 flex flex-col gap-1.5 text-xs">
              {detailImpacts.map((detail) => (
                <li key={detail.viewId} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-medium">{detail.viewName}</span>: {detail.notice}
                  </span>
                  {onOpenView ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onOpenView(detail.viewId)}
                      data-testid={`governance-open-detail-${detail.viewId}`}
                    >
                      打开详图
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}
