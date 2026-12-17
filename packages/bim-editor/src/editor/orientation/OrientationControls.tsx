'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, ChevronDown, Footprints, Home, LayoutTemplate, Scan } from 'lucide-react'
import type { ModelViewer3D } from '@permitzip/bim-viewer-3d'
import {
  isElevationSide,
  PROJECTIONS,
  squareOnSide,
  type ElevationSide,
  type Projection,
  type Side,
} from '@permitzip/bim-viewer-3d/light'
import { Button } from '../../ui/button'
import { cn } from '../../ui/cn'
import { Slider } from '../../ui/slider'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '../../ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import { PROJECTION_SHORTCUT } from '../building-model-ribbon'
import { OrientationBall } from './OrientationBall'

const RAD_TO_DEG = 180 / Math.PI
/** Keys that adjust a slider thumb; stop them from bubbling to the menu's roving focus or the window's geometry nudge, while leaving Escape and Tab alone. */
const SLIDER_ADJUST_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])

interface Props {
  readonly viewer: Pick<ModelViewer3D, 'orientation' | 'onCameraChange' | 'orientTo' | 'orbitBy' | 'frame' | 'camera3dState' | 'setFovDeg' | 'walking' | 'setWalk' | 'onWalkChange' | 'walkSpeed' | 'setWalkSpeed' | 'onWalkSpeedChange'> &
    Partial<Pick<ModelViewer3D, 'gameWalking' | 'setGameWalk' | 'onGameWalkChange'>>
  /** Space to leave on the right (the properties panel), px. */
  readonly rightInset: number
  readonly canCreateViews: boolean
  readonly blockedReason: string
  readonly onCreatePlan: () => void
  readonly onCreateElevation: (side: ElevationSide) => void
  /** Degrees clockwise from plan north to true north: the compass dial's N points there. */
  readonly trueNorthDeg: number
  readonly projection: Projection
  readonly onProjectionChange: (projection: Projection) => void
  readonly onCameraTools?: () => void
  readonly cameraToolsOpen?: boolean
  /** Saved 3D & walkthrough views for one-click jump right from the 3D orientation menu. */
  readonly saved3dViews?: ReadonlyArray<{ readonly id: string; readonly name: string; readonly realistic?: boolean }>
  readonly onOpen3dView?: (viewId: string) => void
  /** Smart Walk toggle (drops you onto a floor/room when zoomed out, or starts Game Walk immediately at eye level). */
  readonly walkDropActive?: boolean
  readonly onWalkToggle?: () => void
}

export const PROJECTION_LABEL: Record<Projection, string> = { perspective: '透视图', orthographic: '正交图' }
export const otherProjection = (p: Projection): Projection => (p === 'orthographic' ? 'perspective' : 'orthographic')

/**
 * Orientation controls for the 3D view, top right: the orientation ball, then a
 * flat toolbar with Home, the Walk switch, the projection switch, a compass
 * dial whose N is true north, and a concise options menu (saved 3D walkthroughs,
 * projection, FOV, and plan/elevation creation).
 */
