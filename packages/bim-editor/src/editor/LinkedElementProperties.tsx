'use client'

import { useMemo, useState } from 'react'
import { CircleAlert, ListX, MapPin } from 'lucide-react'
import type { PropertyRow, ReferenceItemProperties } from '@permitzip/bim-viewer-3d'
import type { RevitElementParameters, UnplacedElementView } from '../contracts/building-model/revit-parameters-contract'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../ui/accordion'
import { Alert, AlertDescription, AlertTitle } from '../ui/alert'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../ui/empty'
import { Input } from '../ui/input'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../ui/item'
import { Spinner } from '../ui/spinner'
import type { RevitState } from './model-session'

interface Section {
  readonly key: string
  readonly title: string
  readonly badge: string | null
  readonly origin: 'revit' | 'ifc'
  readonly rows: readonly PropertyRow[]
}

/** The sections the panel shows, in order: the element itself, its own sets, its type's sets, systems, connections. */
export function propertySections(properties: ReferenceItemProperties): Section[] {
  const element: PropertyRow[] = [
    ...(properties.ifcClass ? [{ name: 'IFC 类', value: properties.ifcClass }] : []),
    ...(properties.typeName ? [{ name: '类型', value: properties.typeName }] : []),
    ...(properties.container ? [{ name: '位于', value: properties.container }] : []),
    ...properties.attributes,
  ]
  return [
    { key: 'element', title: '构件', badge: null, origin: 'ifc', rows: element },
    ...properties.groups.map((g, i) => ({
      key: `group-${i}`,
      title: g.name,
      badge: g.source === 'type' ? '类型' : g.kind === 'quantities' ? '数量' : null,
      origin: 'ifc' as const,
      rows: g.rows,
    })),
    ...(properties.systems.length > 0
      ? [{ key: 'systems', title: '系统', badge: null, origin: 'ifc' as const, rows: properties.systems.map((s) => ({ name: '系统', value: s })) }]
      : []),
    ...(properties.ports.length > 0 ? [{ key: 'ports', title: '连接件', badge: null, origin: 'ifc' as const, rows: properties.ports }] : []),
  ]
}

/** A bare number gets its unit spelled out; Revit's own formatting ("0' - 6\"", "120 V") is left as it is. */
function withUnit(value: string, unit: string | null): string {
  return unit && /^-?[\d.,]+$/.test(value) ? `${value} ${unit}` : value
}

/** Revit's parameter groups: the element's own (instance) first, then its type's; empty parameters only when asked. */
export function revitSections(parameters: RevitElementParameters, showEmpty: boolean): Section[] {
  const counters = { instance: 0, type: 0 }
  return parameters.groups.flatMap((g) => {
    const index = counters[g.source]++
    const rows = g.parameters.filter((p) => showEmpty || !p.empty).map((p) => ({ name: p.name, value: withUnit(p.value, p.unit) }))
    if (rows.length === 0) return []
    return [{ key: `revit-${g.source}-${index}`, title: g.name, badge: g.source === 'type' ? '类型' : '实例', origin: 'revit' as const, rows }]
  })
}

export function emptyRevitCount(parameters: RevitElementParameters): number {
  return parameters.groups.reduce((n, g) => n + g.parameters.filter((p) => p.empty).length, 0)
}

/** Sections narrowed to rows whose name or value contains the query (case-insensitive); empty sections drop out. */
export function filterSections(sections: readonly Section[], query: string): Section[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...sections]
  return sections
    .map((s) => (s.title.toLowerCase().includes(q) ? s : { ...s, rows: s.rows.filter((r) => `${r.name} ${r.value}`.toLowerCase().includes(q)) }))
    .filter((s) => s.rows.length > 0)
}

