'use client'

import { Check, CircleAlert, Pipette, X } from 'lucide-react'
import { defaultPipeSpec, inPerFtLabel, isGravity, minSlopeFor, pipeTurnAngles, runSlopeAngles, type Level, type SystemKind } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../ui/alert'
import { Button } from '../ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../ui/field'
import { Input } from '../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../ui/select'
import { Separator } from '../ui/separator'
import { ToggleGroup, ToggleGroupItem } from '../ui/toggle-group'
import { ANGLE_SNAP_OPTIONS, SNAP_GRID_OPTIONS, isAngleSnapMode, setAngleSnap, setSnapGridMm, snapGridLabel, useAngleSnap, useSnapGridMm } from './snap-grid'
import { RouteSections } from './contributions/route-sections'
import { RouteDefaultsControl } from './RouteDefaultsControl'
import { proposedSystemName } from './system-name'
import type { RouteDefaultsApi } from './use-route-defaults'
import { SLOPE_CHOICES, systemKindOfChoice } from './route-slope'
import { CLOSES_AT_ONCE } from './menu-close'
import { AddLevel } from './PartsPanel'
import { RISE_STYLES, isRiseStyle, riseStyleLabel, riseStylesFor, type RiseStyle } from './route-rise'
import {
  elbowFamiliesFor,
  pipeMaterialChoices,
  routeSize,
  systemKindsFor,
  takeoffFamiliesFor,
  type ExistingSystem,
  type RouteChoices,
  type RoutePipeTypes,
} from './route-config'

export * from './route-config'

const SYSTEM_DEFAULT = 'default'
const BY_MATERIAL = '__by_material__'

function angleText(a: number): string {
  return a === 22.5 ? '22½°' : `${a}°`
}

/** The slope the system's rule gives this size, in words. */
function systemSlopeText(c: RouteChoices, kind: SystemKind, systems: readonly ExistingSystem[]): string {
  const n = Number(c.nominalIn)
  if (!Number.isFinite(n) || n <= 0) return 'by size'
  return inPerFtLabel(minSlopeFor(n, systems.find((s) => s.id === c.system && s.kind === kind)?.design?.pipe))
}

function materialValue(c: Pick<RouteChoices, 'material' | 'pipeSpec'>): string {
  return `${c.material}:${c.pipeSpec || defaultPipeSpec(c.material) || ''}`
}

function fromMaterialValue(v: string): Pick<RouteChoices, 'material' | 'pipeSpec'> | null {
  for (const m of pipeMaterialChoices()) {
    const hit = m.specs.find((s) => s.value === v)
    if (hit) return { material: m.material, pipeSpec: hit.spec === defaultPipeSpec(m.material) ? '' : hit.spec }
  }
  return null
}

interface Props {
  choices: RouteChoices
  onChange: (next: RouteChoices) => void
  systems: readonly ExistingSystem[]
  levels: readonly Level[]
  levelId: string | null
  onLevel: (levelId: string) => void
  /** Points clicked so far on the route being drawn (0 when none). */
  pointCount: number
  /** Why Finish can't be pressed (null when it can). */
  finishBlocked: string | null
  onFinish: () => void
  onStop: () => void
  /** The person's saved defaults (absent: the control isn't shown, e.g. in tests). */
  myDefaults?: RouteDefaultsApi
  /** Where the route being drawn meets a rule (a rated wall, a ceiling), in the add-on's words, leg by leg; empty or absent: nothing to say. */
  checks?: readonly RouteCheckLine[]
  /** The project's pipe types: a system's own type is loaded when it is chosen. Absent: the material is picked by hand. */
  pipeTypes?: RoutePipeTypes | null
  /** Inherit: the next click on a pipe, a fitting or a part's connector sets the height, size, system and slope. */
  inheritArmed?: boolean
  onInherit?: () => void
  /** No level yet: add one right here (returns the refusal, or null). Absent: only the level list says so. */
  onAddLevel?: (name: string, elevationMm: number) => string | null
  onUseArchitectLevels?: () => void
}

