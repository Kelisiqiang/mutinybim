'use client'

import { useMemo, useState } from 'react'
import { ChevronRight, RotateCw, Search } from 'lucide-react'
import {
  DETAIL_LEVELS,
  LINE_WEIGHTS,
  SERVICE_CATEGORY_PREFIX,
  SYSTEM_LINE_PATTERNS,
  SYSTEM_PATTERN_LABEL,
  VIEW_CATEGORY_LABELS,
  buildCategoryRegistry,
  categoryLook,
  drawnCategories,
  isViewCategory,
  rawRegistryWords,
  type CategoryOverride,
  type CategoryRegistry,
  type DetailLevel,
  disciplineLabel,
  type LineWeight,
  type RegisteredCategory,
  type ServiceDef,
  type ViewElement,
  type ViewPropsPatch,
} from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../../ui/collapsible'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '../../ui/empty'
import { FieldDescription, FieldLegend, FieldSet } from '../../ui/field'
import { InputGroup, InputGroupAddon, InputGroupInput } from '../../ui/input-group'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Spinner } from '../../ui/spinner'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { graphicsPatch, hiddenLineViewCategory, type GraphicsEdit } from './category-graphics-patch'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { useFirmClassCategoriesFrom } from './use-firm-class-categories'

const WEIGHT_LABEL: Record<LineWeight, string> = { thin: '细', medium: '中等', wide: '宽', heavy: '粗' }
const DETAIL_LABEL: Record<DetailLevel, string> = { coarse: '粗略', medium: '中等', fine: '精细' }

const NEWER_GROUP = '本视图设置的其他类别'
const GROUP_ORDER = ['机械', '给排水', '电气', '消防', '建筑', '结构', '土木', '总承包', '系统', '事务所库', '通用', '文档', '制图', NEWER_GROUP] as const

/** A category this view overrides that this release doesn't know (a newer peer's or a pack's): kept as stored, shown in its raw words. */
function unknownCategory(id: string): RegisteredCategory {
  return { id, label: rawRegistryWords(id), source: 'class' }
}

function groupOf(c: RegisteredCategory, known: boolean): string {
  if (!known) return NEWER_GROUP
  if (c.source === 'drafting') return '制图'
  if (c.discipline) return disciplineLabel(c.discipline)
  if (c.source === 'service') return '系统'
  if (c.source === 'firm') return '事务所库'
  return '通用'
}

/** Order rows inside one group so children appear immediately beneath their parent while preserving sibling order. */
function orderTreeRows(rows: readonly RegisteredCategory[]): RegisteredCategory[] {
  const byId = new Set(rows.map((r) => r.id))
  const childrenOf = new Map<string, RegisteredCategory[]>()
  const roots: RegisteredCategory[] = []
  for (const r of rows) {
    if (r.parent && byId.has(r.parent)) {
      const list = childrenOf.get(r.parent) ?? []
      list.push(r)
      childrenOf.set(r.parent, list)
    } else {
      roots.push(r)
    }
  }
  const out: RegisteredCategory[] = []
  const visited = new Set<string>()
  const visit = (r: RegisteredCategory) => {
    if (visited.has(r.id)) return
    visited.add(r.id)
    out.push(r)
    for (const child of childrenOf.get(r.id) ?? []) visit(child)
  }
  for (const root of roots) visit(root)
  for (const r of rows) visit(r)
  return out
}

interface Props {
  readonly view: ViewElement
  readonly canEdit: boolean
  readonly disabledHint?: string
  /** Sends `set_view_properties`; returns why it was refused, or null. */
  readonly onPatch: (patch: ViewPropsPatch, label: string) => string | null
  /** Service rows (the services registry) to list as Systems. */
  readonly services?: readonly ServiceDef[]
}

/**
 * Visibility/Graphics: every category the model can draw (the built-in
 * trades, electrical included, the firm's own classes, systems, drafting),
 * grouped by discipline, each with show, halftone, cut and beyond pens and
 * a line pattern. Personal display only changes this view; it prints as
 * the view says.
 */
