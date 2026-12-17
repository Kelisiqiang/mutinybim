'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, CalendarRange, Layers3, Plus, Trash2 } from 'lucide-react'
import { constructionStages, organizationOf, stageMembersOf, type ConstructionStageElement, type ModelState } from '@permitzip/bim-kernel'
import { Alert, AlertDescription } from '../../ui/alert'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../../ui/alert-dialog'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Field, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup } from '../../ui/item'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { newId, type SubmitCommand } from '../views-sheets/types'

interface Props {
  readonly model: ModelState
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: SubmitCommand
  readonly onClose: () => void
  /** What is selected in the model when the dialog opened: each stage offers to put it in that stage. */
  readonly selectedIds?: readonly string[]
}

const NO_PHASE = '__none__'

function plural(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? '' : 's'}`
}

function dates(s: ConstructionStageElement): string | null {
  const { plannedStart, plannedFinish } = s.stage
  if (plannedStart && plannedFinish) return `计划 ${plannedStart.slice(0, 10)} 至 ${plannedFinish.slice(0, 10)}`
  if (plannedStart) return `开始 ${plannedStart.slice(0, 10)}`
  if (plannedFinish) return `完成 ${plannedFinish.slice(0, 10)}`
  return null
}

function dayMs(iso: string): number {
  return Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)
}

/** Interactive visual 4D Gantt timeline bar chart derived directly from the model's construction stages. */
function StageGanttChart({
  stages,
  members,
  phaseNames,
}: {
  readonly stages: readonly ConstructionStageElement[]
  readonly members: ReturnType<typeof stageMembersOf>
  readonly phaseNames: ReadonlyMap<string, string>
}) {
  const dated = stages.filter((s) => s.stage.plannedStart && s.stage.plannedFinish)
  if (dated.length === 0) return null
  const minMs = Math.min(...dated.map((s) => dayMs(s.stage.plannedStart!)))
  const maxMs = Math.max(...dated.map((s) => dayMs(s.stage.plannedFinish!)))
  const spanMs = Math.max(86_400_000, maxMs - minMs)

  // Generate month tick labels across the timeline span
  const startDate = new Date(minMs)
  const ticks: { label: string; pct: number }[] = []
  const cursor = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), 1))
  const fmtMonth = new Intl.DateTimeFormat('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' })
  while (cursor.getTime() <= maxMs && ticks.length < 14) {
    const pct = Math.max(0, Math.min(100, ((cursor.getTime() - minMs) / spanMs) * 100))
    ticks.push({ label: fmtMonth.format(cursor), pct })
    cursor.setUTCMonth(cursor.getUTCMonth() + 1)
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border bg-muted/20 p-3" data-testid="construction-stages-gantt">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 font-medium">
          <CalendarRange className="size-3.5 text-muted-foreground" aria-hidden />
          4D Construction Gantt Timeline
        </span>
        <span className="text-muted-foreground">
          {new Date(minMs).toISOString().slice(0, 10)} → {new Date(maxMs).toISOString().slice(0, 10)}
        </span>
      </div>
      <div className="relative h-5 border-b text-[10px] text-muted-foreground">
        {ticks.map((t, i) => (
          <span key={i} className="absolute top-0 -translate-x-1/2 whitespace-nowrap" style={{ left: `${Math.min(96, Math.max(4, t.pct))}%` }}>
            {t.label}
          </span>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        {stages.map((s) => {
          const count = members.byStage.get(s.id)?.size ?? 0
          const phaseLabel = s.stage.phaseId ? phaseNames.get(s.stage.phaseId) : null
          const hasDates = Boolean(s.stage.plannedStart && s.stage.plannedFinish)
          const leftPct = hasDates ? ((dayMs(s.stage.plannedStart!) - minMs) / spanMs) * 100 : 0
          const widthPct = hasDates ? Math.max(4, ((dayMs(s.stage.plannedFinish!) - dayMs(s.stage.plannedStart!)) / spanMs) * 100) : 0
          const days = hasDates ? Math.max(1, Math.round((dayMs(s.stage.plannedFinish!) - dayMs(s.stage.plannedStart!)) / 86_400_000)) : null
          return (
            <div key={s.id} className="grid grid-cols-[180px_1fr] items-center gap-2 text-xs">
              <div className="truncate">
                <div className="truncate font-medium" title={s.stage.name}>
                  {s.stage.name}
                </div>
                <div className="truncate text-[10px] text-muted-foreground">
                  {phaseLabel ?? 'Unlinked phase'} · {plural(count, 'el')}
                </div>
              </div>
              <div className="relative h-6 rounded bg-muted/50">
                {hasDates ? (
                  <div
                    className="absolute top-1 bottom-1 flex items-center overflow-hidden rounded bg-primary px-1.5 text-[10px] font-medium text-primary-foreground"
                    style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                    title={`${s.stage.name}: ${s.stage.plannedStart} to ${s.stage.plannedFinish} (${days}d, ${plural(count, 'element')})`}
                  >
                    <span className="truncate">{days}d</span>
                  </div>
                ) : (
                  <span className="flex h-full items-center px-2 text-[10px] text-muted-foreground">未设置计划日期</span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Building Model › Manage › Construction stages: interactive 4D Gantt timeline,
 * design-phase linkage (`phaseId`), and build-order editor.
 */
export function ConstructionStagesDialog({ model, canEdit, blockedReason, submit, onClose, selectedIds = [] }: Props) {
  const selected = selectedIds.length
  const putReason = !canEdit ? blockedReason : selected === 0 ? '请先在模型中选择构件，然后再打开施工阶段。' : null
  const stages = constructionStages(model.elements)
  const members = stageMembersOf(model.elements)
  const org = organizationOf(model)
  const phaseNames = new Map(org.phases.map((p) => [p.id, p.entry.name]))
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [deleting, setDeleting] = useState<{ readonly id: string; readonly name: string; readonly count: number } | null>(null)
  const run = (refusal: string | null) => {
    setError(refusal)
    return refusal
  }
  const move = (from: number, to: number) => {
    const ids = stages.map((s) => s.id)
    const [moved] = ids.splice(from, 1)
    if (moved === undefined) return
    ids.splice(to, 0, moved)
    const name = stages[from]?.stage.name ?? 'the stage'
    run(submit({ type: 'reorder_construction_stages', stageIds: ids }, `move ${name} ${to < from ? 'earlier' : 'later'}`))
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl" data-testid="construction-stages-dialog">
        <DialogHeader>
          <DialogTitle>4D 施工阶段与甘特时间线</DialogTitle>
          <DialogDescription>
            按建筑搭建顺序排列各阶段，将每个阶段关联到其设计阶段，并设置计划开始/完成日期。各阶段驱动 4D 时间线和分阶段 5D 算量，而不改变设计几何。
          </DialogDescription>
        </DialogHeader>
        {!canEdit && (
          <Alert>
            <AlertDescription>{blockedReason}</AlertDescription>
          </Alert>
        )}
        {stages.length > 0 && <StageGanttChart stages={stages} members={members} phaseNames={phaseNames} />}
        {stages.length === 0 ? (
          <Empty data-testid="construction-stages-empty">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Layers3 />
              </EmptyMedia>
              <EmptyTitle>暂无施工阶段</EmptyTitle>
              <EmptyDescription>在下方添加第一个阶段，例如“基础”或“2 层精装”。然后在模型中选择构件，重新打开此列表并按“将所选构件放入此阶段”。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ItemGroup>
            {stages.map((s, i) => {
              const count = members.byStage.get(s.id)?.size ?? 0
              const when = dates(s)
              return (
                <Item key={s.id} variant="outline" size="sm" data-testid={`construction-stage-${s.id}`}>
                  <span className="w-5 text-center text-xs text-muted-foreground">{i + 1}</span>
                  <ItemContent>
                    <Input
                      key={`${s.id}:${s.stage.name}`}
                      aria-label={`第 ${i + 1} 个阶段的名称`}
                      defaultValue={s.stage.name}
                      disabled={!canEdit}
                      className="h-8"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur()
                        if (e.key === 'Escape') {
                          e.currentTarget.value = s.stage.name
                          e.currentTarget.blur()
                        }
                      }}
                      onBlur={(e) => {
                        const name = e.target.value.trim()
                        if (name && name !== s.stage.name) run(submit({ type: 'edit_construction_stage', stageId: s.id, name }, `rename ${s.stage.name} to ${name}`))
                        else if (!name) e.target.value = s.stage.name
                      }}
                    />
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <Select
                        value={s.stage.phaseId ?? NO_PHASE}
                        disabled={!canEdit}
                        onValueChange={(v) =>
                          run(
                            submit(
                              { type: 'edit_construction_stage', stageId: s.id, phaseId: v === NO_PHASE ? null : v },
                              `link ${s.stage.name} to ${v === NO_PHASE ? 'no phase' : (phaseNames.get(v) ?? v)}`,
                            ),
                          )
                        }
                      >
                        <SelectTrigger size="sm" className="h-7 w-56 text-xs" aria-label={`${s.stage.name} 的设计阶段`}>
                          <SelectValue placeholder="关联到设计阶段" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NO_PHASE}>未关联设计阶段</SelectItem>
                          {org.phases.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.entry.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {when && <ItemDescription>{when}</ItemDescription>}
                    </div>
                  </ItemContent>
                  <ItemActions>
                    <Badge variant="secondary">{plural(count, '构件')}</Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={putReason !== null}
                      title={putReason ?? `将 ${plural(selected, '所选构件')} 放入 ${s.stage.name}`}
                      onClick={() => run(submit({ type: 'set_construction_stage', elementIds: [...selectedIds], stageId: s.id }, `put ${plural(selected, 'element')} in ${s.stage.name}`))}
                      data-testid={`construction-stage-put-${s.id}`}
                    >
                      将所选放入此阶段
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`将 ${s.stage.name} 上移`} disabled={!canEdit || i === 0} onClick={() => move(i, i - 1)}>
                      <ArrowUp />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`将 ${s.stage.name} 下移`} disabled={!canEdit || i === stages.length - 1} onClick={() => move(i, i + 1)}>
                      <ArrowDown />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`删除 ${s.stage.name}`} disabled={!canEdit} onClick={() => setDeleting({ id: s.id, name: s.stage.name, count })}>
                      <Trash2 />
                    </Button>
                  </ItemActions>
                </Item>
              )
            })}
          </ItemGroup>
        )}
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const name = draft.trim()
            if (name && !run(submit({ type: 'add_construction_stage', stageId: newId('stage'), name }, `add stage ${name}`))) setDraft('')
          }}
        >
          <Field className="flex-1">
            <FieldLabel htmlFor="new-construction-stage">添加阶段</FieldLabel>
            <Input id="new-construction-stage" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="例如 2 层精装" disabled={!canEdit} />
          </Field>
          <Button type="submit" disabled={!canEdit || !draft.trim()}>
            <Plus /> 添加
          </Button>
        </form>
        {error && (
          <Alert variant="destructive" data-testid="construction-stages-error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            完成
          </Button>
        </DialogFooter>
      </DialogContent>
      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除 {deleting?.name}？</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting && deleting.count > 0
                ? `${plural(deleting.count, '个构件')}将没有施工阶段。其几何和设计属性保持不变。`
                : '本阶段中没有任何构件。'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!deleting) return
                run(submit({ type: 'delete_construction_stage', stageId: deleting.id }, `delete stage ${deleting.name}`))
                setDeleting(null)
              }}
            >
              删除阶段
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  )
}
