'use client'

import { useMemo, useState } from 'react'
import { CopyPlus, Trash2 } from 'lucide-react'
import { quantityText, systemRules, unitSystemOf, runLabel, sizeLabel, type Command, type ModelState, type RunFitting, type RunSegment, type RunSize } from '@permitzip/bim-kernel'
import { PipeHydraulicsEngine, pipeCarriesLine } from '@permitzip/bim-pack-plumbing'
import { Button } from '../ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../ui/field'
import { Input } from '../ui/input'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../ui/item'
import { Separator } from '../ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { MM_PER_IN, feetInches } from './placement'
import { RunPipeInsulation } from './plumbing/RunPipeInsulation'
import { RunMoveForm, RunTopHeightForm } from './RunMoveForm'
import { RunLoadPoints } from './plumbing/RunLoadPoints'
import { ElementLinkedDetails } from './LinkedDetailsSection'
import { AddonComponent, useContributionsVersion } from './contributions/AddonComponent'
import { componentContributions } from './contributions/registry'
import { RUN_SECTION } from './contributions/slots'
import type { RunSectionProps } from './contributions/types'

interface Props {
  element: RunSegment | RunFitting
  model: ModelState
  canEdit: boolean
  onResize: (segmentId: string, size: RunSize) => string | null
  onDelete: (id: string) => void
  /** Any command (fitting type, coefficient); null when accepted, else the reason. */
  onCommand: (command: Command) => string | null
  actorName: string
  /** Route tool with this piece's size, insulation, system and height ("Route another like this"); absent when editing is off. */
  onRouteLike?: () => void
  /** For code lookups in the hydraulics (the project's Code Study). */
  projectId?: string
  /** Jump to a linked detail view from the Properties inspector. */
  onOpenView?: (viewId: string) => void
}

function connectedTo(model: ModelState, id: string | undefined): string {
  if (!id) return '未连接'
  const el = model.elements[id]
  if (!el) return '已连接'
  if (el.kind === 'part') return `连接至 ${el.mark || '零件'}`
  if (el.kind === 'run_segment' || el.kind === 'run_fitting') return `连接至 ${runLabel(model.elements, el)}`
  return '已连接'
}

