'use client'

import { useMemo, useState } from 'react'
import { Cable, CircleAlert, Server } from 'lucide-react'
import { type ModelState } from '@permitzip/bim-kernel'
import { defaultCircuitDescription, distributionEquipment, electricalConnections, isCircuitableLoad, linkLoad, memberName, panelSchedule, polesForMembers, slotChoiceLabel, slotChoices, planAddToCircuit, type CircuitTarget } from '@permitzip/bim-pack-electrical'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import type { SubmitCommand } from '../views-sheets/types'

const NEW = 'new'
/** Let the model pick: the next free slots that best even out the panel's phases. */
const AUTO = 'auto'

/**
 * Electrical › Add to circuit: what you selected goes on a circuit of the
 * panel you pick, in the free slots that best balance its phases (or the ones you choose),
 * or on a circuit that is already there. Why it can't is said before you
 * press anything. Esc or Cancel closes; nothing is saved until Add.
 */
export function AddToCircuitDialog({
  model,
  memberIds,
  initialPanelId,
  initialCircuitId = null,
  newLinkId,
  submit,
  onClose,
  onDone,
  onPlacePanel,
  onPickOnPlan,
}: {
  readonly model: ModelState
  readonly memberIds: readonly string[]
  /** The panel to start on: the one they are on, or the last one used here. */
  readonly initialPanelId: string | null
  /** Optional pre-selected existing circuit link id (e.g. chosen via "Pick circuit on plan"). */
  readonly initialCircuitId?: string | null
  /** Id the new circuit gets (kept while the dialog is open, so a retry makes one circuit). */
  readonly newLinkId: string
  readonly submit: SubmitCommand
  readonly onClose: () => void
  /** After it saved: the panel the circuit is on. */
  readonly onDone: (panelId: string) => void
  readonly onPlacePanel: () => void
  /** Let the user click a circuited device on the plan to join its circuit. */
  readonly onPickOnPlan?: () => void
}) {
  const els = model.elements
  const loads = memberIds.filter((id) => {
    const el = els[id]
    return el?.kind === 'part' && isCircuitableLoad(els, el)
  })
  const panels = useMemo(() => distributionEquipment(els).filter((d) => d.kind === 'panelboard' || d.kind === 'switchboard' || d.kind === 'disconnect'), [els])
  const [panelId, setPanelId] = useState<string>(() => (initialPanelId && panels.some((p) => p.id === initialPanelId) ? initialPanelId : panels.length === 1 ? (panels[0]?.id ?? '') : ''))
  const poles = polesForMembers(els, loads.map((elementId) => ({ elementId })))
  const schedule = panelId ? panelSchedule(els, panelId) : null
  const existing = useMemo(
    () =>
      (schedule?.circuits ?? [])
        .filter((c) => c.role === 'branch' && c.poles === poles)
        .sort((a, b) => (a.positions[0] ?? 0) - (b.positions[0] ?? 0)),
    [schedule, poles],
  )
  const skippedCircuits = (schedule?.circuits.length ?? 0) - existing.length
  const existingLoads = useMemo(() => {
    const map = new Map<string, number>()
    for (const c of existing) map.set(c.linkId, Math.round(linkLoad(model, c.linkId)?.inventory.va ?? 0))
    return map
  }, [model, existing])
  const loadVoltage = useMemo(() => {
    for (const id of loads) {
      const v = electricalConnections(els, id)[0]?.voltage
      if (v && v > 0) return v
    }
    return null
  }, [els, loads])
  const [circuit, setCircuit] = useState<string>(() => (initialCircuitId && existing.some((c) => c.linkId === initialCircuitId) ? initialCircuitId : NEW))
  const choices = panelId && poles ? slotChoices(els, panelId, poles) : []
  const [slotsPick, setSlotsPick] = useState<{ panel: string; key: string } | null>(null)
  const slotsKey = slotsPick && slotsPick.panel === panelId && (slotsPick.key === AUTO || choices.some((c) => c.join(',') === slotsPick.key)) ? slotsPick.key : AUTO
  const [breaker, setBreaker] = useState('')
  const [description, setDescription] = useState(() => defaultCircuitDescription(els, loads))
  const [submitError, setSubmitError] = useState<string | null>(null)

  const breakerA = breaker.trim() === '' ? null : Number(breaker)
  const breakerBad = breakerA !== null && (!Number.isFinite(breakerA) || breakerA <= 0)
  const target: CircuitTarget = circuit === NEW ? { kind: 'new', linkId: newLinkId, positions: slotsKey && slotsKey !== AUTO ? slotsKey.split(',').map(Number) : null, ratingA: breakerBad ? null : breakerA, description } : { kind: 'existing', linkId: circuit }
  const plan = panelId ? planAddToCircuit(model, loads, panelId, target) : null
  const moving = loads.filter((id) => electricalConnections(els, id).some((c) => c.circuit !== null)).length
  const only = loads.length === 1 ? els[loads[0] ?? ''] : undefined
  const noun = only?.kind === 'part' ? memberName(els, only) : `${loads.length} 个设备`
  const why = !panelId ? '请选择设备接入的配电箱。' : breakerBad ? '断路器单位为安培，需为大于 0 的数字（留空则使用默认值）。' : plan && !plan.ok ? plan.reason : null

  const send = (e: React.FormEvent) => {
    e.preventDefault()
    if (!plan?.ok || why) return
    for (let i = 0; i < plan.commands.length; i++) {
      const command = plan.commands[i]
      if (!command) continue
      const refusal = submit(command, i === plan.commands.length - 1 ? plan.label : '将设备从原回路上移除')
      if (refusal) {
        setSubmitError(refusal)
        return
      }
    }
    onDone(panelId)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="circuit-dialog">
        <form onSubmit={send} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{moving > 0 ? `更改 ${noun} 的回路` : `将 ${noun} 添加到回路`}</DialogTitle>
            <DialogDescription>
              {moving > 0 ? `${moving === loads.length ? '所选内容' : `其中 ${moving} 项`}当前在一条回路上，需先将其从原回路移除。` : '选择配电箱。为您自动挑选相位最均衡的空位，也可以自行选择。'} 此操作可撤销。
            </DialogDescription>
          </DialogHeader>
          {panels.length === 0 ? (
            <Empty className="border" data-testid="circuit-no-panel">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Server />
                </EmptyMedia>
                <EmptyTitle>暂无配电箱可接入回路</EmptyTitle>
                <EmptyDescription>先放置一个配电箱（电气 › 配电箱）并在属性中命名，然后重新选中这些设备并点击“添加到回路”。</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button type="button" variant="outline" onClick={onPlacePanel}>
                  <Server data-icon="inline-start" />
                  放置一个 120/208 V 配电箱
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="bm-circuit-panel">配电箱</FieldLabel>
                <Select
                  value={panelId}
                  onValueChange={(v) => {
                    setPanelId(v)
                    setCircuit(NEW)
                    setSubmitError(null)
                  }}
                >
                  <SelectTrigger id="bm-circuit-panel" data-testid="circuit-panel-select">
                    <SelectValue placeholder="选择设备接入的配电箱" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {panels.map((p) => (
                        <SelectItem key={p.id} value={p.id} data-testid={`circuit-panel-option-${p.id}`}>
                          {p.name} · {p.system}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              {(existing.length > 0 || onPickOnPlan) && (
                <Field>
                  <FieldLabel>回路</FieldLabel>
                  <div className="flex flex-wrap items-center gap-2">
                    {existing.length > 0 && (
                      <ToggleGroup type="single" variant="outline" value={circuit === NEW ? NEW : 'existing'} onValueChange={(v) => v && setCircuit(v === NEW ? NEW : (existing[0]?.linkId ?? NEW))} aria-label="新回路或已有回路">
                        <ToggleGroupItem value={NEW}>新建回路</ToggleGroupItem>
                        <ToggleGroupItem value="existing">添加到 {schedule?.name} 上的一个</ToggleGroupItem>
                      </ToggleGroup>
                    )}
                    {onPickOnPlan && (
                      <Button type="button" variant="outline" size="sm" onClick={onPickOnPlan} data-testid="circuit-pick-on-plan">
                        在图纸上选择回路
                      </Button>
                    )}
                  </div>
                </Field>
              )}
              {circuit !== NEW ? (
                <Field>
                  <FieldLabel htmlFor="bm-circuit-existing">已有回路</FieldLabel>
                  <Select value={circuit} onValueChange={setCircuit}>
                    <SelectTrigger id="bm-circuit-existing">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {existing.map((c) => {
                          const va = existingLoads.get(c.linkId) ?? 0
                          const breakerCapVa = loadVoltage && c.ratingA ? loadVoltage * c.ratingA : null
                          const pct = breakerCapVa && breakerCapVa > 0 ? Math.round((va / breakerCapVa) * 100) : null
                          const loadText = `${va} VA${c.ratingA ? ` / ${c.ratingA}A` : ''}${pct !== null ? ` (${pct}%)` : ''}`
                          return (
                            <SelectItem key={c.linkId} value={c.linkId}>
                              {c.name} · {c.description || '无描述'} · {loadText} · 上有 {c.members.length} 项
                            </SelectItem>
                          )
                        })}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  {skippedCircuits > 0 && (
                    <FieldDescription>
                      显示 {schedule?.name} 上的{poles ? `${poles} 极` : '匹配的'}分支回路。另有 {skippedCircuits} 条回路被隐藏（极数不同或为馈线）。
                    </FieldDescription>
                  )}
                </Field>
              ) : (
                panelId && (
                  <FieldGroup className="grid grid-cols-2 gap-3">
                    <Field>
                      <FieldLabel htmlFor="bm-circuit-slots">空位</FieldLabel>
                      <Select value={slotsKey} onValueChange={(key) => setSlotsPick({ panel: panelId, key })} disabled={choices.length === 0}>
                        <SelectTrigger id="bm-circuit-slots" data-testid="circuit-slots-select" aria-label="空位">
                          <SelectValue placeholder={choices.length === 0 ? '无空位' : '空位'} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value={AUTO}>平衡相位（推荐）</SelectItem>
                            {choices.map((c) => (
                              <SelectItem key={c.join(',')} value={c.join(',')}>
                                {slotChoiceLabel(els, panelId, c)}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <FieldDescription>{poles ? `${poles} 极断路器` : '这些需要不同的断路器'}</FieldDescription>
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="bm-circuit-breaker">断路器 (A)</FieldLabel>
                      <Input id="bm-circuit-breaker" inputMode="numeric" placeholder="默认" value={breaker} onChange={(e) => setBreaker(e.target.value)} />
                      <FieldDescription>留空：使用机组 MOCP，否则为 20 A</FieldDescription>
                    </Field>
                    <Field className="col-span-2">
                      <FieldLabel htmlFor="bm-circuit-description">描述</FieldLabel>
                      <Input id="bm-circuit-description" value={description} maxLength={120} onChange={(e) => setDescription(e.target.value)} />
                    </Field>
                  </FieldGroup>
                )
              )}
            </FieldGroup>
          )}
          <ItemGroup className="max-h-40 gap-1 overflow-y-auto" aria-label="接入回路的设备">
            {loads.map((id) => {
              const el = els[id]
              const conn = electricalConnections(els, id)[0]
              return (
                <Item key={id} size="sm" variant="muted">
                  <ItemContent>
                    <ItemTitle className="text-xs">
                      {el?.kind === 'part' ? memberName(els, el) : id}
                      {conn?.circuit ? (
                        <span className="ml-1.5 font-normal text-muted-foreground">（回路 {conn.circuit.name}）</span>
                      ) : null}
                    </ItemTitle>
                    <ItemDescription className="text-xs">
                      {conn?.voltage ? `${conn.voltage} V，${conn.poles ?? 1} 极` : '未设置电压'}
                      {conn?.loadVa ? `，${Math.round(conn.loadVa)} VA` : ''}
                      {conn?.circuit ? ` · 当前在回路 ${conn.circuit.name} 上` : ' · 尚未接入回路'}
                    </ItemDescription>
                  </ItemContent>
                </Item>
              )
            })}
          </ItemGroup>
          {why ? (
            panels.length > 0 && (
              <Alert variant="destructive" data-testid="circuit-refusal">
                <CircleAlert />
                <AlertTitle>无法添加此回路</AlertTitle>
                <AlertDescription>{why}</AlertDescription>
              </Alert>
            )
          ) : (
            plan?.ok && (
              <p className="text-sm" data-testid="circuit-summary">
                结果：<span className="font-medium">{plan.summary}</span>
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
            <Button type="submit" disabled={why !== null || panels.length === 0} data-testid="circuit-submit">
              <Cable data-icon="inline-start" />
              {circuit === NEW ? '添加到回路' : '添加到该回路'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
