'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Layers, RotateCw } from 'lucide-react'
import { levelHeightLabel, planLevelSync, unitSystemOf, type Command, type LevelSyncRow, type ModelState, type UnitSystem } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Spinner } from '../../ui/spinner'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import type { LinkedModelStoreys } from '../../contracts/building-model/linked-levels-contract'
import { newElementId } from '../placement'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { fetchLinkedLevelsFrom } from './levels-api'

type Load = { readonly state: 'loading' } | { readonly state: 'failed'; readonly message: string } | { readonly state: 'ready'; readonly models: readonly LinkedModelStoreys[] }

/** The storeys as the sync command takes them, with a fresh id for each level it might add. */
export function syncStoreysOf(model: LinkedModelStoreys): Extract<Command, { type: 'sync_levels' }>['storeys'] {
  return model.storeys.map((s) => ({ storeyId: s.storeyId, name: s.name, elevationMm: s.elevationMm, levelId: newElementId('lvl') }))
}

export function actionText(row: LevelSyncRow, units?: UnitSystem): string {
  switch (row.action) {
    case 'add':
      return row.name === row.storeyName ? '新楼层' : `新楼层 ${row.name}`
    case 'match':
      return row.before && Math.abs(row.before.elevationMm - row.elevationMm) >= 0.5 ? `您的 ${row.name}，从 ${levelHeightLabel(row.before.elevationMm, units)} 移动` : `您的 ${row.name}`
    case 'update': {
      const before = row.before
      if (!before) return '已更新'
      const parts = [before.name !== row.name ? `原为 ${before.name}` : null, Math.abs(before.elevationMm - row.elevationMm) >= 0.5 ? `从 ${levelHeightLabel(before.elevationMm, units)} 移动` : null].filter((p): p is string => p !== null)
      return parts.length > 0 ? `${row.name}，${parts.join('，')}` : `${row.name}，与更名后的楼层绑定`
    }
    case 'unchanged':
      return '已是最新'
  }
}

/** The primary button's words: exactly what one click does. */
export function applyLabel(rows: readonly LevelSyncRow[]): string {
  const added = rows.filter((r) => r.action === 'add').length
  const changed = rows.filter((r) => r.action === 'update' || r.action === 'match').length
  if (added === 0 && changed === 0) return '已是最新'
  if (added > 0 && changed === 0) return `创建 ${added} 个楼层`
  if (added === 0) return `更新 ${changed} 个楼层`
  return `创建 ${added} 个，更新 ${changed} 个`
}

/**
 * Model › Architect's levels: the linked model's storeys,
 * placed where the model sits, with what one click will do to each. Nothing
 * changes until the button; the whole sync is one change you can undo.
 * Running it again after the architect moves a floor updates that level.
 */
export function ArchitectLevelsDialog({
  projectId,
  model,
  canEdit,
  blockedReason,
  submit,
  onClose,
}: {
  readonly projectId: string
  readonly model: ModelState
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: (command: Command, label: string) => string | null
  readonly onClose: () => void
}) {
  const levels = useEditorHost().data.levels
  const units = unitSystemOf(model)
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [chosen, setChosen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    fetchLinkedLevelsFrom(levels, projectId, abort.signal)
      .then((res) => {
        setLoad({ state: 'ready', models: res.models })
        setChosen((c) => c ?? res.models.find((m) => m.storeys.length > 0)?.referenceId ?? null)
      })
      .catch((err: unknown) => {
        if (abort.signal.aborted) return
        console.error("[ArchitectLevelsDialog] reading the architect's storeys failed", err)
        setLoad({ state: 'failed', message: err instanceof Error ? err.message : '无法读取关联模型的楼层。' })
      })
    return () => abort.abort()
  }, [levels, projectId, attempt])

  const models = load.state === 'ready' ? load.models : []
  const source = models.find((m) => m.referenceId === chosen) ?? null
  const storeys = useMemo(() => (source ? syncStoreysOf(source) : []), [source])
  const plan = useMemo(() => (source && storeys.length > 0 ? planLevelSync(model, source.referenceId, storeys) : null), [model, source, storeys])

  const apply = useCallback(() => {
    if (!source || !plan) return
    const refusal = submit({ type: 'sync_levels', referenceId: source.referenceId, storeys }, `来自 ${source.label} 的楼层`)
    if (refusal) setError(refusal)
    else onClose()
  }, [source, plan, storeys, submit, onClose])

  const disabledReason = !canEdit ? blockedReason : plan && !plan.changes ? `楼层已与 ${source?.label ?? '关联模型'} 一致。建筑师的楼层变更后请再次运行。` : null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl" data-testid="architect-levels-dialog">
        <DialogHeader>
          <DialogTitle>使用建筑师的楼层</DialogTitle>
          <DialogDescription>关联模型中的每个楼层都会在此模型中其所在高度处成为一个楼层。这是一次更改；可撤销。</DialogDescription>
        </DialogHeader>
        {load.state === 'loading' && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Spinner />
            正在读取关联模型的楼层…
          </div>
        )}
        {load.state === 'failed' && (
          <Alert variant="destructive">
            <AlertTitle>无法读取楼层</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-2">
              {load.message}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setLoad({ state: 'loading' })
                  setAttempt((n) => n + 1)
                }}
              >
                <RotateCw data-icon="inline-start" />
                重试
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {load.state === 'ready' && models.length === 0 && (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Layers />
              </EmptyMedia>
              <EmptyTitle>无关联模型可取楼层</EmptyTitle>
              <EmptyDescription>请先在「关联模型」面板中关联建筑师的模型，然后返回此处。或关闭此窗口并手动添加楼层。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {models.length > 1 && (
          <Field>
            <FieldLabel htmlFor="bm-levels-source">来源</FieldLabel>
            <Select value={chosen ?? undefined} onValueChange={setChosen}>
              <SelectTrigger id="bm-levels-source">
                <SelectValue placeholder="选择关联模型" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {models.map((m) => (
                    <SelectItem key={m.referenceId} value={m.referenceId}>
                      {m.label}（{m.storeys.length} 个楼层）
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        )}
        {source?.problem && (
          <Alert>
            <AlertTitle>{source.label}</AlertTitle>
            <AlertDescription>{source.problem}</AlertDescription>
          </Alert>
        )}
        {plan && (
          <Table data-testid="architect-levels-preview">
            <TableCaption className="sr-only">{source?.label} 中每个楼层在本模型中的高度及其处理方式</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>楼层</TableHead>
                <TableHead className="text-right">地面</TableHead>
                <TableHead>操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...plan.rows].reverse().map((row) => (
                <TableRow key={row.storeyId} data-testid="architect-level-row" data-action={row.action}>
                  <TableCell className="font-medium">{row.storeyName}</TableCell>
                  <TableCell className="text-right tabular-nums">{levelHeightLabel(row.elevationMm, units)}</TableCell>
                  <TableCell className={row.action === 'unchanged' ? 'text-muted-foreground' : undefined}>{actionText(row, units)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {plan && plan.orphaned.length > 0 && (
          <FieldDescription>
            不再属于 {source?.label}：{plan.orphaned.map((o) => o.name).join('、')}。它们保留；如不需要请自行删除。
          </FieldDescription>
        )}
        {(error ?? disabledReason) && (
          <FieldDescription className={error ? 'text-danger-600' : undefined} role={error ? 'alert' : undefined}>
            {error ?? disabledReason}
          </FieldDescription>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button type="button" onClick={apply} disabled={!plan || disabledReason !== null} data-testid="architect-levels-apply">
            <Layers data-icon="inline-start" />
            {plan ? applyLabel(plan.rows) : '创建楼层'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
