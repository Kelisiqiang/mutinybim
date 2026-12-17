'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { builtinCalcRegistry } from '@permitzip/bim-calc'
import { hunterChart, type PipeSystemSizing } from '@permitzip/bim-pack-plumbing'
import type { Command, ModelState } from '@permitzip/bim-kernel'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { HunterCurveChart } from './HunterCurveChart'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { useProjectPlumbingCodesFrom } from './use-auto-size'

const registry = builtinCalcRegistry()
const NOT_LIVE = '实时编辑未连接，因此更改无法保存'
const SHOWN = 8

/** What a sizing rests on, for the undo label: "Sized 3 pipes on Storm from Tables 1106.2(1) and 1106.3". */
export function sizingBasis(sizing: PipeSystemSizing): string {
  if (sizing.service === 'water') return sizing.curve?.label ?? '需求曲线'
  if (sizing.service === 'vent') return '表 906.1 和 906.2'
  if (sizing.service === 'storm') return '表 1106.2(1) 和 1106.3'
  return 'DFU 表'
}

function summary(sizing: PipeSystemSizing): string {
  switch (sizing.service) {
    case 'water':
      return `${sizing.totalLoad} WSFU${sizing.designPoint ? `，在 ${sizing.curve?.label} 上 ${sizing.designPoint.gpm} gpm` : ''}。${sizing.allowablePsiPer100Ft !== null ? `摩擦在 ${sizing.allowablePsiPer100Ft} psi/100 ft 内（${sizing.availablePsi} psi 跨 ${sizing.developedLengthFt} ft 加管件），` : ''}流速在 ${sizing.maxVelocityFps} ft/s 内。`
    case 'vent':
      return `${sizing.totalLoad} DFU 已通气${sizing.developedLengthFt !== null ? `，最长发展长度 ${sizing.developedLengthFt} ft` : ''}。通气管按表 906.1 针对其服务的立管；其他通气管为其排水的管径一半，至少 1-1/4&quot;，超过 40 ft 加一号。`
    case 'storm':
      return sizing.rainfallInPerHr === undefined ? '雨水管按设计降雨强度下的屋面面积确定管径。' : `${sizing.totalLoad} 平方英尺屋面，按 ${sizing.rainfallInPerHr} in/h。雨水管按表 1106.2(1)，水平排水管按表 1106.3 按其坡度，下游永不缩小。`
    default:
      return `${sizing.totalLoad} DFU 排至场外。建筑排水管按表 710.1(1) 按其坡度，分支管和立管按表 710.1(2)，下游永不缩小。`
  }
}

/** Storm: the design rainfall rate the code library can't give (Figure 1106.1 is a map image), set on the system. */
function RainfallRate({ systemId, systemName, canEdit, onCommand }: { systemId: string; systemName: string; canEdit: boolean; onCommand: (command: Command) => string | null }) {
  const [rate, setRate] = useState('')
  const [error, setError] = useState<string | null>(null)
  const value = Number(rate)
  const valid = rate.trim() !== '' && Number.isFinite(value) && value > 0 && value <= 20
  const save = () => {
    if (!valid) return
    const why = onCommand({ type: 'set_system_design', systemId, design: { pipe: { rainfallInPerHr: value } } })
    setError(why)
    if (!why) toast.success(`${systemName} 按 ${value} in/h 计算管径。撤销可还原。`)
  }
  return (
    <Field data-testid="pipe-sizing-rainfall">
      <FieldLabel htmlFor={`bm-rainfall-${systemId}`}>设计降雨强度（in/h）</FieldLabel>
      <div className="flex gap-2">
        <Input id={`bm-rainfall-${systemId}`} inputMode="decimal" placeholder="3.2" className="h-8 w-24" value={rate} onChange={(e) => setRate(e.target.value)} disabled={!canEdit} data-testid="pipe-sizing-rainfall-input" />
        <Button type="button" size="sm" onClick={save} disabled={!canEdit || !valid} title={!canEdit ? NOT_LIVE : !valid ? '输入以英寸每小时计的百年一遇一小时强度（0 到 20）' : undefined} data-testid="pipe-sizing-rainfall-save">
          保存强度
        </Button>
      </div>
      <FieldDescription>来自当地获批气象数据的场地百年一遇一小时强度（VPC 1106.1）。它保存在{systemName}上。</FieldDescription>
      {error && (
        <FieldDescription className="text-danger-600" role="alert">
          {error}
        </FieldDescription>
      )}
    </Field>
  )
}

interface Props {
  systemId: string
  model: ModelState
  projectId?: string
  canEdit: boolean
  onCommand: (command: Command) => string | null
}

/**
 * Water, sanitary, vent or storm sizing for the selected pipe's system: what each pipe
 * carries, the size the plumbing code needs against the size drawn, what's
 * undersized, and one "Size pipes" (one undo). With auto-sizing on for the
 * system, sizes already follow as you model; this shows what they rest on.
 */
