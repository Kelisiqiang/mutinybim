'use client'

import { useMemo, useState } from 'react'
import { CircleAlert, CircleDot, Info, Pencil, Plus, Scale, TriangleAlert, Unplug, X } from 'lucide-react'
import { type ModelState } from '@permitzip/bim-kernel'
import { countEstimatesAtCommand, distributionEquipment, hasPositions, panelSchedule, spareCapacityReading, unassignedElectricalEstimates, type ElectricalNodeReport, type PanelCircuit, type PanelSlot } from '@permitzip/bim-pack-electrical'
import { Alert, AlertDescription } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Field, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import type { SubmitCommand } from '../views-sheets/types'
import { CapacityTargetLine } from './CapacityTargetLine'
import { FaultCurrentStrip } from './FaultCurrentStrip'
import type { CapacityTargets } from './use-capacity-targets'
import { NEC_EDITIONS, type NecRules } from './use-nec-rules'

const kva = (va: number) => (va / 1000).toFixed(1)

const LOADS_MIME = 'application/x-permitzip-loads'
const CIRCUIT_MIME = 'application/x-permitzip-circuit'

/** What can be dropped on the schedule: loads onto a free slot or a circuit, a circuit onto a free slot. */
export interface PanelDrop {
  readonly onLoads: (ids: readonly string[], target: { readonly slot?: number; readonly linkId?: string }) => void
  readonly onCircuit: (linkId: string, slot: number) => void
}

function readDrop(e: React.DragEvent): { loads: string[] } | { circuit: string } | null {
  const circuit = e.dataTransfer.getData(CIRCUIT_MIME)
  if (circuit) return { circuit }
  const raw = e.dataTransfer.getData(LOADS_MIME)
  if (!raw) return null
  try {
    const ids: unknown = JSON.parse(raw)
    return Array.isArray(ids) ? { loads: ids.filter((x): x is string => typeof x === 'string') } : null
  } catch (err) {
    console.error('[PanelView] a dropped list of devices could not be read', err)
    return null
  }
}

function dropProps(slot: PanelSlot, drop: PanelDrop | undefined): React.TdHTMLAttributes<HTMLTableCellElement> {
  if (!drop) return {}
  const c = slot.circuit
  if (c && (c.role !== 'branch' || !slot.first)) return {}
  return {
    onDragOver: (e) => {
      const types = e.dataTransfer.types
      if (types.includes(LOADS_MIME) || (!c && types.includes(CIRCUIT_MIME))) e.preventDefault()
    },
    onDrop: (e) => {
      e.preventDefault()
      const d = readDrop(e)
      if (!d) return
      if ('circuit' in d) {
        if (!c) drop.onCircuit(d.circuit, slot.slot)
      } else drop.onLoads(d.loads, c ? { linkId: c.linkId } : { slot: slot.slot })
    },
  }
}

/** "not placed yet" when what the circuit serves exists only on the list; "2 not placed yet" for some of several. */
function notPlacedText(c: PanelCircuit): string | null {
  const n = c.members.filter((m) => m.notPlaced).length
  if (n === 0) return null
  return n === c.members.length ? '尚未放置' : `${n} 项尚未放置`
}

