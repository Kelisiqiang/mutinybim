'use client'

import { useState } from 'react'
import { Building2, MousePointerClick, MoveVertical, Plus } from 'lucide-react'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { MM_PER_FT } from '../placement'

export interface ExistingLevel {
  readonly id: string
  readonly name: string
  readonly elevationMm: number
}

const ftText = (mm: number) => String(Math.round((mm / MM_PER_FT) * 1000) / 1000)

/**
 * Model › Add level: a named storey at a floor elevation, typed, taken from
 * a surface (Pick a surface: click a roof or floor), or every storey of the
 * architect's model at once. Typing an existing level's name moves that level
 * instead. Esc or Cancel closes; nothing is saved until the button.
 */
export function AddLevelDialog({
  existing,
  initial,
  onCancel,
  onAdd,
  onMove,
  onPickSurface,
  onUseArchitect,
  onNameChange,
}: {
  readonly existing: readonly ExistingLevel[]
  /** A height (and suggested name) picked from a surface. */
  readonly initial?: { readonly name: string; readonly elevationMm: number; readonly from: string } | null
  readonly onCancel: () => void
  readonly onAdd: (name: string, elevationMm: number) => string | null
  /** Move an existing level to this height (absent: typing an existing name is refused). */
  readonly onMove?: (levelId: string, elevationMm: number) => string | null
  readonly onPickSurface?: () => void
  readonly onUseArchitect?: () => void
  /** The level the typed name is (for highlighting it in 3D); null when it names none. */
  readonly onNameChange?: (levelId: string | null) => void
}) {
  const highest = existing.reduce((m, l) => Math.max(m, l.elevationMm), -Infinity)
  const [name, setName] = useState(initial?.name ?? `楼层 ${existing.length + 1}`)
  const [elevation, setElevation] = useState(initial ? ftText(initial.elevationMm) : Number.isFinite(highest) ? String(Math.round(highest / MM_PER_FT + 12)) : '0')
  const [error, setError] = useState<string | null>(null)
  const same = existing.find((l) => l.name.toLowerCase() === name.trim().toLowerCase()) ?? null
  const rename = (v: string) => {
    setName(v)
    setError(null)
    onNameChange?.(existing.find((l) => l.name.toLowerCase() === v.trim().toLowerCase())?.id ?? null)
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const ft = Number(elevation)
    if (name.trim() === '' || elevation.trim() === '' || !Number.isFinite(ft)) {
      setError('请为楼层命名并填写英尺单位的地面标高。')
      return
    }
    if (same && !onMove) {
      setError(`已存在名为 ${name.trim()} 的楼层，请另选名称。`)
      return
    }
    const refusal = same && onMove ? onMove(same.id, ft * MM_PER_FT) : onAdd(name.trim(), ft * MM_PER_FT)
    if (refusal) setError(refusal)
    else onCancel()
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md" data-testid="add-level-dialog">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>添加楼层</DialogTitle>
            <DialogDescription>构件与路线位于楼层之上。此操作可撤销。</DialogDescription>
          </DialogHeader>
          {(onUseArchitect || onPickSurface) && (
            <div className="grid grid-cols-2 gap-2">
              {onUseArchitect && (
                <Button type="button" variant="outline" onClick={onUseArchitect} data-testid="add-level-from-architect">
                  <Building2 data-icon="inline-start" />
                  使用建筑师的楼层
                </Button>
              )}
              {onPickSurface && (
                <Button type="button" variant="outline" onClick={onPickSurface} data-testid="add-level-pick-surface">
                  <MousePointerClick data-icon="inline-start" />
                  拾取表面
                </Button>
              )}
            </div>
          )}
          <FieldGroup className="grid grid-cols-2 gap-2">
            <Field>
              <FieldLabel htmlFor="bm-new-level-name">名称</FieldLabel>
              <Input id="bm-new-level-name" value={name} onChange={(e) => rename(e.target.value)} autoFocus />
            </Field>
            <Field>
              <FieldLabel htmlFor="bm-new-level-elev">地面标高（英尺）</FieldLabel>
              <Input id="bm-new-level-elev" inputMode="decimal" value={elevation} onChange={(e) => setElevation(e.target.value)} />
            </Field>
          </FieldGroup>
          {initial && <FieldDescription data-testid="add-level-picked">高度取自 {initial.from}。</FieldDescription>}
          {same && onMove && <FieldDescription>{same.name} 已是楼层（标高 {ftText(same.elevationMm)} 英尺）；此操作会移动它及其上所有内容。</FieldDescription>}
          {existing.length > 0 && <FieldDescription>现有：{existing.map((l) => `${l.name}，标高 ${ftText(l.elevationMm)} 英尺`).join('；')}</FieldDescription>}
          {error && (
            <FieldDescription className="text-danger-600" role="alert">
              {error}
            </FieldDescription>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              取消
            </Button>
            <Button type="submit" data-testid="add-level-submit">
              {same && onMove ? <MoveVertical data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
              {same && onMove ? `移动 ${same.name}` : '添加楼层'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
