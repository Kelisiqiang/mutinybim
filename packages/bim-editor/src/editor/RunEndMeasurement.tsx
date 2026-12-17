'use client'

import { useId, useState } from 'react'
import { lengthText, measureRunEnds, resolveRunEndAnchor, unitSystemOf, type RunEndAnchor, type RunEndMeasurement as Answer } from '@permitzip/bim-kernel'
import { to } from '@permitzip/bim-units'
import { Button, Field, Label, NativeSelect } from '@permitzip/bim-ui'
import { selectModel, type ModelStore } from './model-store'
import { useModelSelector } from './use-model-selector'

export interface RunEndPins {
  readonly modelId: string
  readonly revision: number
  readonly first: RunEndAnchor
  readonly second?: RunEndAnchor
}

const WHY: Record<Extract<Answer, { kind: 'unavailable' }>['reason'], string> = {
  missing_run: '所固定的管段已不在。',
  not_run: '该对象不是原生的管段。',
  missing_level: '无法读取所固定管段的楼层。',
  missing_position: '管段端点没有可读取的位置。',
  same_anchor: '请为第二点选择不同的管段端点。',
}

function anchorText(ref: RunEndAnchor): string {
  return `${ref.end === 'start' ? '起点' : '终点'}：${ref.elementId}`
}

export function RunEndMeasurement({ savedStore, selectedRunId, unready, pins, onPins }: {
  readonly savedStore: ModelStore
  readonly selectedRunId: string | null
  readonly unready: string | null
  readonly pins: RunEndPins | null
  readonly onPins: (pins: RunEndPins | null) => void
}) {
  const saved = useModelSelector(savedStore, selectModel)
  const endId = useId()
  const titleId = useId()
  const [end, setEnd] = useState<RunEndAnchor['end']>('start')
  const pick = selectedRunId ? { elementId: selectedRunId, end } : null
  const picked = pick && saved ? resolveRunEndAnchor(saved.elements, pick) : null
  const canPick = !unready && picked?.kind === 'point'
  const sameModel = saved !== null && pins?.modelId === saved.modelId
  const readyAtPin = !unready && sameModel && pins?.revision === saved?.revision
  const answer = saved && readyAtPin && pins?.second ? measureRunEnds(saved.elements, pins.first, pins.second) : null
  const lost = saved && sameModel && pins && [pins.first, pins.second].some((anchor) => anchor && resolveRunEndAnchor(saved.elements, anchor).kind === 'unavailable')
  const pendingWords = unready ?? (!saved ? '正在等待已保存的模型。' : null)
  const pin = (role: 'first' | 'second') => {
    // Recheck the confirmed store rather than comparing to a drag or save preview.
    const snapshot = savedStore.getSnapshot().model
    if (unready || !snapshot || !pick || resolveRunEndAnchor(snapshot.elements, pick).kind !== 'point') return
    if (role === 'first') onPins({ modelId: snapshot.modelId, revision: snapshot.revision, first: pick })
    else if (pins?.modelId === snapshot.modelId && pins.revision === snapshot.revision) onPins({ ...pins, second: pick })
  }
  const unavailable = pendingWords ?? (pins && !sameModel ? '模型或分支已变化。请重新固定两端。'
    : lost ? '固定的端点已不在。请重新固定两端。'
    : pins && !readyAtPin ? '已保存的版本已变化。请重新固定两端。'
    : answer?.kind === 'unavailable' ? WHY[answer.reason]
    : !pins && picked?.kind === 'unavailable' ? WHY[picked.reason] : null)

  if (!selectedRunId && !pins) return null
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2 rounded-(--mutiny-radius) border border-(--mutiny-border) p-2 text-sm" data-testid="run-end-measurement">
      <h3 id={titleId} className="font-medium">测量 3D 中管段端点之间的距离</h3>
      <p className="text-xs text-(--mutiny-muted)">固定每个管段的中心线端点。此读数是直线距离，不是表面净距或布管长度。</p>
      {selectedRunId && (
        <Field>
          <Label htmlFor={endId}>所选管段的端点</Label>
          <NativeSelect id={endId} value={end} onChange={(event) => setEnd(event.target.value === 'end' ? 'end' : 'start')}>
            <option value="start">起点</option>
            <option value="end">终点</option>
          </NativeSelect>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={!canPick} onClick={() => pin('first')}>固定第一端</Button>
            <Button type="button" variant="outline" size="sm" disabled={!canPick || !readyAtPin} onClick={() => pin('second')}>固定第二端</Button>
          </div>
        </Field>
      )}
      {pins && sameModel && (
        <div className="break-all text-xs text-(--mutiny-muted)">
          <p>第一点：{anchorText(pins.first)}</p>
          {pins.second ? <p>第二点：{anchorText(pins.second)}</p> : <p>选择下一个管段并固定其端点。</p>}
        </div>
      )}
      {unavailable && <p role="status">测量不可用。{unavailable}</p>}
      {!unavailable && answer?.kind === 'measured' && saved && (
        <dl role="status" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1">
          <dt>3D 距离</dt><dd className="font-medium">{lengthText(to(answer.distance, 'mm'), unitSystemOf(saved))}</dd>
          <dt>平面投影</dt><dd>{lengthText(to(answer.inPlan, 'mm'), unitSystemOf(saved))}</dd>
          <dt>高差</dt><dd>{lengthText(to(answer.elevationDifference, 'mm'), unitSystemOf(saved))}</dd>
          <dt>已保存版本</dt><dd>{pins?.revision}</dd>
        </dl>
      )}
      {pins && <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => onPins(null)}>清除测量</Button>}
    </section>
  )
}
