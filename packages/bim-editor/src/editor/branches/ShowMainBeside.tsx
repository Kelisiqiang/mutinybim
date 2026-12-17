'use client'

import { useMemo, useState } from 'react'
import type { ModelState } from '@permitzip/bim-kernel'
import { STATE_AT_MAX_IDS } from '@permitzip/bim-sync/branch-limits'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '../../ui/empty'
import { Spinner } from '../../ui/spinner'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { scheduleRowsVsMain } from '../../contracts/building-model/branch-compare'
import type { BranchChannel } from './useBranches'
import { useMainCompare } from './useMainCompare'

const NO_IDS: readonly string[] = []

const STATE_WORDS = { changed: '本分支已更改', new_on_branch: '本分支新增', removed_on_branch: '本分支已删除' } as const

/**
 * A schedule on a branch › Show Main beside: the rows that differ from Main,
 * each changed cell as this branch has it and as Main has it. Asks the model
 * server which elements differ, then Main's records for only those; never
 * reads all of Main. Off (and absent) on Main.
 */
export function ShowMainBeside({ channel, model, viewId, onShowInModel }: { readonly channel: BranchChannel | null; readonly model: ModelState | null; readonly viewId: string; readonly onShowInModel: (ids: readonly string[]) => void }) {
  const [on, setOn] = useState(false)
  const branch = channel?.branch() ?? null
  const changes = useMainCompare(channel, on, NO_IDS)
  const changedIds = useMemo(() => (changes.state.status === 'ready' ? [...changes.state.changed].slice(0, STATE_AT_MAX_IDS) : NO_IDS), [changes.state])
  const records = useMainCompare(channel, on && changedIds.length > 0, changedIds)
  const diff = useMemo(() => {
    if (!model || changes.state.status !== 'ready' || records.state.status !== 'ready') return null
    return scheduleRowsVsMain(model, viewId, changes.state.changed, records.state.main)
  }, [model, viewId, changes.state, records.state])
  if (!branch) return null

  const failed = changes.state.status === 'error' ? changes.state.message : records.state.status === 'error' ? records.state.message : null
  const retry = () => {
    changes.retry()
    records.retry()
  }
  const truncated = changes.state.status === 'ready' && changes.state.changed.size > STATE_AT_MAX_IDS
  const mainRevision = records.state.status === 'ready' ? records.state.mainRevision : changes.state.status === 'ready' ? changes.state.mainRevision : null

  return (
    <div className="mb-3 flex flex-col gap-2" data-testid="show-main-beside">
      <div>
        <Button size="sm" variant={on ? 'secondary' : 'outline'} aria-pressed={on} onClick={() => setOn((v) => !v)} data-testid="show-main-beside-toggle">
          {on ? '隐藏主干' : '与主干并列显示'}
        </Button>
      </div>
      {!on ? null : failed ? (
        <Alert variant="destructive">
          <AlertTitle>无法与主干对比</AlertTitle>
          <AlertDescription>{failed}</AlertDescription>
          <AlertAction>
            <Button size="sm" variant="outline" onClick={retry}>
              重试
            </Button>
          </AlertAction>
        </Alert>
      ) : changes.state.status === 'ready' && changedIds.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>与主干没有差异</EmptyTitle>
            <EmptyDescription>本分支没有以任何主干没有的方式改动过任何内容。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : !diff ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner />
          正在与主干比较…
        </div>
      ) : !diff.ok ? (
        <Alert>
          <AlertTitle>没有可比较的明细行</AlertTitle>
          <AlertDescription>{diff.message}</AlertDescription>
        </Alert>
      ) : diff.rows.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>此明细表没有与主干不同的行</EmptyTitle>
            <EmptyDescription>本分支改动的对象不在此明细表之列。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Table>
          <TableCaption>
            有 {diff.rows.length} 行{diff.rows.length === 1 ? '' : '与主干不同'}{mainRevision !== null ? `（主干版本 ${mainRevision}）` : ''}。{truncated ? ` 仅比较前 ${STATE_AT_MAX_IDS.toLocaleString('en-US')} 个已更改的构件。` : ''}点击一行可在模型中显示。
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>行</TableHead>
              <TableHead>内容</TableHead>
              <TableHead>本分支</TableHead>
              <TableHead>主干</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {diff.rows.flatMap((row) =>
              (row.cells.length > 0 ? row.cells : [{ heading: STATE_WORDS[row.state], branch: '', main: '' }]).map((cell, i) => (
                <TableRow key={`${row.key}:${cell.heading}`} className="cursor-pointer" onClick={() => onShowInModel(row.elementIds)} data-testid="show-main-beside-row">
                  <TableCell className="font-medium">{i === 0 ? `${row.label}${row.state === 'changed' ? '' : ` · ${STATE_WORDS[row.state]}`}` : ''}</TableCell>
                  <TableCell>{cell.heading}</TableCell>
                  <TableCell>{cell.branch || '—'}</TableCell>
                  <TableCell>{cell.main || '—'}</TableCell>
                </TableRow>
              )),
            )}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
