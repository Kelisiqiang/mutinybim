'use client'

import { useState } from 'react'
import { Axis3d, Camera, Expand, Ruler } from 'lucide-react'
import { describeWorkingAngle, normalizeBox, type CropBox3d } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '../../ui/field'
import { Input } from '../../ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'

const FT = 304.8

export interface Crop3dControls {
  readonly box: CropBox3d | null
  readonly on: boolean
  readonly shown: boolean
  readonly set: (change: { readonly enabled?: boolean; readonly show?: boolean }) => void
  readonly setBox: (box: CropBox3d, label: string) => string | null
  readonly reset: () => void
  /** Save the camera you are looking from now as this view's camera. */
  readonly useCamera: () => string | null
  /** The working angle in this view. */
  readonly workingAngleDeg: number
  /** Turn the box about its middle to the working angle, size kept. Returns the refusal, if any. */
  readonly alignToWorkingAngle: () => string | null
  /** Pick a building edge in the view; the box turns square to it. */
  readonly alignToEdge: () => void
  /** Why aligning can't run (null when it can). */
  readonly alignBlocked: string | null
}

type BoxField = 'width' | 'depth' | 'height' | 'bottom' | 'turn'

const LABEL: Record<BoxField, string> = { width: '宽度，东西向（英尺）', depth: '进深，南北向（英尺）', height: '高度（英尺）', bottom: '底部标高（英尺）', turn: '旋转角度（度）' }

/** A box with one of its numbers changed: sizes grow about the centre; the bottom moves the box up or down. */
export function boxWith(box: CropBox3d, field: BoxField, value: number): CropBox3d {
  switch (field) {
    case 'width':
      return normalizeBox({ ...box, halfSize: { ...box.halfSize, x: (value * FT) / 2 } })
    case 'depth':
      return normalizeBox({ ...box, halfSize: { ...box.halfSize, y: (value * FT) / 2 } })
    case 'height':
      // Keep the bottom where it is: a taller box grows upward.
      return normalizeBox({ ...box, center: { ...box.center, z: box.center.z - box.halfSize.z + (value * FT) / 2 }, halfSize: { ...box.halfSize, z: (value * FT) / 2 } })
    case 'bottom':
      return normalizeBox({ ...box, center: { ...box.center, z: value * FT + box.halfSize.z } })
    case 'turn':
      return normalizeBox({ ...box, rotationDeg: value })
  }
}

function valueOf(box: CropBox3d, field: BoxField): number {
  switch (field) {
    case 'width':
      return (box.halfSize.x * 2) / FT
    case 'depth':
      return (box.halfSize.y * 2) / FT
    case 'height':
      return (box.halfSize.z * 2) / FT
    case 'bottom':
      return (box.center.z - box.halfSize.z) / FT
    case 'turn':
      return box.rotationDeg
  }
}

