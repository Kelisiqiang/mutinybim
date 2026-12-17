'use client'

import { RotateCwIcon } from 'lucide-react'
import { useState } from 'react'
import type { QuantityDeltaEvidence } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Spinner } from '../../ui/spinner'
import type { QuantityDeltaState } from './useQuantityDelta'
import type { VersionEntry } from '../../contracts/building-model/branch-versions'
import { useOptionalEditorHost } from '@permitzip/bim-editor/host'

/** "What it does to quantities": loading, error with Retry, "no quantity change", or the rows. Never a price. */
export function QuantityDeltaList({ state, onRetry, onSelect, versions, projectId }: {
  readonly state: QuantityDeltaState
  readonly onRetry: () => void
  readonly onSelect?: (id: string) => boolean
  readonly versions?: readonly VersionEntry[] | null
  readonly projectId?: string
}) {
  const IssuedSheetLinks = useOptionalEditorHost()?.shell.IssuedSheetLinks
  if (state.status === 'off') return null
  if (state.status === 'loading') {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner aria-hidden /> 正在计算本变更涉及到的工程量…
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <Alert variant="destructive">
        <AlertTitle>工程量变更未能加载</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center gap-2">
          {state.message}
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RotateCwIcon aria-hidden /> 重试
          </Button>
        </AlertDescription>
      </Alert>
    )
  }
  const { changedIds, evidence, reviewDeltas: deltas } = state.read
  if (deltas.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {changedIds.length === 0 ? '该范围内没有任何变化。' : `${changedIds.length} 个构件发生变化，但工程量没有变化。`}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-muted-foreground">
        本变更对工程量的影响（共 {changedIds.length} 个构件发生变化）：
      </p>
      <p className="text-xs text-muted-foreground">
        {evidence ? `${evidence.from} → ${evidence.to} 版模型。下方的数值按这两个版本测量。` : '当前 Main → 当前分支。任一模型被编辑后，这些数值都可能变化。'}
      </p>
      {evidence && projectId && IssuedSheetLinks ? versions?.map((entry) => entry.kind === 'issued' && (entry.revision === evidence.from || entry.revision === evidence.to) ? (
        <details key={entry.key} className="text-xs">
          <summary className="cursor-pointer">版本 {entry.revision} · {entry.label} 发出的图纸集</summary>
          <p className="text-muted-foreground">这是该版本发出的图纸页。某个构件可能不出现在该图纸集中。</p>
          <IssuedSheetLinks modelRef={projectId} issueId={entry.set.issueId} />
        </details>
      ) : null) : null}
      <ul aria-label="工程量变更" className="flex flex-col gap-0.5 text-sm">
        {deltas.map((d) => <QuantityReviewRow key={JSON.stringify([d.group, d.measure])} row={d} onSelect={onSelect} />)}
      </ul>
    </div>
  )
}

const CONTRIBUTOR_PAGE = 30

function QuantityReviewRow({ row, onSelect }: { readonly row: QuantityDeltaEvidence; readonly onSelect?: (id: string) => boolean }) {
  const [open, setOpen] = useState(false)
  const [limit, setLimit] = useState(CONTRIBUTOR_PAGE)
  const contributors = row.contributors ?? []
  return <li>
    <details className="rounded-md border px-2 py-1" onToggle={(event) => {
      setOpen(event.currentTarget.open)
      if (!event.currentTarget.open) setLimit(CONTRIBUTOR_PAGE)
    }}>
      <summary className="cursor-pointer">{row.label} <span className="text-xs text-muted-foreground">· {row.measure.replace(/^qto\./, '').replaceAll('_', ' ')}</span></summary>
      {open && <>
        <ul className="space-y-1 py-1">
          {contributors.slice(0, limit).map((c) => (
            <li key={c.elementId} className="flex flex-wrap items-center gap-x-2 text-xs">
              <span className="break-all font-mono">{c.elementId}</span>
              <span>{c.before} → {c.after} {row.unit}</span>
              {!c.existsBefore ? <span>新增</span> : null}
              {!c.existsAfter ? <span>删除</span> : null}
              {onSelect && c.existsAfter ? <Button size="sm" variant="link" onClick={() => onSelect(c.elementId)}>在当前模型中选择</Button> : null}
              {c.changedHostedIds.length > 0 ? <span className="basis-full break-all text-muted-foreground">受影响的托管构件 · {c.changedHostedIds.join(', ')}</span> : null}
            </li>
          ))}
        </ul>
        {limit < contributors.length ? <Button size="sm" variant="ghost" onClick={() => setLimit(limit + CONTRIBUTOR_PAGE)}>显示更多（还剩 {contributors.length - limit} 条）</Button> : null}
      </>}
    </details>
  </li>
}