export function CategoryGraphicsTable({ view, canEdit, disabledHint, onPatch, services }: Props) {
  const firm = useFirmClassCategoriesFrom(useEditorHost().data.firmLibrary)
  const firmClasses = firm.state === 'ready' ? firm.classes : null
  const categories = useMemo(() => buildCategoryRegistry({ ...(firmClasses ? { extraClasses: firmClasses } : {}), ...(services ? { services } : {}) }), [firmClasses, services])
  const [query, setQuery] = useState('')
  const [refusal, setRefusal] = useState<string | null>(null)
  const viewDiscipline = view.props?.discipline
  const overrides = view.props?.categoryOverrides
  const servicesById = useMemo(() => new Map((services ?? []).map((s) => [s.id, s] as const)), [services])
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const byGroup = new Map<string, RegisteredCategory[]>()
    const unknown = Object.keys(overrides ?? {}).filter((id) => categories.get(id) === undefined).map(unknownCategory)
    for (const c of [...drawnCategories(categories), ...unknown]) {
      // Hide non-drawn load-service aliases (e.g. legacy "Cold water", "Hot water", "Gas" carried by
      // canonical "Domestic cold water", "Domestic hot water", "Natural gas") unless the view already
      // stores an explicit override on that legacy id.
      if (c.source === 'service' && c.id.startsWith(SERVICE_CATEGORY_PREFIX)) {
        const svc = servicesById.get(c.id.slice(SERVICE_CATEGORY_PREFIX.length))
        if (svc && (!svc.asSystem || svc.carriedBy !== undefined) && !(c.id in (overrides ?? {}))) {
          continue
        }
      }
      if (q && !c.label.toLowerCase().includes(q)) continue
      const g = groupOf(c, categories.get(c.id) !== undefined)
      byGroup.set(g, [...(byGroup.get(g) ?? []), c])
    }
    const own = viewDiscipline ? disciplineLabel(viewDiscipline) : null
    // Known groups in their usual order, then any other registered discipline's (fire alarm, an add-on's), alphabetically.
    const known: readonly string[] = GROUP_ORDER
    const others = [...byGroup.keys()].filter((g) => !known.includes(g)).sort((a, b) => a.localeCompare(b))
    return [...GROUP_ORDER.filter((g) => byGroup.has(g)), ...others]
      .sort((a, b) => (a === own ? -1 : b === own ? 1 : 0))
      .map((g) => ({ name: g, rows: orderTreeRows(byGroup.get(g) ?? []) }))
  }, [categories, query, viewDiscipline, overrides, servicesById])

  // The first group (the view's own discipline) starts open; a search opens every group it matches in.
  const [opened, setOpened] = useState<ReadonlySet<string> | null>(null)
  const searching = query.trim() !== ''
  const isOpen = (name: string, index: number) => searching || (opened ? opened.has(name) : index === 0)
  const toggle = (name: string, open: boolean) => {
    const next = new Set(opened ?? groups.slice(0, 1).map((g) => g.name))
    if (open) next.add(name)
    else next.delete(name)
    setOpened(next)
  }

  const edit = (c: RegisteredCategory, change: GraphicsEdit, label: string) => {
    setRefusal(onPatch(graphicsPatch(view, c.id, change, categories, services), label))
  }

  return (
    <FieldSet id="view-visibility-graphics" data-testid="view-visibility-graphics" className="scroll-mt-4">
      <FieldLegend variant="label">可见性/图形</FieldLegend>
      <FieldDescription className="text-xs">本视图中每个类别的显示、半调与线宽，包括电气各分部与贵事务所自己的类别。标注为「默认」的行沿用其上方类别的设置。</FieldDescription>
      <InputGroup className="h-8">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="查找类别" aria-label="查找类别" data-testid="graphics-search" />
      </InputGroup>
      {firm.state === 'loading' && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status" aria-live="polite" data-testid="graphics-firm-loading">
          <Spinner className="size-3" />
          正在加载贵事务所库中的类别…
        </p>
      )}
      {firm.state === 'error' && (
        <Alert data-testid="graphics-firm-error">
          <AlertTitle>无法加载贵事务所自己的类别</AlertTitle>
          <AlertDescription>
            <p>{firm.message}。下方内置类别仍可正常使用。</p>
            <Button size="sm" variant="outline" className="mt-2" onClick={firm.retry}>
              <RotateCw data-icon="inline-start" />
              重试
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {refusal && (
        <Alert data-testid="graphics-refused">
          <AlertTitle>该更改未生效</AlertTitle>
          <AlertDescription>{refusal}</AlertDescription>
        </Alert>
      )}
      {groups.length === 0 ? (
        <Empty className="p-4" data-testid="graphics-empty">
          <EmptyHeader>
            <EmptyTitle>没有类别匹配”{query.trim()}”</EmptyTitle>
            <EmptyDescription>尝试名称的一部分，如”light”或”pipe”。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        groups.map((g, i) => (
          <Collapsible key={g.name} open={isOpen(g.name, i)} onOpenChange={(open) => toggle(g.name, open)}>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="w-full justify-start px-1 text-xs font-medium [&[data-state=open]>svg]:rotate-90" data-testid={`graphics-group-${g.name}`}>
                <ChevronRight data-icon="inline-start" />
                {g.name} ({g.rows.length})
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <Table className="text-xs">
                <TableCaption className="sr-only">本视图中 {g.name} 类别：显示、半调、裁剪线宽、投影线宽与线型</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-7 px-1">类别</TableHead>
                    <TableHead className="h-7 px-1 text-center">显示</TableHead>
                    <TableHead className="h-7 px-1 text-center">半调</TableHead>
                    <TableHead className="h-7 px-1 text-center" title="虚化被 nearer elements 遮挡的边线">隐藏</TableHead>
                    <TableHead className="h-7 px-1">裁剪</TableHead>
                    <TableHead className="h-7 px-1">投影</TableHead>
                    <TableHead className="h-7 px-1">线型</TableHead>
                    <TableHead className="h-7 px-1">细节</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {g.rows.map((c) => (
                    <CategoryRow key={c.id} view={view} category={c} categories={categories} services={services} canEdit={canEdit} disabledHint={disabledHint} onEdit={edit} />
                  ))}
                </TableBody>
              </Table>
            </CollapsibleContent>
          </Collapsible>
        ))
      )}
    </FieldSet>
  )
}

