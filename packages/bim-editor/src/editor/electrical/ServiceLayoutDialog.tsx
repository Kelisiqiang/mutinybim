'use client'

import { useMemo, useState } from 'react'
import { CircleAlert, Crosshair, Network, Plus, Trash2 } from 'lucide-react'
import { elementsOfKind, type ModelState, type Vec2 } from '@permitzip/bim-kernel'
import { SERVICE_SYSTEMS, planServiceLayout, serviceLayoutRooms, type ServiceLayoutRequest, type ServiceSystem } from '@permitzip/bim-pack-electrical'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import type { SubmitCommand } from '../views-sheets/types'

export const SYSTEM_LABEL: Record<ServiceSystem, string> = { '208Y/120': '120/208 V 3-phase', '480Y/277': '277/480 V 3-phase', '120/240': '120/240 V single-phase' }
const isSystem = (v: string): v is ServiceSystem => SERVICE_SYSTEMS.some((s) => s === v)

interface Row {
  readonly key: number
  readonly kind: 'panel' | 'transformer'
  readonly name: string
  readonly fedFrom: string
  /** Bus amps for a panel, kVA for a transformer, as typed. */
  readonly size: string
  readonly system: ServiceSystem
  readonly mains: 'MLO' | 'MCB'
  readonly breaker: string
}

/** What the Service size dialog hands over: the size it found and the system it was run for. */
export interface ServiceLayoutSeed {
  readonly serviceA: number
  readonly system: ServiceSystem
}

export type ServiceLayoutWhere = 'room' | 'point' | 'origin'

/** Everything typed in the dialog, kept while the person picks a point in the plan. */
export interface ServiceLayoutDraft {
  readonly level: string
  readonly amps: string
  readonly system: ServiceSystem
  readonly meter: boolean
  readonly mainDisconnect: boolean
  /** Plan only: the gear and feeders exist (one-line, panel schedules), nothing drawn yet. */
  readonly planOnly?: boolean
  readonly mdpName: string
  readonly rows: readonly Row[]
  readonly where: ServiceLayoutWhere
  readonly roomId: string
  readonly point: Vec2 | null
}

/** The chosen place reads as chosen: filled, the others plain (outline alone looked picked). */
const PICKED = 'data-[state=off]:border-transparent data-[state=off]:bg-transparent data-[state=on]:bg-primary data-[state=on]:text-primary-foreground'

const feet = (mm: number) => `${Math.round((mm / 304.8) * 10) / 10} ft`

const positive = (s: string): number | undefined => {
  const n = Number(s)
  return s.trim() !== '' && Number.isFinite(n) && n > 0 ? n : undefined
}

/**
 * Electrical › Service layout: from a service size, the meter, an optional
 * main disconnect, the main distribution and the panels and transformers you
 * list, each fed from what you pick. The preview says what each piece is and
 * what feeds it before anything is placed; Place puts it all in as one edit
 * (one undo) and opens the live one-line. bim_place_service_layout sends the
 * same command.
 */
