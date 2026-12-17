'use client'

import { useEffect, useId, useState } from 'react'
import { lengthText, unitSystemOf, wallLength, type ModelState, type UnitSystem, type Wall } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle, Button, Card, Field, Label, NativeSelect, Spinner } from '@permitzip/bim-ui'
import type { VersionEntry } from '../../contracts/building-model/branch-versions'
import { ask, type BranchChannel } from '../branches/useBranches'

const REWIND_LIMIT = 120
const FRAME_LIMIT = 20
type SavedEntry = Extract<VersionEntry, { kind: 'saved' }>
type Head = Pick<ModelState, 'modelId' | 'revision' | 'settings'>

export interface WallRevisionPlaybackProps {
  readonly modelId: string
  readonly wallId: string
  readonly entries: readonly VersionEntry[]
  readonly channel: BranchChannel | null
  readonly connected: boolean
  readonly historySupported: boolean
  readonly confirmedHead: (channel: BranchChannel) => Head | null
}

type FrameValue =
  | { readonly kind: 'present'; readonly wall: Wall; readonly units: UnitSystem }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unavailable'; readonly reason: string }

type Answer = {
  readonly channel: NonNullable<WallRevisionPlaybackProps['channel']>
  readonly modelId: string
  readonly wallId: string
  readonly frame: SavedEntry
  readonly attempt: number
  readonly value: FrameValue
}

function availableFrames(entries: readonly VersionEntry[], modelId: string): SavedEntry[] {
  const frames: SavedEntry[] = []
  for (const entry of entries) {
    if (entry.kind !== 'saved' || entry.version.modelId !== modelId || entry.version.revision !== entry.revision ||
        !Number.isSafeInteger(entry.revision) || entry.revision < 0) continue
    // The existing Versions list is newest first. Show one frame per revision.
    if (!frames.some((v) => v.revision === entry.revision)) frames.push(entry)
    if (frames.length === FRAME_LIMIT) break
  }
  return frames
}

async function readFrame(props: Pick<WallRevisionPlaybackProps, 'modelId' | 'wallId' | 'confirmedHead'>, channel: Answer['channel'], frame: SavedEntry): Promise<FrameValue> {
  const head = props.confirmedHead(channel)
  if (!head || head.modelId !== props.modelId) return { kind: 'unavailable', reason: '读取历史前，请先连接到该模型。' }
  if (head.revision - frame.revision > REWIND_LIMIT) {
    return { kind: 'unavailable', reason: `回放仅读取最近 ${REWIND_LIMIT} 个修订。此已保存版本较旧。` }
  }
  if (frame.revision > head.revision) return { kind: 'unavailable', reason: '此已保存版本比已确认的模型更新，请等待模型追平。' }
  const got = await ask(channel, { type: 'state_at', revision: frame.revision, ids: [props.wallId] }, 'state_at_result')
  if (props.confirmedHead(channel)?.modelId !== props.modelId) return { kind: 'unavailable', reason: '读取历史前，请先连接到此模型。' }
  if (got.revision !== frame.revision || !Object.hasOwn(got.elements, props.wallId)) {
    return { kind: 'unavailable', reason: '模型服务器未返回所请求的墙体和修订。' }
  }
  const row = got.elements[props.wallId]
  if (row === null) return { kind: 'absent' }
  if (row?.kind !== 'wall' || row.id !== props.wallId ||
      ![row.start?.x, row.start?.y, row.end?.x, row.end?.y, row.thickness].every(Number.isFinite) || !Number.isFinite(wallLength(row))) {
    return { kind: 'unavailable', reason: '保存的记录不是可读取的原生墙体。' }
  }
  return { kind: 'present', wall: row, units: unitSystemOf(head) }
}

