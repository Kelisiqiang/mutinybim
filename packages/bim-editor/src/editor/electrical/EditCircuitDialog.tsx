'use client'

import { useState } from 'react'
import { CircleAlert, Ruler, Save, Trash2, X } from 'lucide-react'
import { PERMITZIP_DESIGN_CRITERIA, type NecEdition } from '@permitzip/bim-calc'
import { sizeFeederFromDemand, describeCircuit, distributionOf, feederTypeText, slotChoiceLabel, slotChoices, type ElectricalLoadEngine, planEditCircuit, linkLoad } from '@permitzip/bim-pack-electrical'
import { organizationOf, type ConductorSet, type ModelState } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../../ui/alert-dialog'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import type { SubmitCommand } from '../views-sheets/types'

/** Conductor sizes as drawings write them, smallest first. */
export const WIRE_SIZES = ['14', '12', '10', '8', '6', '4', '3', '2', '1', '1/0', '2/0', '3/0', '4/0', '250', '300', '350', '400', '500'] as const
const DEFAULT_WIRE = 'default'

/**
 * Edit circuit: its slots (moved on the same panel), breaker, wire and
 * description, and what is on it (take a device off, or delete the circuit,
 * which asks first). Saved as one change; undo brings it back.
 */
/** What a feeder's Size it needs: the project's NEC edition (null: none recorded) and the engine its loads are read with. */
export interface FeederSizingContext {
  readonly edition: NecEdition | null
  readonly engine: ElectricalLoadEngine
}

