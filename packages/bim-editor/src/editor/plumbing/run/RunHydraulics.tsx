'use client'

import { useState } from 'react'
import {
  fittingFamilies,
  familyMismatch,
  inPerFtLabel,
  minSlopeFor,
  nominalInOf,
  resolveFitting,
  serviceOf,
  slopeInPerFt,
  type Command,
  type ModelState,
  type RunFitting,
  type RunSegment,
} from '@permitzip/bim-kernel'
import {
  PipeHydraulicsEngine,
  elementHydraulics,
  type DrainSegmentResult,
  type FittingLossResult,
  type GasSegmentResult,
  type PipeSystemReport,
  type WaterSegmentResult,
} from '@permitzip/bim-pack-plumbing'
import { Badge } from '../../../ui/badge'
import { Button } from '../../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../../ui/field'
import { Input } from '../../../ui/input'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../../ui/item'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { Separator } from '../../../ui/separator'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { GasSizingFrom, RegulatorSettings } from '../GasSizing'
import { PipeSizing } from '../PipeSizing'
import { PipeHydraulicCharts } from './PipeHydraulicCharts'

/** One engine for the panel: a system's report is reused until one of its elements changes. */
const engine = new PipeHydraulicsEngine()

const NOT_LIVE = '实时编辑未连接，因此更改无法保存'

interface Props {
  element: RunSegment | RunFitting
  model: ModelState
  canEdit: boolean
  onCommand: (command: Command) => string | null
  /** For the project's Code Study (its fuel gas code). */
  projectId?: string
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <ItemGroup className="gap-1">
      {rows.map(([k, v]) => (
        <Item key={k} size="sm">
          <ItemContent>
            <ItemDescription className="text-xs">{k}</ItemDescription>
            <ItemTitle className="text-xs font-normal">{v}</ItemTitle>
          </ItemContent>
        </Item>
      ))}
    </ItemGroup>
  )
}

function ventSystem(model: ModelState, systemId: string): boolean {
  const system = model.elements[systemId]
  return system?.kind === 'mep_system' && serviceOf(system.systemKind) === 'vent'
}

function n(v: number, d = 2): string {
  return (Math.round(v * 10 ** d) / 10 ** d).toString()
}

/** Hydraulics for a routed pipe piece: flow, velocity and friction (water), fixture units and capacity at slope (drains), drop (gas); the system's result; type, slope and accessories. */
export function RunHydraulics({ element: el, model, canEdit, onCommand, projectId }: Props) {
  const codeAdoption = useEditorHost().data.codeAdoption
  const [error, setError] = useState<string | null>(null)
  if (el.domain !== 'pipe') return null
  const found = elementHydraulics(engine, model, el.id)
  if (!found) return null
  const { report, segment, fitting } = found
  const mine = report.warnings.filter((w) => w.elementId === el.id)
  const others = report.warnings.filter((w) => w.elementId !== el.id)
  return (
    <div className="flex flex-col gap-3" data-testid="run-hydraulics">
      <Separator />
      <span className="text-sm font-medium">水力计算</span>
      {report.kind === 'not_calculated' ? (
        <FieldDescription data-testid="run-hydraulics-unavailable">{report.reason}</FieldDescription>
      ) : (
        <>
          {segment && <SegmentRows report={report} segment={segment} />}
          {report.kind === 'water' && segment && el.kind === 'run_segment' && (
            <PipeHydraulicCharts model={model} segmentEl={el} report={report} segment={segment as WaterSegmentResult} />
          )}
          {fitting && <FittingLosses fitting={fitting} unit={report.kind === 'gas' ? 'in. w.c.' : 'psi'} />}
          <SystemSummary report={report} />
        </>
      )}
      {el.kind === 'run_fitting' && <RegulatorSettings key={`reg:${el.id}:${el.version}`} fitting={el} model={model} canEdit={canEdit} onCommand={onCommand} />}
      {el.kind === 'run_fitting' && <PipeTypePicker fitting={el} model={model} canEdit={canEdit} onCommand={onCommand} onError={setError} />}
      {el.kind === 'run_segment' && <SlopeForm key={`${el.id}:${el.version}`} segment={el} model={model} canEdit={canEdit} onCommand={onCommand} onError={setError} />}
      {report.kind === 'gas' && <GasSizingFrom port={codeAdoption} systemId={el.systemId} model={model} canEdit={canEdit} onCommand={onCommand} {...(projectId ? { projectId } : {})} />}
      {(report.kind === 'water' || report.kind === 'drainage' || ventSystem(model, el.systemId)) && <PipeSizing systemId={el.systemId} model={model} canEdit={canEdit} onCommand={onCommand} {...(projectId ? { projectId } : {})} />}
      {error && (
        <FieldDescription className="text-danger-600" role="alert" data-testid="run-hydraulics-error">
          {error}
        </FieldDescription>
      )}
      {[...mine, ...others.slice(0, 3)].map((w) => (
        <FieldDescription key={`${w.elementId ?? 'system'}:${w.message}`} className="text-warning-700" role="status">
          {w.message}
        </FieldDescription>
      ))}
      {others.length > 3 && <FieldDescription>管道报告中此系统还有 {others.length - 3} 条备注。</FieldDescription>}
    </div>
  )
}

