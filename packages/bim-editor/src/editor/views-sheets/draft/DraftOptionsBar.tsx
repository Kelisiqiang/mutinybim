'use client'

import { Check, ChevronDown, Crosshair, Magnet, Pencil, PenTool, RotateCcw, RotateCw, X } from 'lucide-react'
import { DETAIL_LINE_STYLES, HATCH_PATTERNS, REGION_TONES, SNAP_KINDS, detailLineStyleOf, type HatchPattern, type RegionTone, type SnapKind } from '@permitzip/bim-kernel'
import { Button } from '../../../ui/button'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '../../../ui/dropdown-menu'
import { Input } from '../../../ui/input'
import { Label } from '../../../ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../../../ui/select'
import { Switch } from '../../../ui/switch'
import { Toggle } from '../../../ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '../../../ui/toggle-group'
import { componentGroups, isDraftShape, type DraftPending, type DraftSettings, type ModifyParams } from './draft-input'
import { CLOSES_AT_ONCE, handKeyboardToDrawing } from '../../menu-close'

/**
 * The Draft options bar: the prompt for the next click, and the values the
 * tool in hand uses (line style, hatch, component, thickness, polygon sides;
 * a modify operation's angle, count, distance, gap or radius, Copy, Delete
 * inner segment), and the drawing aids every drawing tool shares: snaps,
 * Ortho (F8) and polar tracking. Cancel is always here. While a region's
 * boundary is being edited it carries that sketch's Finish and Cancel.
 *
 * It floats over the top of the drawing and never takes layout space, so
 * picking a tool doesn't push the sheet down (same rule as the edit-in-place
 * indicator).
 */

const SNAP_LABEL: Record<SnapKind, string> = {
  endpoint: '端点',
  midpoint: '中点',
  center: '圆心',
  quadrant: '象限点',
  tangent: '切点',
  intersection: '交点',
  perpendicular: '垂足',
  nearest: '最近点',
}
const POLAR_STEPS = [15, 30, 45, 90] as const

