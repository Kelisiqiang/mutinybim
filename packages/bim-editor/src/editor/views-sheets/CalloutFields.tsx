'use client'

import { useState } from 'react'
import { ExternalLink, Pencil, PenTool, RotateCcw, Trash2 } from 'lucide-react'
import { STANDARD_SCALES, calloutHead, documentIndex, type CalloutSpec, type DrawingItem, type ModelState, type ViewElement } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '../../ui/empty'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'

/** Views a callout can refer to: plans, sections and detail views, other than the one it is drawn in. */
export function calloutTargets(model: ModelState, ownerId: string): ViewElement[] {
  return documentIndex(model)
    .views.filter((v) => v.id !== ownerId && v.viewType !== 'schedule' && v.viewType !== 'three_d')
    .sort((a, b) => a.name.localeCompare(b.name))
}

function placedText(model: ModelState, view: ViewElement): string {
  const head = calloutHead(model, { viewId: view.id })
  return head.resolved ? `${view.name}（视图 ${head.top} 在图纸 ${head.bottom} 上）` : `${view.name}（尚未放置到图纸上）`
}

function ViewPicker({ model, ownerId, value, onChange, disabled }: { model: ModelState; ownerId: string; value: string; onChange: (viewId: string) => void; disabled?: boolean }) {
  const views = calloutTargets(model, ownerId)
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id="callout-view" size="sm" data-testid="callout-view-select">
        <SelectValue placeholder="选择放大视图" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {views.map((v) => (
            <SelectItem key={v.id} value={v.id}>
              {placedText(model, v)}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

export interface EnlargedPlanDialogInput {
  readonly name: string
  readonly scale: number
  readonly label?: string
}

interface DialogProps {
  readonly model: ModelState
  readonly ownerId: string
  readonly open: boolean
  readonly onCancel: () => void
  readonly onPlace: (spec: CalloutSpec) => void
  /** Revit-style one-step enlarged plan creation (cropped plan view + live callout). */
  readonly onCreateEnlarged?: (input: EnlargedPlanDialogInput) => void
}

/**
 * After the callout box is dragged: create a new cropped enlarged plan at a
 * larger scale (Revit default on floor/ceiling plans) OR reference an existing
 * view ("Reference other view"). Esc or Cancel saves nothing.
 */
export function CalloutViewDialog({ model, ownerId, open, onCancel, onPlace, onCreateEnlarged }: DialogProps) {
  const owner = model.elements[ownerId]
  const canCreateEnlarged = Boolean(onCreateEnlarged && owner?.kind === 'view' && (owner.viewType === 'floor_plan' || owner.viewType === 'ceiling_plan'))
  const parentScale = owner?.kind === 'view' ? (owner.props?.scale ?? 96) : 96
  const defaultScale = parentScale <= 48 ? 24 : 48
  const defaultName = owner?.kind === 'view' ? `放大 ${owner.name}` : '放大平面图'

  const [mode, setMode] = useState<'create' | 'reference'>(canCreateEnlarged ? 'create' : 'reference')
  const [name, setName] = useState(defaultName)
  const [scale, setScale] = useState(defaultScale)
  const [viewId, setViewId] = useState('')
  const [label, setLabel] = useState('')

  const views = calloutTargets(model, ownerId)
  const picked = views.find((v) => v.id === viewId)
  const reason =
    mode === 'create'
      ? !name.trim()
        ? '请为放大平面图命名。'
        : null
      : views.length === 0
        ? '没有其他平面图、剖面图、立面图或详图视图可供引用。请先创建视图，或创建放大平面图。'
        : !picked
          ? '请选择此详图所引用的视图。'
          : null

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent data-testid="callout-dialog" className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>详图</DialogTitle>
          <DialogDescription>详图头显示视图的编号及其所在图纸，视图移至其他图纸时会自动更新。</DialogDescription>
        </DialogHeader>
        {canCreateEnlarged && (
          <div className="flex gap-2" role="tablist" aria-label="详图模式">
            <Button type="button" size="sm" variant={mode === 'create' ? 'default' : 'outline'} onClick={() => setMode('create')} data-testid="callout-mode-create">
              创建放大平面图
            </Button>
            <Button type="button" size="sm" variant={mode === 'reference' ? 'default' : 'outline'} onClick={() => setMode('reference')} data-testid="callout-mode-reference">
              引用现有视图
            </Button>
          </div>
        )}
        {mode === 'create' && canCreateEnlarged ? (
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor="callout-enlarged-name">放大平面图名称</FieldLabel>
              <Input id="callout-enlarged-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} data-testid="callout-enlarged-name" />
              <FieldDescription>在同一楼层上为此框创建裁剪后的平面图视图，并将此详图链接到该视图。</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="callout-enlarged-scale">比例</FieldLabel>
              <Select value={String(scale)} onValueChange={(v) => setScale(Number(v))}>
                <SelectTrigger id="callout-enlarged-scale" size="sm" data-testid="callout-enlarged-scale">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {STANDARD_SCALES.map((s) => (
                      <SelectItem key={s.scale} value={String(s.scale)}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="callout-label">详图头标签（可选）</FieldLabel>
              <Input id="callout-label" value={label} maxLength={12} placeholder="EEP" onChange={(e) => setLabel(e.target.value)} data-testid="callout-label" />
              <FieldDescription>留空时，详图头显示其所在图纸上的视图编号。</FieldDescription>
            </Field>
          </FieldGroup>
        ) : views.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>没有可引用的视图</EmptyTitle>
              <EmptyDescription>请先创建放大平面图、剖面图、立面图或详图视图（视图 → 新建视图），然后再绘制详图。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor="callout-view">引用</FieldLabel>
              <ViewPicker model={model} ownerId={ownerId} value={viewId} onChange={setViewId} />
            </Field>
            <Field>
              <FieldLabel htmlFor="callout-label">详图头标签（可选）</FieldLabel>
              <Input id="callout-label" value={label} maxLength={12} placeholder="EEP" onChange={(e) => setLabel(e.target.value)} data-testid="callout-label" />
              <FieldDescription>留空时，详图头显示其所在图纸上的视图编号。</FieldDescription>
            </Field>
          </FieldGroup>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            取消
          </Button>
          <Button
            disabled={reason !== null}
            title={reason ?? undefined}
            onClick={() => {
              if (mode === 'create' && canCreateEnlarged && onCreateEnlarged) {
                onCreateEnlarged({ name: name.trim(), scale, ...(label.trim() ? { label: label.trim() } : {}) })
              } else if (picked) {
                onPlace({ viewId: picked.id, ...(label.trim() ? { label: label.trim() } : {}) })
              }
            }}
            data-testid="callout-place"
          >
            {mode === 'create' && canCreateEnlarged ? '创建放大平面图' : '放置详图'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface PropsPanel {
  readonly item: DrawingItem
  readonly model: ModelState
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly onChange: (spec: CalloutSpec) => void
  readonly onOpenView: (viewId: string) => void
  readonly onEditBoundary?: () => void
  readonly onSketchBoundary?: () => void
  readonly onResetRectangle?: () => void
  readonly onDelete: () => void
}

/** A selected callout: what it refers to, its boundary mode (rectangle or P-line), and what its head reads right now. */
export function CalloutProperties({ item, model, canEdit, blockedReason, onChange, onOpenView, onEditBoundary, onSketchBoundary, onResetRectangle, onDelete }: PropsPanel) {
  const spec = item.callout
  if (!spec) return null
  const head = calloutHead(model, spec)
  const target = model.elements[spec.viewId]
  const isPolygon = Boolean(spec.boundary && spec.boundary.length >= 3)
  return (
    <FieldGroup className="gap-3" data-testid="callout-properties">
      <Field>
        <div className="flex items-center justify-between gap-2">
          <FieldLabel>详图头显示</FieldLabel>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-mono text-muted-foreground" data-testid="callout-boundary-kind">
            {isPolygon ? `P 线（${spec.boundary!.length} 个角点）` : '矩形'}
          </span>
        </div>
        <p className="text-sm" data-testid="callout-head">
          {head.top} / {head.bottom}
        </p>
        <FieldDescription>
          {head.resolved
            ? `${head.viewName} 在图纸 ${head.bottom} 上。在图纸上直接拖动边/角点可实时更新放大视图的裁剪范围。`
            : head.viewName
              ? `${head.viewName} 尚未放到任何图纸上：在此之前详图头显示 — 。`
              : '它所引用的视图已被删除，请另选一个。'}
        </FieldDescription>
      </Field>
      {canEdit && (onEditBoundary || onSketchBoundary) && (
        <div className="flex flex-col gap-1.5">
          {onEditBoundary && (
            <Button variant="outline" size="sm" className="w-full justify-start" onClick={onEditBoundary} data-testid="callout-edit-boundary">
              <Pencil data-icon="inline-start" />
              编辑边界（P 线）
            </Button>
          )}
          {onSketchBoundary && (
            <Button variant="outline" size="sm" className="w-full justify-start" onClick={onSketchBoundary} data-testid="callout-sketch-boundary">
              <PenTool data-icon="inline-start" />
              绘制新 P 线形状
            </Button>
          )}
          {isPolygon && onResetRectangle && (
            <Button variant="ghost" size="sm" className="w-full justify-start" onClick={onResetRectangle} data-testid="callout-reset-rect">
              <RotateCcw data-icon="inline-start" />
              重置为矩形
            </Button>
          )}
        </div>
      )}
      <Field orientation="horizontal">
        <Checkbox
          id="callout-show-label"
          checked={spec.showLabel !== false}
          disabled={!canEdit}
          onCheckedChange={(v) => onChange({ ...spec, showLabel: v === true })}
          data-testid="callout-show-label"
        />
        <FieldLabel htmlFor="callout-show-label" className="font-normal">
          在气泡旁显示视图名称
        </FieldLabel>
      </Field>
      <Field>
        <FieldLabel htmlFor="callout-view">引用</FieldLabel>
        <ViewPicker model={model} ownerId={item.ownerId} value={target?.kind === 'view' && !target.deleted ? spec.viewId : ''} onChange={(viewId) => onChange({ ...spec, viewId })} disabled={!canEdit} />
        {!canEdit && <FieldDescription>{blockedReason}</FieldDescription>}
      </Field>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={target?.kind !== 'view' || target.deleted === true} onClick={() => onOpenView(spec.viewId)} data-testid="callout-open-view">
          <ExternalLink data-icon="inline-start" />
          打开视图
        </Button>
        <Button variant="outline" size="sm" disabled={!canEdit} title={canEdit ? undefined : blockedReason} onClick={onDelete}>
          <Trash2 data-icon="inline-start" />
          删除
        </Button>
      </div>
    </FieldGroup>
  )
}
