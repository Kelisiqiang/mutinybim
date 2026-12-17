'use client'

import { useState } from 'react'
import {
  COMMON_INSULATION_THICKNESS_IN,
  ductAirway,
  ductOuterSize,
  insulationLabel,
  linerSurface,
  sameInsulation,
  sameSize,
  sizeLabel,
  type Command,
  type DuctInsulation,
  type LinerSurface,
  type ModelState,
  type RunFitting,
  type RunSegment,
  type RunSize,
} from '@permitzip/bim-kernel'
import {
  ductPerformance,
  sizingCriteriaFor,
  suggestDuctSize,
} from '@permitzip/bim-pack-mechanical'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Separator } from '../../ui/separator'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import { MM_PER_IN } from '../placement'

type Kind = 'none' | 'wrap' | 'liner'
type Scope = 'piece' | 'run' | 'system'

const NOT_LIVE = '编辑功能未连接，无法保存更改'
const inches = (mm: number) => String(Math.round((mm / MM_PER_IN) * 1000) / 1000)

interface Props {
  element: RunSegment | RunFitting
  model: ModelState
  canEdit: boolean
  onCommand: (command: Command) => string | null
  onResize: (segmentId: string, size: RunSize) => string | null
}

/** Duct pieces: insulation or liner (with what it does to the inside and outside size), and a size from the airflow the piece carries. */
export function RunDuctDesign({ element: el, model, canEdit, onCommand, onResize }: Props) {
  if (el.domain !== 'duct') return null
  return <DuctDesignForm key={`${el.id}:${el.version}`} element={el} model={model} canEdit={canEdit} onCommand={onCommand} onResize={onResize} />
}

