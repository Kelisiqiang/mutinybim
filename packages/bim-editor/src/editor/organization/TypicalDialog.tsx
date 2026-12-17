'use client'

import { useState } from 'react'
import { MAX_TYPICAL_COPIES, arrayCopies, type GroupEntry, type Resolved, type TypicalCapStatus } from '@permitzip/bim-kernel'
import { Alert, AlertDescription } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Switch } from '../../ui/switch'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import { parseLength } from '../views-sheets/draft/draft-input'
import type { SubmitCommand } from '../views-sheets/types'

const FT = 304.8

interface Props {
  readonly group: Resolved<GroupEntry>
  readonly elementCount: number
  /** How many typical types the project has against the contract's cap. */
  readonly capStatus?: TypicalCapStatus
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: SubmitCommand
  readonly onClose: () => void
}

function feet(mm: number): string {
  return `${Math.round((mm / FT) * 100) / 100}'`
}

/**
 * Make a group a typical unit or bay: how many there are in all, laid out in
 * rows, and how far apart. The copies draw on plans and their loads count on
 * whatever serves the group from outside it (24 units: 24 times the load on
 * the house panel). Editing the original edits every copy.
 */
export function TypicalDialog({ group, elementCount, capStatus, canEdit, blockedReason, submit, onClose }: Props) {
  const spec = group.entry.typical
  // Making a new typical adds a type; changing an existing one's copies does not.
  const wouldBe = capStatus ? capStatus.count + (spec ? 0 : 1) : 0
  const overCap = capStatus !== undefined && wouldBe > capStatus.cap
  const first = spec?.copies[0]
  const across = spec ? Math.max(1, spec.copies.findIndex((c) => Math.abs(c.offset.y) > 1e-6) + 1 || spec.copies.length + 1) : 6
  const down = spec?.copies.find((c) => Math.abs(c.offset.y) > 1e-6)
  const [label, setLabel] = useState(spec?.label ?? '单元')
  const [mark, setMark] = useState(spec?.mark ?? '001')
  const [count, setCount] = useState(String(spec ? spec.copies.length + 1 : 24))
  const [columns, setColumns] = useState(String(across))
  const [dx, setDx] = useState(first ? feet(first.offset.x) : "40'")
  const [dy, setDy] = useState(down ? feet(down.offset.y) : "-30'")
  const [error, setError] = useState<string | null>(null)
  const [spread, setSpread] = useState(spec?.phaseRotation !== 'same')
  // Mirror every other copy (the unit next door handed the other way); the per-copy checks then run on the mirrored layout.
  const mirrored = spec?.copies.find((c) => c.mirror)
  const [mirror, setMirror] = useState(mirrored !== undefined)
  const [mirrorAxis, setMirrorAxis] = useState<'x' | 'y'>(mirrored?.mirror?.axis ?? 'x')

  const n = Number(count)
  const cols = Number(columns)
  const sx = parseLength(dx)
  const sy = parseLength(dy.trim().startsWith('-') ? dy.trim().slice(1) : dy)
  const spacingY = sy === null ? null : dy.trim().startsWith('-') ? -sy : sy
  const reason = !canEdit
    ? blockedReason
    : elementCount === 0
      ? `“${group.entry.name}”中为空。请先放入一个单元的配电箱和设备。`
      : !Number.isInteger(n) || n < 1 || n > MAX_TYPICAL_COPIES
        ? `数量必须是 1 到 ${MAX_TYPICAL_COPIES} 之间的整数。`
        : !Number.isInteger(cols) || cols < 1 || cols > 100
          ? '横向数量必须是 1 到 100 之间的整数。'
          : sx === null || spacingY === null
            ? '间距请输入长度，例如 40\' 或 12.5\'。'
            : mark.trim() === ''
              ? '请为此单元输入编号，例如 001。'
              : null

  const apply = () => {
    if (reason || sx === null || spacingY === null) return
    const base = { type: 'set_group_typical' as const, groupId: group.id, label: label.trim() || '单元', mark: mark.trim(), phaseRotation: spread ? ('rotate' as const) : ('same' as const) }
    const laidOut = mirror
      ? { copies: arrayCopies(group.id, mark.trim(), n, cols, { x: sx, y: spacingY }).map((c, i) => ({ mark: c.mark, offset: c.offset, rotationDeg: c.rotationDeg, ...(i % 2 === 0 ? { mirror: { axis: mirrorAxis } } : {}) })) }
      : { array: { count: n, columns: cols, spacingMm: { x: sx, y: spacingY } } }
    const refusal = submit({ ...base, ...laidOut }, mirror ? `make ${group.entry.name} a typical of ${n}, every other one mirrored` : `make ${group.entry.name} a typical of ${n}`)
    setError(refusal)
    if (!refusal) onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid="typical-dialog">
        <DialogHeader>
          <DialogTitle>{group.entry.name}：典型单元</DialogTitle>
          <DialogDescription>绘制此分组一次并重复它。副本显示在图纸上，每个工种的负荷（电力、给水、排水、燃气、空气）在从外部汇总处（住宅配电箱、建筑排水、项目合计）按副本各计一次。</DialogDescription>
        </DialogHeader>
        <FieldGroup className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="typical-label">每个单元为</FieldLabel>
            <Input id="typical-label" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="typical-mark">此单元的编号</FieldLabel>
            <Input id="typical-mark" value={mark} maxLength={20} onChange={(e) => setMark(e.target.value)} data-testid="typical-mark" />
          </Field>
          <Field>
            <FieldLabel htmlFor="typical-count">总数量</FieldLabel>
            <Input id="typical-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} data-testid="typical-count" />
          </Field>
          <Field>
            <FieldLabel htmlFor="typical-columns">横向数量</FieldLabel>
            <Input id="typical-columns" inputMode="numeric" value={columns} onChange={(e) => setColumns(e.target.value)} data-testid="typical-columns" />
          </Field>
          <Field>
            <FieldLabel htmlFor="typical-dx">横向间距</FieldLabel>
            <Input id="typical-dx" value={dx} onChange={(e) => setDx(e.target.value)} data-testid="typical-dx" />
          </Field>
          <Field>
            <FieldLabel htmlFor="typical-dy">行间距</FieldLabel>
            <Input id="typical-dy" value={dy} onChange={(e) => setDy(e.target.value)} data-testid="typical-dy" />
            <FieldDescription>负数表示沿图纸向下。</FieldDescription>
          </Field>
          <Field orientation="horizontal" className="col-span-2">
            <Switch id="typical-spread" checked={spread} onCheckedChange={setSpread} data-testid="typical-spread" />
            <FieldLabel htmlFor="typical-spread">副本分散到各阶段（A-B、B-C、C-A）</FieldLabel>
            <FieldDescription>三回路住宅配电箱时，每个单元配电箱获得自己的断路器；关闭则所有副本都在本配电箱的各阶段上。</FieldDescription>
          </Field>
          <Field orientation="horizontal" className="col-span-2">
            <Switch id="typical-mirror" checked={mirror} onCheckedChange={setMirror} data-testid="typical-mirror" />
            <FieldLabel htmlFor="typical-mirror">每隔一个镜像</FieldLabel>
            {mirror && (
              <ToggleGroup type="single" variant="outline" size="sm" value={mirrorAxis} onValueChange={(v) => (v === 'x' || v === 'y') && setMirrorAxis(v)} aria-label="副本镜像方式" data-testid="typical-mirror-axis">
                <ToggleGroupItem value="x">左右镜像</ToggleGroupItem>
                <ToggleGroupItem value="y">前后镜像</ToggleGroupItem>
              </ToggleGroup>
            )}
          </Field>
        </FieldGroup>
        {Number.isInteger(n) && n > 1 && !reason && (
          <p className="text-sm text-muted-foreground" data-testid="typical-summary">
            {n} {label.trim().toLowerCase() || '单元'}：{mark.trim()} 及 {n - 1} 个副本，{cols} 个一排{mirror ? `；每隔一个副本镜像（${mirrorAxis === 'x' ? '左右镜像' : '前后镜像'}）（${arrayCopies(group.id, mark.trim(), Math.min(n, 6), cols, { x: 1, y: 1 }).filter((_, i) => i % 2 === 0).map((c) => c.mark).join(', ')}${n > 6 ? '…' : ''}），进排风检查在镜像布局上运行` : ''}。它们的负荷在住宅配电箱、建筑排水和项目合计中计 {n}×，而在 {mark.trim()} 自身内计一次。
          </p>
        )}
        {overCap && capStatus && (
          <Alert className="border-warning-300 bg-warning-50" data-testid="typical-over-cap">
            <AlertDescription>
              {spec ? `本项目已有 ${wouldBe} 个典型；合同覆盖 ${capStatus.cap} 个。` : `将此分组设为典型后，本项目将有 ${wouldBe} 个典型；合同覆盖 ${capStatus.cap} 个。`} 你仍可继续；请与客户就多出的达成一致。
            </AlertDescription>
          </Alert>
        )}
        {(error ?? reason) && (
          <Alert variant={error ? 'destructive' : 'default'} data-testid="typical-reason">
            <AlertDescription>{error ?? reason}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          {spec && (
            <Button
              variant="outline"
              disabled={!canEdit}
              onClick={() => {
                const refusal = submit({ type: 'clear_group_typical', groupId: group.id }, `stop repeating ${group.entry.name}`)
                setError(refusal)
                if (!refusal) onClose()
              }}
              data-testid="typical-clear"
            >
              停止重复
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button disabled={reason !== null} onClick={apply} data-testid="typical-apply">
            {spec ? '更新副本' : '设为典型'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