function CategoryRow({ view, category: c, categories, services, canEdit, disabledHint, onEdit }: { view: ViewElement; category: RegisteredCategory; categories: CategoryRegistry; services?: readonly ServiceDef[]; canEdit: boolean; disabledHint?: string; onEdit: (c: RegisteredCategory, change: GraphicsEdit, label: string) => void }) {
  const look = categoryLook(view, c.id, categories)
  const own: CategoryOverride = view.props?.categoryOverrides?.[c.id] ?? {}
  const legacyWeights = isViewCategory(c.id) ? view.props?.lineWeights?.[c.id] : undefined
  const parent = c.parent ? categories.get(c.parent)?.label : undefined
  const depth = Math.max(0, categories.lineage(c.id).length - 1)
  const indent = depth === 0 ? '' : depth === 1 ? 'pl-3' : 'pl-6'
  const name = c.label.toLowerCase()
  const hiddenTarget = hiddenLineViewCategory(c.id, categories, services)
  const hiddenChecked = hiddenTarget !== null && (view.props?.showHiddenLines === true || (view.props?.hiddenLineCategories ?? []).includes(hiddenTarget))
  const hiddenTitle =
    disabledHint ??
    (view.props?.showHiddenLines === true
      ? '所有类别的隐藏线均已开启；取消勾选可切换为按类别设置隐藏线'
      : hiddenTarget && hiddenTarget !== c.id
        ? `通过 ${VIEW_CATEGORY_LABELS[hiddenTarget]} 控制隐藏边线`
        : `虚化 ${name} 的隐藏边线`)
  const weightSelect = (kind: 'cut' | 'projection') => {
    const value = own.lineWeights?.[kind] ?? legacyWeights?.[kind] ?? 'default'
    const inherited = look.lineWeights[kind] ?? c.defaults?.lineWeights?.[kind]
    return (
      <Select value={value} disabled={!canEdit} onValueChange={(v) => onEdit(c, { field: kind, value: LINE_WEIGHTS.find((w) => w === v) ?? null }, `更改 ${name} 的${kind === 'cut' ? '裁剪' : '投影'}线宽`)}>
        <SelectTrigger size="sm" className="h-7 w-full text-xs" aria-label={`${c.label} ${kind === 'cut' ? '裁剪' : '投影'}线宽`} title={disabledHint}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="default" className="text-xs">
              {inherited && value === 'default' ? `默认（${WEIGHT_LABEL[inherited]}）` : '默认'}
            </SelectItem>
            {LINE_WEIGHTS.map((w) => (
              <SelectItem key={w} value={w} className="text-xs">
                {WEIGHT_LABEL[w]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    )
  }
  const defaultPattern = c.defaults?.pattern ? SYSTEM_LINE_PATTERNS.find((p) => p === c.defaults?.pattern) : undefined
  return (
    <TableRow data-testid={`graphics-row-${c.id}`}>
      <TableCell className="px-1 py-1">
        <span className={depth > 0 ? `${indent} font-normal` : 'font-medium'}>{c.label}</span>
        {parent && <span className={`block ${indent} text-[11px] text-muted-foreground`}>沿用 {parent}</span>}
      </TableCell>
      <TableCell className="px-1 py-1 text-center">
        <Checkbox aria-label={`显示 ${name}`} checked={look.visible} disabled={!canEdit} title={disabledHint} onCheckedChange={(v) => onEdit(c, { field: 'visible', value: v === true }, `${v === true ? '显示' : '隐藏'} ${name}`)} />
      </TableCell>
      <TableCell className="px-1 py-1 text-center">
        <Checkbox aria-label={`半调 ${name}`} checked={look.halftone === true} disabled={!canEdit} title={disabledHint} onCheckedChange={(v) => onEdit(c, { field: 'halftone', value: v === true }, `${v === true ? '半调' : '以实线打印'} ${name}`)} />
      </TableCell>
      <TableCell className="px-1 py-1 text-center">
        {hiddenTarget !== null ? (
          <Checkbox
            aria-label={`虚化隐藏边线 ${name}`}
            data-testid={`graphics-hidden-${c.id}`}
            checked={hiddenChecked}
            disabled={!canEdit}
            title={hiddenTitle}
            onCheckedChange={(v) => onEdit(c, { field: 'hiddenLines', value: v === true }, `${v === true ? '虚化' : '隐藏'} ${name}`)}
          />
        ) : (
          <span className="text-muted-foreground/50">—</span>
        )}
      </TableCell>
      <TableCell className="px-1 py-1">{weightSelect('cut')}</TableCell>
      <TableCell className="px-1 py-1">{weightSelect('projection')}</TableCell>
      <TableCell className="px-1 py-1">
        <Select value={own.pattern ?? 'default'} disabled={!canEdit} onValueChange={(v) => onEdit(c, { field: 'pattern', value: v === 'default' ? null : v }, `更改 ${name} 的线型`)}>
          <SelectTrigger size="sm" className="h-7 w-full text-xs" aria-label={`${c.label} 线型`} title={disabledHint}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="default" className="text-xs">
                {defaultPattern ? `默认（${SYSTEM_PATTERN_LABEL[defaultPattern]}）` : '默认'}
              </SelectItem>
              {SYSTEM_LINE_PATTERNS.map((p) => (
                <SelectItem key={p} value={p} className="text-xs">
                  {SYSTEM_PATTERN_LABEL[p]}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </TableCell>
      <TableCell className="px-1 py-1">
        <Select value={own.detailLevel ?? 'default'} disabled={!canEdit} onValueChange={(v) => onEdit(c, { field: 'detailLevel', value: DETAIL_LEVELS.find((d) => d === v) ?? null }, `更改 ${name} 的细节级别`)}>
          <SelectTrigger size="sm" className="h-7 w-full text-xs" aria-label={`${c.label} 细节级别`} title={disabledHint}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="default" className="text-xs">
                {look.detailLevel && !own.detailLevel ? `按视图（${DETAIL_LABEL[look.detailLevel]}）` : '按视图'}
              </SelectItem>
              {DETAIL_LEVELS.map((d) => (
                <SelectItem key={d} value={d} className="text-xs">
                  {DETAIL_LABEL[d]}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </TableCell>
    </TableRow>
  )
}