/** Snaps, Ortho and polar tracking: beside the drawing whichever drawing tool is in hand. */
function DrawingAids({ settings, set }: { settings: DraftSettings; set: (patch: Partial<DraftSettings>) => void }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label="绘图辅助" data-testid="draft-aids">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7" title={`点击捕捉：${settings.snaps.length > 0 ? settings.snaps.map((k) => SNAP_LABEL[k]).join('、') : '无（请启用一些）'}`} data-testid="draft-snaps">
            <Magnet data-icon="inline-start" />
            捕捉
            <ChevronDown data-icon="inline-end" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className={CLOSES_AT_ONCE} onCloseAutoFocus={handKeyboardToDrawing}>
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">点击捕捉</DropdownMenuLabel>
          <DropdownMenuGroup>
            {SNAP_KINDS.map((k) => (
              <DropdownMenuCheckboxItem
                key={k}
                checked={settings.snaps.includes(k)}
                onCheckedChange={(on) => set({ snaps: on ? [...settings.snaps.filter((x) => x !== k), k] : settings.snaps.filter((x) => x !== k) })}
                onSelect={(e) => e.preventDefault()}
                data-testid={`draft-snap-${k}`}
              >
                {SNAP_LABEL[k]}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Toggle size="sm" className="h-7" pressed={settings.ortho} onPressedChange={(ortho) => set({ ortho, ...(ortho ? { polarDeg: null } : {}) })} aria-label="正交 (F8)" title="线条与图纸保持正交 (F8)" data-testid="draft-ortho">
        <Crosshair data-icon="inline-start" />
        正交
      </Toggle>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7" title={settings.polarDeg ? `自上一点起每 ${settings.polarDeg}° 追踪` : '追踪以从上一点设定角度'} data-testid="draft-polar">
            <RotateCw data-icon="inline-start" />
            {settings.polarDeg ? `极轴 ${settings.polarDeg}°` : '极轴'}
            <ChevronDown data-icon="inline-end" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className={CLOSES_AT_ONCE} onCloseAutoFocus={handKeyboardToDrawing}>
          <DropdownMenuRadioGroup value={settings.polarDeg ? String(settings.polarDeg) : 'off'} onValueChange={(v) => { const deg = POLAR_STEPS.find((d) => String(d) === v) ?? null; set({ polarDeg: deg, ...(deg ? { ortho: false } : {}) }) }}>
            <DropdownMenuRadioItem value="off" data-testid="draft-polar-off">
              关闭
            </DropdownMenuRadioItem>
            {POLAR_STEPS.map((deg) => (
              <DropdownMenuRadioItem key={deg} value={String(deg)} data-testid={`draft-polar-${deg}`}>
                每 {deg}°
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

const HATCH_LABEL: Record<HatchPattern, string> = {
  solid: '实心填充',
  diagonal: '斜线',
  diagonal_reverse: '反向斜线',
  crosshatch: '网格线',
  horizontal: '水平线',
  vertical: '垂直线',
  dots: '点',
  concrete: '混凝土',
  earth: '土',
  insulation_rigid: '硬保温',
  masonry: '砌体 / 加气块',
  steel_section: '型钢截面',
  gravel: '碎石',
  sand: '砂 / 抹灰',
  gypsum: '石膏板',
  wood_grain: '木纹',
  metal_deck: '金属屋面板',
  roofing_membrane: '屋面卷材',
  acoustic: '吸音内衬',
}
const TONE_LABEL: Record<RegionTone, string> = {
  ink: '墨色（黑色）',
  halftone: '半调色（50%）',
  screened: '筛色（32%）',
}
const CATEGORY_LABEL: Record<string, string> = {
  insulation: '保温',
  duct: '风管',
  pipe: '管道',
  supports: '支吊架',
  valves: '阀门',
  anchors: '锚固件',
  structure: '结构',
  annotation: '注释',
}
const LINEWORK = new Set(['line', 'rect', 'arc', 'arc_radius', 'arc_tangent', 'circle', 'polyline', 'polygon', 'spline', 'region'])

/** One line style per line, the way BIM drafting views pick linework. */
function LineStylePicker({ settings, set }: { settings: DraftSettings; set: (patch: Partial<DraftSettings>) => void }) {
  const current = detailLineStyleOf({ weight: settings.weight, pattern: settings.pattern }) ?? 'medium'
  return (
    <div className="flex items-center gap-1.5">
      <Label htmlFor="draft-line-style" className="whitespace-nowrap text-xs text-muted-foreground">
        线型
      </Label>
      <Select
        value={current}
        onValueChange={(v) => {
          const style = DETAIL_LINE_STYLES.find((x) => x.id === v)
          if (style) set({ weight: style.weight, pattern: style.pattern })
        }}
      >
        <SelectTrigger id="draft-line-style" size="sm" className="h-7 min-w-32" data-testid="draft-line-style">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className={CLOSES_AT_ONCE} onCloseAutoFocus={handKeyboardToDrawing}>
          <SelectGroup>
            {DETAIL_LINE_STYLES.map((x) => (
              <SelectItem key={x.id} value={x.id}>
                {x.name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  )
}

function Check2({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <Switch id={id} checked={checked} onCheckedChange={onChange} data-testid={id} />
      <Label htmlFor={id} className="whitespace-nowrap text-xs">
        {label}
      </Label>
    </div>
  )
}

/** A region or callout boundary sketch: what to do, Finish, optional extra actions, and Cancel. */
export interface BoundarySketch {
  readonly prompt: string
  readonly onFinish: () => void
  readonly onCancel: () => void
  readonly finishLabel?: string
  readonly onSketchNew?: () => void
  readonly onResetRect?: () => void
}

/** Floating quick actions for a selected enlarged-plan callout right on the sheet/view. */
export interface CalloutSelectionActions {
  readonly isPolygon: boolean
  readonly canEdit: boolean
  readonly onEditBoundary: () => void
  readonly onSketchNew: () => void
  readonly onResetRect?: () => void
  readonly onOpenView?: () => void
}

function Choice<T extends string>({ id, label, value, options, labels, onChange }: { id: string; label: string; value: T; options: readonly T[]; labels: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <Label htmlFor={id} className="whitespace-nowrap text-xs text-muted-foreground">
        {label}
      </Label>
      <Select value={value} onValueChange={(v) => onChange(options.find((o) => o === v) ?? value)}>
        <SelectTrigger id={id} size="sm" className="h-7 min-w-24" data-testid={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className={CLOSES_AT_ONCE} onCloseAutoFocus={handKeyboardToDrawing}>
          <SelectGroup>
            {options.map((o) => (
              <SelectItem key={o} value={o}>
                {labels[o]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  )
}

function Typed({ id, label, value, width = 'w-20', onChange }: { id: string; label: string; value: string; width?: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <Label htmlFor={id} className="whitespace-nowrap text-xs text-muted-foreground">
        {label}
      </Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`h-7 ${width}`} data-testid={id} />
    </div>
  )
}

export function DraftOptionsBar({
  tool,
  settings,
  onSettings,
  pending,
  params,
  onParams,
  prompt,
  onCancel,
  sketch = null,
  calloutMode,
  onCalloutMode,
  calloutActions = null,
  className = '',
}: {
  tool: string
  settings: DraftSettings
  onSettings: (next: DraftSettings) => void
  pending: DraftPending
  params: ModifyParams
  onParams: (next: ModifyParams) => void
  prompt: string | null
  onCancel: () => void
  sketch?: BoundarySketch | null
  calloutMode?: 'rect' | 'pline'
  onCalloutMode?: (mode: 'rect' | 'pline') => void
  calloutActions?: CalloutSelectionActions | null
  /** Placement over the drawing (the bar is absolutely positioned by its parent). */
  className?: string
}) {
  const set = (patch: Partial<DraftSettings>) => onSettings({ ...settings, ...patch })
  const setP = (patch: Partial<ModifyParams>) => onParams({ ...params, ...patch })
  const op = pending?.kind === 'modify' ? pending.op : null
  const drawing = !pending && (isDraftShape(tool) || LINEWORK.has(tool))
  const isCalloutTool = !pending && tool === 'callout'
  const aids = drawing || op !== null || tool === 'dimension' || isCalloutTool
  const frame = `pointer-events-auto flex max-w-full flex-wrap items-center gap-3 rounded-md border bg-background/95 px-3 py-1.5 text-sm shadow-sm ${className}`
  if (sketch) {
    return (
      <div className={frame} data-testid="draft-options">
        <span className="font-medium" role="status" aria-live="polite" data-testid="boundary-prompt">
          {sketch.prompt}
        </span>
        {sketch.onSketchNew && (
          <Button size="sm" variant="outline" onClick={sketch.onSketchNew} data-testid="boundary-sketch-new">
            <PenTool data-icon="inline-start" />
            绘制新 P 线
          </Button>
        )}
        {sketch.onResetRect && (
          <Button size="sm" variant="outline" onClick={sketch.onResetRect} data-testid="boundary-reset-rect">
            <RotateCcw data-icon="inline-start" />
            重置矩形
          </Button>
        )}
        <Button size="sm" onClick={sketch.onFinish} data-testid="boundary-finish">
          <Check data-icon="inline-start" />
          {sketch.finishLabel ?? '完成编辑（Enter）'}
        </Button>
        <Button size="sm" variant="ghost" onClick={sketch.onCancel} data-testid="boundary-cancel">
          <X data-icon="inline-start" />
          取消（Esc）
        </Button>
      </div>
    )
  }
  if (!pending && !drawing && !prompt && !aids && !calloutActions) return null
  if (!pending && !drawing && !prompt && !aids && calloutActions) {
    return (
      <div className={frame} data-testid="draft-options">
        <span className="text-xs font-medium text-muted-foreground">{calloutActions.isPolygon ? '自定义 P 线引出标注' : '引出标注边界'}</span>
        {calloutActions.canEdit && (
          <>
            <Button size="sm" variant="outline" onClick={calloutActions.onEditBoundary} data-testid="callout-bar-edit-boundary">
              <Pencil data-icon="inline-start" />
              编辑边界（P 线）
            </Button>
            <Button size="sm" variant="outline" onClick={calloutActions.onSketchNew} data-testid="callout-bar-sketch-pline">
              <PenTool data-icon="inline-start" />
              绘制 P 线
            </Button>
            {calloutActions.isPolygon && calloutActions.onResetRect && (
              <Button size="sm" variant="ghost" onClick={calloutActions.onResetRect} data-testid="callout-bar-reset-rect">
                <RotateCcw data-icon="inline-start" />
                重置矩形
              </Button>
            )}
          </>
        )}
        {calloutActions.onOpenView && (
          <Button size="sm" variant="secondary" onClick={calloutActions.onOpenView} data-testid="callout-bar-open-view">
            打开视图
          </Button>
        )}
      </div>
    )
  }
  return (
    <div className={frame} data-testid="draft-options">
      {prompt && (
        <span className="font-medium" role="status" aria-live="polite" data-testid="draft-prompt">
          {prompt}
        </span>
      )}
      {isCalloutTool && calloutMode && onCalloutMode && (
        <ToggleGroup type="single" size="sm" variant="outline" value={calloutMode} onValueChange={(v) => v && onCalloutMode(v === 'pline' ? 'pline' : 'rect')} aria-label="引出标注形状" data-testid="callout-shape-mode">
          <ToggleGroupItem value="rect" className="h-7 px-2 text-xs" title="拖出矩形放大详图（捕捉墙体与网格）">
            矩形
          </ToggleGroupItem>
          <ToggleGroupItem value="pline" className="h-7 px-2 text-xs" title="绘制自定义 L 形或 P 线引出标注，捕捉墙体与网格">
            绘制 P 线
          </ToggleGroupItem>
        </ToggleGroup>
      )}
      {drawing && LINEWORK.has(tool) && !(tool === 'region' && settings.masking) && (
        <>
          <LineStylePicker settings={settings} set={set} />
        </>
      )}
      {drawing && tool === 'polygon' && (
        <>
          <Typed id="draft-polygon-sides" label="边数" value={settings.polygonSides} width="w-14" onChange={(polygonSides) => set({ polygonSides })} />
          <ToggleGroup type="single" size="sm" variant="outline" value={settings.polygonInscribed ? 'inscribed' : 'circumscribed'} onValueChange={(v) => v && set({ polygonInscribed: v === 'inscribed' })} aria-label="多边形贴合方式" data-testid="draft-polygon-fit">
            <ToggleGroupItem value="inscribed" className="h-7 px-2 text-xs" title="点击处为角点">
              内接
            </ToggleGroupItem>
            <ToggleGroupItem value="circumscribed" className="h-7 px-2 text-xs" title="点击处为边的中点">
              外切
            </ToggleGroupItem>
          </ToggleGroup>
        </>
      )}
      {drawing && tool === 'region' && (
        <>
          <div className="flex items-center gap-1.5">
            <Switch id="draft-masking" checked={settings.masking} onCheckedChange={(masking) => set({ masking })} data-testid="draft-masking" />
            <Label htmlFor="draft-masking" className="text-xs">
              遮罩（隐藏其下内容）
            </Label>
          </div>
          {!settings.masking && (
            <>
              <Choice id="draft-hatch" label="填充图案" value={settings.hatch} options={HATCH_PATTERNS} labels={HATCH_LABEL} onChange={(hatch) => set({ hatch })} />
              <Choice id="draft-region-tone" label="填充色调" value={settings.regionTone} options={REGION_TONES} labels={TONE_LABEL} onChange={(regionTone) => set({ regionTone })} />
            </>
          )}
        </>
      )}
      {drawing && (tool === 'component' || tool === 'repeat') && (
        <div className="flex items-center gap-1.5">
          <Label htmlFor="draft-symbol" className="whitespace-nowrap text-xs text-muted-foreground">
            构件
          </Label>
          <Select value={settings.symbolId} onValueChange={(symbolId) => set({ symbolId })}>
            <SelectTrigger id="draft-symbol" size="sm" className="h-7 min-w-40" data-testid="draft-symbol">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className={CLOSES_AT_ONCE} onCloseAutoFocus={handKeyboardToDrawing}>
              {componentGroups().map((g) => (
                <SelectGroup key={g.category}>
                  <SelectLabel>{CATEGORY_LABEL[g.category] ?? g.category}</SelectLabel>
                  {g.items.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {drawing && tool === 'batt' && <Typed id="draft-batt" label="厚度" value={settings.battThickness} onChange={(battThickness) => set({ battThickness })} />}
      {(op === 'rotate' || op === 'polar_array') && <Typed id="draft-angle" label={op === 'rotate' ? '角度（°，逆时针）' : '跨度（°）'} value={params.angle} width="w-16" onChange={(angle) => setP({ angle })} />}
      {(op === 'array' || op === 'polar_array') && <Typed id="draft-count" label="副本数（含原件）" value={params.count} width="w-14" onChange={(count) => setP({ count })} />}
      {op === 'scale' && <Typed id="draft-factor" label="比例系数" value={params.factor} width="w-14" onChange={(factor) => setP({ factor })} />}
      {op === 'offset' && (
        <>
          <ToggleGroup type="single" size="sm" variant="outline" value={params.offsetMode} onValueChange={(v) => v && setP({ offsetMode: v === 'graphical' ? 'graphical' : 'numerical' })} aria-label="偏移方式" data-testid="draft-offset-mode">
            <ToggleGroupItem value="numerical" className="h-7 px-2 text-xs" title="输入距离，然后点击一侧">
              数值
            </ToggleGroupItem>
            <ToggleGroupItem value="graphical" className="h-7 px-2 text-xs" title="点击两点以显示距离">
              图形
            </ToggleGroupItem>
          </ToggleGroup>
          {params.offsetMode === 'numerical' && <Typed id="draft-distance" label="距离" value={params.distance} onChange={(distance) => setP({ distance })} />}
          <Check2 id="draft-offset-copy" label="复制" checked={params.offsetCopy} onChange={(offsetCopy) => setP({ offsetCopy })} />
        </>
      )}
      {op === 'split' && <Check2 id="draft-delete-inner" label="删除内部线段" checked={params.deleteInner} onChange={(deleteInner) => setP({ deleteInner })} />}
      {op === 'split_gap' && <Typed id="draft-gap" label="间隙" value={params.gap} width="w-16" onChange={(gap) => setP({ gap })} />}
      {op === 'fillet_arc' && <Typed id="draft-arc-radius" label="半径" value={params.arcRadius} width="w-16" onChange={(arcRadius) => setP({ arcRadius })} />}
      {op === 'chamfer' && (
        <>
          <Typed id="draft-chamfer-d1" label="D1" value={params.chamferD1} width="w-16" onChange={(chamferD1) => setP({ chamferD1 })} />
          <Typed id="draft-chamfer-d2" label="D2" value={params.chamferD2} width="w-16" onChange={(chamferD2) => setP({ chamferD2 })} />
        </>
      )}
      {(op === 'rotate' || op === 'mirror' || op === 'mirror_pick') && (
        <div className="flex items-center gap-1.5">
          <Switch id="draft-copy" checked={params.copy} onCheckedChange={(copy) => setP({ copy })} />
          <Label htmlFor="draft-copy" className="text-xs">
            保留原件
          </Label>
        </div>
      )}
      <div className="ml-auto flex items-center gap-2">
        {aids && <DrawingAids settings={settings} set={set} />}
        {(pending || prompt) && (
          <Button size="sm" variant="ghost" onClick={onCancel} data-testid="draft-cancel">
            取消（Esc）
          </Button>
        )}
      </div>
    </div>
  )
}
