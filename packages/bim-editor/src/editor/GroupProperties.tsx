'use client'

import { useState } from 'react'
import { Maximize, Move, Trash2 } from 'lucide-react'
import type { FittingChoice, RunSize, ScopeSummary, UnitSystem } from '@permitzip/bim-kernel'
import { Button } from '../ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '../ui/field'
import { Input } from '../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { Separator } from '../ui/separator'
import { ToggleGroup, ToggleGroupItem } from '../ui/toggle-group'
import { MM_PER_IN, feetText } from './placement'
import { parseLengthMm } from './parse-feet'

export interface GroupTotals {
  readonly summary: ScopeSummary
  readonly pressure: readonly { readonly system: string; readonly espInWc: number | null; readonly reason: string | null }[]
}

type Shape = 'rect' | 'round' | 'oval'
type TransitionPick = 'auto' | 'concentric' | 'eccentric_top' | 'eccentric_bottom' | 'eccentric_left' | 'eccentric_right' | 'rect_round'

const TRANSITIONS: readonly { value: TransitionPick; label: string }[] = [
  { value: 'auto', label: '系统默认' },
  { value: 'concentric', label: '同心' },
  { value: 'eccentric_top', label: '偏心，平面朝上' },
  { value: 'eccentric_bottom', label: '偏心，平面朝下' },
  { value: 'eccentric_left', label: '偏心，平面朝左' },
  { value: 'eccentric_right', label: '偏心，平面朝右' },
  { value: 'rect_round', label: '矩形转圆形' },
]

function transitionChoice(pick: TransitionPick): FittingChoice | undefined {
  switch (pick) {
    case 'auto':
      return undefined
    case 'concentric':
      return { family: 'duct.transition.concentric' }
    case 'eccentric_top':
      return { family: 'duct.transition.eccentric', params: { flat: 'top' } }
    case 'eccentric_bottom':
      return { family: 'duct.transition.eccentric', params: { flat: 'bottom' } }
    case 'eccentric_left':
      return { family: 'duct.transition.eccentric', params: { flat: 'left' } }
    case 'eccentric_right':
      return { family: 'duct.transition.eccentric', params: { flat: 'right' } }
    case 'rect_round':
      return { family: 'duct.transition.rect_round' }
  }
}

/** "2 straight pieces (the fitting follows)": what Resize changes, so a selection of 3 doesn't read as 2. */
export function resizeLabel(segments: number, fittings: number): string {
  const pieces = `${segments} 段直管${segments === 1 ? '' : '段'}`
  if (fittings === 0) return pieces
  return `${pieces}（管件会随之移动${fittings === 1 ? '' : `，共 ${fittings} 个`}）`
}

const SCOPE_WORD: Readonly<Record<string, string>> = { stretch: '拉伸', run: '管路', branch: '分支', system: '系统', box: '框选', element: '选中' }

interface Props {
  readonly scope: string
  readonly count: number
  readonly totals: GroupTotals | null
  readonly canEdit: boolean
  /** East / north in plan and up, mm, as one move. */
  readonly onMove: (deltaMm: { x: number; y: number }, upMm: number) => string | null
  readonly onResize: (size: RunSize, transition: FittingChoice | undefined) => string | null
  readonly onDelete: () => void
  /** The model's units: the length and the move distances read in them. Absent: feet. */
  readonly units?: UnitSystem
}

/** Properties of a run, branch, system or box selection: its totals, and Move / Resize / Delete for all of it at once. */
export function GroupProperties(props: Props) {
  // Move inputs hold bare numbers in the model's current units; re-keying resets drafts on a unit switch.
  return <GroupPropertiesFields key={props.units ?? 'imperial'} {...props} />
}