/** One half-row of the schedule: a slot and, on a breaker's first slot, its circuit. */
function SlotCells({ slot, onEdit, side, linkVa, drop }: { readonly slot: PanelSlot | undefined; readonly onEdit: (c: PanelCircuit) => void; readonly side: 'left' | 'right'; readonly linkVa: ReadonlyMap<string, number>; readonly drop?: PanelDrop }) {
  if (!slot) return <TableCell colSpan={5} />
  const c = slot.circuit
  const va = c ? linkVa.get(c.linkId) : undefined
  const share = c && va !== undefined && c.positions.length > 0 ? va / c.positions.length : null
  const cells = [
    <TableCell key="n" className="w-8 text-xs tabular-nums text-muted-foreground">
      {slot.slot}
    </TableCell>,
    <TableCell key="d" className="max-w-40 text-xs" data-testid={`panel-slot-${slot.slot}`} {...dropProps(slot, drop)}>
      {c ? (
        slot.first ? (
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-xs"
            onClick={() => onEdit(c)}
            data-testid={`panel-circuit-${c.positions.join('-')}`}
            draggable={drop !== undefined && c.role === 'branch'}
            onDragStart={(e) => {
              e.dataTransfer.setData(CIRCUIT_MIME, c.linkId)
              e.dataTransfer.effectAllowed = 'move'
            }}
          >
            {c.role === 'feeder' ? `馈线至 ${c.feeds?.name ?? '备用'}${c.typicalCount ? `（典型，×${c.typicalCount}）` : ''}` : c.description || `${c.members.length} 个设备`}
            {c.existing && (
              <span className="ml-1 font-normal text-muted-foreground no-underline" title={`现有（${c.existing.phase}）：保持其配电箱和编号；重新平衡不会改动它`} data-testid={`panel-circuit-existing-${c.positions.join('-')}`}>
                · 现有
              </span>
            )}
            {notPlacedText(c) && (
              <span className="ml-1 font-normal text-muted-foreground no-underline" data-testid={`panel-circuit-not-placed-${c.positions.join('-')}`}>
                · {notPlacedText(c)}
              </span>
            )}
          </Button>
        ) : (
          <span className="text-muted-foreground">↳ {c.name}</span>
        )
      ) : (
        <span className="text-muted-foreground">空位</span>
      )}
    </TableCell>,
    <TableCell key="b" className="w-10 text-xs tabular-nums">
      {c && slot.first ? (c.ratingA ?? '—') : ''}
    </TableCell>,
    <TableCell key="p" className="w-6 text-xs tabular-nums">
      {c && slot.first ? c.poles : ''}
    </TableCell>,
    <TableCell key="l" className="w-16 text-right text-xs tabular-nums">
      {c ? (share === null ? '—' : kva(share)) : ''}
    </TableCell>,
  ]
  return <>{side === 'left' ? cells : [...cells].reverse()}</>
}

/**
 * Panel view: the live schedule of a panelboard, switchboard or transformer:
 * header (system, bus, main, what feeds it), every slot in two columns with
 * its circuit, breaker, poles and load, and connected load by phase. Click a
 * circuit to edit it. Values are the model's; nothing here is typed text.
 */