function SegmentRows({ report, segment }: { report: Exclude<PipeSystemReport, { kind: 'not_calculated' }>; segment: WaterSegmentResult | DrainSegmentResult | GasSegmentResult }) {
  if (report.kind === 'water') {
    const s = segment as WaterSegmentResult
    return (
      <Rows
        rows={[
          ['洁具当量', n(s.fixtureUnits)],
          ['流量', `${n(s.gpm)} gpm`],
          ['流速', `${n(s.velocityFps)} ft/s${s.overVelocity ? '（超限）' : ''}`],
          ['摩擦', `${n(s.frictionPsiPer100Ft, 3)} psi / 100 ft`],
          ['此处损失', `${n(s.frictionPsi, 3)} psi 摩擦，${n(s.elevationPsi, 3)} psi 高差`],
        ]}
      />
    )
  }
  if (report.kind === 'drainage') {
    const s = segment as DrainSegmentResult
    return (
      <Rows
        rows={[
          ['洁具当量', `${n(s.fixtureUnits)} DFU（${n(s.designGpm)} gpm）`],
          [s.role === 'stack' ? '立管容量' : '按坡度的容量', `${n(s.capacityGpm)} gpm${s.slopeInPerFt !== null ? `，坡度 ${inPerFtLabel(s.slopeInPerFt)}` : ''}`],
          ['已用', `${Math.round(s.utilisation * 100)}%${s.tableMaxDfu !== null ? `（表允许 ${s.tableMaxDfu} DFU）` : ''}`],
          ...(s.role === 'horizontal' ? ([['流速', `${n(s.velocityFps)} ft/s`]] as [string, string][]) : []),
        ]}
      />
    )
  }
  const s = segment as GasSegmentResult
  return (
    <Rows
      rows={[
        ['负荷', `${n(s.mbh)} MBH（${n(s.cfh)} cfh）`],
        ['此处压降', `${n(s.dropInWc, 4)} in. w.c.`],
        ['跨最长管路', `${n(s.designDropInWc, 4)} in. w.c.${s.ok ? '' : '（过大）'}`],
      ]}
    />
  )
}

function FittingLosses({ fitting, unit }: { fitting: FittingLossResult; unit: string }) {
  return (
    <div className="flex flex-col gap-1" data-testid="pipe-fitting-loss">
      {fitting.paths.map((p) => (
        <div key={p.role} className="flex flex-col gap-1">
          <Rows rows={[[fitting.paths.length > 1 ? `${p.role === 'branch' ? '分支' : '直通'}：K` : 'K', `${n(p.k, 3)}（相当于 ${n(p.equivalentLengthFt)} ft 管长），${n(p.loss, 4)} ${unit}`]]} />
          <Badge variant={p.verify ? 'outline' : 'secondary'} className="w-fit">
            {p.source}
          </Badge>
        </div>
      ))}
    </div>
  )
}

function SystemSummary({ report }: { report: Exclude<PipeSystemReport, { kind: 'not_calculated' }> }) {
  const verdict = report.pass === null ? null : report.pass ? '通过' : '不通过'
  const rows: [string, string][] =
    report.kind === 'water'
      ? [
          [`${report.systemName}：关键洁具`, report.critical ? `${report.critical.label}，${n(report.critical.pressure)} psi` : '尚未连接'],
          ['需要', report.minFixturePsi !== null ? `${report.minFixturePsi} psi` : '未设置'],
        ]
      : report.kind === 'drainage'
        ? [[`${report.systemName}：总计`, `${n(report.totalFixtureUnits)} DFU`]]
        : report.zones
          ? report.zones.map((z): [string, string] => [z.label, `${z.pass ? '在' : '超出'}其 ${z.allowableDropInWc} in. w.c. 压降范围内（${n(z.longestFt, 1)} ft）`])
          : [
              [`${report.systemName}：最长管路`, `${n(report.longestRunFt, 1)} ft`],
              ['最差出口', report.critical ? `${report.critical.label}，${n(report.critical.pressure, 3)} in. w.c.（允许压降 ${report.allowableDropInWc}）` : '尚未连接'],
            ]
  return (
    <div className="flex flex-col gap-1" data-testid="pipe-system-summary">
      <Rows rows={rows} />
      {verdict && (
        <Badge variant={report.pass ? 'secondary' : 'destructive'} className="w-fit">
          {verdict}
        </Badge>
      )}
      <FieldDescription className="text-xs">{report.basis[0]}</FieldDescription>
    </div>
  )
}

