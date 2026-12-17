'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowUpCircle } from 'lucide-react'
import { lengthText, previewPartReloadImpact, unitSystemOf, type ModelState, type PartReloadImpact, type PartTypeDefinition } from '@permitzip/bim-kernel'
import { measureIn, type Measure } from '@permitzip/bim-units'
import { Alert, AlertDescription, AlertTitle, Button, Card, CardContent, CardDescription, CardTitle, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Spinner, ToggleGroup, ToggleGroupItem } from '@permitzip/bim-ui'
import { usePortalContainer } from '../../ui/overlay-boundary'
import { newerLibraryVersions, partUpdateCommand, partUpdateDiff, type LibraryPartTypeEntry, type NewerPartVersion } from '../../contracts/bim/firm-part-versions'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { fetchLibraryPartTypesFrom, LibraryReadError } from './part-type-library'

export type PartUpdateCommand = ReturnType<typeof partUpdateCommand>

interface Props {
  /** The model's part types this notice may offer updates for (usually the selected part's type). */
  readonly modelTypes: readonly { readonly typeId: string; readonly definition: PartTypeDefinition }[]
  /** Placed copies per type id, so Update can say how many change. */
  readonly placedCopies: Readonly<Record<string, number>>
  /** Optional focused instance in the loaded view. This is not a full-model scan. */
  readonly focus?: { readonly model: ModelState; readonly partId: string }
  /** Whether this person may change the model, and why not. */
  readonly canEdit: boolean
  readonly editBlockedReason?: string
  /** Sends the update as one model change (one undo step); resolves to the refusal in words, or null. */
  readonly onApply: (command: PartUpdateCommand) => Promise<string | null>
  /** Library part types already loaded by the host; absent: this notice reads them. */
  readonly library?: readonly LibraryPartTypeEntry[]
}

type Choice = 'update' | 'keep'

const OVERRIDE_STATUS = {
  retained: 'retained',
  no_parameter: 'still stored, parameter removed',
  not_declared: 'still stored, not declared by either type definition',
  now_computed: 'still stored, no longer used by the formula',
  incompatible: 'still stored, meaning or accepted value changed',
} as const

function SelectedImpact({ impact, model }: { readonly impact: PartReloadImpact | undefined; readonly model: ModelState }) {
  if (!impact) return null
  if (impact.status === 'not_checked') return <CardDescription>{impact.reason}</CardDescription>
  const unitSystem = unitSystemOf(model)
  const position = (p: { readonly x: Measure; readonly y: Measure; readonly z: Measure }): string =>
    [p.x, p.y, p.z].map((v) => lengthText(measureIn(v, 'mm'), unitSystem)).join(', ')
  return (
    <div className="flex flex-col gap-1 break-words text-sm" data-testid="part-reload-impact">
      <span className="font-medium">选中的实例 {impact.partId} · 类型 {impact.typeId}</span>
      <CardDescription>模型 {impact.modelId} · 版本 {impact.revision}。其他实例及其依赖未在此检查。</CardDescription>
      {impact.defaults.rows.map((row) =>
        <p key={row.id}>{row.label}（{row.id}）的默认值：{row.before} → {row.after}</p>
      )}
      {impact.overrides.rows.map((row) =>
        <p key={row.id}>{row.label}（{row.id}）的覆盖值：{row.stored}（{OVERRIDE_STATUS[row.status]}）</p>
      )}
      {'notChecked' in impact.connectors
        ? <p>未检查连接件位置：{impact.connectors.notChecked}</p>
        : impact.connectors.rows.map((row) => (
          <p key={row.id}>
            连接件 {row.label}（{row.id}）{row.change}
            {row.changedFields && row.changedFields.length > 0 ? ` · ${row.changedFields.join('、')}` : ''}
            {row.before ? ` · 旧局部 XYZ（${position(row.before)}）` : ''}
            {row.after ? ` · 新局部 XYZ（${position(row.after)}）` : ''}
          </p>
        ))}
      {impact.references.rows.map((row) => (
        <p key={`${row.kind}:${row.id}:${row.port ?? ''}`}>
          {row.kind === 'route' ? '路由' : '服务连接'} {row.id}{row.port ? ` · ${row.port}` : ''}
          {row.status === 'not_read' ? ' · 此视图未验证引用记录' : ''}
          {row.status === 'not_confirmed' ? ' · 未找到匹配的返回连接' : ''}
        </p>
      ))}
      {(impact.defaults.total > impact.defaults.rows.length || impact.overrides.total > impact.overrides.rows.length ||
        impact.references.total > impact.references.rows.length || ('rows' in impact.connectors && impact.connectors.total > impact.connectors.rows.length)) &&
        <CardDescription>每组仅显示前 12 项详情。</CardDescription>}
      {impact.connectedRun && (
        <Alert variant="destructive">
          <AlertTitle>关联路由会阻止此更新</AlertTitle>
          <AlertDescription>{impact.connectedRun.reason}。请保留当前版本，或在更新前处理连接。</AlertDescription>
        </Alert>
      )}
    </div>
  )
}

