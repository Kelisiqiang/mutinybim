'use client'

import { Check } from 'lucide-react'
import {
  COMMON_INSULATION_THICKNESS_IN,
  insulationLabel,
  linerSurface,
  sameSize,
  sizeLabel,
  type DuctInsulation,
  type LinerSurface,
  type RunSize,
} from '@permitzip/bim-kernel'
import {
  ductPerformance,
  sizingCriteriaFor,
  suggestDuctSize,
  type DuctSizeOption,
} from '@permitzip/bim-pack-mechanical'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import type { ExistingSystem, RouteChoices } from '../RoutePanel'
import { inches, mm, routeInsulationChoice, routeSystemDesign } from '../route-design'

function fpm(v: number) {
  return `${Math.round(v).toLocaleString('en-US')} fpm`
}

function friction(v: number) {
  return `${Math.round(v * 1000) / 1000}" per 100 ft（每 100 英尺）`
}

interface Props {
  choices: RouteChoices
  /** The size the panel describes now, or why it doesn't describe one. */
  size: RunSize | string
  systems: readonly ExistingSystem[]
  onChange: (patch: Partial<RouteChoices>) => void
}

/** Duct only: insulation or liner for the route, and an airflow that suggests a size. */
export function RouteDuctDesignFields({ choices, size, systems, onChange }: Props) {
  const sys = routeSystemDesign(choices.system, systems)
  const fallback = sys.design?.insulation
  const kind = choices.insulation === 'default' ? (fallback?.kind ?? 'none') : choices.insulation
  const thicknessIn = choices.insulation === 'default' && fallback ? inches(fallback.thicknessMm) : choices.insulationIn
  const surface: LinerSurface = choices.insulation === 'default' ? (linerSurface(fallback) ?? 'faced') : choices.linerSurface
  const asked = routeInsulationChoice(choices)
  const insulation: DuctInsulation | undefined = asked === undefined ? fallback : (asked ?? undefined)
  const thicknessOptions = [...new Set([...COMMON_INSULATION_THICKNESS_IN.map(String), thicknessIn])]
  const who = sys.name ?? (sys.kind ? '新建系统' : '本系统')

  const cfm = Number(choices.airflowCfm)
  const hasAirflow = choices.airflowCfm.trim() !== '' && Number.isFinite(cfm) && cfm > 0
  const criteria = sys.kind ? sizingCriteriaFor(sys.kind, sys.design) : null
  const holdHeightMm = choices.shape === 'rect' && Number(choices.heightIn) > 0 ? mm(Number(choices.heightIn)) : undefined
  const suggestion = hasAirflow && criteria ? suggestDuctSize({ cfm, shape: choices.shape, criteria, ...(insulation ? { insulation } : {}), ...(sys.design ? { design: sys.design } : {}), ...(holdHeightMm ? { holdHeightMm } : {}) }) : null
  const current = hasAirflow && typeof size !== 'string' ? ductPerformance(cfm, size, insulation, sys.design) : null
  const over = current && criteria ? [current.frictionInPer100Ft > criteria.frictionInPer100Ft + 1e-9 ? `over ${friction(criteria.frictionInPer100Ft)}` : null, current.velocityFpm > criteria.maxVelocityFpm + 1e-9 ? `over ${fpm(criteria.maxVelocityFpm)}` : null].filter((x): x is string => x !== null) : []

  const use = (o: DuctSizeOption) => {
    const s = o.size
    if (s.shape === 'rect') onChange({ widthIn: inches(s.width), heightIn: inches(s.height) })
    else if (s.shape === 'round') onChange({ diameterIn: inches(s.diameter) })
  }
  const inUse = (o: DuctSizeOption) => typeof size !== 'string' && sameSize(size, o.size)
  const primary = suggestion?.ok ? (suggestion.atHeight ?? suggestion.best) : null
  const leastMetal = suggestion?.ok && suggestion.atHeight && !sameSize(suggestion.atHeight.size, suggestion.best.size) ? suggestion.best : null

  return (
    <FieldGroup className="flex flex-col gap-2" data-testid="route-duct-design">
      <Field>
        <FieldLabel htmlFor="bm-route-insulation">保温</FieldLabel>
        <div className="flex items-center gap-2">
          <ToggleGroup
            id="bm-route-insulation"
            type="single"
            variant="outline"
            size="sm"
            value={kind}
            onValueChange={(v) => (v === 'none' || v === 'wrap' || v === 'liner') && onChange({ insulation: v, insulationIn: thicknessIn, linerSurface: surface })}
            aria-label="保温"
            data-testid="route-insulation"
          >
            <ToggleGroupItem value="none">无</ToggleGroupItem>
            <ToggleGroupItem value="wrap">包裹</ToggleGroupItem>
            <ToggleGroupItem value="liner">内衬</ToggleGroupItem>
          </ToggleGroup>
          <Select value={thicknessIn} onValueChange={(v) => onChange({ insulation: kind, insulationIn: v, linerSurface: surface })} disabled={kind === 'none'}>
            <SelectTrigger size="sm" aria-label="保温厚度" data-testid="route-insulation-thickness">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {thicknessOptions.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t.replace('.5', '½')}&quot;
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        {kind === 'liner' && (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={surface}
            onValueChange={(v) => (v === 'faced' || v === 'spray_coated') && onChange({ insulation: 'liner', insulationIn: thicknessIn, linerSurface: v })}
            aria-label="内衬表面"
            data-testid="route-liner-surface"
          >
            <ToggleGroupItem value="faced">覆面</ToggleGroupItem>
            <ToggleGroupItem value="spray_coated">喷涂</ToggleGroupItem>
          </ToggleGroup>
        )}
        <FieldDescription data-testid="route-insulation-note">
          {choices.insulation === 'default'
            ? `${who} 的默认值：${insulationLabel(fallback).replace('No insulation', '无')}。${sys.isNew ? '新建系统会将其首条路线的选择保留为默认值。' : ''}`
            : `仅本路线${sys.isNew ? '，以及新建系统的默认值' : ''}。内衬位于上方尺寸之内并收窄风道（喷涂比覆面粗糙）；包裹位于其外侧。`}
        </FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="bm-route-cfm">风量（CFM）</FieldLabel>
        <Input id="bm-route-cfm" inputMode="numeric" placeholder="按风量定尺寸" value={choices.airflowCfm} onChange={(e) => onChange({ airflowCfm: e.target.value })} data-testid="route-airflow" />
        {choices.airflowCfm.trim() !== '' && !hasAirflow && (
          <FieldDescription className="text-danger-600" role="alert">
            请输入以 CFM 为单位的数字风量。
          </FieldDescription>
        )}
        {suggestion && !suggestion.ok && (
          <FieldDescription className="text-danger-600" role="alert" data-testid="route-size-refused">
            {suggestion.reason}.
          </FieldDescription>
        )}
        {primary && (
          <div className="flex flex-col gap-1" data-testid="route-size-suggestion">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs">
                建议 <span className="font-medium">{sizeLabel(primary.size)}</span>：{fpm(primary.velocityFpm)}，{friction(primary.frictionInPer100Ft)}
              </span>
              <Button size="sm" variant={inUse(primary) ? 'ghost' : 'outline'} disabled={inUse(primary)} onClick={() => use(primary)} data-testid="route-size-accept">
                {inUse(primary) ? (
                  <>
                    <Check data-icon="inline-start" />
                   使用中
                  </>
                ) : (
                  `采用 ${sizeLabel(primary.size)}`
                )}
              </Button>
            </div>
            {leastMetal && (
              <Button size="sm" variant="ghost" className="self-start" onClick={() => use(leastMetal)} data-testid="route-size-least-metal">
                或 {sizeLabel(leastMetal.size)}，用料最少
              </Button>
            )}
          </div>
        )}
        {current && typeof size !== 'string' && (
          <FieldDescription className={over.length > 0 ? 'text-warning-700' : undefined} data-testid="route-size-readout">
            按 {sizeLabel(size)}{insulation?.kind === 'liner' ? `（内径 ${sizeLabel(current.airway)}）` : ''}：{fpm(current.velocityFpm)}，{friction(current.frictionInPer100Ft)}
            {over.length > 0 ? `，超出：${over.join('、')}` : ''}。
          </FieldDescription>
        )}
        {criteria && (
          <FieldDescription>
            尺寸目标为不超过 {friction(criteria.frictionInPer100Ft)} 且风速不超过 {fpm(criteria.maxVelocityFpm)}{choices.shape === 'rect' ? `，长宽比不超过 ${criteria.maxAspectRatio}:1` : ''}
            {criteria.typical.length > 0 ? '（典型值；请按项目核实）' : ''}。在你选定尺寸前不会自动调整。
          </FieldDescription>
        )}
      </Field>
      <Field orientation="horizontal">
        <Checkbox id="bm-route-last-flex" checked={choices.lastStretchFlex === true} onCheckedChange={(v) => onChange({ lastStretchFlex: v === true })} data-testid="route-last-stretch-flex" />
        <FieldLabel htmlFor="bm-route-last-flex" className="font-normal">
          以柔性管接入散流器或格栅结束
        </FieldLabel>
      </Field>
      <FieldDescription>当路线以散流器、格栅或机组结束时，从你最后一次点击到其颈部的一段为柔性管（通常不超过 6 英尺）。关闭：全程刚性风管。</FieldDescription>
    </FieldGroup>
  )
}
