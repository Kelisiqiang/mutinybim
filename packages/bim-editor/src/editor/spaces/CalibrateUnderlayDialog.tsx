'use client'

import { useEffect, useRef, useState } from 'react'
import { parseDrawingScale, type Command, type DrawingUnderlay, type Vec2 } from '@permitzip/bim-kernel'
import { parseToSI, PROFILE_US_FEET_INCHES } from '@permitzip/bim-units'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldError, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Skeleton } from '../../ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../ui/tabs'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { useUnderlayPageFrom } from './use-underlays'
import type { UnderlayPageInfo } from '../../contracts/bim/underlays/formats'

interface Props {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly projectId: string
  readonly underlay: DrawingUnderlay | null
  /** Where the first picked point lands in the model (the plan's centre, or the model origin). */
  readonly modelAt: Vec2
  readonly submit: (command: Command, undoLabel: string) => string | null
  readonly verifiedPage?: { readonly value: UnderlayPageInfo; readonly digest: string }
}

/** A typed distance in feet and inches (24'-0", 24', 288") as millimetres, or why not. */
export function distanceMm(text: string): number | string {
  if (text.trim() === '') return '请输入两点之间的实际距离，例如 24\'-0"。'
  try {
    const mm = parseToSI(text, 'length', PROFILE_US_FEET_INCHES) * 1000
    return mm > 0 ? mm : '距离必须大于零。'
  } catch (err) {
    console.error('[CalibrateUnderlayDialog] reading the distance failed', { text, err })
    return `"${text}" 无法识别为长度。请尝试 24'-0" 或 7.3 m。`
  }
}

/**
 * Set a drawing's scale (F3): pick two points on the page that are a known
 * distance apart (both ends of a dimension string) and type that distance, or
 * type the printed scale. Until then tracing over it is off, and the panel
 * says so.
 */
