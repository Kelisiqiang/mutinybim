'use client'

import { useMemo, useState, type KeyboardEvent } from 'react'
import { Fan, Maximize2, X } from 'lucide-react'
import type { ElementId, ModelState } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Skeleton } from '../../ui/skeleton'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { Separator } from '../../ui/separator'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import { PressurizationSection } from '../balance/PressurizationSection'
import { resolveGoverningStandard, VENTILATION_STANDARDS, ventilationEngine, type VentilationScope, type VentilationStandardId } from './pack'
import { ventilationView, type VentilationRow, type VentilationView } from './ventilation-rows'

export interface VentilationPanelProps {
  /** Null while the model is loading. */
  readonly model: ModelState | null
  readonly error?: string | null
  readonly onRetry?: () => void
  /** The plan the person is on; "This level" lists its spaces. */
  readonly levelId: ElementId | null
  readonly levelName: string | null
  /** The project's adopted mechanical code from its Code Study, when known; it is marked governing. */
  readonly adoption?: { readonly codeName: string; readonly edition: string; readonly status: 'confirmed' | 'unconfirmed' } | null
  /** Two-letter state, used when the project has no adopted code recorded. */
  readonly state?: string | null
  /** Selects an element in the model: a space from its row, an exhaust fan or unit from the Pressurization section. */
  readonly onSelectSpace?: (spaceId: ElementId) => void
  /** Opens the Spaces panel (the empty state's next step). */
  readonly onOpenSpaces?: () => void
  readonly onClose: () => void
}

type ScopeChoice = 'level' | 'model'

/**
 * Building Model › Ventilation (ROADMAP M1): outdoor air and exhaust for every
 * space, IMC and ASHRAE 62.1 side by side with the adopted code marked
 * governing, and each zone's total against the unit that serves it. Read
 * only: the numbers come from each space's use, people and area.
 */