/** Properties of a routed segment or fitting: what it is, its system, size, flow and what each end meets; resize and delete. */
export function RunProperties({ element: el, model, canEdit, onResize, onDelete, onCommand, actorName, onRouteLike, projectId, onOpenView }: Props) {
  const system = model.elements[el.systemId]
  const rules = system?.kind === 'mep_system' ? systemRules(system.systemKind) : null
  // "Carries 12 DFU · 18.4 gpm": the pipe report's own walk (load points and fixtures), so it agrees with the report.
  const hydraulics = useMemo(() => new PipeHydraulicsEngine(), [])
  const carries = el.kind === 'run_segment' ? pipeCarriesLine(hydraulics, model, el.id) : null
  const rows: [string, string][] = [['系统', system?.kind === 'mep_system' ? system.name : el.systemId]]
  if (el.kind === 'run_segment') {
    const len = Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y, el.end.z - el.start.z)
    const vertical = Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y) < 0.01
    rows.push(['尺寸', sizeLabel(el.size)], ['长度', unitSystemOf(model) === 'metric' ? quantityText(model, 'length', len, 'mm') : feetInches(len)], [vertical ? '起始高度' : '高度', feetInches(el.start.z)])
    if (vertical) rows.push(['终止高度', feetInches(el.end.z)])
    rows.push(['承载', carries ? carries.replace(/^Carries /, '') : rules?.flowUnit ? `${Math.round(el.flow * 100) / 100} ${rules.flowUnit}` : String(el.flow)])
    rows.push(['起点', connectedTo(model, el.links.start?.elementId)], ['终点', connectedTo(model, el.links.end?.elementId)])
    if (el.branches.length > 0) rows.push(['分支数', String(el.branches.length)])
  } else {
    rows.push(['高度', feetInches(el.position.z)])
    for (const p of el.ports) rows.push([`${p.id === 'branch' ? '分支' : `洞口 ${p.id}`} (${sizeLabel(p.size)})`, connectedTo(model, p.link?.elementId)])
    if (el.host) rows.push(['沿干管', feetInches(el.host.s)])
  }
  const sectionProps: RunSectionProps = { model, element: el, canEdit, actorName, onCommand, onResize, ...(projectId ? { projectId } : {}) }
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="run-properties">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="min-w-0 break-words whitespace-normal text-sm font-medium">{runLabel(model.elements, el).replace(/^./, (c) => c.toUpperCase())}</span>
        {system?.kind === 'mep_system' && <span className="min-w-0 break-words whitespace-normal text-xs text-muted-foreground">{system.name}</span>}
      </div>
      {/* 在顶部显示尺寸控制，让工程师无需滚动穿过附带的配件即可调整管道/风管尺寸。 */}
      {el.kind === 'run_segment' && <RunResizeForm key={`${el.id}:${el.version}`} segment={el} canEdit={canEdit} onResize={onResize} compact />}
      {onRouteLike && el.domain !== 'conduit' && (
        <Button size="sm" variant="outline" onClick={onRouteLike} disabled={!canEdit} title={canEdit ? '相同尺寸、隔热、系统与高度（A）' : "实时编辑未连接，无法绘制管路"} data-testid="route-like">
          <CopyPlus data-icon="inline-start" />
          按此绘制管路
          <kbd className="ml-auto text-xs text-muted-foreground">A</kbd>
        </Button>
      )}
      <RunSections props={sectionProps} own={[]} leading />
      <ItemGroup className="min-w-0 gap-1">
        {rows.map(([k, v]) => (
          <Item key={k} size="sm" className="min-w-0">
            <ItemContent className="min-w-0">
              <ItemDescription className="line-clamp-none min-w-0 break-words whitespace-normal text-xs">{k}</ItemDescription>
              <ItemTitle className="line-clamp-none block min-w-0 break-words whitespace-normal text-xs font-normal">{v}</ItemTitle>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
      <ElementLinkedDetails model={model} elementId={el.id} onOpenView={onOpenView} />
      <RunLoadPoints model={model} element={el} canEdit={canEdit} onCommand={onCommand} />
      {el.kind === 'run_fitting' && el.host && <FieldDescription>在视图中拖动以沿干管滑动分支。干管保持一体。</FieldDescription>}
      {el.kind === 'run_segment' && Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y) < 0.01 && <RunTopHeightForm key={`top:${el.id}:${el.version}`} element={el} canEdit={canEdit} onCommand={onCommand} />}
      {(el.kind === 'run_segment' ? Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y) >= 0.01 : !el.host && el.ports.length === 2) && (
        <RunMoveForm key={`move:${el.id}:${el.version}`} element={el} canEdit={canEdit} onCommand={onCommand} />
      )}
      <RunSections props={sectionProps} own={[{ order: 30, node: <RunPipeInsulation key="insulation" element={el} model={model} canEdit={canEdit} onCommand={onCommand} /> }]} />
      <Separator />
      <Tooltip>
        <TooltipTrigger asChild>
          <span>
            <Button variant="outline" size="sm" className="w-full" disabled={!canEdit} onClick={() => onDelete(el.id)} data-testid="run-delete">
              <Trash2 data-icon="inline-start" />
              删除
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>{canEdit ? '先确认，并说明关联对象的处理方式' : "实时编辑未连接，无法保存更改"}</TooltipContent>
      </Tooltip>
    </div>
  )
}

