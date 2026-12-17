'use client'

import { useMemo, type KeyboardEvent } from 'react'
import { CircleAlert, Flame, X } from 'lucide-react'
import { elementsOfKind, type ElementId, type ModelState } from '@permitzip/bim-kernel'
import { heatGainLocator, spaceHeatGainNeed, type KitchenHeatSources, type SpaceHeatGainNeed } from '@permitzip/bim-pack-mechanical'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Skeleton } from '../../ui/skeleton'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { useKitchenHeatTablesFrom } from './kitchen-heat-client'

export interface KitchenHeatPanelProps {
  readonly model: ModelState | null
  readonly error: string | null
  /** The plan the person is on; null lists the whole model. */
  readonly levelId: ElementId | null
  readonly levelName: string | null
  readonly projectId?: string | null
  readonly onSelectSpace: (spaceId: ElementId) => void
  readonly onOpenSpaces: () => void
  readonly onClose: () => void
}

interface Row {
  readonly spaceId: ElementId
  readonly label: string
  readonly need: SpaceHeatGainNeed
}

/** Every space on the level (or in the model) with kitchen equipment in it, and the heat each gains. */
export function kitchenHeatSpaceRows(model: ModelState, levelId: ElementId | null, tables: Pick<KitchenHeatSources, 'firm' | 'project'>): Row[] {
  const locator = heatGainLocator(model.elements)
  const out: Row[] = []
  for (const space of elementsOfKind(model.elements, 'space')) {
    if (levelId && space.levelId !== levelId) continue
    const need = spaceHeatGainNeed(model.elements, space.id, { firm: tables.firm, project: tables.project }, locator)
    if (need) out.push({ spaceId: space.id, label: [space.number, space.name].filter((p) => p.trim().length > 0).join(' ') || '未命名空间', need })
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, 'en-US', { numeric: true }))
}

/**
 * Building Model › Mechanical › Analyze › Kitchen heat…: each space with kitchen
 * equipment and the heat it gains from the firm's (or the project's) table,
 * or where to add the table. Read only; Select puts the space in Properties,
 * where its Loads show the same line. Esc closes.
 */
export function KitchenHeatPanel({ model, error, levelId, levelName, projectId, onSelectSpace, onOpenSpaces, onClose }: KitchenHeatPanelProps) {
  const tables = useKitchenHeatTablesFrom(useEditorHost().data.firmLibrary, projectId)
  const rows = useMemo(() => (model && tables.status === 'ready' ? kitchenHeatSpaceRows(model, levelId, tables) : null), [model, levelId, tables])
  const noTable = rows !== null && rows.length > 0 && rows.every((r) => r.need.state === 'needs_table')
  const where = levelId ? (levelName ?? '本层') : '整个模型'

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
    }
  }

  return (
    <section className="flex flex-col gap-3 p-3" aria-label="厨房热负荷" onKeyDown={onKeyDown} data-testid="kitchen-heat-panel">
      <header className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <Flame aria-hidden="true" />
          {where} 的厨房热负荷
        </h2>
        <Button variant="ghost" size="icon-sm" aria-label="关闭厨房热负荷" title="关闭 (Esc)" onClick={onClose}>
          <X />
        </Button>
      </header>

      {error || tables.status === 'error' ? (
        <Alert data-testid="kitchen-heat-panel-error">
          <CircleAlert />
          <AlertTitle>无法显示厨房热负荷</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            {error ?? tables.error}
            {tables.status === 'error' ? (
              <Button size="sm" variant="outline" onClick={tables.retry}>
                重试
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : rows === null ? (
        <div className="flex flex-col gap-2" data-testid="kitchen-heat-panel-loading" aria-label="正在读取模型与厨房热负荷表">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-3/4" />
        </div>
      ) : rows.length === 0 ? (
        <Empty className="border py-4" data-testid="kitchen-heat-panel-empty">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Flame />
            </EmptyMedia>
            <EmptyTitle>{where} 的空间中没有厨房设备</EmptyTitle>
            <EmptyDescription>在已绘制的空间内放置一个类型名含厨房电器（Fryer、Range）的构件，其热负荷将显示在此处及该空间的负荷中。</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button size="sm" variant="outline" onClick={onOpenSpaces}>
              打开空间
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          {noTable ? (
            <Alert data-testid="kitchen-heat-panel-needs-table">
              <CircleAlert />
              <AlertTitle>尚无厨房热负荷表</AlertTitle>
              <AlertDescription>请在事务所资料库 › 查算表中添加厨房热负荷表。该插件不附带任何数值，因此在存在带引用的表之前不会计入任何内容。</AlertDescription>
            </Alert>
          ) : null}
          <Table data-testid="kitchen-heat-panel-rows">
            <TableCaption className="sr-only">每个空间从其厨房设备获得的热负荷</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>空间</TableHead>
                <TableHead>热负荷</TableHead>
                <TableHead>
                  <span className="sr-only">选择</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.spaceId} data-testid="kitchen-heat-panel-row" data-space={r.spaceId} data-state={r.need.state}>
                  <TableCell className="text-xs">{r.label}</TableCell>
                  <TableCell className="text-xs" title={[r.need.detail, ...r.need.missing].filter(Boolean).join('\n') || undefined}>
                    {r.need.state === 'heat' ? r.need.line : '需要表格'}
                    {r.need.missing.length > 0 ? <span className="block text-warning-700">{r.need.missing.length === 1 ? '1 台设备没有对应行' : `${r.need.missing.length} 台设备没有对应行`}</span> : null}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => onSelectSpace(r.spaceId)} aria-label={`选择 ${r.label}`}>
                      选择
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </section>
  )
}
