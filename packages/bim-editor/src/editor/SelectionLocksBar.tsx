'use client'

import { useEffect, useState, type ReactNode } from 'react'
import {
  TOOLBAR_LOCKABLE_CATEGORIES,
  VIEW_CATEGORY_LABELS,
  VIEW_MARKER_LOCK_LABELS,
  type LockableCategory,
  type ViewCategory,
  type ViewMarkerLockCategory,
} from '@permitzip/bim-kernel'
import { Button } from '@permitzip/bim-ui'
import type { SceneLightingPreset } from '@permitzip/bim-viewer-3d'
import { BatteryCharging, Check, ChevronDown, Download, Eye, Grid2x2, Lock, Moon, Sparkles, Sun, Sunrise, Sunset, Unlock } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu'
import { toggleSelectionLock, useSelectionLocks } from './selection-locks'
import { SNAP_GRID_OPTIONS, setSnapGridMm, snapGridLabel, useSnapGridMm } from './snap-grid'

function lockCategoryLabel(category: LockableCategory): string {
  if (category in VIEW_MARKER_LOCK_LABELS) {
    return VIEW_MARKER_LOCK_LABELS[category as ViewMarkerLockCategory]
  }
  return VIEW_CATEGORY_LABELS[category as ViewCategory] ?? category.replace(/_/g, ' ')
}

const LOCKABLE_CATEGORIES: ReadonlyArray<{ readonly id: LockableCategory; readonly label: string }> =
  TOOLBAR_LOCKABLE_CATEGORIES.map((id) => ({ id, label: lockCategoryLabel(id) }))

interface ViewerLightingControls {
  setSun(azimuthDeg: number, elevationDeg: number): void
  setShadows(enabled: boolean): void
  setRenderQuality(quality: 'draft' | 'standard' | 'high' | 'studio'): void
  getRenderQuality?: () => 'draft' | 'standard' | 'high' | 'studio'
  setLightingPreset?(preset: SceneLightingPreset): void
  exportGlb?: () => Promise<Uint8Array>
}

const LIGHTING_PRESETS: readonly {
  readonly id: SceneLightingPreset
  readonly label: string
  readonly azimuth: number
  readonly elevation: number
  readonly shadows: boolean
  readonly activeTone: boolean
}[] = [
  { id: 'morning', label: '清晨', azimuth: 55, elevation: 28, shadows: true, activeTone: false },
  { id: 'noon', label: '正午', azimuth: 135, elevation: 62, shadows: true, activeTone: false },
  { id: 'afternoon', label: '下午', azimuth: 235, elevation: 24, shadows: true, activeTone: false },
  { id: 'evening', label: '傍晚', azimuth: 268, elevation: 10, shadows: true, activeTone: true },
  { id: 'night', label: '夜晚', azimuth: 210, elevation: 48, shadows: true, activeTone: true },
  { id: 'no_shadows', label: '无阴影', azimuth: 135, elevation: 62, shadows: false, activeTone: false },
]

const QUALITY_ORDER = ['draft', 'standard', 'high', 'studio'] as const
const QUALITY_LABEL: Record<(typeof QUALITY_ORDER)[number], string> = { draft: '草稿', standard: '标准', high: '高', studio: '工作室' }

interface Props {
  readonly hasSelection: boolean
  readonly selectionLocked: boolean
  readonly canEdit: boolean
  readonly onTogglePin?: () => void
  readonly lockedCategories?: ReadonlySet<string>
  readonly onLockCategory?: (category: string, locked: boolean) => void
  readonly viewer?: ViewerLightingControls | null
  readonly lightingPreset?: SceneLightingPreset
  readonly onLightingPresetChange?: (preset: SceneLightingPreset) => void
  readonly realistic?: boolean
  readonly onToggleRealistic?: () => void
  readonly is3d?: boolean
  /** Hide legacy 3D sun/style/quality/GLB pills when unified into AtmosphereControlsPopover. */
  readonly hide3dRenderControls?: boolean
  readonly userId?: string
}

function PresetIcon({ preset }: { readonly preset: SceneLightingPreset }): ReactNode {
  if (preset === 'morning') return <Sunrise className="size-3" />
  if (preset === 'evening') return <Sunset className="size-3" />
  if (preset === 'night' || preset === 'night_blackout' || preset === 'night_blackout_90min') return <Moon className="size-3" />
  return <Sun className="size-3" />
}