export function EditCircuitDialog({ model, linkId, submit, onClose, sizing }: { readonly model: ModelState; readonly linkId: string; readonly submit: SubmitCommand; readonly onClose: () => void; readonly sizing?: FeederSizingContext }) {
  const els = model.elements
  const link = els[linkId]
  const circuit = link?.kind === 'service_link' ? describeCircuit(els, link) : null
  const conductors = link?.kind === 'service_link' ? link.electrical?.conductors : undefined
  const [description, setDescription] = useState(circuit?.description ?? '')
  const [breaker, setBreaker] = useState(circuit?.ratingA ? String(circuit.ratingA) : '')
  const [slotsKey, setSlotsKey] = useState(circuit?.positions.join(',') ?? '')
  const [wire, setWire] = useState<string>(conductors?.phaseSize ?? DEFAULT_WIRE)
  const [material, setMaterial] = useState<'cu' | 'al'>(conductors?.material ?? 'cu')
  const [lengthFt, setLengthFt] = useState(link?.kind === 'service_link' && link.electrical?.lengthFt ? String(link.electrical.lengthFt) : '')
  const [sized, setSized] = useState<string | null>(null)
  const [sizedSet, setSizedSet] = useState<ConductorSet | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  if (!circuit || link?.kind !== 'service_link') {
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>该回路已不存在</DialogTitle>
            <DialogDescription>他人已删除，或撤销已将其恢复。关闭后选择其他回路。</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    )
  }
  const sourceId = link.source.elementId
  const load = linkLoad(model, linkId)
  const memberVa = new Map(load?.members.map((m) => [m.elementId, m.va]) ?? [])
  const choices = circuit.positions.length > 0 ? slotChoices(els, sourceId, circuit.poles, linkId) : []
  const org = organizationOf(model)
  const designing = org.phaseIndex.get(org.activePhaseId) ?? org.phases.length - 1
  const earlier = designing > 0 ? org.phases[designing - 1] : undefined
  const setPhase = (existing: boolean) => {
    const phaseId = existing ? earlier?.id : org.activePhaseId
    if (!phaseId) return
    const refusal = submit({ type: 'set_element_phases', ids: [linkId], phaseCreated: phaseId }, existing ? `将 ${circuit.name} 标记为现有` : `将 ${circuit.name} 标记为新建工程`)
    setSubmitError(refusal)
  }
  const breakerA = breaker.trim() === '' ? null : Number(breaker)
  const breakerBad = breakerA !== null && (!Number.isFinite(breakerA) || breakerA <= 0)
  const useSized = sizedSet !== null && sizedSet.phaseSize === wire && sizedSet.material === material
  const nextConductors: ConductorSet | null = wire === DEFAULT_WIRE ? null : useSized ? sizedSet : { sets: conductors?.sets ?? 1, phaseSize: wire, ...(conductors?.groundSize ? { groundSize: conductors.groundSize } : {}), ...(conductors?.neutralSize ? { neutralSize: conductors.neutralSize } : {}), material }
  const wireChanged = useSized ? JSON.stringify(sizedSet) !== JSON.stringify(conductors ?? null) : (conductors?.phaseSize ?? DEFAULT_WIRE) !== wire || (wire !== DEFAULT_WIRE && (conductors?.material ?? 'cu') !== material)
  const lengthNum = lengthFt.trim() === '' ? null : Number(lengthFt)
  const lengthBad = lengthNum !== null && (!Number.isFinite(lengthNum) || lengthNum <= 0)
  const fedId = circuit.role === 'feeder' ? circuit.feeds?.elementId : undefined
  const fedPart = fedId ? els[fedId] : undefined
  const fedInfo = fedPart?.kind === 'part' ? distributionOf(els, fedPart) : null
  const sizeBlocked = !sizing || !sizing.edition ? '请在规范研究中设置 NEC 版本以确定馈线尺寸。' : !fedInfo ? '此馈线所服务的对象为空，无法据此确定尺寸。' : lengthBad ? '长度单位为英尺，须为大于 0 的数字。' : null
  const sizeIt = () => {
    if (!sizing || !fedInfo || !fedId) return
    const report = sizing.engine.report(model, fedId)
    const s = sizeFeederFromDemand(sizing.edition, PERMITZIP_DESIGN_CRITERIA, { system: fedInfo.supply, demandVa: report?.demand.demandVa ?? 0, continuousVa: report?.demand.continuousVa ?? 0, ...(lengthNum !== null && !lengthBad ? { lengthFt: lengthNum } : {}) })
    if (!s.entry) {
      setSized(s.refusal)
      return
    }
    setBreaker(String(s.entry.ratingA))
    setWire(s.entry.conductors.phaseSize)
    setMaterial(s.entry.conductors.material)
    setSizedSet(s.entry.conductors)
    setSized(`已按 ${fedInfo.name} 的计算负荷确定尺寸：${feederTypeText(s.entry)}。${s.entry.description}。保存后生效。`)
  }
  const plan = planEditCircuit(model, linkId, {
    description,
    ...(choices.length > 0 && slotsKey ? { positions: slotsKey.split(',').map(Number) } : {}),
    ...(!breakerBad && breakerA !== (circuit.ratingA ?? null) ? { ratingA: breakerA } : {}),
    ...(wireChanged ? { conductors: nextConductors } : {}),
    ...(circuit.role === 'feeder' && !lengthBad ? { lengthFt: lengthNum } : {}),
  })
  const why = breakerBad ? '断路器单位为安培，须为大于 0 的数字。' : lengthBad ? '长度单位为英尺，须为大于 0 的数字。' : !plan.ok && plan.reason !== 'Nothing changed.' ? plan.reason : null

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (!plan.ok || why) return
    for (const command of plan.commands) {
      const refusal = submit(command, plan.label)
      if (refusal) {
        setSubmitError(refusal)
        return
      }
    }
    onClose()
  }

  const takeOff = (elementId: string, name: string) => {
    const refusal = submit({ type: 'remove_link_members', linkId, elementIds: [elementId] }, `将 ${name} 从 ${circuit.name} 移除`)
    if (refusal) setSubmitError(refusal)
  }

  const remove = () => {
    const refusal = submit({ type: 'delete_elements', ids: [linkId], policy: 'disconnect' }, `删除回路 ${circuit.name}`)
    setConfirmDelete(false)
    if (refusal) setSubmitError(refusal)
    else onClose()
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-lg" data-testid="edit-circuit-dialog">
          <form onSubmit={save} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>回路 {circuit.name}</DialogTitle>
              <DialogDescription>
                {circuit.role === 'feeder' ? `供电至 ${circuit.feeds?.name ?? '无（备用）'}。` : `上有 ${circuit.members.length} 项，连接 ${Math.round(load?.inventory.va ?? 0)} VA。`}修改将一并保存，可撤销。
              </DialogDescription>
            </DialogHeader>
            <FieldGroup className="grid grid-cols-2 gap-3">
              <Field className="col-span-2">
                <FieldLabel htmlFor="bm-edit-circuit-description">描述</FieldLabel>
                <Input id="bm-edit-circuit-description" value={description} maxLength={120} onChange={(e) => setDescription(e.target.value)} />
              </Field>
              <Field className="col-span-2">
                <FieldLabel>本次改造</FieldLabel>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={circuit.existing ? 'existing' : 'new'}
                  onValueChange={(v) => (v === 'existing' || v === 'new') && setPhase(v === 'existing')}
                  disabled={!earlier}
                  aria-label="新建工程或现有回路"
                  data-testid="edit-circuit-phase"
                >
                  <ToggleGroupItem value="new">新建工程</ToggleGroupItem>
                  <ToggleGroupItem value="existing">现有</ToggleGroupItem>
                </ToggleGroup>
                <FieldDescription>
                  {!earlier
                    ? `您正在绘制 ${org.phases[designing]?.entry.name ?? '第一'} 阶段，没有更早的阶段；将活动阶段切换到您正在设计的阶段，即可标记现有回路。`
                    : circuit.existing
                      ? `现有（${circuit.existing.phase}）：保持其配电箱和回路编号，重新平衡不会改动它。`
                      : '现有回路保持其配电箱和回路编号，重新平衡不会改动它们。'}
                </FieldDescription>
              </Field>
              {choices.length > 0 && (
                <Field>
                  <FieldLabel htmlFor="bm-edit-circuit-slots">空位</FieldLabel>
                  <Select value={slotsKey} onValueChange={setSlotsKey} disabled={circuit.existing !== undefined}>
                    <SelectTrigger id="bm-edit-circuit-slots" data-testid="edit-circuit-slots">
                      <SelectValue />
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
                  {circuit.existing && <FieldDescription>现有回路保持编号不变；标记为新建工程才可移动。</FieldDescription>}
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor="bm-edit-circuit-breaker">断路器 (A)</FieldLabel>
                <Input id="bm-edit-circuit-breaker" inputMode="numeric" value={breaker} onChange={(e) => setBreaker(e.target.value)} data-testid="edit-circuit-breaker" />
              </Field>
              <Field>
                <FieldLabel htmlFor="bm-edit-circuit-wire">导线</FieldLabel>
                <Select value={wire} onValueChange={setWire}>
                  <SelectTrigger id="bm-edit-circuit-wire">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value={DEFAULT_WIRE}>断路器默认值</SelectItem>
                      {WIRE_SIZES.map((w) => (
                        <SelectItem key={w} value={w}>
                          #{w}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldDescription>此处可放大以补偿电压降，打印为实际尺寸。</FieldDescription>
              </Field>
              {circuit.role === 'feeder' && (
                <Field className="col-span-2">
                  <FieldLabel htmlFor="bm-edit-circuit-length">长度 (ft)</FieldLabel>
                  <div className="flex items-center gap-2">
                    <Input id="bm-edit-circuit-length" inputMode="decimal" className="w-28" value={lengthFt} onChange={(e) => setLengthFt(e.target.value)} aria-invalid={lengthBad} data-testid="edit-circuit-length" />
                    <Button type="button" variant="outline" size="sm" onClick={sizeIt} disabled={sizeBlocked !== null} title={sizeBlocked ?? undefined} data-testid="edit-circuit-size-it">
                      <Ruler data-icon="inline-start" />
                      确定尺寸
                    </Button>
                  </div>
                  <FieldDescription data-testid="edit-circuit-sizing">{sized ?? sizeBlocked ?? '按所供负荷确定断路器和导体尺寸（NEC 需求，连续负荷按 125%）；长度还决定电压降和故障电流。'}</FieldDescription>
                </Field>
              )}
              {wire !== DEFAULT_WIRE && (
                <Field>
                  <FieldLabel>导体</FieldLabel>
                  <ToggleGroup type="single" variant="outline" value={material} onValueChange={(v) => (v === 'cu' || v === 'al') && setMaterial(v)} aria-label="导体材料">
                    <ToggleGroupItem value="cu">铜</ToggleGroupItem>
                    <ToggleGroupItem value="al">铝</ToggleGroupItem>
                  </ToggleGroup>
                </Field>
              )}
            </FieldGroup>
            {circuit.role === 'branch' && (
              <ItemGroup className="max-h-48 gap-1 overflow-y-auto" aria-label="本回路上的设备">
                {circuit.members.length === 0 && <p className="text-sm text-muted-foreground">上面没有设备：备用。选择设备并按"添加到回路"使用。</p>}
                {circuit.members.map((m) => (
                  <Item key={m.elementId} size="sm" variant="outline">
                    <ItemContent>
                      <ItemTitle className="text-xs">{m.name}</ItemTitle>
                      <ItemDescription className="text-xs">{memberVa.get(m.elementId) ? `${Math.round(memberVa.get(m.elementId) ?? 0)} VA` : '未设置负荷'}</ItemDescription>
                    </ItemContent>
                    <ItemActions>
                      <Button type="button" variant="ghost" size="sm" onClick={() => takeOff(m.elementId, m.name)} aria-label={`将 ${m.name} 从 ${circuit.name} 移除`}>
                        <X data-icon="inline-start" />
                        移除
                      </Button>
                    </ItemActions>
                  </Item>
                ))}
              </ItemGroup>
            )}
            {why && (
              <Alert variant="destructive" data-testid="edit-circuit-refusal">
                <CircleAlert />
                <AlertTitle>无法保存</AlertTitle>
                <AlertDescription>{why}</AlertDescription>
              </Alert>
            )}
            {plan.ok && <p className="text-sm text-muted-foreground">保存为 {plan.summary}</p>}
            {submitError && (
              <FieldDescription className="text-danger-600" role="alert">
                {submitError}
              </FieldDescription>
            )}
            <DialogFooter className="sm:justify-between">
              <Button type="button" variant="ghost" onClick={() => setConfirmDelete(true)} data-testid="edit-circuit-delete">
                <Trash2 data-icon="inline-start" />
                删除回路…
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  取消
                </Button>
                <Button type="submit" disabled={!plan.ok || why !== null} data-testid="edit-circuit-save">
                  <Save data-icon="inline-start" />
                  {plan.ok ? '保存' : '无修改'}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除回路 {circuit.name}？</AlertDialogTitle>
            <AlertDialogDescription>
              {circuit.role === 'feeder' ? `${circuit.feeds?.name ?? '配电箱'} 将失去馈线。` : `${circuit.members.length} 台设备回到未接入回路状态，空位被释放。`} 可通过撤销恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>保留</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>删除回路</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
