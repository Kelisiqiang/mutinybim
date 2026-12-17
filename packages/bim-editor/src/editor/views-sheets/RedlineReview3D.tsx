'use client'

import { useLayoutEffect, useMemo, useState } from 'react'
import type { ModelState } from '@permitzip/bim-kernel'
import type { ModelViewer3D } from '@permitzip/bim-viewer-3d'
import { Button } from '../../ui/button'
import type { BranchChannel } from '../branches/useBranches'
import { selectedRedlineForRequest, type RedlineReviewRequest } from './redline-review'
import { projectRedlineSolids } from './redline-review-3d'
import { useRedlineHistory } from './use-redline-review'

interface Props {
  readonly model: ModelState | null
  readonly request: RedlineReviewRequest
  readonly channel: BranchChannel | null
  readonly viewer: Pick<ModelViewer3D, 'setRedlineComparison' | 'setRedlineComparisonSide'> | null
  readonly onBack: () => void
}

const SIDES = [
  { side: 'both', label: '两侧轮廓' },
  { side: 'before', label: '变更前轮廓' },
  { side: 'after', label: '已应用轮廓' },
] as const

export function RedlineReview3D({ model, request, channel, viewer, onBack }: Props) {
  const [side, setSide] = useState<(typeof SIDES)[number]['side']>('both')
  const selected = model ? selectedRedlineForRequest(model, request) : null
  const state = useRedlineHistory(model, request.sheetId, selected, channel, true)
  const solids = useMemo(() => {
    if (!model || !viewer || state.kind !== 'ready') return null
    try {
      return projectRedlineSolids(model, request.sheetId, state.ids, state.history)
    } catch (error) {
      console.warn('[RedlineReview3D] Could not verify historical outlines', error)
      return null
    }
  }, [model, request.sheetId, state, viewer])

  useLayoutEffect(() => {
    if (!viewer) return
    viewer.setRedlineComparison(solids)
    return () => viewer.setRedlineComparison(null)
  }, [solids, viewer])
  useLayoutEffect(() => viewer?.setRedlineComparisonSide(side), [side, viewer])

  const missingSide = solids && (side === 'before' ? solids.before.length === 0 : side === 'after' && solids.after.length === 0)
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex justify-center" data-testid="redline-3d-review">
      <div className="pointer-events-auto flex w-fit max-w-xl flex-col gap-2 rounded-md border bg-background p-3 text-xs shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="font-medium text-foreground">3D 中的红线条对比</strong>
          <Button type="button" size="sm" variant="outline" onClick={onBack}>返回图纸</Button>
        </div>
        <p className="text-muted-foreground" aria-live="polite">
          {!viewer ? '正在等待 3D 视图。' : !model ? '正在等待已保存的模型以显示历史轮廓。' : state.kind === 'loading' ? '正在检查已保存的几何…'
            : !selected ? '此红线条在当前模型上已无法用于对比。'
              : !solids ? '无法验证 3D 对比。保存的历史或可绘制几何可能不可用，或目标自该红线条应用以来已发生变化。'
                : <>修订 {request.at - 1}（虚线）与 {request.at}（实线）· {solids.targetCount} 个目标已变更。实时模型保持可见。</>}
        </p>
        {solids && <div className="flex flex-wrap gap-1" role="group" aria-label="可见的对比轮廓">
          {SIDES.map(({ side: value, label }) => (
            <Button key={value} type="button" size="sm" variant={side === value ? 'secondary' : 'outline'} aria-pressed={side === value} onClick={() => setSide(value)}>{label}</Button>
          ))}
        </div>}
        {missingSide && <p className="text-muted-foreground" role="status">此变更一侧没有可绘制的几何。</p>}
      </div>
    </div>
  )
}