export function ServiceLayoutDialog({
  model,
  levelId,
  seed,
  draft,
  submit,
  onClose,
  onDone,
  onPickPoint,
}: {
  readonly model: ModelState
  readonly levelId: string | null
  readonly seed: ServiceLayoutSeed | null
  /** What was typed before Pick in plan, with the point picked (when coming back from the pick). */
  readonly draft?: ServiceLayoutDraft | null
  readonly submit: SubmitCommand
  readonly onClose: () => void
  readonly onDone: () => void
  /** Close the dialog, pick a point in the plan, and reopen with this draft; absent when no plan or 3D view is open. */
  readonly onPickPoint?: (draft: ServiceLayoutDraft) => void
}) {
  const levels = elementsOfKind(model.elements, 'level')
  const rooms = useMemo(() => serviceLayoutRooms(model), [model])
  const [level, setLevel] = useState(draft?.level ?? (levelId && model.elements[levelId]?.kind === 'level' ? levelId : (levels[0]?.id ?? '')))
  const [amps, setAmps] = useState(draft?.amps ?? String(seed?.serviceA ?? 400))
  const [system, setSystem] = useState<ServiceSystem>(draft?.system ?? seed?.system ?? '208Y/120')
  const [meter, setMeter] = useState(draft?.meter ?? true)
  const [mainDisconnect, setMainDisconnect] = useState(draft?.mainDisconnect ?? false)
  const [planOnly, setPlanOnly] = useState(draft?.planOnly ?? false)
  const [mdpName, setMdpName] = useState(draft?.mdpName ?? 'MDP')
  const [rows, setRows] = useState<readonly Row[]>(draft?.rows ?? [{ key: 1, kind: 'panel', name: 'L1', fedFrom: 'MDP', size: '225', system: seed?.system ?? '208Y/120', mains: 'MCB', breaker: '' }])
  const [where, setWhere] = useState<ServiceLayoutWhere>(draft?.where ?? (rooms[0]?.electrical ? 'room' : 'origin'))
  const [roomId, setRoomId] = useState(draft?.roomId ?? rooms[0]?.id ?? '')
  const point = draft?.point ?? null
  const [submitError, setSubmitError] = useState<string | null>(null)
  const pickPoint = onPickPoint ? () => onPickPoint({ level, amps, system, meter, mainDisconnect, planOnly, mdpName, rows, where: 'point', roomId, point }) : undefined

  const update = (key: number, change: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...change } : r)))
  const nextKey = rows.reduce((m, r) => Math.max(m, r.key), 0) + 1
  const sources = [mdpName.trim() || 'MDP', ...rows.map((r) => r.name.trim()).filter(Boolean)]
  const levelName = levels.find((l) => l.id === level)?.name ?? '该楼层'

  const serviceA = positive(amps)
  const request = useMemo<ServiceLayoutRequest | string>(() => {
    if (!level) return '请先添加楼层：供电设备需要放在某一层上。'
    if (serviceA === undefined || !Number.isInteger(serviceA)) return '请输入整数安培数的供电容量（如 400）。'
    if (!planOnly && where === 'room' && !roomId) return '请选择供电所在的房间，或在平面图上指定一个点。'
    if (!planOnly && where === 'point' && !point) return '请按“平面图选取”并点击列队起点所在的位置。'
    const anchor = planOnly ? {} : where === 'room' ? { roomId } : where === 'point' && point ? { origin: point } : {}
    const equipment: NonNullable<ServiceLayoutRequest['equipment']>[number][] = []
    for (const r of rows) {
      const size = positive(r.size)
      const breaker = positive(r.breaker)
      if (r.kind === 'transformer') equipment.push({ kind: 'transformer', name: r.name, fedFrom: r.fedFrom, system: r.system, ...(size !== undefined ? { kva: size } : {}), ...(breaker !== undefined ? { breakerA: Math.round(breaker) } : {}) })
      else equipment.push({ kind: 'panel', name: r.name, fedFrom: r.fedFrom, system: r.system, mains: r.mains, ...(size !== undefined ? { busA: Math.round(size) } : {}), ...(breaker !== undefined ? { breakerA: Math.round(breaker) } : {}) })
    }
    return { levelId: level, ...anchor, serviceA, system, meter, mainDisconnect, ...(planOnly ? { planOnly: true } : {}), distribution: { name: mdpName }, equipment }
  }, [level, serviceA, system, meter, mainDisconnect, planOnly, mdpName, rows, where, roomId, point])
  const plan = typeof request === 'string' ? null : planServiceLayout(model, request)
  const why = typeof request === 'string' ? request : plan && !plan.ok ? plan.reason : null

  const place = (e: React.FormEvent) => {
    e.preventDefault()
    if (!plan?.ok) return
    const refusal = submit(plan.command, plan.command.label)
    if (refusal) {
      setSubmitError(refusal)
      return
    }
    onDone()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-4xl" data-testid="service-layout-dialog">
        <form onSubmit={place} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>供电布置</DialogTitle>
            <DialogDescription>从供电容量开始布置配电：列出配电箱与变压器及各自供电来源。核对预览后，一次性放置（可撤销）。单线图将打开并绘制。</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-3">
            <Field className="w-32">
              <FieldLabel htmlFor="bm-svc-amps">供电容量 (A)</FieldLabel>
              <Input id="bm-svc-amps" inputMode="numeric" value={amps} onChange={(e) => setAmps(e.target.value)} data-testid="service-layout-amps" />
            </Field>
            <Field className="min-w-48 flex-1">
              <FieldLabel htmlFor="bm-svc-system">系统</FieldLabel>
              <Select value={system} onValueChange={(v) => isSystem(v) && setSystem(v)}>
                <SelectTrigger id="bm-svc-system" data-testid="service-layout-system">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {SERVICE_SYSTEMS.map((s) => (
                      <SelectItem key={s} value={s}>
                        {SYSTEM_LABEL[s]}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field className="w-36">
              <FieldLabel htmlFor="bm-svc-mdp">主配电盘</FieldLabel>
              <Input id="bm-svc-mdp" maxLength={40} value={mdpName} onChange={(e) => setMdpName(e.target.value)} data-testid="service-layout-mdp" />
            </Field>
            {levels.length > 1 && (
              <Field className="w-40">
                <FieldLabel htmlFor="bm-svc-level">楼层</FieldLabel>
                <Select value={level} onValueChange={setLevel}>
                  <SelectTrigger id="bm-svc-level">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {levels.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            )}
          </div>
          <div className="flex flex-wrap gap-6">
            <Field orientation="horizontal" className="w-auto">
              <Checkbox id="bm-svc-meter" checked={meter} onCheckedChange={(v) => setMeter(v === true)} />
              <FieldLabel htmlFor="bm-svc-meter">电表（CT 柜）</FieldLabel>
            </Field>
            <Field orientation="horizontal" className="w-auto">
              <Checkbox id="bm-svc-disc" checked={mainDisconnect} onCheckedChange={(v) => setMainDisconnect(v === true)} data-testid="service-layout-main-disconnect" />
              <FieldLabel htmlFor="bm-svc-disc">单独的主隔离开关（熔断型；主配电盘则仅为主接线端子）</FieldLabel>
            </Field>
            <Field orientation="horizontal" className="w-auto">
              <Checkbox id="bm-svc-plan-only" checked={planOnly} onCheckedChange={(v) => setPlanOnly(v === true)} data-testid="service-layout-plan-only" />
              <FieldLabel htmlFor="bm-svc-plan-only">仅方案：不绘制（等待在“未放置”中）</FieldLabel>
            </Field>
          </div>
          {!planOnly && (
          <div className="flex flex-wrap items-end gap-3">
            <Field className="w-auto">
              <FieldLabel id="bm-svc-where-label">放置位置</FieldLabel>
              <ToggleGroup type="single" variant="outline" size="sm" aria-labelledby="bm-svc-where-label" value={where} onValueChange={(v) => (v === 'room' || v === 'point' || v === 'origin') && setWhere(v)} data-testid="service-layout-where">
                <ToggleGroupItem value="room" disabled={rooms.length === 0} className={PICKED}>
                  在房间中
                </ToggleGroupItem>
                <ToggleGroupItem value="point" className={PICKED} data-testid="service-layout-where-point">
                  在指定点
                </ToggleGroupItem>
                <ToggleGroupItem value="origin" className={PICKED} data-testid="service-layout-where-origin">
                  楼层原点
                </ToggleGroupItem>
              </ToggleGroup>
              {rooms.length === 0 && <FieldDescription data-testid="service-layout-no-rooms">模型中尚无房间，因此“在房间中”不可用：请描出房间（电气 › 布置插座）或选择一个点。</FieldDescription>}
            </Field>
            {where === 'room' && rooms.length > 0 && (
              <Field className="min-w-48 flex-1">
                <FieldLabel htmlFor="bm-svc-room">房间</FieldLabel>
                <Select value={roomId} onValueChange={setRoomId}>
                  <SelectTrigger id="bm-svc-room" data-testid="service-layout-room">
                    <SelectValue placeholder="选择房间" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {rooms.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            )}
            {where === 'point' && (
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={pickPoint} disabled={!pickPoint} title={pickPoint ? undefined : '请打开平面图或 3D 模型以在其中选取点'} data-testid="service-layout-pick">
                  <Crosshair data-icon="inline-start" />
                  {point ? '重新选取' : '在平面图选取'}
                </Button>
                <FieldDescription data-testid="service-layout-point">{point ? `起点位于东 ${feet(point.x)}、北 ${feet(point.y)}` : '尚未选取点'}</FieldDescription>
              </div>
            )}
          </div>
          )}
          <div className="max-h-56 overflow-auto rounded-md border">
            <Table data-testid="service-layout-rows">
              <TableCaption className="sr-only">要放置的配电箱与变压器</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>名称</TableHead>
                  <TableHead>类型</TableHead>
                  <TableHead>容量</TableHead>
                  <TableHead>系统</TableHead>
                  <TableHead>主开关</TableHead>
                  <TableHead>供电来源</TableHead>
                  <TableHead>断路器 (A)</TableHead>
                  <TableHead className="sr-only">移除</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.key} data-testid="service-layout-row">
                    <TableCell>
                      <Input aria-label="名称" className="h-8 w-20" maxLength={40} value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} />
                    </TableCell>
                    <TableCell className="text-xs">{r.kind === 'panel' ? '配电箱' : '变压器'}</TableCell>
                    <TableCell>
                      <Input aria-label={r.kind === 'panel' ? `${r.name} 母线安培` : `${r.name} kVA`} className="h-8 w-20" inputMode="decimal" placeholder={r.kind === 'panel' ? 'A' : 'kVA'} value={r.size} onChange={(e) => update(r.key, { size: e.target.value })} />
                    </TableCell>
                    <TableCell>
                      <Select value={r.system} onValueChange={(v) => isSystem(v) && update(r.key, { system: v })}>
                        <SelectTrigger size="sm" aria-label={`${r.name} 系统`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {SERVICE_SYSTEMS.map((s) => (
                              <SelectItem key={s} value={s}>
                                {SYSTEM_LABEL[s]}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      {r.kind === 'panel' ? (
                        <Select value={r.mains} onValueChange={(v) => (v === 'MLO' || v === 'MCB') && update(r.key, { mains: v })}>
                          <SelectTrigger size="sm" aria-label={`${r.name} 主开关`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value="MCB">主断路器</SelectItem>
                              <SelectItem value="MLO">主接线端子</SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Select value={r.fedFrom} onValueChange={(v) => update(r.key, { fedFrom: v })}>
                        <SelectTrigger size="sm" aria-label={`${r.name} 供电来源`} data-testid={`service-layout-fed-from-${r.key}`}>
                          <SelectValue placeholder="供电来源" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {[...new Set(sources)]
                              .filter((s) => s !== r.name.trim())
                              .map((s) => (
                                <SelectItem key={s} value={s}>
                                  {s}
                                </SelectItem>
                              ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Input aria-label={`${r.name} 馈线断路器`} className="h-8 w-20" inputMode="numeric" placeholder={r.kind === 'transformer' ? '必填' : '默认'} value={r.breaker} onChange={(e) => update(r.key, { breaker: e.target.value })} />
                    </TableCell>
                    <TableCell>
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`移除 ${r.name}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
                        <Trash2 />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setRows([...rows, { key: nextKey, kind: 'panel', name: `L${nextKey}`, fedFrom: mdpName.trim() || 'MDP', size: '225', system, mains: 'MCB', breaker: '' }])} data-testid="service-layout-add-panel">
              <Plus data-icon="inline-start" />
              添加配电箱
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setRows([...rows, { key: nextKey, kind: 'transformer', name: `T${nextKey}`, fedFrom: mdpName.trim() || 'MDP', size: '', system: '208Y/120', mains: 'MLO', breaker: '' }])} data-testid="service-layout-add-transformer">
              <Plus data-icon="inline-start" />
              添加变压器
            </Button>
          </div>
          {why ? (
            <Alert variant="destructive" data-testid="service-layout-refusal">
              <CircleAlert />
              <AlertTitle>尚不可放置</AlertTitle>
              <AlertDescription>{why}</AlertDescription>
            </Alert>
          ) : (
            plan?.ok && (
              <div className="flex flex-col gap-1 text-sm" data-testid="service-layout-preview">
                <p className="font-medium">
                  {planOnly ? `为 ${levelName}（${plan.where}）规划 ${plan.items.length} 项：` : `在 ${levelName}（${plan.where}）放置 ${plan.items.length} 项：`}
                </p>
                <ol className="list-decimal pl-5">
                  {plan.items.map((i) => (
                    <li key={i.partId}>
                      <span className="font-medium">{i.name}</span>：{i.what}
                      {i.fedFrom && `，供电来源 ${i.fedFrom}${i.breakerA ? `，经 ${i.breakerA} A 断路器` : ''}`}
                    </li>
                  ))}
                </ol>
                {plan.notes.map((n) => (
                  <FieldDescription key={n} className="text-warning-700">
                    {n}
                  </FieldDescription>
                ))}
              </div>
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
            <Button type="submit" disabled={!plan?.ok} data-testid="service-layout-place">
              <Network data-icon="inline-start" />
              {planOnly ? '生成方案并打开单线图' : '放置并打开单线图'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
