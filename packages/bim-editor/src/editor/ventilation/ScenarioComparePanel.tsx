'use client'
// SPDX-License-Identifier: Apache-2.0

import { useMemo, useState } from 'react'
import { Check, CircleAlert, Plus, Sparkles, Trash2 } from 'lucide-react'
import {
  elementsOfKind,
  unitSystemOf,
  type Command,
  type ModelState,
  type ScenarioOverlay,
} from '@permitzip/bim-kernel'
import {
  buildApplyScenarioCommands,
  compareScenarios,
  type ScenarioComparisonRow,
} from '@permitzip/bim-pack-thermal'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../../ui/card'
import { Field, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'

const W_TO_KBTUH = 0.003412141633127942
const W_PER_K_TO_BTUH_PER_F = 1.895634

const FMT_INT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const FMT_DEC1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const FMT_USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

export type ScenarioPresetId = 'high_perf_glazing' | 'high_r_wall' | 'reduced_lpd'

export interface ScenarioPresetMeta {
  readonly id: ScenarioPresetId
  readonly label: string
  readonly shortLabel: string
  readonly description: string
  readonly defaultCapexUsd: number
}

export const SCENARIO_PRESETS: readonly ScenarioPresetMeta[] = [
  {
    id: 'high_perf_glazing',
    label: '高性能玻璃',
    shortLabel: '三层 / Low-E 玻璃',
    description: '将门窗洞口升级为 U-0.25（1.42 W/m²·K）、SHGC 0.25',
    defaultCapexUsd: 18_000,
  },
  {
    id: 'high_r_wall',
    label: '高热阻墙体保温',
    shortLabel: 'R-30 墙体保温',
    description: '将墙体升级为 R-30 连续 + 空腔（5.28 m²·K/W，U 0.189 W/m²·K）',
    defaultCapexUsd: 24_000,
  },
  {
    id: 'reduced_lpd',
    label: '降低照明功率密度',
    shortLabel: '0.40 W/ft² LED 照明功率密度',
    description: '采用 LED + 控制将空间照明功率密度降至 4.3 W/m²（0.40 W/ft²）',
    defaultCapexUsd: 9_500,
  },
] as const

const CUSTOM_KIND_CHOICES = [
  { value: 'space', label: '空间' },
  { value: 'wall', label: '墙体' },
  { value: 'opening', label: '洞口（窗 / 门）' },
  { value: 'architecture.roof', label: '屋顶' },
] as const

const CUSTOM_PARAM_CHOICES = [
  { key: 'mechanical.lighting_w_per_m2', label: '照明 LPD（W/m²）', defaultKind: 'space', defaultValue: '4.3' },
  { key: 'mechanical.plug_load_w_per_m2', label: '插座负荷 EPD（W/m²）', defaultKind: 'space', defaultValue: '6.5' },
  { key: 'mechanical.infiltration_ach', label: '渗风量（ACH）', defaultKind: 'space', defaultValue: '0.25' },
  { key: 'architecture.r_value', label: '构造热阻 R 值（m²·K/W）', defaultKind: 'wall', defaultValue: '5.28' },
  { key: 'architecture.thermal_transmittance', label: 'U 值（W/m²·K）', defaultKind: 'opening', defaultValue: '1.42' },
  { key: 'architecture.shgc', label: '玻璃 SHGC（0–1）', defaultKind: 'opening', defaultValue: '0.25' },
] as const

/** Build one of the 3 built-in `ScenarioOverlay` presets for `model` without mutating it. */
export function buildPresetScenarioOverlay(
  presetId: ScenarioPresetId,
  model?: ModelState | null,
): ScenarioOverlay {
  switch (presetId) {
    case 'high_perf_glazing': {
      const glazingValues = {
        'architecture.thermal_transmittance': 1.42,
        'architecture.shgc': 0.25,
      }
      const windows = model
        ? elementsOfKind(model.elements, 'opening').filter(
            (o) => o.openingType === 'window' || o.openingType === 'skylight',
          )
        : []
      if (windows.length > 0) {
        return {
          scenario: { id: presetId, label: '高性能玻璃', kind: 'alternative' },
          overrides: windows.map((w) => ({ elementId: w.id, values: glazingValues })),
        }
      }
      return {
        scenario: { id: presetId, label: '高性能玻璃', kind: 'alternative' },
        selectors: [{ where: { kind: 'opening' }, values: glazingValues }],
      }
    }
    case 'high_r_wall':
      return {
        scenario: { id: presetId, label: '高热阻墙体保温', kind: 'alternative' },
        selectors: [
          {
            where: { kind: 'wall' },
            values: {
              'architecture.r_value': 5.28,
              'architecture.thermal_transmittance': 0.189,
            },
          },
        ],
      }
    case 'reduced_lpd':
      return {
        scenario: { id: presetId, label: '降低照明功率密度', kind: 'what_if' },
        selectors: [
          {
            where: { kind: 'space' },
            values: {
              'mechanical.lighting_w_per_m2': 4.3,
            },
          },
        ],
      }
  }
}

interface CustomScenarioItem {
  readonly overlay: ScenarioOverlay
  readonly capexUsd?: number
}

function signedPct(v: number): string {
  const rounded = Math.round(v * 10) / 10
  if (rounded === 0) return '0%'
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}%`
}

function signedNum(v: number, digits = 1): string {
  const f = 10 ** digits
  const rounded = Math.round(v * f) / f
  if (rounded === 0) return '0'
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(digits)}`
}