/** 该管段的自身栏目与每个插件的管段栏目（`run-section`），按顺序排列：插件条目随 `import()` 到达并显示加载行，或显示错误和重试。 */
function RunSections({ props, own, leading = false }: { readonly props: RunSectionProps; readonly own: readonly { readonly order: number; readonly node: React.ReactNode }[]; readonly leading?: boolean }) {
  useContributionsVersion()
  // Leading sections (order below 0) sit above the piece's details; the rest after its own forms.
  const added = componentContributions(RUN_SECTION)
    .filter((c) => (c.order ?? 100) < 0 === leading)
    .map((c) => ({ order: c.order ?? 100, node: <AddonComponent key={c.id} contribution={c} props={props} /> }))
  return <>{[...own, ...added].sort((a, b) => a.order - b.order).map((s) => s.node)}</>
}

function inches(mm: number): string {
  return String(Math.round((mm / MM_PER_IN) * 100) / 100)
}

function RunResizeForm({ segment, canEdit, onResize, compact = false }: { segment: RunSegment; canEdit: boolean; onResize: (segmentId: string, size: RunSize) => string | null; compact?: boolean }) {
  const size = segment.size
  const [a, setA] = useState(size.shape === 'rect' || size.shape === 'oval' ? inches(size.width) : size.shape === 'round' ? inches(size.diameter) : size.shape === 'pipe' ? inches(size.nominalMm) : inches(size.tradeSizeMm))
  const [b, setB] = useState(size.shape === 'rect' || size.shape === 'oval' ? inches(size.height) : '')
  const [error, setError] = useState<string | null>(null)
  const twoDims = size.shape === 'rect' || size.shape === 'oval'
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const x = Number(a)
    const y = Number(b)
    const mm = (v: number) => Math.round(v * MM_PER_IN * 1000) / 1000
    if (!(x > 0) || (twoDims && !(y > 0))) {
      setError(twoDims ? '请输入英寸为单位的宽度和高度。' : '请输入英寸为单位的尺寸。')
      return
    }
    const next: RunSize =
      size.shape === 'rect' || size.shape === 'oval'
        ? { shape: size.shape, width: mm(x), height: mm(y) }
        : size.shape === 'round'
          ? { shape: 'round', diameter: mm(x) }
          : size.shape === 'pipe'
            ? { shape: 'pipe', nominalMm: mm(x), material: size.material, ...(size.spec ? { spec: size.spec } : {}) }
            : { shape: 'conduit', tradeSizeMm: mm(x), conduitType: size.conduitType }
    setError(onResize(segment.id, next))
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2" data-testid="run-resize">
      {!compact && <Separator />}
      <FieldGroup className={twoDims ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-2'}>
        <Field>
          <FieldLabel htmlFor="bm-run-a">{twoDims ? '宽度（英寸）' : size.shape === 'round' ? '直径（英寸）' : '尺寸（英寸）'}</FieldLabel>
          <Input id="bm-run-a" inputMode="decimal" value={a} onChange={(e) => setA(e.target.value)} disabled={!canEdit} />
        </Field>
        {twoDims && (
          <Field>
            <FieldLabel htmlFor="bm-run-b">高度（英寸）</FieldLabel>
            <Input id="bm-run-b" inputMode="decimal" value={b} onChange={(e) => setB(e.target.value)} disabled={!canEdit} />
          </Field>
        )}
      </FieldGroup>
      {error && (
        <FieldDescription className="text-danger-600" role="alert" data-testid="run-resize-error">
          {error}
        </FieldDescription>
      )}
      <Button type="submit" size="sm" disabled={!canEdit} title={canEdit ? undefined : "实时编辑未连接，无法保存更改"}>
        调整此段尺寸
      </Button>
      <FieldDescription>
        仅此一段改变尺寸。当相邻段保持尺寸不变时，会插入一个 {segment.domain === 'pipe' ? '变径' : '过渡'}，尺寸不匹配时会带原因拒绝。要调整更多段，悬停后按 Tab 选中相连的整段或管段。
      </FieldDescription>
    </form>
  )
}
