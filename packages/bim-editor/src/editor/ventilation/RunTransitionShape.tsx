'use client'

import { useState } from 'react'
import { FlipVertical2 } from 'lucide-react'
import { fittingFamily, type Command, type RunFitting } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Separator } from '../../ui/separator'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'

const ECCENTRIC = 'duct.transition.eccentric'
const CONCENTRIC = 'duct.transition.concentric'
const RECT_ROUND = 'duct.transition.rect_round'
type Flat = 'top' | 'bottom' | 'left' | 'right'
const FLATS: readonly Flat[] = ['top', 'bottom', 'left', 'right']
const OPPOSITE: Readonly<Record<Flat, Flat>> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }
const NOT_LIVE = '编辑功能未连接，无法保存更改'

const isFlat = (v: unknown): v is Flat => typeof v === 'string' && (FLATS as readonly string[]).includes(v)

/**
 * A duct transition's shape: concentric (every side slopes) or eccentric,
 * flat on one side so the top of duct stays level under structure (or the
 * bottom on a hanger line, or one side along a wall), and Mirror to put the
 * flat on the opposite side. Each change is one `swap_fitting`.
 */
export function RunTransitionShape({ fitting, canEdit, onCommand }: { fitting: RunFitting; canEdit: boolean; onCommand: (command: Command) => string | null }) {
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null)
  if (fitting.fittingType !== 'transition' || fitting.domain !== 'duct') return null
  const [a, b] = fitting.ports
  const shapeChange = a && b ? a.size.shape !== b.size.shape : false
  const eccentric = fitting.family === ECCENTRIC
  const authoredFlat = fitting.params?.flat
  const flat: Flat = eccentric && isFlat(authoredFlat) ? authoredFlat : 'top'
  const name = fittingFamily(fitting.family ?? '')?.name ?? '系统的默认变径'

  const send = (family: string, params: Record<string, string> | undefined, done: string) => {
    const err = onCommand({ type: 'swap_fitting', fittingId: fitting.id, family, ...(params ? { params } : {}) })
    setMessage(err ? { error: true, text: err } : { error: false, text: done })
  }
  const setFlat = (side: Flat) => send(ECCENTRIC, { flat: side }, `${side[0]?.toUpperCase()}${side.slice(1)} 侧为平面。Ctrl+Z 可撤销。`)

  return (
    <div className="flex flex-col gap-2" data-testid="run-transition-shape">
      <Separator />
      <Field>
        <FieldLabel htmlFor="bm-transition-kind">变径形状</FieldLabel>
        <FieldDescription>当前：{eccentric ? `${name}，${flat[0]?.toUpperCase()}${flat.slice(1)} 侧为平面` : name}。</FieldDescription>
        <ToggleGroup
          id="bm-transition-kind"
          type="single"
          variant="outline"
          size="sm"
          value={eccentric ? 'eccentric' : 'concentric'}
          disabled={!canEdit}
          onValueChange={(v) => {
            if (v === 'eccentric' && !eccentric) setFlat('top')
            if (v === 'concentric' && eccentric) send(shapeChange ? RECT_ROUND : CONCENTRIC, undefined, '各侧均倾斜。Ctrl+Z 可撤销。')
          }}
          aria-label="变径形状"
        >
          <ToggleGroupItem value="concentric" data-testid="transition-concentric">
            {shapeChange ? '居中' : '同心'}
          </ToggleGroupItem>
          <ToggleGroupItem value="eccentric" data-testid="transition-eccentric">
            一侧平直
          </ToggleGroupItem>
        </ToggleGroup>
        {eccentric && (
          <div className="flex items-center gap-2">
            <ToggleGroup type="single" variant="outline" size="sm" value={flat} disabled={!canEdit} onValueChange={(v) => isFlat(v) && v !== flat && setFlat(v)} aria-label="平直侧">
              {FLATS.map((s) => (
                <ToggleGroupItem key={s} value={s} data-testid={`transition-flat-${s}`}>
                  {s[0]?.toUpperCase()}
                  {s.slice(1)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <Button size="sm" variant="outline" disabled={!canEdit} title={canEdit ? `将平直侧移至 ${OPPOSITE[flat][0]?.toUpperCase()}${OPPOSITE[flat].slice(1)}` : NOT_LIVE} onClick={() => setFlat(OPPOSITE[flat])} data-testid="transition-mirror">
              <FlipVertical2 data-icon="inline-start" />
              镜像
            </Button>
          </div>
        )}
        {message && (
          <FieldDescription className={message.error ? 'text-danger-600' : 'text-success-700'} role={message.error ? 'alert' : 'status'} data-testid="transition-shape-message">
            {message.text}
          </FieldDescription>
        )}
        <FieldDescription>左与右以保留原尺寸的一端看向变径后的风管为准。</FieldDescription>
      </Field>
    </div>
  )
}