/** One place the route being drawn meets a rule, as the preview reports it. */
export interface RouteCheckLine {
  readonly key: string
  readonly message: string
}

/** Left drawer while the Route tool is on: what to route, its system, size and height, on which level. */
export function RoutePanel({ choices, onChange, systems, levels, levelId, onLevel, pointCount, finishBlocked, onFinish, onStop, myDefaults, checks, pipeTypes = null, inheritArmed = false, onInherit, onAddLevel, onUseArchitectLevels }: Props) {
  const snapGridMm = useSnapGridMm()
  const angleSnap = useAngleSnap()
  const set = (patch: Partial<RouteChoices>) => onChange({ ...choices, ...patch })
  const kinds = systemKindsFor(choices.kind)
  const kindNow = systemKindOfChoice(choices.system, systems, kinds)
  // A new system loads its pipe type, material and a size it comes in (an existing system keeps its pipe's material).
  const chooseSystem = (next: RouteChoices) => {
    const nextKind = systemKindOfChoice(next.system, systems, systemKindsFor(next.kind))
    onChange(pipeTypes ? pipeTypes.forSystem(next, next.kind === choices.kind ? kindNow : null, nextKind) : next)
  }
  const typesHere = pipeTypes && choices.kind === 'pipe' && kindNow ? pipeTypes.typesFor(kindNow) : []
  const typeNow = pipeTypes?.chosen(choices) ?? null
  const gravity = choices.kind === 'pipe' && kindNow !== null && isGravity(kindNow)
  const angles = pipeTypes && typeNow && kindNow ? pipeTypes.bendAngles(choices, kindNow) : []
  const mine = systems.filter((s) => s.domain === choices.kind)
  const size = routeSize(choices)
  // The turns the route will take: the kernel reads them from the fitting families for this system and pipe.
  const turnAngles = choices.kind === 'pipe' && kindNow && typeof size !== 'string' && size.shape === 'pipe' ? pipeTurnAngles(kindNow, size) : angles
  const riseOffered = RISE_STYLES
  // A run other than pipe rises on the slopes its elbow families are made for, read from the families in force.
  const otherSlopes = choices.kind === 'pipe' ? [] : runSlopeAngles(choices.kind, kindNow ?? undefined, typeof size === 'string' ? undefined : size)
  const riseMade = choices.kind === 'pipe' ? riseStylesFor(turnAngles) : riseStylesFor([...otherSlopes, 90])
  const pipeName = typeNow?.name ?? '此管道'
  const riseWhyNot = (s: RiseStyle): string | null => (riseMade.includes(s) ? null : choices.kind === 'pipe' ? `${pipeName} 没有 ${riseStyleLabel(s).replace(' slope', '')} 弯头，因此无法在该坡度上升高` : `此处的 ${choices.kind === 'duct' ? '风管' : '管道'} 弯头没有适配 ${riseStyleLabel(s).replace(' slope', '')} 的，因此无法在该坡度上升高`)
  const riseNow = riseWhyNot(choices.riseStyle)
  const newKind = choices.system.startsWith('new:') ? (kinds.find((k) => `new:${k.kind}` === choices.system)?.kind ?? null) : null
  return (
    <div className="flex flex-col gap-3" data-testid="route-panel">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">绘制{choices.kind === 'duct' ? '风管' : '管道'}</span>
        <Button variant="ghost" size="icon-sm" aria-label="停止绘制" onClick={onStop}>
          <X />
        </Button>
      </div>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={choices.kind}
        onValueChange={(v) => {
          if (v !== 'duct' && v !== 'pipe') return
          const first = systemKindsFor(v)[0]?.kind ?? 'other'
          chooseSystem({ ...choices, kind: v, system: `new:${first}`, systemName: '' })
        }}
        aria-label="要绘制的内容"
      >
        <ToggleGroupItem value="duct" aria-label="风管" data-testid="route-kind-duct">
          风管
        </ToggleGroupItem>
        <ToggleGroupItem value="pipe" aria-label="管道" data-testid="route-kind-pipe">
          管道
        </ToggleGroupItem>
      </ToggleGroup>
      <Field>
        <FieldLabel htmlFor="bm-route-system">系统</FieldLabel>
        <Select value={choices.system} onValueChange={(v) => chooseSystem({ ...choices, system: v, systemName: '' })}>
          <SelectTrigger id="bm-route-system" size="sm" data-testid="route-system">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className={CLOSES_AT_ONCE}>
            {mine.length > 0 && (
              <SelectGroup>
                <SelectLabel>本模型中</SelectLabel>
                {mine.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
            <SelectGroup>
              <SelectLabel>新建系统</SelectLabel>
              {kinds.map((k) => (
                <SelectItem key={k.kind} value={`new:${k.kind}`}>
                  新建{k.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <FieldDescription>从已有管段开始即沿用其系统。选定系统会加载其管道类型。</FieldDescription>
      </Field>
      {newKind && (
        <Field>
          <FieldLabel htmlFor="bm-route-system-name">新系统名称</FieldLabel>
          <Input id="bm-route-system-name" value={choices.systemName} placeholder={proposedSystemName(newKind, systems)} onChange={(e) => set({ systemName: e.target.value })} data-testid="route-system-name" />
          <FieldDescription>留空则使用 {proposedSystemName(newKind, systems)}。</FieldDescription>
        </Field>
      )}
      {choices.kind === 'duct' ? (
        <FieldGroup className="flex flex-col gap-2">
          <ToggleGroup type="single" variant="outline" size="sm" value={choices.shape} onValueChange={(v) => (v === 'rect' || v === 'round') && set({ shape: v })} aria-label="风管形状">
            <ToggleGroupItem value="rect">矩形</ToggleGroupItem>
            <ToggleGroupItem value="round">圆形</ToggleGroupItem>
          </ToggleGroup>
          {choices.shape === 'rect' ? (
            <div className="grid grid-cols-2 gap-2">
              <Field>
                <FieldLabel htmlFor="bm-route-w">宽度（英寸）</FieldLabel>
                <Input id="bm-route-w" inputMode="decimal" value={choices.widthIn} onChange={(e) => set({ widthIn: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="bm-route-h">高度（英寸）</FieldLabel>
                <Input id="bm-route-h" inputMode="decimal" value={choices.heightIn} onChange={(e) => set({ heightIn: e.target.value })} />
              </Field>
            </div>
          ) : (
            <Field>
              <FieldLabel htmlFor="bm-route-d">直径（英寸）</FieldLabel>
              <Input id="bm-route-d" inputMode="decimal" value={choices.diameterIn} onChange={(e) => set({ diameterIn: e.target.value })} />
            </Field>
          )}
        </FieldGroup>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {typesHere.length > 0 && (
            <Field className="col-span-2">
              <FieldLabel htmlFor="bm-route-pipe-type">管道类型</FieldLabel>
              <Select
                value={typeNow?.name ?? BY_MATERIAL}
                onValueChange={(v) => {
                  const next = pipeTypes && kindNow ? pipeTypes.withType(choices, v, kindNow) : null
                  if (!next) return set({ pipeType: '' })
                  onChange(next)
                }}
              >
                <SelectTrigger id="bm-route-pipe-type" size="sm" data-testid="route-pipe-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className={CLOSES_AT_ONCE}>
                  <SelectGroup>
                    {typesHere.map((t) => (
                      <SelectItem key={t.name} value={t.name}>
                        {t.name}
                        {t.description ? ` — ${t.description}` : ''}
                      </SelectItem>
                    ))}
                    <SelectItem value={BY_MATERIAL}>无管道类型：选择材料</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldDescription>管件跟随所选类型的材料，以及在{pipeTypes?.home ?? '管道类型'}中选的管件。</FieldDescription>
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor="bm-route-n">尺寸（英寸）</FieldLabel>
            <Input id="bm-route-n" inputMode="decimal" value={choices.nominalIn} onChange={(e) => set({ nominalIn: e.target.value })} />
          </Field>
          <Field className="col-span-2">
            <FieldLabel htmlFor="bm-route-mat">材料</FieldLabel>
            <Select value={materialValue(choices)} onValueChange={(v) => set({ ...(fromMaterialValue(v) ?? {}), pipeType: '' })}>
              <SelectTrigger id="bm-route-mat" size="sm" data-testid="route-material">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className={CLOSES_AT_ONCE}>
                {pipeMaterialChoices().map((m) => (
                  <SelectGroup key={m.material}>
                    <SelectLabel>{m.label}</SelectLabel>
                    {m.specs.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      )}
      <RouteSections choices={choices} size={size} systems={systems} onChange={set} />
      {levels.length === 0 && onAddLevel && <AddLevel what="Routes" idPrefix="route-level" onAddLevel={onAddLevel} onUseArchitectLevels={onUseArchitectLevels} />}
      <div className="grid grid-cols-2 gap-2">
        <Field>
          <FieldLabel htmlFor="bm-route-level">楼层</FieldLabel>
          <Select value={levelId ?? undefined} onValueChange={onLevel} disabled={levels.length === 0}>
            <SelectTrigger id="bm-route-level" size="sm">
              <SelectValue placeholder={levels.length === 0 ? '还没有楼层' : '选择'} />
            </SelectTrigger>
            <SelectContent className={CLOSES_AT_ONCE}>
              <SelectGroup>
                {levels.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="bm-route-elev">高度（英尺）</FieldLabel>
          <Input id="bm-route-elev" inputMode="decimal" value={choices.elevationFt} onChange={(e) => set({ elevationFt: e.target.value })} data-testid="route-elevation" />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="bm-route-rise">升高与下降</FieldLabel>
        <ToggleGroup id="bm-route-rise" type="single" variant="outline" size="sm" className="flex-wrap" value={choices.riseStyle} onValueChange={(v) => isRiseStyle(v) && !riseWhyNot(v) && set({ riseStyle: v })} aria-label="升高与下降" data-testid="route-rise-style">
          {riseOffered.map((s) => {
            const why = riseWhyNot(s)
            return (
              <ToggleGroupItem key={s} value={s} disabled={why !== null} title={why ?? undefined} aria-label={why ? `${riseStyleLabel(s)}: ${why}` : riseStyleLabel(s)} data-testid={`route-rise-${s}`}>
                {riseStyleLabel(s)}
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
        {riseNow && (
          <FieldDescription className="text-destructive" data-testid="route-rise-unavailable">
            {riseNow}。改选其他坡度或直线。
          </FieldDescription>
        )}
        <FieldDescription>绘制中改变高度（或按 ] 和 [），管段会在当前点升高或下降。在 3D 视图中按 Z、Shift 或沿最后一点垂直线绘制垂直向上或向下。</FieldDescription>
        {angles.length > 0 && (
          <FieldDescription data-testid="route-bend-angles">
            {typeNow?.name} 的弯头角度：{angles.map(angleText).join('、')}。转角按 {turnAngles.map(angleText).join('、')} 绘制。
          </FieldDescription>
        )}
      </Field>
      {gravity && kindNow && (
        <FieldGroup className="flex flex-col gap-2" data-testid="route-slope">
          <Field>
            <FieldLabel htmlFor="bm-route-slope">坡度</FieldLabel>
            <Select value={choices.slopeInPerFt || SYSTEM_DEFAULT} onValueChange={(v) => set({ slopeInPerFt: v === SYSTEM_DEFAULT ? '' : v })}>
              <SelectTrigger id="bm-route-slope" size="sm" data-testid="route-slope-value">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className={CLOSES_AT_ONCE}>
                <SelectGroup>
                  <SelectItem value={SYSTEM_DEFAULT}>系统规则（{systemSlopeText(choices, kindNow, systems)}）</SelectItem>
                  {SLOPE_CHOICES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                  {choices.slopeInPerFt && !SLOPE_CHOICES.some((s) => s.value === choices.slopeInPerFt) && <SelectItem value={choices.slopeInPerFt}>{inPerFtLabel(Number(choices.slopeInPerFt))}</SelectItem>}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="bm-route-fall">走向</FieldLabel>
            <ToggleGroup id="bm-route-fall" type="single" variant="outline" size="sm" value={choices.slopeDirection ?? 'auto'} onValueChange={(v) => (v === 'auto' || v === 'down' || v === 'up') && set({ slopeDirection: v })} aria-label="排水方向" data-testid="route-slope-direction">
              <ToggleGroupItem value="auto">朝向干管</ToggleGroupItem>
              <ToggleGroupItem value="down">按绘制方向下降</ToggleGroupItem>
              <ToggleGroupItem value="up">按绘制方向上升</ToggleGroupItem>
            </ToggleGroup>
            <FieldDescription>朝向干管：分支汇入所接管道，无论如何绘制都朝干管下降；独立管段按绘制方向下降。</FieldDescription>
          </Field>
        </FieldGroup>
      )}
      <Field>
        <FieldLabel htmlFor="bm-route-snap">吸附增量</FieldLabel>
        <ToggleGroup
          id="bm-route-snap"
          type="single"
          variant="outline"
          size="sm"
          className="flex flex-wrap justify-start"
          value={snapGridLabel(snapGridMm)}
          onValueChange={(val) => {
            if (!val) return
            const opt = SNAP_GRID_OPTIONS.find((o) => o.shortLabel === val)
            if (opt) setSnapGridMm(opt.mm)
          }}
          aria-label="管路网格吸附增量"
          data-testid="route-snap-grid"
        >
          {SNAP_GRID_OPTIONS.map((opt) => (
            <ToggleGroupItem key={opt.shortLabel} value={opt.shortLabel} className="px-2 text-xs" data-testid={`route-snap-${opt.shortLabel}`}>
              {opt.shortLabel}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <FieldDescription>拖动或绘制时按住 Alt 可临时切换为关闭（1 毫米自由移动）。</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="bm-route-angle-snap">角度吸附</FieldLabel>
        <ToggleGroup
          id="bm-route-angle-snap"
          type="single"
          variant="outline"
          size="sm"
          className="flex flex-wrap justify-start"
          value={angleSnap}
          onValueChange={(val) => {
            if (isAngleSnapMode(val)) setAngleSnap(val)
          }}
          aria-label="管路角度吸附"
          data-testid="route-angle-snap"
        >
          {ANGLE_SNAP_OPTIONS.map((opt) => (
            <ToggleGroupItem key={opt.mode} value={opt.mode} className="px-2 text-xs" data-testid={`route-angle-snap-${opt.mode}`}>
              {opt.shortLabel}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <FieldDescription>将水平管路的转角吸到 90°、45° 或自由（任意角度）。按住 Alt 可临时切换为自由。</FieldDescription>
      </Field>
      {onInherit && (
        <Field>
          <Button size="sm" variant={inheritArmed ? 'default' : 'outline'} aria-pressed={inheritArmed} onClick={onInherit} data-testid="route-inherit">
            <Pipette data-icon="inline-start" />
            {inheritArmed ? '点击管道、管件或零件…' : '从管道或零件继承'}
          </Button>
          <FieldDescription>取用所点击处的高度，以及其尺寸、系统和坡度。按 Esc 或再次点击可停止。</FieldDescription>
        </Field>
      )}
      {(choices.kind === 'duct' || elbowFamiliesFor(choices).length > 0 || takeoffFamiliesFor(choices).length > 0) && (
        <div className="grid grid-cols-1 gap-2">
          {elbowFamiliesFor(choices).length > 0 && (
            <FamilySelect id="bm-route-elbow" label="弯头" value={choices.elbowFamily} families={elbowFamiliesFor(choices)} onChange={(v) => set({ elbowFamily: v })} testId="route-elbow" />
          )}
          {takeoffFamiliesFor(choices).length > 0 && (
            <FamilySelect id="bm-route-takeoff" label="分支接出" value={choices.takeoffFamily} families={takeoffFamiliesFor(choices)} onChange={(v) => set({ takeoffFamily: v })} testId="route-takeoff" />
          )}
          {!gravity && (
            <Field>
              <FieldLabel>分支面</FieldLabel>
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={choices.tapFace ?? 'side'}
                onValueChange={(v) => (v === 'side' || v === 'top' || v === 'bottom') && set({ tapFace: v })}
                aria-label="分支接出面"
                data-testid="route-tap-face"
              >
                <ToggleGroupItem value="side" data-testid="route-tap-face-side">侧面</ToggleGroupItem>
                <ToggleGroupItem value="top" data-testid="route-tap-face-top">顶部</ToggleGroupItem>
                <ToggleGroupItem value="bottom" data-testid="route-tap-face-bottom">底部</ToggleGroupItem>
              </ToggleGroup>
              <FieldDescription>顶部或底部用于在 2D 平面图中从干管向上或向下垂直接出。</FieldDescription>
            </Field>
          )}
        </div>
      )}
      {typeof size === 'string' && (
        <FieldDescription className="text-danger-600" role="alert">
          {size}
        </FieldDescription>
      )}
      {levels.length === 0 && <FieldDescription>管段位于楼层上，而本模型还没有楼层：在视图上方的提示中使用添加楼层，或通过模型菜单 › 添加楼层。</FieldDescription>}
      {myDefaults && (
        <>
          <Separator />
          <RouteDefaultsControl choices={choices} api={myDefaults} />
        </>
      )}
      <Separator />
      {checks && checks.length > 0 && <RouteChecks checks={checks} />}
      <FieldDescription>
        从连接件、开放端、管段或点开始点击（或按下拖动）；点击或拖到下一个点；点击连接件或管段即在此结束。Enter 在最后一点结束，Esc 取消。按 O 再点击可绕开障碍物。
      </FieldDescription>
      <Button size="sm" variant="outline" onClick={onFinish} disabled={finishBlocked !== null} title={finishBlocked ?? undefined} data-testid="route-finish">
        <Check data-icon="inline-start" />
        {pointCount > 0 ? `在此处结束（${pointCount} 点）` : '在此处结束'}
      </Button>
      {finishBlocked && <FieldDescription>{finishBlocked}</FieldDescription>}
    </div>
  )
}

/** The preview's findings on the route being drawn: what each crossing needs, and what Finish does about it. */
export function RouteChecks({ checks }: { checks: readonly RouteCheckLine[] }) {
  return (
    <Alert variant="destructive" data-testid="route-checks" aria-live="polite">
      <CircleAlert />
      <AlertTitle>
        沿此管路（{checks.length} 处）
      </AlertTitle>
      <AlertDescription>
        <ul className="flex flex-col gap-1">
          {checks.map((c) => (
            <li key={c.key} data-testid="route-check-line">
              {c.message}
            </li>
          ))}
        </ul>
        <p>结束绘制时会在本模型有对应类型的地方放置每处交叉所需的内容；其余内容保留在明细表中，可选择并修复。按 Esc 取消管段。</p>
      </AlertDescription>
    </Alert>
  )
}

function FamilySelect({ id, label, value, families, onChange, testId }: { id: string; label: string; value: string; families: readonly { id: string; name: string }[]; onChange: (v: string) => void; testId: string }) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value || SYSTEM_DEFAULT} onValueChange={(v) => onChange(v === SYSTEM_DEFAULT ? '' : v)}>
        <SelectTrigger id={id} size="sm" data-testid={testId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className={CLOSES_AT_ONCE}>
          <SelectGroup>
            <SelectItem value={SYSTEM_DEFAULT}>系统默认</SelectItem>
            {families.map((f) => (
              <SelectItem key={f.id} value={f.id}>
                {f.name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}
