'use client'

import { useMemo, useState } from 'react'
import { Compass, RotateCcw, Ruler } from 'lucide-react'
import {
  describeWorkingAngle,
  formatSharedFt,
  modelToShared,
  normalizeWorkingAngleDeg,
  originPointPosition,
  siteWorkingAngleDeg,
  type Command,
  type OriginPoint,
  type SiteFrame,
} from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '../../ui/field'
import { Input } from '../../ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../ui/tabs'
import { MM_PER_FT } from '../placement'
import { moveOriginCommand, moveOriginLabel, type OriginMoveMode } from '../coordinates'
import { buildSiteOrientationCommand, SiteOrientationControl } from '../site/SiteOrientationControl'
import { CoordinatesDiagram } from './CoordinatesDiagram'
import { tabForPoint, type CoordinatesTab } from './coordinates-tab'
import { MoveModeChoice } from './MoveModeChoice'

export type { CoordinatesTab } from './coordinates-tab'

const TAB_LABEL: Readonly<Record<CoordinatesTab, string>> = {
  origin: '项目原点',
  site_point: '场地点',
  north: '正北',
  working_angle: '工作角度',
}

const TABS: readonly CoordinatesTab[] = ['origin', 'site_point', 'north', 'working_angle']

function isTab(value: string): value is CoordinatesTab {
  return TABS.some((t) => t === value)
}

export { tabForPoint }

const pointOfTab = (tab: CoordinatesTab): Exclude<OriginPoint, 'internal_origin'> | null => (tab === 'origin' ? 'project_base_point' : tab === 'site_point' ? 'survey_point' : null)

const ft = (mm: number) => formatSharedFt(mm)