function GroupPropertiesFields({ scope, count, totals, canEdit, onMove, onResize, onDelete, units = 'imperial' }: Props) {
  const moveUnit = units === 'metric' ? 'mm' : 'ft'
  const [dx, setDx] = useState('0')
  const [dy, setDy] = useState('0')
  const [dz, setDz] = useState('0')
  const [shape, setShape] = useState<Shape>('rect')
  const [w, setW] = useState('14')
  const [h, setH] = useState('10')
  const [d, setD] = useState('12')
  const [pipeIn, setPipeIn] = useState('2')
  const [transition, setTransition] = useState<TransitionPick>('auto')
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const s = totals?.summary
  const isPipe = s?.domain === 'pipe'
  const isDuct = s?.domain === 'duct'
  const flowWord = isPipe ? '\u8fdb\u5165\u6d41\u91cf\uff08\u7cfb\u7edf\u5355\u4f4d\uff09' : '\u8fdb\u5165\u98ce\u91cf'

  const run = (result: string | null, ok: string) => {
    setProblem(result)
    setDone(result ? null : ok)
  }

  const size = (): RunSize | string => {
    const n = (v: string) => Number(v)
    const mm = (inches: number) => Math.round(inches * MM_PER_IN * 1000) / 1000
    if (isPipe) return n(pipeIn) > 0 ? { shape: 'pipe', nominalMm: mm(n(pipeIn)), material: 'copper' } : '请输入管径（英寸）。'
    if (shape === 'round') return n(d) > 0 ? { shape: 'round', diameter: mm(n(d)) } : '请输入直径（英寸）。'
    if (!(n(w) > 0 && n(h) > 0)) return '请输入宽和高（英寸）。'
    if (shape === 'oval' && n(w) < n(h)) return '扁椭圆形的宽度应大于高度，请交换宽和高。'
    return { shape, width: mm(n(w)), height: mm(n(h)) }
  }

  return (
    <div className="flex flex-col gap-3" data-testid="group-properties">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-medium" data-testid="group-title">
          {SCOPE_WORD[scope] ?? '选中'} · {count} 个构件{count === 1 ? '' : ''}
        </span>
        <span className="text-xs text-muted-foreground">悬停时按 Tab 可扩大单击选中的范围；按 Esc 清除。</span>
      </div>
      {s ? (
        <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm" data-testid="group-totals">
          <dt className="text-muted-foreground">直管段</dt>
          <dd data-testid="group-segments">{s.segments}</dd>
          <dt className="text-muted-foreground">管件</dt>
          <dd>{s.fittings}</dd>
          <dt className="text-muted-foreground">零件</dt>
          <dd>{s.parts}</dd>
          <dt className="text-muted-foreground">长度</dt>
          <dd>{feetText(s.lengthMm, units)}</dd>
          <dt className="text-muted-foreground">{flowWord}</dt>
          <dd data-testid="group-flow">{s.flowEntering === null ? '暂无' : `${Math.round(s.flowEntering)}${isPipe ? '' : ' CFM'}`}</dd>
          {(totals?.pressure ?? []).map((p) => (
            <div key={p.system} className="contents">
              <dt className="text-muted-foreground">{p.system} 风机静压</dt>
              <dd data-testid="group-esp">{p.espInWc === null ? (p.reason ? '未计算' : '暂无风机') : `${p.espInWc.toFixed(2)} in. w.c.`}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <FieldDescription>模型连接后将显示汇总数据。</FieldDescription>
      )}
      <Separator />
      <FieldSet disabled={!canEdit}>
        <FieldLegend variant="label">整体移动</FieldLegend>
        <div className="grid grid-cols-3 gap-2">
          <Field>
            <FieldLabel htmlFor="bm-group-dx">东向（{moveUnit}）</FieldLabel>
            <Input id="bm-group-dx" inputMode="decimal" value={dx} onChange={(e) => setDx(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="bm-group-dy">北向（{moveUnit}）</FieldLabel>
            <Input id="bm-group-dy" inputMode="decimal" value={dy} onChange={(e) => setDy(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="bm-group-dz">向上（{moveUnit}）</FieldLabel>
            <Input id="bm-group-dz" inputMode="decimal" value={dz} onChange={(e) => setDz(e.target.value)} />
          </Field>
        </div>
        <Button
          size="sm"
          variant="outline"
          data-testid="group-move"
          onClick={() => {
            const read = (text: string) => (text.trim() === '' ? 0 : parseLengthMm(text, units))
            const [x, y, z] = [read(dx), read(dy), read(dz)]
            if (x === null || y === null || z === null) return run(`${units === 'metric' ? '请输入毫米，如 600、-450 或 1.2 m' : `请输入英尺，如 2、-1.5 或 2'6"`}。东、北、向上为正；西、南、向下为负。`, '')
            if (x === 0 && y === 0 && z === 0) return run('请输入一个东向、北向或向上的距离（负值向西、南或向下）。', '')
            run(onMove({ x, y }, z), '已移动。Ctrl+Z 可撤销。')
          }}
        >
          <Move data-icon="inline-start" />
          移动
        </Button>
      </FieldSet>
      {(isDuct || isPipe) && (
        <FieldSet disabled={!canEdit}>
          <FieldLegend variant="label">为每个{isPipe ? '管道' : '风管'}段设置新尺寸</FieldLegend>
          {isDuct ? (
            <FieldGroup className="flex flex-col gap-2">
              <ToggleGroup type="single" variant="outline" size="sm" value={shape} onValueChange={(v) => (v === 'rect' || v === 'round' || v === 'oval') && setShape(v)} aria-label="风管形状">
                <ToggleGroupItem value="rect">矩形</ToggleGroupItem>
                <ToggleGroupItem value="round">圆形</ToggleGroupItem>
                <ToggleGroupItem value="oval">扁椭圆</ToggleGroupItem>
              </ToggleGroup>
              {shape === 'round' ? (
                <Field>
                  <FieldLabel htmlFor="bm-group-size">直径（英寸）</FieldLabel>
                  <Input id="bm-group-size" inputMode="decimal" value={d} onChange={(e) => setD(e.target.value)} />
                </Field>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Field>
                    <FieldLabel htmlFor="bm-group-size">宽度（英寸）</FieldLabel>
                    <Input id="bm-group-size" inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="bm-group-h">高度（英寸）</FieldLabel>
                    <Input id="bm-group-h" inputMode="decimal" value={h} onChange={(e) => setH(e.target.value)} />
                  </Field>
                </div>
              )}
              <Field>
                <FieldLabel htmlFor="bm-group-transition">与其他尺寸相接处的过渡</FieldLabel>
                <Select value={transition} onValueChange={(v) => setTransition(TRANSITIONS.find((t) => t.value === v)?.value ?? 'auto')}>
                  <SelectTrigger id="bm-group-transition" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {TRANSITIONS.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldDescription>长度跟随管壁角度。若无法与管件相邻放置，则不会改变，并会告知原因。</FieldDescription>
              </Field>
            </FieldGroup>
          ) : (
            <Field>
              <FieldLabel htmlFor="bm-group-size">管径（英寸）</FieldLabel>
              <Input id="bm-group-size" inputMode="decimal" value={pipeIn} onChange={(e) => setPipeIn(e.target.value)} />
            </Field>
          )}
          <Button
            size="sm"
            variant="outline"
            data-testid="group-resize"
            onClick={() => {
              const next = size()
              if (typeof next === 'string') return run(next, '')
              run(onResize(next, isDuct ? transitionChoice(transition) : undefined), '已一次性调整尺寸。Ctrl+Z 可撤销。')
            }}
          >
            <Maximize data-icon="inline-start" />
            调整尺寸 {resizeLabel(s?.segments ?? 0, s?.fittings ?? 0)}
          </Button>
        </FieldSet>
      )}
      {problem && (
        <FieldDescription className="text-danger-600" role="alert" data-testid="group-problem">
          {problem}
        </FieldDescription>
      )}
      {done && (
        <FieldDescription role="status" data-testid="group-done">
          {done}
        </FieldDescription>
      )}
      <Separator />
      <Button size="sm" variant="outline" className="text-danger-600" disabled={!canEdit} onClick={onDelete} data-testid="group-delete">
        <Trash2 data-icon="inline-start" />
        删除全部 {count}…
      </Button>
    </div>
  )
}