export function OrientationControls({ viewer, rightInset, canCreateViews, blockedReason, onCreatePlan, onCreateElevation, trueNorthDeg, projection, onProjectionChange, onCameraTools, cameraToolsOpen, saved3dViews, onOpen3dView, walkDropActive = false, onWalkToggle }: Props) {
  const dialRef = useRef<HTMLSpanElement | null>(null)
  const [squareOn, setSquareOn] = useState<Side | null>(null)
  const [available, setAvailable] = useState(true)
  /** Lens angle the menu shows; re-read whenever the menu opens, so a saved view's camera shows through. */
  const [fovDeg, setFovDeg] = useState(() => viewer.camera3dState()?.fovDeg ?? 45)
  /** Whether the walk holds: pressed while W A S D walk the camera (it also starts from the keyboard, so the viewer is the one to ask). */
  const [walking, setWalking] = useState(() => viewer.walking())
  const [gameWalking, setGameWalking] = useState(() => viewer.gameWalking?.() ?? false)
  /** The walk's pace, as the slider shows it (the wheel turns it too, so the viewer is the one to ask). */
  const [speed, setSpeed] = useState(() => viewer.walkSpeed())

  useEffect(() => viewer.onWalkChange(setWalking), [viewer])
  useEffect(() => viewer.onGameWalkChange?.(setGameWalking) ?? undefined, [viewer])
  useEffect(() => viewer.onWalkSpeedChange(setSpeed), [viewer])
  const anyWalking = walking || gameWalking

  const follow = useCallback(() => {
    const o = viewer.orientation()
    setAvailable(o !== null)
    if (!o) return
    // Facing north (camera on the south side) puts plan north up; turning to face west puts it on the right.
    if (dialRef.current) dialRef.current.style.transform = `rotate(${(o.azimuth * RAD_TO_DEG + trueNorthDeg).toFixed(2)}deg)`
    setSquareOn(squareOnSide(o))
  }, [viewer, trueNorthDeg])

  useEffect(() => {
    let frame = 0
    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        follow()
      })
    }
    schedule()
    const off = viewer.onCameraChange(schedule)
    return () => {
      off()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [viewer, follow])

  if (!available) return null

  const onTop = squareOn === 'top'
  const side = isElevationSide(squareOn) ? squareOn : null

  return (
    <div
      // Only the ball and the toolbar take the pointer; the space around them is the canvas.
      // Sit above the CameraTools playback overlay (z-20) so clicking Walk/Home/Ortho hands off cleanly.
      className="pointer-events-none absolute top-3 z-30 flex flex-col items-center gap-1.5 *:pointer-events-auto"
      style={{ right: rightInset + 12 }}
      data-testid="orientation-controls"
      data-square-on={squareOn ?? ''}
      data-projection={projection}
      data-walking={anyWalking ? 'true' : 'false'}
    >
      <OrientationBall viewer={viewer} />
      <div className="flex items-center gap-1 rounded-md border bg-background/95 p-0.5 shadow-sm" role="toolbar" aria-label="视图方向">
        {onCameraTools && <Tooltip>
          <TooltipTrigger asChild>
            <Button variant={cameraToolsOpen ? 'secondary' : 'ghost'} size="icon-sm" aria-label="相机工具" aria-expanded={cameraToolsOpen} onClick={onCameraTools}><Camera /></Button>
          </TooltipTrigger>
          <TooltipContent>相机工具</TooltipContent>
        </Tooltip>}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="主视图" data-testid="orientation-home" onClick={() => void viewer.frame().catch((err: unknown) => console.error('[OrientationControls] home failed', err))}>
              <Home />
            </Button>
          </TooltipTrigger>
          <TooltipContent>主视图：从东南方向看全模型（F）</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <span>
              <Button
                variant={anyWalking || walkDropActive ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 gap-1 px-2 text-[11px] font-medium"
                disabled={!onWalkToggle && projection === 'orthographic'}
                aria-label="巡视模型"
                aria-pressed={anyWalking || walkDropActive}
                data-testid="orientation-walk"
                onClick={(e) => {
                  if (onWalkToggle) {
                    onWalkToggle()
                  } else if (viewer.setGameWalk) {
                    if (walking) viewer.setWalk(false)
                    viewer.setGameWalk(!gameWalking)
                  } else {
                    viewer.setWalk(!walking)
                  }
                  // The keyboard belongs to the walk now: Space must not press this button again.
                  e.currentTarget.blur()
                }}
              >
                <Footprints className="size-3.5" />
                <span>{walkDropActive ? '落点…' : anyWalking ? '退出' : '巡视'}</span>
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {!onWalkToggle && projection === 'orthographic'
              ? `巡视模式需要透视投影。请切换到透视（${PROJECTION_SHORTCUT}）后巡视。`
              : walkDropActive
                ? '点击任意楼层或房间，以视线高度进入（Esc 取消）'
                : anyWalking
                  ? '第一人称巡视已启用：WASD 移动，点击视口环顾，Shift 奔跑，Esc 停止。'
                  : '第一人称巡视：将你以视线高度带到任意楼层或房间，支持 WASD + 鼠标环顾、楼梯与墙体碰撞'}
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-1.5 text-[11px] font-medium"
              aria-label={`${PROJECTION_LABEL[projection]}。切换到${PROJECTION_LABEL[otherProjection(projection)]}`}
              data-testid="orientation-projection-toggle"
              onClick={() => onProjectionChange(otherProjection(projection))}
            >
              {projection === 'orthographic' ? '正交' : '透视'}
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {PROJECTION_LABEL[projection]}。切换到{PROJECTION_LABEL[otherProjection(projection)]}（{PROJECTION_SHORTCUT}）
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              role="img"
              tabIndex={0}
              aria-label={`罗盘。真北相对图纸北顺时针 ${trueNorthDeg}°。`}
              data-testid="compass-dial"
              data-true-north={trueNorthDeg}
              className="relative flex size-7 items-center justify-center rounded-full border border-muted-foreground/40 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span ref={dialRef} aria-hidden className="absolute inset-0 flex flex-col items-center pt-px">
                <span className="text-[8px] font-bold leading-none text-danger-600">N</span>
                <span className="mt-px h-2 w-0.5 rounded-full bg-danger-600" />
              </span>
            </span>
          </TooltipTrigger>
          <TooltipContent>真北相对图纸北顺时针 {trueNorthDeg}°。请在「管理 › 真北」中设置。</TooltipContent>
        </Tooltip>
        <DropdownMenu onOpenChange={(open) => {
          if (!open) return
          const camera = viewer.camera3dState()
          if (camera) setFovDeg(camera.fovDeg)
        }}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="视图方向选项">
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 max-h-[75vh] overflow-y-auto">
            {saved3dViews && saved3dViews.length > 0 && onOpen3dView && (
              <>
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">3D 漫游与视图</DropdownMenuLabel>
                <DropdownMenuGroup>
                  {saved3dViews.map((v) => (
                    <DropdownMenuItem key={v.id} onSelect={() => onOpen3dView(v.id)} data-testid={`orientation-3d-view-${v.id}`}>
                      <span className="truncate">{v.name}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">投影</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={projection}
              onValueChange={(v) => {
                const picked = PROJECTIONS.find((p) => p === v)
                if (picked) onProjectionChange(picked)
              }}
            >
              {PROJECTIONS.map((p) => (
                <DropdownMenuRadioItem key={p} value={p} data-testid={`orientation-projection-${p}`}>
                  {PROJECTION_LABEL[p]}
                  {p !== projection && <DropdownMenuShortcut>{PROJECTION_SHORTCUT}</DropdownMenuShortcut>}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            {/* A plain row, not a menu item: dragging the slider must not close the menu. */}
            <div
              className="px-2 py-1.5"
              data-testid="orientation-fov"
              onKeyDown={(e) => {
                if (SLIDER_ADJUST_KEYS.has(e.key)) e.stopPropagation()
              }}
            >
              <div className={cn('flex items-center justify-between gap-2 pb-1.5', projection === 'orthographic' && 'opacity-60')}>
                <span
                  className="text-xs font-normal text-muted-foreground"
                  title="透视相机的镜头角度。正交视图不受影响，直到切换回透视模式。"
                >
                  视场角
                </span>
                <span className="font-mono text-xs text-muted-foreground">{Math.round(fovDeg)}&deg;</span>
              </div>
              <Slider
                value={[fovDeg]}
                min={5}
                max={120}
                step={1}
                disabled={projection === 'orthographic'}
                aria-label="视场角（度数）"
                onValueChange={(values) => {
                  const next = values[0]
                  if (next === undefined) return
                  setFovDeg(next)
                  viewer.setFovDeg(next, { settle: false })
                }}
                onValueCommit={(values) => {
                  const next = values[0]
                  if (next === undefined) return
                  viewer.setFovDeg(next, { settle: true })
                }}
              />
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem disabled={!canCreateViews || !onTop} onSelect={onCreatePlan}>
                <LayoutTemplate data-icon="inline-start" />
                {canCreateViews ? (onTop ? '从此处创建平面图' : '请先切换到 Top，再从此处创建平面图') : blockedReason}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!canCreateViews || !side} onSelect={() => side && onCreateElevation(side)}>
                <Scan data-icon="inline-start" />
                {canCreateViews ? (side ? `从此处创建${side}立面图` : '请先切换到某一侧，再从此处创建立面图') : blockedReason}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {/* Only while walking: the pace, as a multiple of the distance-led speed. The slider works in log terms, so its middle is 100% and every step feels the same. */}
      {anyWalking && (
        <div
          className="w-44 rounded-md border bg-background/95 p-1.5 shadow-sm"
          data-testid="orientation-walk-speed"
          onKeyDown={(e) => {
            if (SLIDER_ADJUST_KEYS.has(e.key)) e.stopPropagation()
          }}
        >
          <div className="flex items-center justify-between gap-2 pb-1">
            <span className="text-xs font-normal text-muted-foreground">巡视速度</span>
            <span className="font-mono text-xs text-muted-foreground">{Math.round(speed * 100)}%</span>
          </div>
          <Slider
            value={[Math.log10(speed)]}
            min={-1}
            max={1}
            step={0.05}
            aria-label="巡视速度"
            onValueChange={(values) => {
              const next = values[0]
              if (next === undefined) return
              viewer.setWalkSpeed(Math.pow(10, next))
            }}
          />
        </div>
      )}
      {(onTop || side) && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>
              <Button
                size="sm"
                variant="outline"
                className="bg-background/95 shadow-sm"
                disabled={!canCreateViews}
                data-testid="orientation-create-from-here"
                onClick={() => (onTop ? onCreatePlan() : side && onCreateElevation(side))}
              >
                {onTop ? <LayoutTemplate data-icon="inline-start" /> : <Scan data-icon="inline-start" />}
                {onTop ? '从此处创建平面图' : `${side ? side.charAt(0).toUpperCase() + side.slice(1) : ''}立面图`}
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>{canCreateViews ? (onTop ? '为此楼层保存一个平面图视图' : '将此侧保存为立面视图（模型外的剖面）') : blockedReason}</TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}