function SectionList({ sections, open, onOpenChange, filtering }: { sections: readonly Section[]; open: string[]; onOpenChange: (v: string[]) => void; filtering: boolean }) {
  return (
    <Accordion type="multiple" value={filtering ? sections.map((s) => s.key) : open} onValueChange={(value) => !filtering && onOpenChange(value)} className="min-w-0">
      {sections.map((section) => (
        <AccordionItem key={section.key} value={section.key} className="min-w-0">
          <AccordionTrigger className="min-w-0 py-2 text-xs">
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="min-w-0 truncate" title={section.title}>{section.title}</span>
              {section.badge && (
                <Badge variant={section.badge === '类型' ? 'secondary' : 'outline'} className="shrink-0 text-[10px]">
                  {section.badge}
                </Badge>
              )}
              <span className="shrink-0 text-muted-foreground">{section.rows.length}</span>
            </span>
          </AccordionTrigger>
          <AccordionContent className="min-w-0">
            <ItemGroup className="min-w-0 gap-1">
              {section.rows.map((row, i) => (
                <Item key={`${row.name}-${i}`} size="sm" className="min-w-0">
                  <ItemContent className="min-w-0">
                    <ItemDescription className="line-clamp-none min-w-0 break-words whitespace-normal text-xs">{row.name}</ItemDescription>
                    <ItemTitle className="line-clamp-none block min-w-0 break-words whitespace-normal text-xs font-normal">{row.value || '—'}</ItemTitle>
                  </ItemContent>
                </Item>
              ))}
            </ItemGroup>
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  )
}

function SourceHeading({ children, detail }: { children: string; detail?: string | null }) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 pt-1">
      <span className="min-w-0 break-words whitespace-normal text-xs font-medium tracking-wide text-muted-foreground uppercase">{children}</span>
      {detail && <span className="min-w-0 break-words whitespace-normal text-[10px] text-muted-foreground">{detail}</span>}
    </div>
  )
}

function exportedLabel(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : `导出于 ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
}

export function LinkedElementProperties({
  referenceLabel,
  properties,
  problem,
  revit = null,
  unplaced = null,
}: {
  referenceLabel: string
  properties: ReferenceItemProperties | null
  problem: string | null
  /** Revit's own parameters for this element; null when the reference has none to offer. */
  revit?: RevitState | null
  /** Set when the element isn't in the IFC and was picked from its symbol. */
  unplaced?: UnplacedElementView | null
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string[]>(['element', 'group-0', 'revit-instance-0'])
  const [showEmpty, setShowEmpty] = useState(false)
  const revitData = revit?.status === 'ready' ? revit.parameters : null
  const ifcSections = useMemo(() => (properties ? propertySections(properties) : []), [properties])
  const fromRevit = useMemo(() => (revitData ? revitSections(revitData, showEmpty) : []), [revitData, showEmpty])
  const visibleRevit = useMemo(() => filterSections(fromRevit, query), [fromRevit, query])
  const visibleIfc = useMemo(() => filterSections(ifcSections, query), [ifcSections, query])
  const filtering = query.trim().length > 0
  const hasIfcPsets = (properties?.groups.length ?? 0) > 0
  const emptyCount = revitData ? emptyRevitCount(revitData) : 0
  const canFilter = properties !== null || revitData !== null
  const name = revitData?.element.name ?? properties?.name ?? unplaced?.name ?? '关联构件'
  const noRevitAnywhere = !revitData && revit?.status !== 'loading' && revit?.status !== 'error'

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="linked-element-properties">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="min-w-0 break-words whitespace-normal text-sm font-medium">{name}</span>
        <span className="min-w-0 break-words whitespace-normal text-xs text-muted-foreground" data-testid="linked-element-readonly">
          {referenceLabel} · 只读
        </span>
      </div>

      {unplaced && (
        <Alert>
          <MapPin />
          <AlertTitle>模型中没有 3D 形状</AlertTitle>
          <AlertDescription>
            Revit 将此{unplaced.category?.toLowerCase().replace(/s$/, '') ?? '设备'}绘制为平面符号，因此 IFC 文件未包含它。该符号位于 Revit 放置的位置
            {unplaced.level ? `，在 ${unplaced.level}` : ''}。
          </AlertDescription>
        </Alert>
      )}

      {problem && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>属性不可用</AlertTitle>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}

      {revit?.status === 'loading' && (
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground" role="status">
          <Spinner className="shrink-0" />
          <span className="min-w-0 break-words whitespace-normal">正在加载 Revit 参数…</span>
        </div>
      )}

      {revit?.status === 'error' && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>Revit 参数不可用</AlertTitle>
          <AlertDescription>{revit.message}</AlertDescription>
        </Alert>
      )}

      {noRevitAnywhere && !hasIfcPsets && (properties || unplaced) && (
        <Empty className="min-w-0 border p-4" data-testid="revit-unavailable-empty">
          <EmptyHeader className="w-full min-w-0">
            <EmptyMedia variant="icon">
              <ListX />
            </EmptyMedia>
            <EmptyTitle className="w-full min-w-0 break-words whitespace-normal text-sm">此构件没有 Revit 参数</EmptyTitle>
            <EmptyDescription className="w-full min-w-0 break-words whitespace-normal text-xs" data-testid="revit-unavailable-message">
              {revit?.status === 'unavailable'
                ? revit.message
                : '此关联模型导出时未包含 Revit 参数。请从 Revit 重新导出，即可在此查看类型和实例值。'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {noRevitAnywhere && hasIfcPsets && revit?.status === 'unavailable' && (
        <p className="min-w-0 break-words whitespace-normal text-xs text-muted-foreground" data-testid="revit-unavailable-message">
          {revit.message}
        </p>
      )}

      {canFilter && (
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="筛选属性" aria-label="筛选属性" className="h-8 min-w-0 text-xs" />
      )}

      {canFilter && filtering && visibleRevit.length === 0 && visibleIfc.length === 0 && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground" role="status">
          <span className="min-w-0 break-words whitespace-normal">没有属性匹配“{query.trim()}”。</span>
          <Button variant="ghost" size="sm" className="shrink-0" onClick={() => setQuery('')}>
            清除筛选
          </Button>
        </div>
      )}

      {revitData && (visibleRevit.length > 0 || !filtering) && (
        <div className="flex min-w-0 flex-col gap-1" data-testid="revit-parameters">
          <SourceHeading detail={exportedLabel(revitData.exportedAt)}>来自 Revit</SourceHeading>
          <SectionList sections={visibleRevit} open={open} onOpenChange={setOpen} filtering={filtering} />
          {emptyCount > 0 && (
            <Button variant="ghost" size="sm" className="h-auto max-w-full self-start whitespace-normal text-left text-xs" onClick={() => setShowEmpty((v) => !v)} aria-pressed={showEmpty}>
              {showEmpty ? '隐藏无值的参数' : `显示 ${emptyCount} 个无值的参数`}
            </Button>
          )}
        </div>
      )}

      {visibleIfc.length > 0 && (
        <div className="flex min-w-0 flex-col gap-1">
          {revitData && <SourceHeading>来自 IFC 文件</SourceHeading>}
          <SectionList sections={visibleIfc} open={open} onOpenChange={setOpen} filtering={filtering} />
        </div>
      )}
    </div>
  )
}