export interface ScenarioComparePanelProps {
  readonly model: ModelState | null
  readonly canEdit?: boolean
  readonly blockedReason?: string | null
  readonly onDispatch?: (command: Command, label: string) => Promise<string | null | void> | string | null | void
}

/**
 * Pure-model Live Scenario Comparison panel: evaluates 3 built-in one-click
 * energy conservation presets plus user-defined custom scenario overrides
 * against the live `ModelState` via `compareScenarios(...)` without mutating
 * the model, and applies any chosen alternative via undoable
 * `buildApplyScenarioCommands(...)`.
 */
export function ScenarioComparePanel({
  model,
  canEdit = true,
  blockedReason = null,
  onDispatch,
}: ScenarioComparePanelProps) {
  const [enabledPresets, setEnabledPresets] = useState<readonly ScenarioPresetId[]>([
    'high_perf_glazing',
    'high_r_wall',
    'reduced_lpd',
  ])
  const [customScenarios, setCustomScenarios] = useState<readonly CustomScenarioItem[]>([])
  const [showBuilder, setShowBuilder] = useState(false)

  // Custom builder state
  const [customName, setCustomName] = useState('自定义 ECM 1')
  const [customKind, setCustomKind] = useState<string>('space')
  const [customParamKey, setCustomParamKey] = useState<string>('mechanical.lighting_w_per_m2')
  const [customValue, setCustomValue] = useState<string>('3.8')
  const [customCapex, setCustomCapex] = useState<string>('12000')
  const [builderError, setBuilderError] = useState<string | null>(null)

  const [applyError, setApplyError] = useState<string | null>(null)
  const [applyStatus, setApplyStatus] = useState<string | null>(null)

  const editable = canEdit && blockedReason === null && Boolean(onDispatch)
  const isMetric = model ? unitSystemOf(model) === 'metric' : false

  const activeItems = useMemo(() => {
    const presetItems: Array<{ readonly overlay: ScenarioOverlay; readonly capexUsd?: number; readonly isCustom: boolean }> =
      enabledPresets.map((pid) => {
        const meta = SCENARIO_PRESETS.find((p) => p.id === pid)!
        return {
          overlay: buildPresetScenarioOverlay(pid, model),
          capexUsd: meta.defaultCapexUsd,
          isCustom: false,
        }
      })
    const customList = customScenarios.map((c) => ({
      overlay: c.overlay,
      ...(c.capexUsd !== undefined ? { capexUsd: c.capexUsd } : {}),
      isCustom: true,
    }))
    return [...presetItems, ...customList]
  }, [enabledPresets, customScenarios, model])

  const report = useMemo(() => {
    if (!model) return null
    const overlays = activeItems.map((i) => i.overlay)
    const capexMap: Record<string, number> = {}
    for (const item of activeItems) {
      if (item.capexUsd !== undefined && Number.isFinite(item.capexUsd)) {
        capexMap[item.overlay.scenario.id] = item.capexUsd
      }
    }
    return compareScenarios(model, overlays, { scenarioCapexUsd: capexMap })
  }, [model, activeItems])

  const overlayById = useMemo(
    () => new Map(activeItems.map((i) => [i.overlay.scenario.id, i.overlay] as const)),
    [activeItems],
  )

  const togglePreset = (id: ScenarioPresetId) => {
    setEnabledPresets((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const handleAddCustom = () => {
    const label = customName.trim()
    if (!label) {
      setBuilderError('请输入情景标签。')
      return
    }
    const key = customParamKey.trim()
    if (!key) {
      setBuilderError('请输入参数键。')
      return
    }
    const numVal = Number(customValue)
    if (!Number.isFinite(numVal)) {
      setBuilderError('请输入有限的数值覆盖值。')
      return
    }
    const capexNum = customCapex.trim() === '' ? undefined : Number(customCapex)
    if (capexNum !== undefined && (!Number.isFinite(capexNum) || capexNum < 0)) {
      setBuilderError('资本支出须为非负的美元金额。')
      return
    }
    const slug = `custom_${customScenarios.length + 1}_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`
    const overlay: ScenarioOverlay = {
      scenario: { id: slug, label, kind: 'what_if' },
      selectors: [{ where: { kind: customKind }, values: { [key]: numVal } }],
    }
    setCustomScenarios((prev) => [...prev, { overlay, ...(capexNum !== undefined ? { capexUsd: capexNum } : {}) }])
    setCustomName(`自定义 ECM ${customScenarios.length + 2}`)
    setBuilderError(null)
  }

  const handleApplyScenario = async (row: ScenarioComparisonRow) => {
    if (!model || !onDispatch || !editable) return
    const overlay = overlayById.get(row.id)
    if (!overlay) return
    setApplyError(null)
    setApplyStatus(null)
    const commands = buildApplyScenarioCommands(model, overlay)
    if (commands.length === 0) {
      setApplyError(`情景「${row.label}」在本模型中没有可更改的匹配构件。`)
      return
    }
    try {
      for (const cmd of commands) {
        const refusal = await onDispatch(cmd, `应用情景：${row.label}`)
        if (typeof refusal === 'string' && refusal.length > 0) {
          setApplyError(refusal)
          return
        }
      }
      setApplyStatus(`已将「${row.label}」应用到 ${row.changedElementIds.length} 个构件。撤销可一步还原。`)
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : '应用情景失败。')
    }
  }

  if (!model || !report) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="scenario-compare-panel">
        正在加载情景对比…
      </p>
    )
  }

  const bestEuiId = report.rankedByEui[0]
  const baselineEui = isMetric
    ? report.baseline.annualEnergy.siteEuiKwhPerM2Yr
    : report.baseline.annualEnergy.siteEuiKbtuPerFt2Yr
  const maxEui = Math.max(
    1,
    baselineEui,
    ...report.scenarios.map((s) => (isMetric ? s.annualEnergy.siteEuiKwhPerM2Yr : s.annualEnergy.siteEuiKbtuPerFt2Yr)),
  )
  const formatLoad = (watts: number) =>
    isMetric ? `${FMT_DEC1.format(watts / 1000)} kW` : `${FMT_DEC1.format(watts * W_TO_KBTUH)} kBtu/h`
  const formatUa = (uaWPerK: number, uaBtuhPerF: number) =>
    isMetric ? `${FMT_INT.format(uaWPerK)} W/K` : `${FMT_INT.format(uaBtuhPerF)} Btu/h·°F`

  return (
    <section className="flex flex-col gap-2.5" aria-label="实时情景对比" data-testid="scenario-compare-panel">
      {/* Preset toggles */}
      <Card size="sm">
        <CardHeader className="pb-1">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5" />
              一键预设
            </CardTitle>
            <Badge variant="outline" className="text-[10px]">
              气候区 {report.climateZone}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {SCENARIO_PRESETS.map((preset) => {
              const active = enabledPresets.includes(preset.id)
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={active ? 'secondary' : 'outline'}
                  className="h-7 text-xs"
                  title={preset.description}
                  onClick={() => togglePreset(preset.id)}
                  data-testid={`scenario-preset-${preset.id}`}
                >
                  {active ? <Check data-icon="inline-start" className="h-3 w-3" /> : <Plus data-icon="inline-start" className="h-3 w-3" />}
                  {preset.shortLabel}
                </Button>
              )
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-[11px]"
              onClick={() => setShowBuilder((v) => !v)}
              data-testid="scenario-toggle-custom-builder"
            >
              <Plus data-icon="inline-start" className="h-3 w-3" />
              {showBuilder ? '隐藏自定义情景构建器' : '构建自定义情景'}
            </Button>
            {customScenarios.length > 0 ? (
              <span className="text-[11px] text-muted-foreground">
                {customScenarios.length} 个自定义
              </span>
            ) : null}
          </div>

          {showBuilder ? (
            <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/20 p-2" data-testid="scenario-custom-builder">
              <div className="grid grid-cols-2 gap-2">
                <Field>
                  <FieldLabel htmlFor="sc-custom-name" className="text-[11px]">
                    情景标签
                  </FieldLabel>
                  <Input
                    id="sc-custom-name"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    className="h-7 text-xs"
                    data-testid="scenario-custom-name"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="sc-custom-kind" className="text-[11px]">
                    目标构件
                  </FieldLabel>
                  <Select value={customKind} onValueChange={setCustomKind}>
                    <SelectTrigger id="sc-custom-kind" size="sm" className="h-7 text-xs" data-testid="scenario-custom-kind">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {CUSTOM_KIND_CHOICES.map((k) => (
                          <SelectItem key={k.value} value={k.value}>
                            {k.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="sc-custom-param" className="text-[11px]">
                    参数
                  </FieldLabel>
                  <Select
                    value={customParamKey}
                    onValueChange={(next) => {
                      setCustomParamKey(next)
                      const preset = CUSTOM_PARAM_CHOICES.find((p) => p.key === next)
                      if (preset) {
                        setCustomKind(preset.defaultKind)
                        setCustomValue(preset.defaultValue)
                      }
                    }}
                  >
                    <SelectTrigger id="sc-custom-param" size="sm" className="h-7 text-xs" data-testid="scenario-custom-param">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {CUSTOM_PARAM_CHOICES.map((p) => (
                          <SelectItem key={p.key} value={p.key}>
                            {p.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="sc-custom-val" className="text-[11px]">
                    覆盖值（国际单位制）
                  </FieldLabel>
                  <Input
                    id="sc-custom-val"
                    inputMode="decimal"
                    value={customValue}
                    onChange={(e) => setCustomValue(e.target.value)}
                    className="h-7 text-xs tabular-nums"
                    data-testid="scenario-custom-value"
                  />
                </Field>
                <Field className="col-span-2">
                  <FieldLabel htmlFor="sc-custom-capex" className="text-[11px]">
                    增量初投资（美元，可选）
                  </FieldLabel>
                  <Input
                    id="sc-custom-capex"
                    inputMode="decimal"
                    placeholder="例如 12000"
                    value={customCapex}
                    onChange={(e) => setCustomCapex(e.target.value)}
                    className="h-7 text-xs tabular-nums"
                    data-testid="scenario-custom-capex"
                  />
                </Field>
              </div>
              {builderError ? (
                <p className="text-xs text-danger-600" role="alert">
                  {builderError}
                </p>
              ) : null}
              <Button
                type="button"
                size="sm"
                className="h-7 self-start text-xs"
                onClick={handleAddCustom}
                data-testid="scenario-custom-add"
              >
                <Plus data-icon="inline-start" className="h-3.5 w-3.5" />
                加入对比
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {applyError ? (
        <Alert variant="destructive" data-testid="scenario-apply-error">
          <CircleAlert />
          <AlertTitle className="text-xs">应用失败</AlertTitle>
          <AlertDescription className="text-xs">{applyError}</AlertDescription>
        </Alert>
      ) : null}
      {applyStatus ? (
        <p className="text-xs text-success-700" role="status" data-testid="scenario-apply-status">
          {applyStatus}
        </p>
      ) : null}

      {/* Compact EUI SVG comparison bars */}
      <Card size="sm">
        <CardHeader className="pb-1">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              场地 EUI 对比（{isMetric ? 'kWh/m²·yr' : 'kBtu/ft²·yr'}）
            </CardTitle>
            <span className="text-[10px] text-muted-foreground">纯预览 · 模型未改动</span>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <svg
            viewBox={`0 0 260 ${Math.max(32, (1 + report.scenarios.length) * 20 + 6)}`}
            role="img"
            aria-label="场地 EUI 对比条形图"
            className="h-auto w-full rounded-md border border-border bg-muted/20"
            data-testid="scenario-eui-chart"
          >
            {[
              { id: 'baseline', label: '基准', eui: baselineEui, isBaseline: true },
              ...report.scenarios.map((s) => ({
                id: s.id,
                label: s.label,
                eui: isMetric ? s.annualEnergy.siteEuiKwhPerM2Yr : s.annualEnergy.siteEuiKbtuPerFt2Yr,
                isBaseline: false,
              })),
            ].map((item, idx) => {
              const y = 6 + idx * 20
              const barW = Math.max(2, (item.eui / maxEui) * 124)
              const barClass = item.isBaseline
                ? 'fill-muted-foreground/50'
                : item.eui <= baselineEui
                  ? 'fill-success-600'
                  : 'fill-warning-600'
              return (
                <g key={item.id}>
                  <text x={6} y={y + 11} className="fill-foreground text-[8px]">
                    {item.label.length > 18 ? `${item.label.slice(0, 17)}…` : item.label}
                  </text>
                  <rect x={92} y={y + 3} width={barW} height={10} rx={2} className={barClass} />
                  <text x={254} y={y + 11} textAnchor="end" className="fill-muted-foreground text-[8px] tabular-nums">
                    {FMT_DEC1.format(item.eui)}
                  </text>
                </g>
              )
            })}
          </svg>

          {/* Side-by-side comparison table */}
          <div className="overflow-x-auto rounded-md border border-border">
            <Table data-testid="scenario-compare-table">
              <TableCaption className="sr-only">并排能耗情景对比</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead className="h-7 px-2 text-[10px]">情景</TableHead>
                  <TableHead className="h-7 px-1.5 text-right text-[10px]">UA / WWR</TableHead>
                  <TableHead className="h-7 px-1.5 text-right text-[10px]">冷 / 热</TableHead>
                  <TableHead className="h-7 px-1.5 text-right text-[10px]">EUI</TableHead>
                  <TableHead className="h-7 px-1.5 text-right text-[10px]">费用 / 回收期</TableHead>
                  <TableHead className="h-7 px-1.5 text-right text-[10px]">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular-nums">
                {/* Baseline row */}
                <TableRow data-testid="scenario-row-baseline">
                  <TableCell className="px-2 py-1.5 text-[11px] font-medium">
                    基准
                    {bestEuiId === 'baseline' ? (
                      <Badge variant="outline" className="ml-1 text-[9px]">
                        最低 EUI
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="px-1.5 py-1.5 text-right text-[11px]">
                    <div>{formatUa(report.baseline.envelopeUaWPerK, report.baseline.envelopeUaBtuhPerF)}</div>
                    <div className="text-[10px] text-muted-foreground">{FMT_DEC1.format(report.baseline.overallWwrPct)}% WWR</div>
                  </TableCell>
                  <TableCell className="px-1.5 py-1.5 text-right text-[11px]">
                    <div>{formatLoad(report.baseline.peakCoolingW)}</div>
                    <div className="text-[10px] text-muted-foreground">{formatLoad(report.baseline.peakHeatingW)}</div>
                  </TableCell>
                  <TableCell className="px-1.5 py-1.5 text-right text-[11px] font-medium">
                    {FMT_DEC1.format(baselineEui)}
                  </TableCell>
                  <TableCell className="px-1.5 py-1.5 text-right text-[11px]">
                    <div>{FMT_USD.format(report.baseline.annualEnergy.estimatedAnnualEnergyCostUsd)}/yr</div>
                    <div className="text-[10px] text-muted-foreground">—</div>
                  </TableCell>
                  <TableCell className="px-1.5 py-1.5 text-right text-[10px] text-muted-foreground">
                    实时模型
                  </TableCell>
                </TableRow>

                {/* Scenario rows */}
                {report.scenarios.map((row) => {
                  const rowEui = isMetric
                    ? row.annualEnergy.siteEuiKwhPerM2Yr
                    : row.annualEnergy.siteEuiKbtuPerFt2Yr
                  const euiDelta = rowEui - baselineEui
                  const isCustom = customScenarios.some((c) => c.overlay.scenario.id === row.id)
                  const canApply = editable && row.changedElementIds.length > 0
                  return (
                    <TableRow key={row.id} data-testid={`scenario-row-${row.id}`}>
                      <TableCell className="px-2 py-1.5 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1 font-medium leading-tight">
                          <span>{row.label}</span>
                          {bestEuiId === row.id ? (
                            <Badge variant="outline" className="text-[9px] text-success-700">
                              最优 EUI
                            </Badge>
                          ) : null}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {row.changedElementIds.length} 个构件
                        </div>
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5 text-right text-[11px]">
                        <div>{formatUa(row.envelopeUaWPerK, row.envelopeUaBtuhPerF)}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {FMT_DEC1.format(row.overallWwrPct)}% (
                          {isMetric
                            ? `${signedNum(row.envelopeUaDeltaWPerK)} W/K`
                            : `${signedNum(row.envelopeUaDeltaWPerK * W_PER_K_TO_BTUH_PER_F)} Btu/h·°F`}
                          )
                        </div>
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5 text-right text-[11px]">
                        <div>
                          {formatLoad(row.peakCoolingW)}{' '}
                          <span className={row.coolingLoadDeltaW <= 0 ? 'text-[10px] text-success-700' : 'text-[10px] text-warning-700'}>
                            ({signedPct(row.coolingLoadDeltaPct)})
                          </span>
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {formatLoad(row.peakHeatingW)} ({signedPct(row.heatingLoadDeltaPct)})
                        </div>
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5 text-right text-[11px]">
                        <div className="font-medium">{FMT_DEC1.format(rowEui)}</div>
                        <div className={euiDelta <= 0 ? 'text-[10px] text-success-700' : 'text-[10px] text-warning-700'}>
                          {signedNum(euiDelta, 2)}
                        </div>
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5 text-right text-[11px]">
                        <div className={row.annualEnergyCostSavingsUsd >= 0 ? 'text-success-700' : 'text-warning-700'}>
                          {row.annualEnergyCostSavingsUsd >= 0
                            ? `Save ${FMT_USD.format(row.annualEnergyCostSavingsUsd)}/yr`
                            : `+${FMT_USD.format(Math.abs(row.annualEnergyCostSavingsUsd))}/yr`}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {row.incrementalCapexUsd !== undefined ? FMT_USD.format(row.incrementalCapexUsd) : '—'}
                          {row.simplePaybackYears !== null ? ` · ${FMT_DEC1.format(row.simplePaybackYears)} yr` : ''}
                        </div>
                      </TableCell>
                      <TableCell className="px-1.5 py-1.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[10px]"
                            disabled={!canApply}
                            title={
                              blockedReason ??
                              (row.changedElementIds.length === 0
                                ? '本模型中没有匹配的构件'
                                : `将 ${row.label} 应用到模型（一步撤销）`)
                            }
                            onClick={() => void handleApplyScenario(row)}
                            data-testid={`scenario-apply-${row.id}`}
                          >
                            应用到模型
                          </Button>
                          {isCustom ? (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              aria-label={`Remove ${row.label}`}
                              onClick={() =>
                                setCustomScenarios((prev) => prev.filter((c) => c.overlay.scenario.id !== row.id))
                              }
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}