function DuctDesignForm({ element: el, model, canEdit, onCommand, onResize }: Props) {
  const system = model.elements[el.systemId]
  const mep = system?.kind === 'mep_system' ? system : null
  const current = el.insulation
  const [kind, setKind] = useState<Kind>(current?.kind ?? 'none')
  const [thicknessIn, setThicknessIn] = useState(current ? inches(current.thicknessMm) : '1')
  const [surface, setSurface] = useState<LinerSurface>(linerSurface(current) ?? 'faced')
  const [scope, setScope] = useState<Scope>('run')
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null)
  const chosen: DuctInsulation | undefined = kind === 'none' ? undefined : { kind, thicknessMm: Math.round(Number(thicknessIn) * MM_PER_IN * 1000) / 1000, ...(kind === 'liner' && surface === 'spray_coated' ? { surface } : {}) }
  const size = el.kind === 'run_segment' ? el.size : el.ports[0]?.size
  const thicknessOptions = [...new Set([...COMMON_INSULATION_THICKNESS_IN.map(String), thicknessIn])]

  const rows: [string, string][] = [['保温', insulationLabel(current)]]
  if (current && size) rows.push(['内侧', sizeLabel(ductAirway(size, current))], ['外侧', sizeLabel(ductOuterSize(size, current))])

  const report = (err: string | null, ok: string) => setMessage(err ? { error: true, text: err } : { error: false, text: ok })
  const apply = () => report(onCommand({ type: 'set_run_insulation', elementId: el.id, insulation: chosen ?? null, scope }), `${insulationLabel(chosen)} 已应用。`)
  const isDefault = sameInsulation(mep?.design?.insulation, chosen)
  const makeDefault = () => mep && report(onCommand({ type: 'set_system_design', systemId: mep.id, design: { insulation: chosen ?? null } }), `新建的 ${mep.name} 路线采用${insulationLabel(chosen).toLowerCase()}。`)

  // A size from what the segment carries (airflow is derived from the air devices it reaches).
  const seg = el.kind === 'run_segment' ? el : null
  const perf = seg && seg.flow > 0 ? ductPerformance(seg.flow, seg.size, current, mep?.design) : null
  const criteria = mep ? sizingCriteriaFor(mep.systemKind, mep.design) : null
  const shape = seg?.size.shape === 'round' ? 'round' : seg?.size.shape === 'rect' ? 'rect' : null
  const suggestion = seg && perf && criteria && shape ? suggestDuctSize({ cfm: seg.flow, shape, criteria, ...(current ? { insulation: current } : {}), ...(mep?.design ? { design: mep.design } : {}), ...(seg.size.shape === 'rect' ? { holdHeightMm: seg.size.height } : {}) }) : null
  const suggested = suggestion?.ok ? (suggestion.atHeight ?? suggestion.best) : null

  return (
    <div className="flex flex-col gap-2" data-testid="run-duct-design">
      <Separator />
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
      <Field>
        <FieldLabel htmlFor="bm-run-insulation">更改保温</FieldLabel>
        <div className="flex items-center gap-2">
          <ToggleGroup id="bm-run-insulation" type="single" variant="outline" size="sm" value={kind} onValueChange={(v) => (v === 'none' || v === 'wrap' || v === 'liner') && setKind(v)} aria-label="保温" disabled={!canEdit}>
            <ToggleGroupItem value="none">无</ToggleGroupItem>
            <ToggleGroupItem value="wrap">包裹</ToggleGroupItem>
            <ToggleGroupItem value="liner">内衬</ToggleGroupItem>
          </ToggleGroup>
          <Select value={thicknessIn} onValueChange={setThicknessIn} disabled={!canEdit || kind === 'none'}>
            <SelectTrigger size="sm" aria-label="保温厚度">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {thicknessOptions.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t.replace('.5', '½')}&quot;
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        {kind === 'liner' && (
          <ToggleGroup type="single" variant="outline" size="sm" value={surface} onValueChange={(v) => (v === 'faced' || v === 'spray_coated') && setSurface(v)} aria-label="内衬表面" disabled={!canEdit} data-testid="run-liner-surface">
            <ToggleGroupItem value="faced">覆面</ToggleGroupItem>
            <ToggleGroupItem value="spray_coated">喷涂</ToggleGroupItem>
          </ToggleGroup>
        )}
        <ToggleGroup type="single" variant="outline" size="sm" value={scope} onValueChange={(v) => (v === 'piece' || v === 'run' || v === 'system') && setScope(v)} aria-label="应用范围" disabled={!canEdit}>
          <ToggleGroupItem value="piece">本构件</ToggleGroupItem>
          <ToggleGroupItem value="run">本条路线</ToggleGroupItem>
          <ToggleGroupItem value="system">整个系统</ToggleGroupItem>
        </ToggleGroup>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" onClick={apply} disabled={!canEdit} title={canEdit ? undefined : NOT_LIVE} data-testid="run-insulation-apply">
            应用
          </Button>
          <Button size="sm" variant="outline" onClick={makeDefault} disabled={!canEdit || !mep || isDefault} title={!canEdit ? NOT_LIVE : isDefault ? `这已是${mep?.name ?? '该系统'}的默认值` : undefined} data-testid="run-insulation-default">
            设为系统默认
          </Button>
        </div>
        {message && (
          <FieldDescription className={message.error ? 'text-danger-600' : 'text-success-700'} role={message.error ? 'alert' : 'status'} data-testid="run-insulation-message">
            {message.text}
          </FieldDescription>
        )}
        <FieldDescription>
          一条路线在变径和分支处结束。配件采用其连接风管上的保温。{mep ? `${mep.name} 的默认值：${insulationLabel(mep.design?.insulation).replace('No insulation', '无')}。` : ''}
        </FieldDescription>
      </Field>
      {seg && perf && (
        <Field data-testid="run-airflow-sizing">
          <FieldLabel>风量</FieldLabel>
          <FieldDescription>
            承载 {Math.round(seg.flow).toLocaleString('en-US')} CFM：{Math.round(perf.velocityFpm).toLocaleString('en-US')} fpm，{Math.round(perf.frictionInPer100Ft * 1000) / 1000}&quot; per 100 ft{current?.kind === 'liner' ? `（内部 ${sizeLabel(perf.airway)}）` : ''}。
          </FieldDescription>
          {suggestion && !suggestion.ok && <FieldDescription className="text-danger-600">{suggestion.reason}。</FieldDescription>}
          {suggested && !sameSize(suggested.size, seg.size) && (
            <Button size="sm" variant="outline" disabled={!canEdit} title={canEdit ? undefined : NOT_LIVE} onClick={() => report(onResize(seg.id, suggested.size), `已调整为 ${sizeLabel(suggested.size)}。`)} data-testid="run-size-accept">
              调整为 {sizeLabel(suggested.size)}（{Math.round(suggested.velocityFpm).toLocaleString('en-US')} fpm，{Math.round(suggested.frictionInPer100Ft * 1000) / 1000}&quot;）
            </Button>
          )}
          {suggested && sameSize(suggested.size, seg.size) && <FieldDescription>这正是其风量所要求的尺寸。</FieldDescription>}
        </Field>
      )}
    </div>
  )
}