function parseFt(value: string): number | null {
  if (value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n * MM_PER_FT : null
}

function parseDeg(value: string): number | null {
  if (value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

type PointValues = { readonly x: string; readonly y: string; readonly z: string; readonly ns: string; readonly ew: string; readonly elev: string }

function valuesOf(site: SiteFrame, point: OriginPoint): PointValues {
  const p = originPointPosition(site, point)
  const s = modelToShared(site, p)
  return { x: ft(p.x), y: ft(p.y), z: ft(p.z), ns: ft(s.northSouth), ew: ft(s.eastWest), elev: ft(s.elevation) }
}

/** The open view's working-angle facts, for the Working angle tab. */
export interface CoordinatesViewInfo {
  readonly id: string
  readonly name: string
  /** A floor or ceiling plan: it can be drawn turned to the working angle. */
  readonly isPlan: boolean
  readonly orientation: 'plan_north' | 'true_north' | 'working_angle'
  /** The view's own working angle; undefined when it uses the model's. */
  readonly ownWorkingAngleDeg: number | undefined
}

interface Props {
  readonly site: SiteFrame
  readonly initialTab: CoordinatesTab
  readonly initialMode: OriginMoveMode
  /** Why editing is off (read-only access, not connected); null when it is allowed. */
  readonly editBlocked: string | null
  /** The view open in the canvas, when there is one. */
  readonly view: CoordinatesViewInfo | null
  readonly onCancel: () => void
  /** Sends one command; returns the plain refusal, or null when it was accepted. */
  readonly onSubmit: (command: Command, label: string) => string | null
  /** Close and pick true north with two clicks in the view. */
  readonly onPickTrueNorth: () => void
  /** Close and pick a building edge for the working angle. */
  readonly onPickWorkingAngle: () => void
  /** Show a point on the origin marker. */
  readonly onPointChange: (point: OriginPoint) => void
}

/**
 * Coordinates, in plain words, one idea per tab: the project origin (where
 * drawings and site coordinates are measured from), the site point (a fixed
 * mark on the land), north (true north against plan north, set once for the
 * whole model) and the working angle (the direction people draw in). A small
 * picture above the tabs shows the open tab's idea. Type values and Save;
 * each change is one undoable edit. Esc or Cancel saves nothing.
 */
export function CoordinatesDialog({ site, initialTab, initialMode, editBlocked, view, onCancel, onSubmit, onPickTrueNorth, onPickWorkingAngle, onPointChange }: Props) {
  const [tab, setTab] = useState<CoordinatesTab>(initialTab)
  const [mode, setMode] = useState<OriginMoveMode>(initialMode)
  const startOrigin = useMemo(() => valuesOf(site, 'project_base_point'), [site])
  const startSite = useMemo(() => valuesOf(site, 'survey_point'), [site])
  const [origin, setOrigin] = useState<PointValues>(startOrigin)
  const [sitePoint, setSitePoint] = useState<PointValues>(startSite)
  const [north, setNorth] = useState(String(site.trueNorthDeg))
  const [planNorthLabel, setPlanNorthLabel] = useState(site.planNorthLabel ?? '')
  const modelAngle = siteWorkingAngleDeg(site)
  const [angle, setAngle] = useState(String(modelAngle))
  const [error, setError] = useState<string | null>(null)

  const chooseTab = (next: string) => {
    if (!isTab(next)) return
    setTab(next)
    setError(null)
    const point = pointOfTab(next)
    if (point) onPointChange(point)
  }

  const changedPoint = (now: PointValues, start: PointValues) => (mode === 'move_point' ? now.x !== start.x || now.y !== start.y || now.z !== start.z : now.ns !== start.ns || now.ew !== start.ew || now.elev !== start.elev)
  const originChanged = changedPoint(origin, startOrigin)
  const siteChanged = changedPoint(sitePoint, startSite)
  const northDeg = parseDeg(north)
  const northCmd = northDeg !== null ? buildSiteOrientationCommand(site, northDeg, planNorthLabel) : null
  const northChanged = northCmd !== null
  const angleDeg = parseDeg(angle)
  const angleChanged = angleDeg !== null && normalizeWorkingAngleDeg(angleDeg) !== modelAngle
  const changed = originChanged || siteChanged || northChanged || angleChanged
  const saveBlocked = editBlocked ?? (changed ? null : '修改一个值后再保存。')

  const pointCommand = (which: Exclude<OriginPoint, 'internal_origin'>, v: PointValues): { command: Command; label: string } | string | null => {
    if (mode === 'move_point') {
      const [x, y, z] = [parseFt(v.x), parseFt(v.y), parseFt(v.z)]
      if (x === null || y === null || z === null) return '输入此模型中的位置，单位为英尺：东、北、高程。'
      const command = moveOriginCommand(which, mode, { position: { x, y, z } })
      return command ? { command, label: moveOriginLabel(which, mode) } : null
    }
    const [ns, ew, elev] = [parseFt(v.ns), parseFt(v.ew), parseFt(v.elev)]
    if (ns === null || ew === null || elev === null) return '输入场地坐标，单位为英尺：南北、东西和高程。'
    const command = moveOriginCommand(which, mode, { shared: { northSouth: ns, eastWest: ew, elevation: elev } })
    return command ? { command, label: moveOriginLabel(which, mode) } : null
  }

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (saveBlocked) return
    const commands: Array<{ command: Command; label: string }> = []
    for (const [which, values, didChange] of [
      ['project_base_point', origin, originChanged],
      ['survey_point', sitePoint, siteChanged],
    ] as const) {
      if (!didChange) continue
      const made = pointCommand(which, values)
      if (typeof made === 'string') {
        setTab(tabForPoint(which))
        return setError(made)
      }
      if (made) commands.push(made)
    }
    if (northCmd) commands.push({ command: northCmd, label: 'set true north' })
    if (angleChanged && angleDeg !== null) commands.push({ command: { type: 'set_working_angle', angleDeg }, label: 'set the working angle' })
    for (const { command, label } of commands) {
      const refusal = onSubmit(command, label)
      if (refusal) return setError(refusal)
    }
    onCancel()
  }

  /** One-click actions in the Working angle tab: sent straight away, then the dialog closes. */
  const act = (command: Command, label: string) => {
    const refusal = onSubmit(command, label)
    if (refusal) return setError(refusal)
    onCancel()
  }

  const pointFields = (prefix: 'origin' | 'site', values: PointValues, set: (next: PointValues) => void) => {
    const field = (id: keyof PointValues, labelText: string, enabled: boolean) => (
      <Field key={id}>
        <FieldLabel htmlFor={`bm-coord-${prefix}-${id}`}>{labelText}</FieldLabel>
        <Input
          id={`bm-coord-${prefix}-${id}`}
          inputMode="decimal"
          value={values[id]}
          disabled={!enabled}
          onChange={(e) => {
            set({ ...values, [id]: e.target.value })
            setError(null)
          }}
        />
      </Field>
    )
    return (
      <>
        <FieldSet>
          <FieldLegend variant="label">本模型内（英尺）</FieldLegend>
          <FieldGroup className="grid grid-cols-3 gap-2">
            {field('x', '东', mode === 'move_point')}
            {field('y', '北', mode === 'move_point')}
            {field('z', '高度', mode === 'move_point')}
          </FieldGroup>
        </FieldSet>
        <FieldSet>
          <FieldLegend variant="label">在场地坐标上（英尺）</FieldLegend>
          <FieldGroup className="grid grid-cols-3 gap-2">
            {field('ns', '南北', mode === 'relocate_project')}
            {field('ew', '东西', mode === 'relocate_project')}
            {field('elev', '高程', mode === 'relocate_project')}
          </FieldGroup>
          <FieldDescription>{mode === 'move_point' ? '只移动标记：输入它在本模型中的位置，其场地坐标会自动跟随。' : '在场地内移动建筑：输入此点应具有哪些场地坐标。'}</FieldDescription>
        </FieldSet>
      </>
    )
  }

  const viewOwn = view?.ownWorkingAngleDeg
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-xl" data-testid="coordinates-dialog">
        <form onSubmit={save} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>坐标</DialogTitle>
            <DialogDescription>这座建筑在真实场地上的位置、正北方向，以及绘制方向。此处不会移动几何、图纸或关联模型。所有更改均可撤销。</DialogDescription>
          </DialogHeader>

          <CoordinatesDiagram topic={tab} mode={mode} />

          <Tabs value={tab} onValueChange={chooseTab}>
            <TabsList className="w-full" aria-label="要设置的项">
              {TABS.map((t) => (
                <TabsTrigger key={t} value={t} data-testid={`coord-tab-${t}`}>
                  {TAB_LABEL[t]}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="origin" className="flex flex-col gap-3 pt-2" data-testid="coord-panel-origin">
              <FieldDescription>图纸和场地坐标的测量基准点，通常是建筑角或网格交点。其他工具称之为项目基点。</FieldDescription>
              <MoveModeChoice value={mode} testIdPrefix="coord-mode" onChange={setMode} />
              {pointFields('origin', origin, setOrigin)}
            </TabsContent>

            <TabsContent value="site_point" className="flex flex-col gap-3 pt-2" data-testid="coord-panel-site_point">
              <FieldDescription>地面上固定的标志，通常是测量基准点。只有在有人给你勘察坐标需要匹配时才需要。其他工具称之为场地测量点。</FieldDescription>
              <MoveModeChoice value={mode} testIdPrefix="coord-site-mode" onChange={setMode} />
              {pointFields('site', sitePoint, setSitePoint)}
            </TabsContent>

            <TabsContent value="north" className="flex flex-col gap-3 pt-2" data-testid="coord-panel-north">
              <FieldDescription>真北是现实世界的正北方向。图纸北是平面图上朝上的方向。整个模型共用一个角度：真北平面图、3D 罗盘、太阳方向以及图纸北箭头都遵循它。</FieldDescription>
              <SiteOrientationControl
                site={site}
                canEdit={editBlocked === null}
                blockedReason={editBlocked}
                angleValue={north}
                onAngleChange={(v) => {
                  setNorth(v)
                  setError(null)
                }}
                labelValue={planNorthLabel}
                onLabelChange={(v) => {
                  setPlanNorthLabel(v)
                  setError(null)
                }}
                onPickTrueNorth={onPickTrueNorth}
                hideSaveButton
                angleTestId="coord-north"
              />
            </TabsContent>

            <TabsContent value="working_angle" className="flex flex-col gap-3 pt-2" data-testid="coord-panel-working_angle">
              <FieldDescription>将绘制方向调整以匹配建筑。路径捕捉、放置网格、制图正交和极轴步长、以及新裁剪框都遵循它。不移动任何内容，场地坐标也不变。</FieldDescription>
              <div className="flex flex-wrap items-end gap-2">
                <Field className="w-72">
                  <FieldLabel htmlFor="bm-coord-working-angle">工作角度（逆时针度数）</FieldLabel>
                  <Input id="bm-coord-working-angle" inputMode="decimal" value={angle} onChange={(e) => setAngle(e.target.value)} data-testid="coord-working-angle" />
                </Field>
                <Button type="button" variant="outline" disabled={editBlocked !== null} onClick={onPickWorkingAngle} data-testid="coord-pick-working-angle">
                  <Ruler data-icon="inline-start" />
                  对齐到建筑边缘
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={editBlocked !== null || modelAngle === 0}
                  title={modelAngle === 0 ? '已与模型正交。' : undefined}
                  onClick={() => act({ type: 'set_working_angle', angleDeg: 0 }, 'put the working angle back square')}
                  data-testid="coord-working-angle-reset"
                >
                  <RotateCcw data-icon="inline-start" />
                  与模型正交
                </Button>
              </div>
              <FieldDescription data-testid="coord-working-angle-now">当前：{describeWorkingAngle(modelAngle)}。</FieldDescription>
              {view && viewOwn !== undefined && (
                <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="coord-view-own-angle">
                  <span>
                    {view.name} 使用自己的角度：{describeWorkingAngle(viewOwn).toLowerCase()}。
                  </span>
                  <Button type="button" size="sm" variant="outline" disabled={editBlocked !== null} onClick={() => act({ type: 'set_view_properties', viewId: view.id, props: { workingAngleDeg: null } }, `use the model's working angle in ${view.name}`)}>
                    在此处使用模型角度
                  </Button>
                </div>
              )}
              {view?.isPlan && (
                <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="coord-plan-turn">
                  <span>{view.orientation === 'working_angle' ? `${view.name} 按工作角度方向绘制。` : `${view.name} 以${view.orientation === 'true_north' ? '真北' : '图纸北'}朝上绘制。`}</span>
                  {view.orientation !== 'working_angle' ? (
                    <Button type="button" size="sm" variant="outline" disabled={editBlocked !== null} onClick={() => act({ type: 'set_view_properties', viewId: view.id, props: { orientation: 'working_angle' } }, 'turn the plan to the working angle')} data-testid="coord-plan-turn-working">
                      <Compass data-icon="inline-start" />
                      将此平面图旋转至工作角度
                    </Button>
                  ) : (
                    <Button type="button" size="sm" variant="outline" disabled={editBlocked !== null} onClick={() => act({ type: 'set_view_properties', viewId: view.id, props: { orientation: 'plan_north' } }, 'turn the plan to plan north')} data-testid="coord-plan-turn-plan-north">
                      回到图纸北朝上
                    </Button>
                  )}
                </div>
              )}
            </TabsContent>
          </Tabs>

          {(error ?? editBlocked) && (
            <FieldDescription className="text-danger-600" role="alert">
              {error ?? editBlocked}
            </FieldDescription>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              取消
            </Button>
            <Button type="submit" disabled={saveBlocked !== null} title={saveBlocked ?? undefined} data-testid="coord-save">
              保存
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