function PipeTypePicker({ fitting, model, canEdit, onCommand, onError }: { fitting: RunFitting; model: ModelState; canEdit: boolean; onCommand: (command: Command) => string | null; onError: (message: string | null) => void }) {
  const system = model.elements[fitting.systemId]
  const host = fitting.host ? model.elements[fitting.host.segmentId] : undefined
  if (system?.kind !== 'mep_system') return null
  const sizes = fitting.fittingType === 'accessory' && host?.kind === 'run_segment' ? [host.size] : fitting.ports.map((p) => p.size)
  const current = resolveFitting(system, fitting)
  // Types that fit this fitting's shape, material and service; a direction change the kernel refuses is explained on choosing.
  const choices = fittingFamilies().filter(
    (f) =>
      familyMismatch(f, {
        fittingType: fitting.fittingType,
        domain: 'pipe',
        sizes,
        systemKind: system.systemKind,
        ...(fitting.angleDeg !== undefined ? { angleDeg: fitting.angleDeg } : {}),
        ...(host?.kind === 'run_segment' ? { main: host.size } : {}),
      }) === null,
  )
  return (
    <Field>
      <FieldLabel htmlFor="bm-pipe-fitting-type">管件类型</FieldLabel>
      <Select value={current?.family.id} onValueChange={(family) => onError(onCommand({ type: 'swap_fitting', fittingId: fitting.id, family }))} disabled={!canEdit || choices.length < 2}>
        <SelectTrigger id="bm-pipe-fitting-type" data-testid="pipe-fitting-type" title={canEdit ? (choices.length < 2 ? '没有其他类型适用于此管件' : undefined) : NOT_LIVE}>
          <SelectValue placeholder="选择类型" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {choices.map((f) => (
              <SelectItem key={f.id} value={f.id}>
                {f.name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {current?.family.pipe?.joints && typeof current.params.joint === 'string' && <FieldDescription>连接方式：{current.params.joint.replace(/_/g, ' ')}。无法实现此方向改变的排水管件会被拒绝，并提示应使用的类型。</FieldDescription>}
    </Field>
  )
}

function SlopeForm({ segment, model, canEdit, onCommand, onError }: { segment: RunSegment; model: ModelState; canEdit: boolean; onCommand: (command: Command) => string | null; onError: (message: string | null) => void }) {
  const system = model.elements[segment.systemId]
  const plan = Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y)
  const service = system?.kind === 'mep_system' ? serviceOf(system.systemKind) : null
  const has = slopeInPerFt(segment)
  const [value, setValue] = useState(has > 0 ? String(Math.round(has * 1000) / 1000) : '')
  if (system?.kind !== 'mep_system' || service !== 'drainage' || plan < 1 || has > 1.001) return null
  const need = minSlopeFor(nominalInOf(segment.size), system.design?.pipe)
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const v = value.trim() === '' ? undefined : Number(value)
    if (v !== undefined && !(v >= 0)) {
      onError('输入坡度，以英寸/英尺计，例如 0.25。')
      return
    }
    onError(onCommand({ type: 'set_slope', segmentId: segment.id, ...(v !== undefined ? { inPerFt: v } : {}) }))
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2" data-testid="pipe-slope">
      <Field>
        <FieldLabel htmlFor="bm-pipe-slope">坡度（英寸/英尺）</FieldLabel>
        <Input id="bm-pipe-slope" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} disabled={!canEdit} placeholder={String(need)} />
        <FieldDescription>
          当前 {inPerFtLabel(has)}；此系统至少需要 {inPerFtLabel(need)}。留空使用最小值。远端会移动，其上连接的内容随之移动。
        </FieldDescription>
      </Field>
      <Button type="submit" size="sm" disabled={!canEdit} title={canEdit ? undefined : NOT_LIVE}>
        设置坡度
      </Button>
    </form>
  )
}