/** Read one historical wall record without changing the displayed or saved model. */
export function WallRevisionPlayback({ modelId, wallId, entries, channel, connected, historySupported, confirmedHead }: WallRevisionPlaybackProps) {
  const selectId = useId()
  const [picked, setPicked] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const frames = availableFrames(entries, modelId)
  const index = frames.findIndex((entry) => entry.key === picked)
  const frame = frames[index]

  useEffect(() => {
    if (!channel || !connected || !historySupported || !frame) return
    let active = true
    const accept = (value: FrameValue) => {
      if (active) setAnswer({ channel, modelId, wallId, frame, attempt, value })
    }
    void readFrame({ modelId, wallId, confirmedHead }, channel, frame).then(
      accept,
      (error: unknown) => accept({ kind: 'unavailable', reason: error instanceof Error ? error.message : '无法读取此已保存的修订。' }),
    )
    return () => { active = false }
  }, [channel, connected, historySupported, frame, modelId, wallId, confirmedHead, attempt])

  const shown = answer?.channel === channel && answer.modelId === modelId && answer.wallId === wallId &&
    answer.frame === frame && answer.attempt === attempt ? answer.value : null
  const blocked = !connected || !channel ? '请连接到模型服务器以读取保存的修订。'
    : !historySupported ? '此模型服务器不支持修订历史读取。'
      : frames.length === 0 ? '此模型没有可回放的已命名保存版本。' : null
  const pending = frame !== undefined && shown === null

  return (
    <Card aria-label="已保存墙体回放" className="gap-2 p-3">
      <h3 className="text-sm font-medium">已保存墙体回放</h3>
      <p className="text-xs text-(--mutiny-muted)">读取所选墙体的已保存平面中心线。回放不会更改当前模型或恢复版本。</p>
      <p className="break-all text-xs text-(--mutiny-muted)">模型 {modelId} · 墙体 {wallId}</p>
      {blocked ? <p role="status" className="text-sm">{blocked}</p> : (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <Field className="min-w-40 flex-1">
              <Label htmlFor={selectId}>保存的修订</Label>
              <NativeSelect id={selectId} value={frame?.key ?? ''} disabled={pending} onChange={(e) => setPicked(e.target.value || null)}>
                <option value="">选择已保存的版本</option>
                {frames.map((entry) => <option key={entry.key} value={entry.key}>修订 {entry.revision} · {entry.label}</option>)}
              </NativeSelect>
            </Field>
            <Button type="button" variant="outline" size="sm" disabled={pending || index < 0 || !frames[index + 1]} onClick={() => setPicked(frames[index + 1]?.key ?? null)}>更早</Button>
            <Button type="button" variant="outline" size="sm" disabled={pending || index <= 0} onClick={() => setPicked(frames[index - 1]?.key ?? null)}>更新</Button>
          </div>
          {pending ? <p role="status" className="flex items-center gap-2 text-sm"><Spinner aria-hidden /> 正在读取修订 {frame.revision}…</p> : null}
          {shown?.kind === 'unavailable' ? (
            <Alert>
              <AlertTitle>修订 {frame?.revision} 不可用</AlertTitle>
              <AlertDescription>
                <p>{shown.reason}</p>
                <Button type="button" variant="outline" size="sm" className="mt-1" onClick={() => setAttempt((n) => n + 1)}>重试</Button>
              </AlertDescription>
            </Alert>
          ) : null}
          {shown?.kind === 'absent' ? <p role="status" className="text-sm">该墙体在保存的修订 {frame?.revision} 中不存在。</p> : null}
          {shown?.kind === 'present' ? <FrameFacts revision={frame?.revision} wall={shown.wall} units={shown.units} /> : null}
        </>
      )}
    </Card>
  )
}

function FrameFacts({ revision, wall, units }: { readonly revision: number | undefined; readonly wall: Wall; readonly units: UnitSystem }) {
  const displayPoint = (point: Wall['start']) => `X ${lengthText(point.x, units)}, Y ${lengthText(point.y, units)}`
  return (
    <div role="status" className="text-sm">
      <p className="font-medium">已保存修订 {revision}</p>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
        <div><dt className="text-(--mutiny-muted)">模型坐标起点</dt><dd>{displayPoint(wall.start)}</dd></div>
        <div><dt className="text-(--mutiny-muted)">模型坐标终点</dt><dd>{displayPoint(wall.end)}</dd></div>
        <div><dt className="text-(--mutiny-muted)">中心线长度</dt><dd>{lengthText(wallLength(wall), units)}</dd></div>
        <div><dt className="text-(--mutiny-muted)">厚度</dt><dd>{lengthText(wall.thickness, units)}</dd></div>
      </dl>
    </div>
  )
}
