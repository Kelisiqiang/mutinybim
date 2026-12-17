'use client'

import { useState } from 'react'
import {
  fittingFamilies,
  familyMismatch,
  type Command,
  type ModelState,
  type RunFitting,
  type RunSegment,
} from '@permitzip/bim-kernel'
import {
  PA_PER_IN_WC,
  PressureEngine,
  type FittingPressure,
  type SegmentPressure,
} from '../../contracts/building-model/air-pressure'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Separator } from '../../ui/separator'

/** One engine for the panel: a system's report is reused until one of its elements changes. */
const engine = new PressureEngine()

const wc = (pa: number) => `${(pa / PA_PER_IN_WC).toFixed(3)} in. w.c.`
const NOT_LIVE = '编辑功能未连接，无法保存更改'

interface Props {
  element: RunSegment | RunFitting
  model: ModelState
  canEdit: boolean
  actorName: string
  onCommand: (command: Command) => string | null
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

/** Velocity, friction and loss for a routed duct piece; C with its source and an override for fittings; the system's fan pressure. */
export function RunPressure({ element: el, model, canEdit, actorName, onCommand }: Props) {
  if (el.domain !== 'duct') return null
  const report = engine.report(model, el.systemId, el.id)
  if (!report) return null
  if (!report.calculable) {
    return <FieldDescription data-testid="run-pressure-unavailable">{report.reason}</FieldDescription>
  }
  const mine = report.elements[el.id]
  return (
    <div className="flex flex-col gap-3" data-testid="run-pressure">
      <Separator />
      <span className="text-sm font-medium">压力</span>
      {mine?.kind === 'segment' && <SegmentRows p={mine} />}
      {mine?.kind === 'fitting' && el.kind === 'run_fitting' && <FittingRows p={mine} fitting={el} model={model} canEdit={canEdit} actorName={actorName} onCommand={onCommand} />}
      {!mine && <FieldDescription>不在风机的路径上，因此无空气通过其内。</FieldDescription>}
      <Rows
        rows={[
          [`${report.systemName}：风机需`, `${wc(report.requiredEspPa)} 外压`],
          ['关键路径', `${report.criticalPath.length} 个构件，至 ${report.criticalPath[report.criticalPath.length - 1]?.label ?? '暂无'}`],
        ]}
      />
      {report.warnings.map((w) => (
        <FieldDescription key={w} className="text-warning-700" role="status">
          {w}
        </FieldDescription>
      ))}
    </div>
  )
}

function SegmentRows({ p }: { p: SegmentPressure }) {
  return (
    <Rows
      rows={[
        ['风量', `${Math.round(p.flowCfm)} CFM`],
        ['风速', `${Math.round(p.velocityFpm)} fpm`],
        ['摩阻率', `${p.frictionRateInPer100Ft.toFixed(3)} in. w.c. / 100 ft`],
        ['直线长度', `${(p.straightLengthMm / 304.8).toFixed(2)} ft`],
        ['损失', wc(p.lossPa)],
      ]}
    />
  )
}

function FittingRows({ p, fitting, model, canEdit, actorName, onCommand }: { p: FittingPressure; fitting: RunFitting; model: ModelState; canEdit: boolean; actorName: string; onCommand: (command: Command) => string | null }) {
  const [error, setError] = useState<string | null>(null)
  const host = fitting.host ? model.elements[fitting.host.segmentId] : undefined
  const choices = fittingFamilies().filter(
    (f) =>
      familyMismatch(f, {
        fittingType: fitting.fittingType,
        domain: fitting.domain,
        sizes: fitting.ports.map((q) => q.size),
        ...(fitting.angleDeg !== undefined ? { angleDeg: fitting.angleDeg } : {}),
        ...(host?.kind === 'run_segment' ? { main: host.size } : {}),
      }) === null,
  )
  const swap = (family: string) => setError(onCommand({ type: 'swap_fitting', fittingId: fitting.id, family }))
  return (
    <div className="flex flex-col gap-2">
      <Field>
        <FieldLabel htmlFor="bm-fitting-type">配件类型</FieldLabel>
        <Select value={p.familyId ?? undefined} onValueChange={swap} disabled={!canEdit || choices.length < 2}>
          <SelectTrigger id="bm-fitting-type" data-testid="fitting-type" title={canEdit ? undefined : NOT_LIVE}>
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
        {p.defaultedFamily && <FieldDescription>显示为系统的默认值；选定类型后会记录在此配件上。</FieldDescription>}
      </Field>
      {p.paths.map((path) => (
        <div key={path.role} className="flex flex-col gap-1" data-testid={`fitting-path-${path.role}`}>
          <Rows
            rows={[
              [p.paths.length > 1 ? `${path.role === 'branch' ? '分支' : '直通'}: C` : '损失系数 C', `${path.c.toFixed(3)}，取自${path.reference === 'small_end' ? '小端' : path.reference === 'upstream' ? '上游' : path.reference === 'branch' ? '分支' : '配件'}的风速压`],
              ['风速', `${Math.round(path.velocityFpm)} fpm（${Math.round(path.flowCfm)} CFM）`],
              ['损失', wc(path.lossPa)],
            ]}
          />
          <Badge variant={path.verify ? 'outline' : 'secondary'} className="w-fit" title={path.method}>
            {path.source.label}
          </Badge>
        </div>
      ))}
      {p.paths.length > 0 && <OverrideForm key={`${fitting.id}:${fitting.coefficientOverride?.c ?? 'none'}`} fitting={fitting} roles={p.paths.map((x) => x.role)} canEdit={canEdit} actorName={actorName} onCommand={onCommand} onError={setError} />}
      {error && (
        <FieldDescription className="text-danger-600" role="alert" data-testid="fitting-error">
          {error}
        </FieldDescription>
      )}
    </div>
  )
}

function OverrideForm({ fitting, roles, canEdit, actorName, onCommand, onError }: { fitting: RunFitting; roles: readonly ('body' | 'branch' | 'main')[]; canEdit: boolean; actorName: string; onCommand: (command: Command) => string | null; onError: (message: string | null) => void }) {
  const current = fitting.coefficientOverride
  const role = current?.role ?? roles[0] ?? 'body'
  const [value, setValue] = useState(current ? String(current.c) : '')
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const c = Number(value)
    if (value.trim() === '' || !Number.isFinite(c) || c < 0) {
      onError('请输入 0 或更大的损失系数。')
      return
    }
    onError(onCommand({ type: 'set_fitting_coefficient', fittingId: fitting.id, role, c, by: actorName, at: new Date().toISOString() }))
  }
  const clear = () => onError(onCommand({ type: 'set_fitting_coefficient', fittingId: fitting.id, role, c: null, by: actorName, at: new Date().toISOString() }))
  return (
    <form onSubmit={submit} className="flex flex-col gap-2" data-testid="fitting-override">
      <Field>
        <FieldLabel htmlFor="bm-fitting-c">工程师的 C{roles.length > 1 ? `（${role === 'branch' ? '分支' : '直通'}）` : ''}</FieldLabel>
        <Input id="bm-fitting-c" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} disabled={!canEdit} placeholder="留空则使用上方来源" />
        {current && <FieldDescription>由 {current.by} 于 {current.at.slice(0, 10)} 设定。</FieldDescription>}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!canEdit} title={canEdit ? undefined : NOT_LIVE}>
          采用此 C
        </Button>
        {current && (
          <Button type="button" size="sm" variant="outline" disabled={!canEdit} onClick={clear}>
            清除
          </Button>
        )}
      </div>
    </form>
  )
}