function DiffLines({ newer }: { readonly newer: NewerPartVersion }) {
  const d = partUpdateDiff(newer.before, newer.after)
  const groups: [string, string[]][] = [
    ['参数', d.parameters],
    ['连接件', d.connectors],
    ['净空', d.clearances],
    ['其他', d.other],
  ]
  const shown = groups.filter(([, lines]) => lines.length > 0)
  if (shown.length === 0) return <CardDescription>其他部件属性已更改。</CardDescription>
  return (
    <div className="flex flex-col gap-1 text-sm">
      {shown.map(([title, lines]) => (
        <p key={title}>
          <span className="font-medium">{title}:</span> {lines.join('; ')}
        </p>
      ))}
    </div>
  )
}

/**
 * "A newer version is in the library" › Review update, for a placed part
 * whose type matches an older revision of a firm library part. Each size:
 * what changes (parameters, connectors, clearances) and Update or Keep.
 * Update sends one change (one undo step) and says how many placed copies
 * change; Keep, Cancel and Esc change nothing.
 */
export function PartUpdateReview({ modelTypes, placedCopies, focus, canEdit, editBlockedReason, onApply, library }: Props) {
  const firmLibrary = useEditorHost().data.firmLibrary
  const portal = usePortalContainer()
  const [loaded, setLoaded] = useState<{ readonly state: 'loading' } | { readonly state: 'ready'; readonly entries: readonly LibraryPartTypeEntry[] } | { readonly state: 'failed'; readonly message: string }>(library ? { state: 'ready', entries: library } : { state: 'loading' })
  const [open, setOpen] = useState(false)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [sending, setSending] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)

  useEffect(() => {
    if (library) return
    let live = true
    fetchLibraryPartTypesFrom(firmLibrary)
      .then(({ partTypes }) => live && setLoaded({ state: 'ready', entries: partTypes }))
      .catch((err: unknown) => {
        if (err instanceof LibraryReadError && err.status === 403) {
          console.info('[part-update-review] this person may not read the firm library; no updates to offer')
          if (live) setLoaded({ state: 'ready', entries: [] })
          return
        }
        console.error('[part-update-review] reading the firm library failed', err)
        if (live) setLoaded({ state: 'failed', message: err instanceof Error ? err.message : 'the connection dropped' })
      })
    return () => {
      live = false
    }
  }, [firmLibrary, library])

  const newer = useMemo(() => (loaded.state === 'ready' ? newerLibraryVersions(modelTypes, loaded.entries) : []), [loaded, modelTypes])
  const impacts = useMemo(() => {
    const rows = new Map<string, PartReloadImpact>()
    if (!open || !focus) return rows
    const focused = focus.model.elements[focus.partId]
    if (focused?.kind !== 'part') return rows
    const candidate = newer.find((n) => n.typeId === focused.typeId)
    if (candidate) rows.set(candidate.typeId, previewPartReloadImpact(focus.model, candidate.typeId, focus.partId, candidate.after))
    return rows
  }, [open, focus, newer])
  if (loaded.state === 'failed') {
    return (
      <Alert data-testid="part-update-failed">
        <AlertTitle>无法检查企业库中的新版本</AlertTitle>
        <AlertDescription>{loaded.message}。部件未更改。</AlertDescription>
      </Alert>
    )
  }
  if (newer.length === 0) return null

  const choiceOf = (typeId: string): Choice => choices[typeId] ?? 'update'
  const chosen = newer.filter((n) => choiceOf(n.typeId) === 'update')
  const copies = chosen.reduce((sum, n) => sum + (placedCopies[n.typeId] ?? 0), 0)
  const first = newer[0]
  const blocked = chosen.some(({ typeId }) => {
    const impact = impacts.get(typeId)
    return impact?.status === 'review' && impact.connectedRun !== undefined
  })

  const apply = async () => {
    if (blocked) return
    setSending(true)
    setRefusal(null)
    try {
      const why = await onApply(partUpdateCommand(chosen, copies))
      if (why) setRefusal(why)
      else setOpen(false)
    } catch (err) {
      console.error('[part-update-review] update failed', err)
      setRefusal(err instanceof Error ? err.message : 'The update was not sent; nothing changed.')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <Alert data-testid="part-update-available" className="gap-2">
        <AlertTitle className="flex items-center gap-2"><ArrowUpCircle className="size-4" aria-hidden="true" />库中有更新的版本</AlertTitle>
        <AlertDescription>{first && newer.length === 1 ? `此副本的 ${first.name} 匹配版本 ${first.placedRevision}。库中已有版本 ${first.latestRevision}。` : `${newer.length} 个尺寸有更新的库版本。`}</AlertDescription>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)} data-testid="part-update-review" className="justify-self-start">
          查看更新
        </Button>
      </Alert>
      <Dialog open={open} onOpenChange={(o) => !sending && setOpen(o)}>
        <DialogContent data-testid="part-update-dialog" container={portal}>
          <DialogHeader>
            <DialogTitle>查看更新</DialogTitle>
            <DialogDescription>为每个尺寸选择「更新」或「保留」。在按下更新之前不会有任何更改；更新是一次可撤销的步骤。</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {newer.map((n) => (
              <Card key={n.typeId} className="gap-3" data-testid={`part-update-${n.typeId}`}>
                <CardContent className="gap-1">
                  <CardTitle>
                    {n.name}：版本 {n.placedRevision} → {n.latestRevision}
                  </CardTitle>
                  <CardDescription>
                    {placedCopies[n.typeId] ?? 0} 个已放置副本
                  </CardDescription>
                  <DiffLines newer={n} />
                  {focus && <SelectedImpact impact={impacts.get(n.typeId)} model={focus.model} />}
                </CardContent>
                <ToggleGroup type="single" className="self-start" value={choiceOf(n.typeId)} onValueChange={(v) => v && setChoices((c) => ({ ...c, [n.typeId]: v === 'keep' ? 'keep' : 'update' }))} aria-label={`更新或保留 ${n.name}`}>
                  <ToggleGroupItem className="w-auto px-2 text-sm" value="update">更新</ToggleGroupItem>
                  <ToggleGroupItem className="w-auto px-2 text-sm" value="keep">保留</ToggleGroupItem>
                </ToggleGroup>
              </Card>
            ))}
          </div>
          {refusal && (
            <Alert variant="destructive">
              <AlertTitle>未更新</AlertTitle>
              <AlertDescription>{refusal}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={sending} onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button onClick={() => void apply()} disabled={!canEdit || chosen.length === 0 || sending || blocked} title={!canEdit ? (editBlockedReason ?? '你可以查看此模型但不能更改它') : blocked ? '所选更新会让关联路由中断' : chosen.length === 0 ? '所有尺寸都设为保留，没有可更新的内容' : undefined} data-testid="part-update-apply">
              {sending && <Spinner data-icon="inline-start" />}
              {sending ? '更新中…' : chosen.length === 0 ? '无可更新内容' : `更新 ${copies} 个已放置副本`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
