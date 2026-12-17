'use client'

import { useState } from 'react'
import type { Command, RunFitting, RunSegment } from '@permitzip/bim-kernel'
import { Button } from '../ui/button'
import { Field, FieldDescription, FieldLabel } from '../ui/field'
import { Input } from '../ui/input'
import { Separator } from '../ui/separator'
import { feetInches } from './placement'
import { parseFeet } from './parse-feet'

const MM_PER_FT = 304.8

export { parseFeet } from './parse-feet'

/**
 * A riser's typed top height: its top end moves (the run above rides with it);
 * the rise gets taller or shorter.
 */
export function RunTopHeightForm({ element: el, canEdit, onCommand }: { element: RunSegment; canEdit: boolean; onCommand: (command: Command) => string | null }) {
  const topEnd = el.end.z >= el.start.z ? 'end' : 'start'
  const top = Math.max(el.start.z, el.end.z)
  const [value, setValue] = useState(String(Math.round((top / MM_PER_FT) * 100) / 100))
  const [error, setError] = useState<string | null>(null)
  const id = `bm-run-top-${el.id}`
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const ft = parseFeet(value)
    if (ft === null) {
      setError("请以英尺输入新的顶部高度，如 14 或 13'6\"。")
      return
    }
    const dz = ft * MM_PER_FT - top
    if (Math.abs(dz) < 1) {
      setError(`顶部已在 ${feetInches(top)} 处。`)
      return
    }
    setError(onCommand({ type: 'drag_run', elementId: el.id, delta: { x: 0, y: 0, z: Math.round(dz * 1000) / 1000 }, grip: topEnd }))
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2" data-testid="run-top-height">
      <Separator />
      <Field>
        <FieldLabel htmlFor={id}>顶部高度（英尺）</FieldLabel>
        <Input id={id} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} disabled={!canEdit} />
      </Field>
      {error && (
        <FieldDescription className="text-danger-600" role="alert" data-testid="run-top-height-error">
          {error}
        </FieldDescription>
      )}
      <Button type="submit" size="sm" variant="outline" disabled={!canEdit} title={canEdit ? undefined : "实时编辑未连接，无法保存更改"}>
        设置顶部高度
      </Button>
      <FieldDescription>立管高度随之变长或变短；上方的管段随其顶部移动。</FieldDescription>
    </form>
  )
}

/**
 * A typed move for a level piece or an elbow: east, north and up in feet, any
 * of them alone or together, as one `drag_run` (one undo step), the same
 * command a drag in the view sends. Neighbours stretch; risers attached to it
 * stretch; a leg pulled back past its elbow flips it, as dragging does.
 */
export function RunMoveForm({ element: el, canEdit, onCommand }: { element: RunSegment | RunFitting; canEdit: boolean; onCommand: (command: Command) => string | null }) {
  const [east, setEast] = useState('')
  const [north, setNorth] = useState('')
  const [up, setUp] = useState('')
  const [error, setError] = useState<string | null>(null)
  const id = `bm-run-move-${el.id}`
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const read = (text: string) => (text.trim() === '' ? 0 : parseFeet(text))
    const x = read(east)
    const y = read(north)
    const z = read(up)
    if (x === null || y === null || z === null) {
      setError("请输入英尺值，如 2、-1.5 或 2'6\"。东、北、上为正，西、南、下为负。")
      return
    }
    if (Math.abs(x) < 0.001 && Math.abs(y) < 0.001 && Math.abs(z) < 0.001) {
      setError('请输入非零的东向、北向或向上距离。')
      return
    }
    const mm = (ft: number) => Math.round(ft * MM_PER_FT * 1000) / 1000
    const plain: Command = { type: 'drag_run', elementId: el.id, delta: { x: mm(x), y: mm(y), z: mm(z) } }
    const refused = onCommand(plain)
    // Try reroute on any refused move (flips elbows or auto-jogs around anchored equipment/trunks in X, Y, or Z).
    const flipped = refused ? onCommand({ ...plain, reroute: true }) : null
    setError(refused && flipped ? flipped : null)
    if (!refused || !flipped) {
      setEast('')
      setNorth('')
      setUp('')
    }
  }
  const quickMove = (dxMm: number, dyMm: number, dzMm: number) => {
    const plain: Command = { type: 'drag_run', elementId: el.id, delta: { x: dxMm, y: dyMm, z: dzMm } }
    const refused = onCommand(plain)
    const flipped = refused ? onCommand({ ...plain, reroute: true }) : null
    setError(refused && flipped ? flipped : null)
  }
  const STEP_MM = 152.4 // 6" (fits standard 90° jogs cleanly)
  return (
    <form onSubmit={submit} className="flex flex-col gap-2" data-testid="run-move">
      <Separator />
      <div className="grid grid-cols-3 gap-1" role="group" aria-label="快速移动 6 英寸" data-testid="run-quick-move">
        <Button type="button" size="sm" variant="outline" className="h-7 px-1.5 text-xs" disabled={!canEdit} onClick={() => quickMove(-STEP_MM, 0, 0)}>← 6&quot; 西</Button>
        <Button type="button" size="sm" variant="outline" className="h-7 px-1.5 text-xs" disabled={!canEdit} onClick={() => quickMove(0, STEP_MM, 0)}>↑ 6&quot; 北</Button>
        <Button type="button" size="sm" variant="outline" className="h-7 px-1.5 text-xs" disabled={!canEdit} onClick={() => quickMove(STEP_MM, 0, 0)}>→ 6&quot; 东</Button>
        <Button type="button" size="sm" variant="outline" className="h-7 px-1.5 text-xs" disabled={!canEdit} onClick={() => quickMove(0, 0, STEP_MM)}>▲ 6&quot; 上</Button>
        <Button type="button" size="sm" variant="outline" className="h-7 px-1.5 text-xs" disabled={!canEdit} onClick={() => quickMove(0, -STEP_MM, 0)}>↓ 6&quot; 南</Button>
        <Button type="button" size="sm" variant="outline" className="h-7 px-1.5 text-xs" disabled={!canEdit} onClick={() => quickMove(0, 0, -STEP_MM)}>▼ 6&quot; 下</Button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Field>
          <FieldLabel htmlFor={`${id}-e`}>向东移动（英尺）</FieldLabel>
          <Input id={`${id}-e`} inputMode="decimal" value={east} placeholder="-2 为西" onChange={(e) => setEast(e.target.value)} disabled={!canEdit} />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-n`}>向北移动（英尺）</FieldLabel>
          <Input id={`${id}-n`} inputMode="decimal" value={north} placeholder="-2 为南" onChange={(e) => setNorth(e.target.value)} disabled={!canEdit} />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-u`}>向上移动（英尺）</FieldLabel>
          <Input id={`${id}-u`} inputMode="decimal" value={up} placeholder="-4 为下" onChange={(e) => setUp(e.target.value)} disabled={!canEdit} />
        </Field>
      </div>
      {error && (
        <FieldDescription className="text-danger-600" role="alert" data-testid="run-move-error">
          {error}
        </FieldDescription>
      )}
      <Button type="submit" size="sm" variant="outline" disabled={!canEdit} title={canEdit ? undefined : "实时编辑未连接，无法保存更改"}>
        移动
      </Button>
      <FieldDescription>东向、北向或向上单独输入，或向上配合其中一个方向，单次完成（东与北同时输入为斜向；每次只沿一个方向移动）。沿途遇到的对象随之变化：立管随之拉伸；超过弯头时弯头翻转，与拖拽一致。也可在视图中拖动；方向键可微调。</FieldDescription>
    </form>
  )
}