/**
 * Compact Revit-style selection-lock + 3D time-of-day lighting/render-quality strip docked in the bottom status bar.
 * Uses only `@permitzip/bim-ui` controls and `--mutiny-*` theme tokens.
 */
export function SelectionLocksBar({
  hasSelection,
  selectionLocked,
  canEdit,
  onTogglePin,
  lockedCategories,
  onLockCategory,
  viewer,
  lightingPreset,
  onLightingPresetChange,
  realistic = false,
  onToggleRealistic,
  is3d = false,
  hide3dRenderControls = false,
  userId,
}: Props): ReactNode {
  const locks = useSelectionLocks()
  const snapGridMm = useSnapGridMm(userId)
  const snapLabel = snapGridLabel(snapGridMm)
  const [localPreset, setLocalPreset] = useState<SceneLightingPreset>('noon')
  const [quality, setQuality] = useState<'draft' | 'standard' | 'high' | 'studio'>(() => viewer?.getRenderQuality?.() ?? 'standard')
  const [exportingGlb, setExportingGlb] = useState(false)

  useEffect(() => {
    const current = viewer?.getRenderQuality?.()
    if (current) setQuality(current)
  }, [viewer])

  const currentPreset = lightingPreset ?? localPreset
  const isEmergencyMode = currentPreset === 'night_blackout' || currentPreset === 'night_blackout_90min'
  const isLitMode = currentPreset === 'evening' || currentPreset === 'night' || isEmergencyMode
  const baseTimePreset: SceneLightingPreset = isEmergencyMode ? 'night' : currentPreset
  const presetEntry = LIGHTING_PRESETS.find((p) => p.id === baseTimePreset) ?? LIGHTING_PRESETS[1]!

  const applyPreset = (nextId: SceneLightingPreset) => {
    setLocalPreset(nextId)
    if (onLightingPresetChange) {
      onLightingPresetChange(nextId)
    } else if (viewer?.setLightingPreset) {
      viewer.setLightingPreset(nextId)
    } else {
      const entry = LIGHTING_PRESETS.find((p) => p.id === nextId) ?? LIGHTING_PRESETS[1]!
      viewer?.setSun(entry.azimuth, entry.elevation)
      viewer?.setShadows(entry.shadows)
    }
  }

  const cycleSun = () => {
    const idx = LIGHTING_PRESETS.findIndex((p) => p.id === baseTimePreset)
    const next = LIGHTING_PRESETS[(idx + 1) % LIGHTING_PRESETS.length]!
    applyPreset(next.id)
  }

  // Dedicated 1-click toggle between Normal lighting, Emergency Initial (0 min), and Emergency 90-Min battery derate
  const cycleEmergencyMode = () => {
    if (currentPreset === 'night_blackout') {
      applyPreset('night_blackout_90min')
    } else if (currentPreset === 'night_blackout_90min') {
      applyPreset('night')
    } else {
      applyPreset('night_blackout')
    }
  }

  const cycleQuality = () => {
    const next = QUALITY_ORDER[(QUALITY_ORDER.indexOf(quality) + 1) % QUALITY_ORDER.length]!
    setQuality(next)
    viewer?.setRenderQuality(next)
  }

  const downloadGlb = () => {
    if (!viewer?.exportGlb || exportingGlb) return
    setExportingGlb(true)
    void viewer
      .exportGlb()
      .then((bytes) => {
        const blob = new Blob([new Uint8Array(bytes)], { type: 'model/gltf-binary' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'mutinybim-scene.glb'
        document.body.appendChild(link)
        link.click()
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      })
      .finally(() => setExportingGlb(false))
  }

  return (
    <div
      className="ml-auto flex shrink-0 items-center gap-1"
      data-testid="selection-locks-bar"
      role="toolbar"
      aria-label="选择锁定与吸附网格"
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant={snapGridMm <= 0 ? 'default' : 'outline'}
            title={`吸附网格增量：${snapLabel}。点击更改（自由、½"、1"、3"、6"、12"）。拖动时按住 Alt 可临时自由拖动。`}
            aria-label={`吸附网格：${snapLabel}`}
            data-testid="snap-grid-trigger"
          >
            <Grid2x2 className="size-3" />
            吸附：{snapLabel}
            <ChevronDown className="size-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44" data-testid="snap-grid-menu">
          <DropdownMenuLabel className="text-xs">吸附增量</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {SNAP_GRID_OPTIONS.map((opt) => {
            const active = Math.abs(opt.mm - snapGridMm) < 0.05
            return (
              <DropdownMenuItem
                key={opt.shortLabel}
                onSelect={() => setSnapGridMm(opt.mm, userId)}
                data-testid={`snap-grid-option-${opt.shortLabel}`}
                className="flex items-center justify-between text-xs"
              >
                <span>{opt.label}</span>
                {active && <Check className="size-3 text-primary" />}
              </DropdownMenuItem>
            )
          })}
          <DropdownMenuSeparator />
          <div className="px-2 py-1 text-[11px] text-muted-foreground">拖动时按住 Alt 可自由移动。</div>
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
      <span className="px-1 text-[11px] font-medium text-muted-foreground select-none">选择：</span>
      <Button
        size="sm"
        variant={locks.rooms ? 'outline' : 'ghost'}
        onClick={() => toggleSelectionLock('rooms')}
        aria-pressed={locks.rooms}
        title={locks.rooms ? '房间与空间可选中（点击锁定）' : '房间与空间已锁定以免碍事（点击允许选中）'}
        data-testid="lock-toggle-rooms"
      >
        {locks.rooms ? <Unlock className="size-3" /> : <Lock className="size-3" />}
        房间
      </Button>
      <Button
        size="sm"
        variant={locks.locked ? 'outline' : 'ghost'}
        onClick={() => toggleSelectionLock('locked')}
        aria-pressed={locks.locked}
        title={
          locks.locked
            ? '锁定元素与锁定分类可点击（仍受移动保护）。点击使其不可选中。'
            : '锁定元素与锁定分类（如墙、网格）不可选中，以免误抓或移动。点击允许选中。'
        }
        data-testid="lock-toggle-pinned"
      >
        {locks.locked ? <Unlock className="size-3" /> : <Lock className="size-3" />}
        锁定
      </Button>
      <Button
        size="sm"
        variant={locks.links ? 'outline' : 'ghost'}
        onClick={() => toggleSelectionLock('links')}
        aria-pressed={locks.links}
        title={locks.links ? '关联模型可选中（点击忽略关联模型）' : '关联模型不可选中（点击允许选中）'}
        data-testid="lock-toggle-links"
      >
        {locks.links ? <Unlock className="size-3" /> : <Lock className="size-3" />}
        关联
      </Button>
      <Button
        size="sm"
        variant={locks.showLocked ? 'default' : 'ghost'}
        onClick={() => toggleSelectionLock('showLocked')}
        aria-pressed={locks.showLocked}
        title={locks.showLocked ? '隐藏锁定元素高亮叠加' : '在图纸上高亮每个锁定元素与锁定分类'}
        data-testid="lock-toggle-show-locked"
      >
        <Eye className="size-3" />
        显示锁定
      </Button>
      {canEdit && onLockCategory && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant={(lockedCategories?.size ?? 0) > 0 ? 'outline' : 'ghost'}
              title="锁定整个分类（如墙、网格、楼板），使其绘图时不可选中或移动"
              data-testid="lock-category-menu"
            >
              <Lock className="size-3" />
              分类{(lockedCategories?.size ?? 0) > 0 ? `（${lockedCategories!.size}）` : ''}
              <ChevronDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel className="text-xs">锁定分类（当选择：锁定关闭时不可选中）</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {LOCKABLE_CATEGORIES.map((cat) => {
              const isLocked = lockedCategories?.has(cat.id) ?? false
              return (
                <DropdownMenuItem
                  key={cat.id}
                  onSelect={(e) => {
                    e.preventDefault()
                    onLockCategory(cat.id, !isLocked)
                  }}
                  className="flex cursor-pointer items-center justify-between gap-2 text-xs"
                  data-testid={isLocked ? `unlock-cat-${cat.id}` : `lock-cat-${cat.id}`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {isLocked ? <Lock className="size-3 text-warning-600" /> : <Unlock className="size-3 text-muted-foreground/50" />}
                    <span className={isLocked ? 'font-medium' : ''}>{cat.label}</span>
                  </span>
                  <span className={isLocked ? 'text-[11px] font-medium text-warning-600' : 'text-[11px] text-muted-foreground'}>
                    {isLocked ? '已锁定' : '未锁定'}
                  </span>
                </DropdownMenuItem>
              )
            })}
            {(lockedCategories?.size ?? 0) > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="cursor-pointer justify-center text-xs text-muted-foreground"
                  onSelect={() => {
                    for (const cat of [...lockedCategories!]) onLockCategory(cat, false)
                  }}
                >
                  全部解锁
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {hasSelection && canEdit && onTogglePin && (
        <Button
          size="sm"
          variant={selectionLocked ? 'default' : 'outline'}
          onClick={onTogglePin}
          title={selectionLocked ? '解锁所选元素' : '锁定所选元素，以免被误选中或误移动'}
          data-testid="selection-pin-button"
        >
          {selectionLocked ? <Unlock className="size-3" /> : <Lock className="size-3" />}
          {selectionLocked ? '解锁' : '锁定'}
        </Button>
      )}
      {is3d && viewer && !hide3dRenderControls && (
        <>
          <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
          <Button
            size="sm"
            variant={presetEntry.activeTone ? 'default' : presetEntry.shadows ? 'outline' : 'ghost'}
            onClick={cycleSun}
            title="循环 3D 时段（清晨 / 正午 / 下午 / 傍晚灯光 / 夜晚灯光 / 无阴影）"
            data-testid="sun-preset-toggle"
          >
            <PresetIcon preset={presetEntry.id} />
            {presetEntry.label}
          </Button>
          {isLitMode && (
            <Button
              size="sm"
              variant={isEmergencyMode ? 'default' : 'outline'}
              onClick={cycleEmergencyMode}
              title={
                currentPreset === 'night_blackout'
                  ? '应急初始（0 分钟）— 应急灯按额定 emergency_lumens 亮，出口组合头开启。点击切换 90 分钟电池降额。'
                  : currentPreset === 'night_blackout_90min'
                    ? '应急 90 分钟（NFPA 101 放电末段）— 电池应急灯降额至 60%。点击恢复正常供电。'
                    : '正常供电 — 点击模拟应急停电（疏散灯仅按 emergency_lumens 点亮）'
              }
              data-testid="emergency-lighting-toggle"
            >
              <BatteryCharging className="size-3" />
              {currentPreset === 'night_blackout'
                ? '应急初始'
                : currentPreset === 'night_blackout_90min'
                  ? '应急 90 分钟'
                  : '正常'}
            </Button>
          )}
          {onToggleRealistic && (
            <Button
              size="sm"
              variant={realistic ? 'default' : 'outline'}
              onClick={onToggleRealistic}
              aria-pressed={realistic}
              title={
                realistic
                  ? '真实感 PBR 渲染已启用（物理材质、程序化纹理、物理天空、AO 与泛光）。点击切换为带边的着色视图。'
                  : '将 3D 视图切换为真实感 PBR 渲染（物理材质、程序化纹理、物理天空、AO 与泛光）'
              }
              data-testid="realistic-style-toggle"
            >
              <Eye className="size-3" />
              {realistic ? '真实感' : '着色'}
            </Button>
          )}
          <Button
            size="sm"
            variant={quality === 'high' || quality === 'studio' ? 'default' : 'ghost'}
            onClick={cycleQuality}
            title="循环 3D 渲染质量（草稿 / 标准 / 高 4K 阴影 / 工作室渐进累积）"
            data-testid="render-quality-toggle"
          >
            <Sparkles className="size-3" />
            {QUALITY_LABEL[quality]}
          </Button>
          {viewer.exportGlb && (
            <Button
              size="sm"
              variant="ghost"
              onClick={downloadGlb}
              disabled={exportingGlb}
              title="将当前 3D 场景导出为二进制 glTF 2.0（.glb），供 Blender、Unreal Engine 或 Twinmotion 使用"
              data-testid="export-glb-button"
            >
              <Download className="size-3" />
              {exportingGlb ? '导出中…' : 'GLB'}
            </Button>
          )}
        </>
      )}
    </div>
  )
}