export function CalibrateUnderlayDialog({ open, onOpenChange, projectId, underlay, modelAt, submit, verifiedPage }: Props) {
  const { page: loaded } = useUnderlayPageFrom(useEditorHost().data.underlays, projectId, open && !verifiedPage ? underlay : null)
  const page = verifiedPage ? { state: 'ready' as const, value: verifiedPage.value } : loaded
  const [points, setPoints] = useState<Vec2[]>([])
  const [distance, setDistance] = useState('')
  const [scale, setScale] = useState(`1/8" = 1'-0"`)
  const [tab, setTab] = useState<'points' | 'scale'>('points')
  const [refusal, setRefusal] = useState<string | null>(null)
  const imgRef = useRef<HTMLImageElement>(null)

  useEffect(() => {
    if (open) {
      setPoints([])
      setDistance('')
      setRefusal(null)
    }
  }, [open, underlay?.id])

  if (!underlay || !page) return null
  const ready = page.state === 'ready' ? page.value : null

  const pick = (e: React.MouseEvent<HTMLImageElement>) => {
    const img = imgRef.current
    if (!img || !ready) return
    const box = img.getBoundingClientRect()
    const u = (e.clientX - box.left) / box.width
    const v = (e.clientY - box.top) / box.height
    // Source units: page points (or pixels) from the bottom-left, y up.
    const p = { x: u * ready.width, y: (1 - v) * ready.height }
    setPoints((prev) => (prev.length >= 2 ? [p] : [...prev, p]))
  }

  const parsedDistance = distanceMm(distance)
  const pointsReason = points.length < 2 ? `请在图纸上点击${points.length === 0 ? '两个点' : '第二个点'}。` : typeof parsedDistance === 'string' ? parsedDistance : null
  const scaleReason = parseDrawingScale(scale) === null ? '按图纸上标注的比例填写，例如 1/8" = 1\'-0" 或 1:100。' : null
  const reason = underlay.locked ? `${underlay.source.name} 已锁定。请在"空间"面板中解锁后才能修改其比例。` : tab === 'points' ? pointsReason : scaleReason

  const save = () => {
    if (reason) return
    const calibration: Extract<Command, { type: 'calibrate_underlay' }>['calibration'] =
      tab === 'points' && points[0] && points[1] && typeof parsedDistance === 'number' ? { method: 'two_points', a: points[0], b: points[1], distanceMm: parsedDistance } : { method: 'stated_scale', scale }
    const refused = submit({ type: 'calibrate_underlay', underlayId: underlay.id, calibration, ...(verifiedPage ? { expectedDigest: verifiedPage.digest } : {}), ...(underlay.calibration ? {} : { modelAt }) }, '设置图纸比例')
    if (refused) {
      setRefusal(refused)
      return
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl" data-testid="calibrate-underlay-dialog">
        <DialogHeader>
          <DialogTitle>设置 {underlay.source.name} 的比例</DialogTitle>
          <DialogDescription>在未设置比例前，描图保持关闭，这样空间才能得到正确的尺寸。</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={(v) => setTab(v === 'scale' ? 'scale' : 'points')}>
          <TabsList>
            <TabsTrigger value="points">两点加距离</TabsTrigger>
            <TabsTrigger value="scale" disabled={underlay.source.format !== 'pdf'} title={underlay.source.format !== 'pdf' ? '图片没有印刷尺寸；请使用两点法。' : undefined}>
              印刷比例
            </TabsTrigger>
          </TabsList>
          <TabsContent value="points" className="flex flex-col gap-3">
            {page.state === 'loading' ? (
              <Skeleton className="h-80" aria-busy="true" />
            ) : page.state === 'error' ? (
              <Alert variant="destructive">
                <AlertTitle>图纸加载失败</AlertTitle>
                <AlertDescription>{page.message}</AlertDescription>
              </Alert>
            ) : (
              <div className="relative max-h-[50vh] overflow-auto rounded border">
                {/* eslint-disable-next-line @next/next/no-img-element -- a served page picture, sized by the dialog */}
                <img ref={imgRef} src={page.value.imageUrl} alt={`${underlay.source.name}, page ${underlay.source.page ?? 1}`} className="block w-full cursor-crosshair select-none" onClick={pick} draggable={false} data-testid="calibrate-page" />
                <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${page.value.width} ${page.value.height}`} preserveAspectRatio="none">
                  {points.map((p, i) => (
                    <circle key={i} cx={p.x} cy={page.value.height - p.y} r={Math.max(page.value.width, page.value.height) / 250} fill="var(--mutiny-selection)" />
                  ))}
                  {points[0] && points[1] ? <line x1={points[0].x} y1={page.value.height - points[0].y} x2={points[1].x} y2={page.value.height - points[1].y} stroke="var(--mutiny-selection)" strokeWidth={Math.max(page.value.width, page.value.height) / 600} /> : null}
                </svg>
              </div>
            )}
            <Field data-invalid={points.length >= 2 && typeof parsedDistance === 'string' && distance !== ''}>
              <FieldLabel htmlFor="calibrate-distance">两点之间的实际距离</FieldLabel>
              <Input id="calibrate-distance" placeholder={`24'-0"`} value={distance} onChange={(e) => setDistance(e.target.value)} className="w-40" data-testid="calibrate-distance" />
              <FieldDescription>{points.length < 2 ? `已选 ${points.length} 个点，共需 2 个。标注线两端为佳。` : '再次点击可重新开始。'}</FieldDescription>
              {points.length >= 2 && distance !== '' && typeof parsedDistance === 'string' ? <FieldError>{parsedDistance}</FieldError> : null}
            </Field>
          </TabsContent>
          <TabsContent value="scale">
            <Field data-invalid={scaleReason !== null}>
              <FieldLabel htmlFor="calibrate-scale">图纸上印刷的比例</FieldLabel>
              <Input id="calibrate-scale" value={scale} onChange={(e) => setScale(e.target.value)} className="w-48" data-testid="calibrate-scale" />
              <FieldDescription>仅当 PDF 保持原始图纸尺寸（未缩放以适配页面）时才准确。如不确定，请使用两点法。</FieldDescription>
              {scaleReason ? <FieldError>{scaleReason}</FieldError> : null}
            </Field>
          </TabsContent>
        </Tabs>
        {refusal ? (
          <Alert variant="destructive" data-testid="calibrate-refusal">
            <AlertTitle>比例未设置成功</AlertTitle>
            <AlertDescription>{refusal}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter className="items-center">
          {reason ? <span className="mr-auto text-xs text-muted-foreground" data-testid="calibrate-reason">{reason}</span> : null}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={save} disabled={reason !== null} title={reason ?? undefined} data-testid="calibrate-save">
            设置比例
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