export function PipeSizing({ systemId, model, projectId, canEdit, onCommand }: Props) {
  const code = useProjectPlumbingCodesFrom(useEditorHost().data.codeAdoption, projectId)
  const [picked, setPicked] = useState<'2021' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const result = useMemo(() => {
    if (code.loading) return null
    return registry.run({ calc: 'plumbing.size_system', inputs: { system_id: systemId }, model, ...(picked ? { plumbingEdition: picked } : {}), projectAdoptions: { plumbing: code.plumbing } })
  }, [systemId, model, picked, code.plumbing, code.loading])
  const chart = useMemo(() => hunterChart(model), [model])
  if (code.loading || !result) return <FieldDescription data-testid="pipe-sizing-loading">正在读取项目的给排水规范…</FieldDescription>
  if (!result.ok) {
    return (
      <div className="flex flex-col gap-2" data-testid="pipe-sizing">
        <span className="text-sm font-medium">管道计算</span>
        {!code.plumbing && !picked ? (
          <Field>
            <FieldLabel htmlFor="bm-plumbing-code">给排水规范</FieldLabel>
            <Select value={picked ?? undefined} onValueChange={(v) => setPicked(v === '2021' ? '2021' : null)}>
              <SelectTrigger id="bm-plumbing-code" data-testid="pipe-sizing-code-pick">
                <SelectValue placeholder="选择版本" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="2021">2021（IPC；弗吉尼亚州为 VPC）</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldDescription>{code.problem ?? '规范研究未指定给排水规范。在那里记录即可无需询问地进行计算（和自动计算）；此选择仅对本面板有效。'}</FieldDescription>
          </Field>
        ) : (
          <FieldDescription role="status">{result.reason}</FieldDescription>
        )}
      </div>
    )
  }
  const sizing = result.run.detail as PipeSystemSizing | null
  if (!sizing) return <FieldDescription role="status">{result.run.issues.map((i) => i.message).join(' ')}</FieldDescription>
  const up = sizing.proposals.filter((p) => p.change === 'up')
  const down = sizing.proposals.filter((p) => p.change === 'down')
  const problems = sizing.findings.filter((f) => f.code !== 'undersized_pipe' && f.code !== 'oversized_pipe' && f.code !== 'walk' && f.severity !== 'info')
  const auto = sizing.sizingMode === 'auto'
  const needsRainfall = sizing.findings.some((f) => f.code === 'no_rainfall_rate')
  const apply = (which: 'up' | 'all') => {
    const changes = which === 'up' ? up : [...up, ...down]
    const basis = sizingBasis(sizing)
    const why = onCommand({ type: 'set_pipe_sizes', idPrefix: `size-${sizing.systemId}-r${model.revision}`, systemId: sizing.systemId, label: `按${basis}计算 ${sizing.systemName} 上 ${changes.length} 根管的管径`.slice(0, 160), sizes: changes.map((p) => ({ segmentId: p.segmentId, nominalIn: p.proposedIn })) })
    setError(why)
    if (!why) toast.success(`已按${basis}计算 ${sizing.systemName} 上 ${changes.length} 根管的管径。撤销可还原。`)
  }
  const blocked = !canEdit ? NOT_LIVE : undefined
  return (
    <div className="flex flex-col gap-2" data-testid="pipe-sizing">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">管道计算</span>
        <Badge variant={auto ? 'default' : 'secondary'} data-testid="pipe-sizing-mode" title={sizing.sizingModeFrom === 'system' ? '此系统的设置（管道 › 系统）' : '项目设置（管道 › 分析 › 自动计算）'}>
          {auto ? '自动计算已开启' : '仅检查'}
        </Badge>
      </div>
      <FieldDescription className="text-xs">
        {summary(sizing)}{' '}
        {auto ? '建模时尺寸自动跟随；每次调整各为一次可撤销操作。' : '在您计算之前不会有任何更改。'}
      </FieldDescription>
      {sizing.service === 'water' && sizing.curve && <HunterCurveChart chart={chart} only={[sizing.curve.id]} className="h-[180px] w-full" />}
      {needsRainfall && <RainfallRate systemId={sizing.systemId} systemName={sizing.systemName} canEdit={canEdit} onCommand={onCommand} />}
      {needsRainfall ? null : up.length > 0 ? (
        <ItemGroup className="gap-1" data-testid="pipe-sizing-undersized">
          {up.slice(0, SHOWN).map((p) => (
            <Item key={p.segmentId} size="sm">
              <ItemContent>
                <ItemDescription className="text-xs">
                  {p.label}: {p.carries}
                </ItemDescription>
                <ItemTitle className="text-xs font-normal">
                  {p.current}&quot; → {p.proposed}&quot; ({p.governs})
                </ItemTitle>
              </ItemContent>
            </Item>
          ))}
          {up.length > SHOWN && <FieldDescription>还有 {up.length - SHOWN} 根管需要加大管径。</FieldDescription>}
        </ItemGroup>
      ) : (
        <Badge variant="secondary" className="w-fit" data-testid="pipe-sized-ok">
          每根管均已足够
        </Badge>
      )}
      {down.length > 0 && <FieldDescription className="text-xs">{down.length} 根管{down.length === 1 ? '比' : '均比'}所需更大。</FieldDescription>}
      {problems.map((f) => (
        <FieldDescription key={`${f.code}:${f.elementId ?? ''}:${f.message}`} className={f.severity === 'error' ? 'text-danger-600' : 'text-warning-700'} role={f.severity === 'error' ? 'alert' : 'status'} data-testid="pipe-sizing-finding">
          {f.message}
        </FieldDescription>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => apply('up')} disabled={blocked !== undefined || up.length === 0} title={blocked ?? (up.length === 0 ? '每根管已能承载其负荷' : undefined)} data-testid="pipe-size-pipes">
          {up.length > 0 ? `计算 ${up.length} 根管径` : '计算管径'}
        </Button>
        {down.length > 0 && (
          <Button type="button" size="sm" variant="outline" onClick={() => apply('all')} disabled={blocked !== undefined} title={blocked} data-testid="pipe-size-pipes-all">
            同时缩减 {down.length} 根
          </Button>
        )}
      </div>
      {error && (
        <FieldDescription className="text-danger-600" role="alert" data-testid="pipe-sizing-error">
          {error}
        </FieldDescription>
      )}
    </div>
  )
}