export function PanelView({
  model,
  panelId,
  canEdit,
  editBlocked,
  submit,
  onPanel,
  onClose,
  onEditCircuit,
  onFeed,
  report,
  nec,
  drop,
  dragLoads,
  onRebalance,
  capacityTargets,
}: {
  readonly model: ModelState
  readonly panelId: string
  /** The aggregation engine's report for this panel (connected, NEC demand, per phase, capacity, findings). */
  readonly report: ElectricalNodeReport | null
  readonly nec: NecRules
  readonly canEdit: boolean
  readonly editBlocked: string | null
  readonly submit: SubmitCommand
  readonly onPanel: (id: string) => void
  readonly onClose: () => void
  readonly onEditCircuit: (linkId: string) => void
  readonly onFeed: (panelId: string) => void
  /** Drag and drop onto the schedule; absent when editing isn't allowed. */
  readonly drop?: PanelDrop
  /** Loads offered for dragging: the selection, then devices on no circuit. */
  readonly dragLoads?: readonly { readonly ids: readonly string[]; readonly label: string }[]
  readonly onRebalance?: (panelId: string) => void
  /** The firm's and project's design limits for the spare-capacity line; absent: the defaults, with no way to change them here. */
  readonly capacityTargets?: CapacityTargets
}) {
  const els = model.elements
  const s = panelSchedule(els, panelId)
  const all = distributionEquipment(els)
  const [name, setName] = useState('')
  /** Space estimates no panel counts yet: one click names this panel as their source. */
  const unassigned = useMemo(() => unassignedElectricalEstimates(els), [els])
  const [countError, setCountError] = useState<string | null>(null)
  if (!s) {
    return (
      <section className="flex flex-col gap-2 p-3" aria-label="配电箱视图" data-testid="panel-view">
        <p className="text-sm">该配电箱已不存在（已删除，或撤销已将其恢复）。</p>
        <Button variant="outline" size="sm" onClick={onClose}>
          关闭
        </Button>
      </section>
    )
  }
  const rows = s.spaces !== null ? Math.ceil(s.spaces / 2) : 0
  const bySlot = new Map(s.slots.map((x) => [x.slot, x]))
  const linkVa = new Map(report?.links.map((l) => [l.linkId, l.inventory.va]) ?? [])
  const saveName = (e: React.FormEvent) => {
    e.preventDefault()
    const v = name.trim()
    if (!v) return
    const refusal = submit({ type: 'set_parameters', id: panelId, scope: 'instance', values: { panel_name: v } }, `name the panel ${v}`)
    if (!refusal) setName('')
  }
  return (
    <section className="flex max-h-full min-h-0 flex-col gap-2 p-3" aria-label={`配电箱视图：${s.name}`} data-testid="panel-view" data-panel={s.name}>
      <header className="flex flex-wrap items-center gap-2">
        <CircleDot className="size-4 text-muted-foreground" aria-hidden />
        <Select value={panelId} onValueChange={onPanel}>
          <SelectTrigger size="sm" className="w-48" aria-label="显示的配电箱" data-testid="panel-view-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {all.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Badge variant="outline">{s.system}</Badge>
        {!hasPositions(s.kind) ? <Badge variant="outline">{[s.kva ? `${s.kva} kVA` : null, s.busA ? `${s.busA} A` : null, s.mainA ? `${s.mainA} A 熔断器` : null, s.supply ? `供电电压 ${s.supply}` : null].filter(Boolean).join(', ') || s.kind.replace(/_/g, ' ')}</Badge> : <Badge variant="outline">{s.busA ? `${s.busA} A 母线` : '无母线额定值'}, {s.mainA ? `${s.mainA} A 主开关` : '主接线端子'}</Badge>}
        <span className="text-xs text-muted-foreground" data-testid="panel-view-supply">
          供电来源：{s.fedBy ? `${s.fedBy.sourceName}${s.fedBy.positions.length > 0 ? ` 经 ${s.fedBy.ratingA ? `${s.fedBy.ratingA} A ` : ''}断路器 ${s.fedBy.positions.join(',')}` : ''}` : '尚未供电'}
        </span>
        {s.spaces !== null && <span className="text-xs text-muted-foreground">{s.freeSlots} / {s.spaces} 个空位空闲</span>}
        {onRebalance && hasPositions(s.kind) && s.circuits.length > 1 && (
          <Button variant="outline" size="sm" onClick={() => onRebalance(panelId)} disabled={!canEdit} title={canEdit ? '均衡 A、B、C 三相负荷' : (editBlocked ?? undefined)} data-testid="panel-view-rebalance">
            <Scale data-icon="inline-start" />
            重新平衡
          </Button>
        )}
        {!s.fedBy && (
          <Button variant="outline" size="sm" onClick={() => onFeed(panelId)} disabled={!canEdit} title={canEdit ? undefined : (editBlocked ?? undefined)}>
            <Unplug data-icon="inline-start" />
            供电给 {s.name}
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="关闭配电箱视图" onClick={onClose}>
          <X />
        </Button>
      </header>
      <FaultCurrentStrip model={model} panelId={panelId} canEdit={canEdit} editBlocked={editBlocked} submit={submit} />
      {!s.named && (
        <form className="flex items-end gap-2" onSubmit={saveName}>
          <Field className="w-56">
            <FieldLabel htmlFor="bm-panel-name" className="text-xs">
              为此配电箱命名，使其回路显示为 L1-3 而非“{s.name}-3”
            </FieldLabel>
            <Input id="bm-panel-name" placeholder="L1" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} disabled={!canEdit} />
          </Field>
          <Button type="submit" size="sm" disabled={!canEdit || name.trim() === ''}>
            <Pencil data-icon="inline-start" />
            命名
          </Button>
        </form>
      )}
      {drop && hasPositions(s.kind) && dragLoads && dragLoads.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-xs" data-testid="panel-view-drag-strip" aria-label="拖放到空位或回路上">
          <span className="text-muted-foreground">拖放到空位或回路上：</span>
          {dragLoads.map((d) => (
            <Badge
              key={d.ids.join(',')}
              variant="outline"
              className="cursor-grab"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(LOADS_MIME, JSON.stringify(d.ids))
                e.dataTransfer.effectAllowed = 'copy'
              }}
              data-testid="panel-view-drag-load"
            >
              {d.label}
            </Badge>
          ))}
        </div>
      )}
      {!hasPositions(s.kind) ? (
        <div className="text-sm" data-testid="panel-view-feeds">
          {s.circuits.length === 0
            ? `尚未为任何对象供电。选中应供电的对象并按「电气 › 为配电箱供电」（负荷按「电气 › 添加到回路」），然后选择 ${s.name}。`
            : `供电至 ${s.circuits.map((c) => c.feeds?.name ?? (c.members.map((m) => m.name).join(', ') || '一个备用')).join(', ')}${s.kind === 'transformer' ? '，取自其二次侧' : ''}。`}
        </div>
      ) : s.circuits.length === 0 ? (
        <Empty
          className="border py-6"
          data-testid="panel-view-empty"
          onDragOver={(e) => drop && e.dataTransfer.types.includes(LOADS_MIME) && e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const d = drop ? readDrop(e) : null
            if (drop && d && 'loads' in d) drop.onLoads(d.loads, {})
          }}
        >
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CircleDot />
            </EmptyMedia>
            <EmptyTitle>{s.name} 上暂无回路</EmptyTitle>
            <EmptyDescription>选中插座、灯具或设备（用 B 框选），然后按「电气 › 添加到回路」并选择 {s.name}，或将其拖放到此处。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="min-h-40 flex-1 overflow-auto rounded-md border">
          <Table data-testid="panel-view-table">
            <TableCaption className="sr-only">{s.name} 的空位：奇数在左，偶数在右</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">#</TableHead>
                <TableHead className="text-xs">描述</TableHead>
                <TableHead className="text-xs">断路器</TableHead>
                <TableHead className="text-xs">极数</TableHead>
                <TableHead className="text-right text-xs">kVA</TableHead>
                <TableHead className="w-8 text-center text-xs">相</TableHead>
                <TableHead className="text-right text-xs">kVA</TableHead>
                <TableHead className="text-xs">极数</TableHead>
                <TableHead className="text-xs">断路器</TableHead>
                <TableHead className="text-xs">描述</TableHead>
                <TableHead className="text-xs">#</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: rows }, (_, r) => {
                const left = bySlot.get(2 * r + 1)
                const right = bySlot.get(2 * r + 2)
                return (
                  <TableRow key={r} data-testid={`panel-row-${2 * r + 1}`}>
                    <SlotCells slot={left} onEdit={(c) => onEditCircuit(c.linkId)} side="left" linkVa={linkVa} drop={drop} />
                    <TableCell className="text-center text-xs font-medium text-muted-foreground">{left?.phase}</TableCell>
                    <SlotCells slot={right} onEdit={(c) => onEditCircuit(c.linkId)} side="right" linkVa={linkVa} drop={drop} />
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {report?.estimates && report.estimates.length > 0 && (
        <div className="flex flex-col gap-1 text-xs" data-testid="panel-view-estimates">
          <span className="font-medium">也计入此处，但尚未接入回路</span>
          {report.estimates.map((e) => (
            <span key={e.loadIds.join(',')} data-testid="panel-view-estimate">
              {e.label}: <span className="tabular-nums">{kva(e.va)} kVA</span>
              <span className="text-muted-foreground">{e.kind === 'estimate' ? '（计入直至其中的设备更明确）' : '（接入回路以将其移至断路器上）'}</span>
            </span>
          ))}
        </div>
      )}
      {unassigned.length > 0 && hasPositions(s.kind) && (
        <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="panel-view-unassigned">
          <span className="text-muted-foreground">
            尚无配电箱计入的估算：{unassigned.map((u) => `${u.label} ${kva(u.va)} kVA`).join(', ')}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={!canEdit}
            title={canEdit ? `${s.name} 将其计入连接负荷（其上方的所有项也都计入）` : (editBlocked ?? undefined)}
            onClick={() => {
              const command = countEstimatesAtCommand(panelId, s.name, unassigned.map((u) => u.loadId))
              if (!command) return
              const refusal = submit(command, `在 ${s.name} 上计入 ${unassigned.length === 1 ? '该估算' : `${unassigned.length} 项估算`}`)
              setCountError(refusal)
            }}
            data-testid="panel-view-count-estimates"
          >
            <Plus data-icon="inline-start" />
            在 {s.name} 上计入{unassigned.length === 1 ? '它' : '它们'}
          </Button>
          {countError && (
            <span className="text-danger-600" role="alert">
              {countError}
            </span>
          )}
        </div>
      )}
      <PanelTotals report={report} nec={nec} targets={capacityTargets} canEdit={canEdit} />
    </section>
  )
}