export function VentilationPanel(props: VentilationPanelProps) {
  const { model, error, onRetry, levelId, levelName, adoption, state, onSelectSpace, onOpenSpaces, onClose } = props
  const [scopeChoice, setScopeChoice] = useState<ScopeChoice>(levelId ? 'level' : 'model')
  const [asked, setAsked] = useState<VentilationStandardId | null>(null)
  const [selected, setSelected] = useState<ElementId | null>(null)
  const [fullOpen, setFullOpen] = useState(false)

  const adopted = useMemo(() => resolveGoverningStandard({ ...(adoption ? { projectAdoption: adoption } : {}), ...(state ? { state } : {}) }), [adoption, state])
  const governing = useMemo(() => (asked && asked !== adopted.standard ? resolveGoverningStandard({ asked }) : adopted), [asked, adopted])
  const scope = useMemo((): VentilationScope | null => (scopeChoice === 'level' ? (levelId ? { kind: 'level', levelId } : null) : { kind: 'model' }), [scopeChoice, levelId])

  const computed = useMemo((): { view: VentilationView } | { failure: string } | null => {
    if (!model || !scope) return null
    try {
      return { view: ventilationView(ventilationEngine().withGoverning(governing).table(model.elements, scope)) }
    } catch (err) {
      console.error('[VentilationPanel] the ventilation table failed', err)
      return { failure: err instanceof Error ? err.message : String(err) }
    }
  }, [model, governing, scope])

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && !fullOpen) {
      e.stopPropagation()
      onClose()
    }
  }

  const view = computed && 'view' in computed ? computed.view : null
  const detail = view?.rows.find((r) => r.spaceId === selected) ?? null

  const header = (
    <header className="flex items-center gap-2">
      <Fan className="size-4 text-muted-foreground" aria-hidden />
      <h2 className="text-sm font-semibold">通风{view && !view.empty ? `：${view.rows.length} 个空间` : ''}</h2>
      <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="关闭通风" onClick={onClose}>
        <X />
      </Button>
    </header>
  )

  if (error) {
    return (
      <section className="flex flex-col gap-3" aria-label="通风" onKeyDown={onKeyDown}>
        {header}
        <Alert variant="destructive">
          <AlertTitle>模型未能加载</AlertTitle>
          <AlertDescription>
            {error}
            {onRetry && (
              <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
                重试
              </Button>
            )}
          </AlertDescription>
        </Alert>
      </section>
    )
  }

  if (!model) {
    return (
      <section className="flex flex-col gap-3" aria-label="通风" aria-busy="true">
        {header}
        <p className="text-xs text-muted-foreground">正在加载模型…</p>
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-24 w-full" />
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-3" aria-label="通风" onKeyDown={onKeyDown}>
      {header}

      <div className="flex flex-col gap-2">
        <Select value={scopeChoice} onValueChange={(v) => setScopeChoice(v === 'level' ? 'level' : 'model')}>
          <SelectTrigger size="sm" aria-label="选择哪些空间">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="level" disabled={!levelId}>
              {levelId ? `本楼层${levelName ? `（${levelName}）` : ''}` : '本楼层：先打开一张楼层平面图'}
            </SelectItem>
            <SelectItem value="model">整个模型</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">适用规范</span>
          <ToggleGroup type="single" size="sm" variant="outline" value={governing.standard} onValueChange={(v) => v && setAsked(v === 'ashrae_62_1' ? 'ashrae_62_1' : 'imc')} aria-label="适用规范">
            <ToggleGroupItem value="imc">IMC</ToggleGroupItem>
            <ToggleGroupItem value="ashrae_62_1">ASHRAE 62.1</ToggleGroupItem>
          </ToggleGroup>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setFullOpen(true)} disabled={!view || view.rows.length === 0} title={!view || view.rows.length === 0 ? '暂无可显示的空间。' : '所有列，两种规范'}>
            <Maximize2 />
            完整表格
          </Button>
        </div>
        <p className="text-xs text-muted-foreground" data-testid="ventilation-governing">
          {governing.text}
          {governing.from === 'asked' && adopted.standard !== governing.standard ? ` 采用的规范是 ${VENTILATION_STANDARDS[adopted.standard].label}；此切换仅对当前视图生效。` : ''}
        </p>
      </div>

      {scope === null && <p className="text-xs text-muted-foreground">打开一张楼层平面图以列出该楼层的空间，或选择“整个模型”。</p>}

      {computed && 'failure' in computed && (
        <Alert variant="destructive">
          <AlertTitle>通风表格无法计算</AlertTitle>
          <AlertDescription>{computed.failure}。请尝试其他楼层，或重新加载页面；如问题持续，请告知团队这是哪个模型。</AlertDescription>
        </Alert>
      )}

      {view?.empty && (
        <Empty className="border p-4">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Fan />
            </EmptyMedia>
            <EmptyTitle>暂无可显示的新风数据</EmptyTitle>
            <EmptyDescription>{view.empty}</EmptyDescription>
          </EmptyHeader>
          {onOpenSpaces && (
            <EmptyContent>
              <Button variant="outline" size="sm" onClick={onOpenSpaces}>
                打开空间
              </Button>
            </EmptyContent>
          )}
        </Empty>
      )}

      {view && !view.empty && (
        <>
          <Table>
            <TableCaption>
              新风总量：<span data-testid="ventilation-total">{view.total}</span>
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>空间</TableHead>
                <TableHead className="text-right">人数</TableHead>
                <TableHead className="text-right">Voz</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.rows.map((r) => (
                <TableRow key={r.spaceId} data-state={selected === r.spaceId ? 'selected' : undefined} className="cursor-pointer" onClick={() => setSelected(r.spaceId === selected ? null : r.spaceId)} data-testid={`ventilation-row-${r.spaceId}`}>
                  <TableCell className="max-w-32">
                    <Button variant="link" size="xs" className="h-auto max-w-full justify-start truncate p-0 text-foreground" aria-expanded={selected === r.spaceId} title={`${r.label}: ${r.use}`}>
                      {r.label}
                    </Button>
                    <span className="block truncate text-xs text-muted-foreground">{r.use}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.people}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.problem && r.voz === '—' ? <Badge variant="outline">无法计算</Badge> : r.voz}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {detail && <SpaceDetail row={detail} onSelectSpace={onSelectSpace} />}

          {view.zones.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold">分区</h3>
              {view.zones.map((z) => (
                <div key={z.zoneId} className="rounded-md border p-2 text-xs" data-testid={`ventilation-zone-${z.zoneId}`}>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{z.name}</span>
                    <span className="ml-auto tabular-nums">{z.voz}</span>
                  </div>
                  {z.problem && <p className="text-destructive">{z.problem}</p>}
                  <p className="text-muted-foreground">
                    {z.unit ? `${z.unit} 新风量：${z.unitOa}` : '无服务单元'}
                    {z.verdict === 'meets' && <Badge variant="secondary" className="ml-1">充足</Badge>}
                    {z.verdict === 'short' && <Badge variant="destructive" className="ml-1">不足</Badge>}
                  </p>
                  <p className="text-muted-foreground">{z.note}</p>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <Separator />
      <PressurizationSection model={model} scope={scope} {...(onSelectSpace ? { onSelectPart: onSelectSpace } : {})} />

      <Dialog open={fullOpen} onOpenChange={setFullOpen}>
        <DialogContent className="max-h-[85vh] max-w-6xl overflow-auto">
          <DialogHeader>
            <DialogTitle>通风表格</DialogTitle>
            <DialogDescription>{governing.text}</DialogDescription>
          </DialogHeader>
          {view && <FullTable view={view} />}
        </DialogContent>
      </Dialog>
    </section>
  )
}

function SpaceDetail({ row, onSelectSpace }: { readonly row: VentilationRow; readonly onSelectSpace?: (id: ElementId) => void }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border p-2 text-xs" data-testid="ventilation-detail">
      <div className="flex items-center gap-2">
        <span className="font-medium">{row.label}</span>
        {onSelectSpace && (
          <Button variant="link" size="xs" className="ml-auto" onClick={() => onSelectSpace(row.spaceId)}>
            在图纸上显示
          </Button>
        )}
      </div>
      {row.problem && <p className={row.voz === '—' ? 'text-destructive' : 'text-muted-foreground'}>{row.problem}</p>}
      {row.arithmetic && <p className="tabular-nums">{row.arithmetic}</p>}
      <dl className="grid grid-cols-2 gap-x-2 tabular-nums">
        <dt className="text-muted-foreground">面积</dt>
        <dd>{row.area}</dd>
        <dt className="text-muted-foreground">人数</dt>
        <dd>
          {row.people} {row.peopleFrom}
        </dd>
        <dt className="text-muted-foreground">Rp / Ra</dt>
        <dd>
          {row.rp} / {row.ra}
        </dd>
        <dt className="text-muted-foreground">Vbz / Ez</dt>
        <dd>
          {row.vbz} / {row.ez}
        </dd>
        <dt className="text-muted-foreground">排风</dt>
        <dd>{row.exhaust}</dd>
        {row.byStandard.map((s) => (
          <FragmentPair key={s.id} label={`${s.label}${s.governing ? ' (governing)' : ''}`} value={s.voz} />
        ))}
      </dl>
      {row.exhaustNote && <p className="text-muted-foreground">排风：{row.exhaustNote}</p>}
      {row.cites.length > 0 && <p className="text-muted-foreground">{row.cites.join(' · ')}</p>}
    </div>
  )
}

function FragmentPair({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </>
  )
}

function FullTable({ view }: { readonly view: VentilationView }) {
  const standards = view.rows[0]?.byStandard ?? []
  return (
    <Table>
      <TableCaption>
        新风总量 {view.total}。数值来自空间用途库（IMC 2021 表 403.3.1.1、ASHRAE 62.1-2019 表 6-1），尚未对照规范库记录核验。
      </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>空间</TableHead>
          <TableHead>用途</TableHead>
          <TableHead className="text-right">人数</TableHead>
          <TableHead className="text-right">面积</TableHead>
          <TableHead className="text-right">Rp</TableHead>
          <TableHead className="text-right">Ra</TableHead>
          <TableHead className="text-right">Vbz</TableHead>
          <TableHead className="text-right">Ez</TableHead>
          <TableHead className="text-right">Voz</TableHead>
          <TableHead className="text-right">排风</TableHead>
          {standards.map((s) => (
            <TableHead key={s.id} className="text-right">
              {s.label}
              {s.governing ? ' (governing)' : ''}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {view.rows.map((r) => (
          <TableRow key={r.spaceId}>
            <TableCell>{r.label}</TableCell>
            <TableCell>{r.use}</TableCell>
            <TableCell className="text-right tabular-nums">{r.people}</TableCell>
            <TableCell className="text-right tabular-nums">{r.area}</TableCell>
            <TableCell className="text-right tabular-nums">{r.rp}</TableCell>
            <TableCell className="text-right tabular-nums">{r.ra}</TableCell>
            <TableCell className="text-right tabular-nums">{r.vbz}</TableCell>
            <TableCell className="text-right tabular-nums">{r.ez}</TableCell>
            <TableCell className="text-right tabular-nums">{r.problem && r.voz === '—' ? r.problem : r.voz}</TableCell>
            <TableCell className="text-right tabular-nums">{r.exhaust}</TableCell>
            {r.byStandard.map((s) => (
              <TableCell key={s.id} className="text-right tabular-nums">
                {s.voz}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