/** A 3D view's crop box: on/off, shown or not, its size in feet, its turn, reset, and saving the camera. */
export function Crop3dFields({ controls, canEdit, disabledHint }: { controls: Crop3dControls; canEdit: boolean; disabledHint: string | undefined }) {
  const [error, setError] = useState<string | null>(null)
  const { box, on, shown } = controls
  const fields: readonly BoxField[] = ['width', 'depth', 'height', 'bottom', 'turn']
  return (
    <FieldSet data-testid="crop-3d-properties">
      <FieldLegend variant="label">3D 裁剪框</FieldLegend>
      <FieldGroup className="gap-2">
        <Field orientation="horizontal">
          <Checkbox id="vp-crop3d-on" checked={on} disabled={!canEdit} onCheckedChange={(v) => controls.set({ enabled: v === true })} />
          <FieldContent>
            <FieldLabel htmlFor="vp-crop3d-on" className="font-normal">
              裁剪到框内
            </FieldLabel>
            <FieldDescription className="text-xs">{on ? '仅显示框内内容，实时显示并体现在图纸上。' : '显示全部内容。'}</FieldDescription>
          </FieldContent>
        </Field>
        <Field orientation="horizontal">
          <Checkbox id="vp-crop3d-show" checked={shown} disabled={!canEdit} onCheckedChange={(v) => controls.set({ show: v === true })} />
          <FieldContent>
            <FieldLabel htmlFor="vp-crop3d-show" className="font-normal">
              显示裁剪框
            </FieldLabel>
            <FieldDescription className="text-xs">工作时显示其轮廓和六个控制点，但从不打印。</FieldDescription>
          </FieldContent>
        </Field>
        {box && (
          <div className="grid grid-cols-2 gap-2">
            {fields.map((f) => (
              <BoxNumber
                key={`${f}:${valueOf(box, f)}`}
                id={`vp-crop3d-${f}`}
                label={LABEL[f]}
                value={valueOf(box, f)}
                disabled={!canEdit}
                allowNegative={f === 'bottom' || f === 'turn'}
                onCommit={(n) => setError(controls.setBox(boxWith(box, f, n), `修改 3D 裁剪框 ${f}`))}
              />
            ))}
          </div>
        )}
        <FieldDescription className="text-xs">{disabledHint ?? '在视图中拖动框上的控制点（按住 Shift 同时移动两侧），或在此处输入尺寸和旋转角度。'}</FieldDescription>
        <div className="flex flex-col gap-1" data-testid="crop-3d-align">
          <div className="grid grid-cols-2 gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    disabled={controls.alignBlocked !== null || (box !== null && Math.abs(box.rotationDeg - controls.workingAngleDeg) < 1e-6)}
                    onClick={() => setError(controls.alignToWorkingAngle())}
                    data-testid="crop-3d-align-working"
                  >
                    <Axis3d data-icon="inline-start" />
                    对齐到工作角度
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>{controls.alignBlocked ?? (box !== null && Math.abs(box.rotationDeg - controls.workingAngleDeg) < 1e-6 ? '已与工作角度垂直。' : '绕框中心旋转，使框与建筑正交。尺寸保持不变。')}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button variant="outline" size="sm" className="w-full" disabled={controls.alignBlocked !== null} onClick={controls.alignToEdge} data-testid="crop-3d-align-edge">
                    <Ruler data-icon="inline-start" />
                    对齐到边…
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>{controls.alignBlocked ?? '点击一面墙，或建筑边缘上的两个点，框即转为与其正交。'}</TooltipContent>
            </Tooltip>
          </div>
          <FieldDescription className="text-xs" data-testid="crop-3d-working-angle">
            此处的角度：{describeWorkingAngle(controls.workingAngleDeg).toLowerCase()}。
          </FieldDescription>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button variant="outline" size="sm" className="w-full" disabled={!canEdit} onClick={controls.reset} data-testid="crop-3d-reset">
                  <Expand data-icon="inline-start" />
                  重置裁剪框
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>{disabledHint ?? '将框移回包围整个模型，包括关联模型'}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button variant="outline" size="sm" className="w-full" disabled={!canEdit} onClick={() => setError(controls.useCamera())} data-testid="crop-3d-use-camera">
                  <Camera data-icon="inline-start" />
                  使用当前相机
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>{disabledHint ?? '保存当前的观察位置：视图从此位置打开，在图纸上也从此位置打印'}</TooltipContent>
          </Tooltip>
        </div>
        {error && (
          <p className="text-xs text-danger-600" role="alert">
            {error}
          </p>
        )}
      </FieldGroup>
    </FieldSet>
  )
}

function BoxNumber({ id, label, value, disabled, allowNegative, onCommit }: { id: string; label: string; value: number; disabled: boolean; allowNegative: boolean; onCommit: (value: number) => void }) {
  const [text, setText] = useState(value.toFixed(2).replace(/\.?0+$/, ''))
  const [error, setError] = useState<string | null>(null)
  const commit = () => {
    const n = Number(text)
    if (text.trim() === '' || !Number.isFinite(n) || (!allowNegative && n <= 0)) {
      setError(allowNegative ? '请输入数字，如 10 或 -2.5。' : '请输入大于零的英尺尺寸，如 12 或 12.5。')
      return
    }
    setError(null)
    if (Math.abs(n - value) > 1e-6) onCommit(n)
  }
  return (
    <Field>
      <FieldLabel htmlFor={id} className="text-xs">
        {label}
      </FieldLabel>
      <Input
        id={id}
        inputMode="decimal"
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
          if (e.key === 'Escape') setText(value.toFixed(2).replace(/\.?0+$/, ''))
        }}
        className="h-8"
      />
      {error && <FieldDescription className="text-danger-600">{error}</FieldDescription>}
    </Field>
  )
}