const amps = (a: number) => `${Math.round(a)} A`
const SEVERITY_ICON = { error: CircleAlert, warning: TriangleAlert, info: Info } as const

/** Totals from the aggregation engine: connected and NEC demand, per phase, what the panel can carry and why, and findings. */
function PanelTotals({ report, nec, targets, canEdit }: { readonly report: ElectricalNodeReport | null; readonly nec: NecRules; readonly targets: CapacityTargets | undefined; readonly canEdit: boolean }) {
  if (!report) return null
  const d = report.demand
  return (
    <footer className="flex flex-col gap-2 text-xs" data-testid="panel-view-totals">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span data-testid="panel-view-connected">
          连接负荷：<span className="font-medium tabular-nums">{kva(report.connectedVa)} kVA, {amps(report.connectedA)}</span>
        </span>
        <span data-testid="panel-view-demand">
          {report.rules.placeholder ? '需求（无规范）' : 'NEC 需求'}: <span className="font-medium tabular-nums">{kva(d.demandVa)} kVA, {amps(report.demandA)}</span>
        </span>
        <span>
          设计容量：<span className="font-medium tabular-nums">{kva(d.sizingVa)} kVA, {amps(report.sizingA)}</span>
          {d.minimumDeviceA ? `（至少一个 ${d.minimumDeviceA} A 设备）` : ''}
        </span>
        {report.perPhase.map((p) => (
          <span key={p.phase} data-testid={`panel-view-phase-${p.phase}`}>
            {p.phase} 相：<span className="font-medium tabular-nums">{kva(p.va)} kVA, {amps(p.amps)}</span>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground" data-testid="panel-view-code">
          {nec.label}
        </span>
        {nec.source !== 'project' && (
          <Select value={nec.picked ?? 'none'} onValueChange={(v) => nec.pick(v === 'none' ? null : (NEC_EDITIONS.find((e) => e === v) ?? null))}>
            <SelectTrigger size="sm" className="w-44" aria-label="这些合计的 NEC 版本" data-testid="panel-view-nec">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="none">仅连接负荷</SelectItem>
                {NEC_EDITIONS.map((e) => (
                  <SelectItem key={e} value={e}>
                    NEC {e}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
        {nec.problem && <span className="text-danger-600">{nec.problem}</span>}
      </div>
      {d.lines.length > 0 && (
        <p className="text-muted-foreground" data-testid="panel-view-demand-lines">
          {d.lines.map((l) => `${l.label}: ${kva(l.connectedVa)} → ${kva(l.demandVa)} kVA (${l.basis})`).join(' · ')}
        </p>
      )}
      <p data-testid="panel-view-capacity">{report.capacity.reason}</p>
      <CapacityTargetLine reading={spareCapacityReading(report.capacity, targets?.sources)} targets={targets} canEdit={canEdit} testId="spare-capacity" />
      {report.findings.length > 0 && (
        <div className="flex flex-col gap-1" data-testid="panel-view-findings">
          {report.findings.map((f, i) => {
            const Icon = SEVERITY_ICON[f.severity]
            return (
              <Alert key={`${f.kind}-${i}`} variant={f.severity === 'error' ? 'destructive' : 'default'} className="py-1.5">
                <Icon />
                <AlertDescription className="text-xs">{f.message}</AlertDescription>
              </Alert>
            )
          })}
        </div>
      )}
    </footer>
  )
}
