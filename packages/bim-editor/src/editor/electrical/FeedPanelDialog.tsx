'use client'

import { useState } from 'react'
import { CircleAlert, Unplug } from 'lucide-react'
import { ampsFromVa, q } from '@permitzip/bim-calc'
import { type ModelState } from '@permitzip/bim-kernel'
import { distributionEquipment, distributionOf, feederPolesFor, panelSchedule, slotChoiceLabel, slotChoices, planFeed } from '@permitzip/bim-pack-electrical'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import type { SubmitCommand } from '../views-sheets/types'

/**
 * Electrical › Feed panel: the selected panel or transformer gets its feeder
 * from a breaker in the panel or switchboard you pick, or straight from a
 * transformer's secondary. A panel that is already fed moves to the new
 * source. Voltage, phase and pole mismatches are said before you press Feed.
 */
export function FeedPanelDialog({
  model,
  fedId,
  newLinkId,
  submit,
  onClose,
  onDone,
}: {
  readonly model: ModelState
  readonly fedId: string
  readonly newLinkId: string
  readonly submit: SubmitCommand
  readonly onClose: () => void
  readonly onDone: (sourceId: string) => void
}) {
  const els = model.elements
  const fed = panelSchedule(els, fedId)
  const sources = distributionEquipment(els).filter((d) => d.id !== fedId)
  const [sourceId, setSourceId] = useState(fed?.fedBy?.sourceId ?? '')
  const source = sourceId ? panelSchedule(els, sourceId) : null
  const poles = feederPolesFor(els, fedId)
  const choices = sourceId && poles && source?.spaces !== null ? slotChoices(els, sourceId, poles, fed?.fedBy?.linkId) : []
  const [slotsPick, setSlotsPick] = useState<{ source: string; key: string } | null>(null)
  const current = fed?.fedBy && fed.fedBy.sourceId === sourceId ? fed.fedBy.positions.join(',') : null
  const slotsKey = slotsPick?.source === sourceId && choices.some((c) => c.join(',') === slotsPick.key) ? slotsPick.key : (current ?? choices[0]?.join(',') ?? '')
  const [breaker, setBreaker] = useState('')
  const [feederType, setFeederType] = useState('')
  const [submitError, setSubmitError] = useState<string | null>(null)
  if (!fed) return null

  const breakerA = breaker.trim() === '' ? null : Number(breaker)
  const breakerBad = breakerA !== null && (!Number.isFinite(breakerA) || breakerA <= 0)
  // A transformer has no main or bus to take the feeder breaker from: the engineer sizes its primary breaker.
  const fedPart = els[fedId]
  const fedInfo = fedPart?.kind === 'part' ? distributionOf(els, fedPart) : null
  const primaryFla = fedInfo?.kind === 'transformer' && fedInfo.kva ? ampsFromVa(q(fedInfo.kva * 1000, 'VA'), q(fedInfo.supply.lineToLine, 'V'), fedInfo.supply.phases) : null
  const needsBreaker = fedInfo?.kind === 'transformer' && source?.spaces !== null && breakerA === null
  const plan = sourceId ? planFeed(model, fedId, sourceId, { linkId: newLinkId, positions: source?.spaces !== null && slotsKey ? slotsKey.split(',').map(Number) : null, ratingA: breakerBad ? null : breakerA, feederType }) : null
  const why = !sourceId
    ? `请选择供电来源以供电给 ${fed.name}。`
    : breakerBad
      ? '断路器单位为安培，需为大于 0 的数字（留空则使用默认值）。'
      : plan && !plan.ok
        ? plan.reason
        : needsBreaker
          ? `请输入 ${fed.name} 的主断路器：变压器没有主开关可供取用。`
          : null

  const send = (e: React.FormEvent) => {
    e.preventDefault()
    if (!plan?.ok || why) return
    for (const command of plan.commands) {
      const refusal = submit(command, plan.label)
      if (refusal) {
        setSubmitError(refusal)
        return
      }
    }
    onDone(sourceId)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="feed-dialog">
        <form onSubmit={send} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>供电给 {fed.name}</DialogTitle>
            <DialogDescription>
              {fed.name} 需要 {fed.supply ?? fed.system}。{fed.fedBy ? `它当前由 ${fed.fedBy.sourceName} 供电；此操作将其馈线移至新来源。` : '请选择供电来源。'} 此操作可撤销。
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="bm-feed-source">供电来源</FieldLabel>
              <Select
                value={sourceId}
                onValueChange={(v) => {
                  setSourceId(v)
                  setSubmitError(null)
                }}
              >
                <SelectTrigger id="bm-feed-source" data-testid="feed-source-select">
                  <SelectValue placeholder="选择配电箱、开关柜或变压器" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {sources.map((s) => (
                      <SelectItem key={s.id} value={s.id} data-testid={`feed-source-option-${s.id}`}>
                        {s.name} · {s.system}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {sources.length === 0 && <FieldDescription>暂无其他供电来源：请从「电气 › 配电箱」放置一个开关柜、配电箱或变压器。</FieldDescription>}
            </Field>
            {source && source.spaces === null ? (
              <FieldDescription>变压器的二次侧直接为它的配电箱供电：{source.name} 上没有断路器空位。</FieldDescription>
            ) : (
              sourceId && (
                <FieldGroup className="grid grid-cols-2 gap-3">
                  <Field>
                    <FieldLabel htmlFor="bm-feed-slots">{source?.name} 上的空位</FieldLabel>
                    <Select value={slotsKey} onValueChange={(key) => setSlotsPick({ source: sourceId, key })} disabled={choices.length === 0}>
                      <SelectTrigger id="bm-feed-slots" data-testid="feed-slots-select">
                        <SelectValue placeholder={choices.length === 0 ? '无空位' : '空位'} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {choices.map((c) => (
                            <SelectItem key={c.join(',')} value={c.join(',')}>
                              {slotChoiceLabel(els, sourceId, c)}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FieldDescription>{poles ? `${poles} 极断路器` : ''}</FieldDescription>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="bm-feed-breaker">断路器 (A)</FieldLabel>
                    <Input id="bm-feed-breaker" inputMode="numeric" placeholder={fedInfo?.kind === 'transformer' ? '必填' : '默认'} value={breaker} onChange={(e) => setBreaker(e.target.value)} data-testid="feed-breaker" />
                    <FieldDescription>{primaryFla !== null ? `${fed.name} 在一次侧满载时取电 ${Math.round(primaryFla)} A；请按您的计算确定断路器` : `留空：${fed.name} 的主开关，否则为其母线`}</FieldDescription>
                  </Field>
                </FieldGroup>
              )
            )}
            <Field>
              <FieldLabel htmlFor="bm-feed-type">馈线类型（可选）</FieldLabel>
              <Input id="bm-feed-type" placeholder="F225" maxLength={40} value={feederType} onChange={(e) => setFeederType(e.target.value)} />
            </Field>
          </FieldGroup>
          {why ? (
            <Alert variant="destructive" data-testid="feed-refusal">
              <CircleAlert />
              <AlertTitle>无法从此来源供电</AlertTitle>
              <AlertDescription>{why}</AlertDescription>
            </Alert>
          ) : (
            plan?.ok && (
              <p className="text-sm" data-testid="feed-summary">
                将生成 <span className="font-medium">{plan.summary}</span>
              </p>
            )
          )}
          {submitError && (
            <FieldDescription className="text-danger-600" role="alert">
              {submitError}
            </FieldDescription>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={why !== null} data-testid="feed-submit">
              <Unplug data-icon="inline-start" />
              供电给 {fed.name}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
