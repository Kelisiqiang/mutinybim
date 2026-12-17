'use client'

import { useState, type ReactNode } from 'react'
import {
  DEFAULT_CUT_HEIGHT_MM,
  DRAFTING_CATEGORIES,
  VISUAL_STYLES,
  disciplineLabel,
  isBuildingStoryLevel,
  isRoofDatumLevel,
  listDisciplines,
  type CutPattern,
  type DetailLevel,
  type DraftingCategory,
  type Level,
  type ViewElement,
  type ViewProps,
  type ViewPropsPatch,
  type VisualStyle,
} from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'

export const FT = 304.8

export const DETAIL_LEVELS: readonly DetailLevel[] = ['coarse', 'medium', 'fine']

export const VISUAL_STYLE_LABEL: Record<VisualStyle, { label: string; hint: string }> = {
  wireframe: { label: '线框', hint: '显示每条边，无任何隐藏。' },
  hidden_line: { label: '隐藏线', hint: '较近构件背后的边线被隐藏。' },
  shaded: { label: '着色', hint: '表面填充灰色，无边线。' },
  shaded_edges: { label: '着色加边线', hint: '表面填充灰色并显示其边线。' },
  realistic: { label: '真实材质', hint: '基于物理的材质、程序化/外部 PBR 纹理、物理天空、环境光遮蔽和泛光。' },
}

export const DETAIL_HINT: Record<DetailLevel, string> = {
  coarse: '所有管线单线绘制，含示意图 fittings、升降符号和行内服务代码。',
  medium: '风管双线。给水管和线槽单线，含 fittings 和升降符号。',
  fine: '所有管线双线绘制，含 fittings 体和导流叶片。',
}

export const CUT_PATTERN_LABEL: Record<CutPattern, string> = { cross: '十字', solid: '实心', hatch: '填充' }

export const DRAFTING_LABEL: Record<DraftingCategory, string> = {
  detail_lines: '详图线',
  hatching: '填充与剖面线',
  masking: '遮罩区域',
  components: '详图构件',
  insulation: '保温层（绘图）',
  text: '文字与注释',
  dimensions: '尺寸标注',
  tags: '标记',
  callouts: '引出标注',
  clouds: '修订云线',
}

/** The on/off settings that tick at once: they show the new value before the view redraws. */
export type QuickProps = Partial<
  Pick<
    ViewPropsPatch,
    | 'hiddenCategories'
    | 'hiddenElementIds'
    | 'showClearanceLabels'
    | 'hideDeviceMarks'
    | 'hiddenDraftingCategories'
    | 'showHiddenLines'
    | 'hiddenLineCategories'
    | 'linkedHiddenLines'
    | 'showLineCodes'
    | 'offsetStackedRuns'
    | 'stackedRunCallout'
    | 'cropView'
    | 'showCropBox'
    | 'annotationCrop'
  >
>

/**
 * Disciplines a view can be drawn for, from the registry (the model's add-ons and firm rows included); documentation and general draw nothing of their own.
 * A discipline the view already carries that this registry doesn't know (an add-on turned off since) stays listed, in its own words, so the field never reads blank.
 */
export function viewDisciplineChoices(current?: string | null): ReadonlyArray<{ readonly value: string; readonly label: string }> {
  const rows = [
    { value: 'all', label: '全部以墨色绘制' },
    ...listDisciplines()
      .filter((d) => d.id !== 'documentation' && d.id !== 'general')
      .map((d) => ({ value: d.id, label: d.parent ? `${disciplineLabel(d.parent)} › ${d.label}` : d.label })),
  ]
  return current && !rows.some((r) => r.value === current)
    ? [...rows, { value: current, label: `${disciplineLabel(current)}（不在本模型的插件中）` }]
    : rows
}

/**
 * Lines and colours: how the view (or view template) draws (visual style, detail, hidden lines,
 * cut fill), symbol scaling, and inline service codes.
 */
export function LinesFields({
  view,
  canEditDetail,
  canEditVisual,
  set,
  setQuick,
  onOpenTextStyles,
  showVisual = true,
  showDetail = true,
  showPlanDetailOptions,
  showCutPattern,
  showVisibilityGraphicsLink = true,
  idPrefix = 'vp',
  children,
}: {
  view: ViewElement
  canEditDetail: boolean
  canEditVisual: boolean
  set: (patch: ViewPropsPatch, label: string) => void
  setQuick: (patch: QuickProps, label: string) => void
  onOpenTextStyles?: () => void
  showVisual?: boolean
  showDetail?: boolean
  showPlanDetailOptions?: boolean
  showCutPattern?: boolean
  showVisibilityGraphicsLink?: boolean
  idPrefix?: string
  children?: ReactNode
}) {
  const props = view.props ?? {}
  const style = props.visualStyle ?? 'hidden_line'
  const detail = props.detailLevel ?? 'medium'
  const hiddenLinesUnavailable = !canEditVisual || style === 'wireframe' || style === 'shaded'
  const globalHidden = props.showHiddenLines === true
  const hiddenOverrideCount = (props.hiddenLineCategories ?? []).length
  const isDefaultPrefix = idPrefix === 'vp'
  const planDetails = showPlanDetailOptions ?? (view.viewType === 'floor_plan' || view.viewType === 'ceiling_plan')
  const cutPatternVisible = showCutPattern ?? view.viewType === 'section'

  const openVisibilityGraphics = () => {
    const section = document.querySelector('[data-testid="panel-section-vp-visibility-graphics"]')
    if (section?.getAttribute('data-collapsed') === 'true') {
      const toggle = section.querySelector<HTMLButtonElement>('[data-testid="panel-section-toggle-vp-visibility-graphics"]')
      toggle?.click()
    }
    const target = document.getElementById('view-visibility-graphics')
    target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  return (
    <FieldSet
      id={isDefaultPrefix ? 'view-lines' : `${idPrefix}-lines`}
      data-testid={isDefaultPrefix ? 'view-graphics' : `${idPrefix}-graphics`}
      className="scroll-mt-4"
    >
      <FieldGroup className="gap-3">
        {showVisual && (
          <Field>
            <FieldLabel htmlFor={`${idPrefix}-style`}>视觉样式</FieldLabel>
            <Select
              value={style}
              onValueChange={(v) => {
                const picked = VISUAL_STYLES.find((s) => s === v)
                if (picked) set({ visualStyle: picked }, 'change the visual style')
              }}
              disabled={!canEditVisual}
            >
              <SelectTrigger
                id={`${idPrefix}-style`}
                size="sm"
                data-testid={isDefaultPrefix ? 'view-visual-style' : `${idPrefix}-visual-style`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {VISUAL_STYLES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {VISUAL_STYLE_LABEL[s].label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldDescription className="text-xs">{VISUAL_STYLE_LABEL[style].hint}</FieldDescription>
          </Field>
        )}
        {showDetail && (
          <Field>
            <FieldLabel>细节等级</FieldLabel>
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={detail}
              disabled={!canEditDetail}
              aria-label="细节等级"
              data-testid={isDefaultPrefix ? 'view-detail-level' : `${idPrefix}-detail-level`}
              onValueChange={(v) => {
                const level = DETAIL_LEVELS.find((d) => d === v)
                if (level) set({ detailLevel: level }, 'change the detail level')
              }}
            >
              <ToggleGroupItem value="coarse" data-testid={isDefaultPrefix ? undefined : `${idPrefix}-detail-level-coarse`}>
                粗略
              </ToggleGroupItem>
              <ToggleGroupItem value="medium" data-testid={isDefaultPrefix ? undefined : `${idPrefix}-detail-level-medium`}>
                中等
              </ToggleGroupItem>
              <ToggleGroupItem value="fine" data-testid={isDefaultPrefix ? undefined : `${idPrefix}-detail-level-fine`}>
                精细
              </ToggleGroupItem>
            </ToggleGroup>
            <FieldDescription className="text-xs">{DETAIL_HINT[detail]}</FieldDescription>
          </Field>
        )}
        {showDetail && planDetails && (
          <>
            <Field>
              <FieldLabel htmlFor={`${idPrefix}-symbol-scale`}>符号尺寸</FieldLabel>
              <Select
                value={String(props.symbolScale ?? 1)}
                disabled={!canEditDetail}
                onValueChange={(v) => {
                  const n = Number(v)
                  if (Number.isFinite(n) && n >= 0.5 && n <= 3) set({ symbolScale: n }, 'change the symbol size')
                }}
              >
                <SelectTrigger
                  id={`${idPrefix}-symbol-scale`}
                  data-testid={isDefaultPrefix ? 'view-symbol-scale' : `${idPrefix}-symbol-scale`}
                  className="h-8 text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="0.75">75%（紧凑）</SelectItem>
                    <SelectItem value="1">100%（标准）</SelectItem>
                    <SelectItem value="1.25">125%（大）</SelectItem>
                    <SelectItem value="1.5">150%（特大）</SelectItem>
                    <SelectItem value="2">200%（演示）</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldDescription className="text-xs">按比例缩放本平面图上的标注符号和最小图纸高度，不移动构件。</FieldDescription>
            </Field>
            {onOpenTextStyles && (
              <Field>
                <FieldLabel>文字类型</FieldLabel>
                <Button variant="outline" size="sm" className="w-full" onClick={onOpenTextStyles} data-testid="view-open-text-styles">
                  编辑文字类型与不透明遮罩…
                </Button>
                <FieldDescription className="text-xs">为设备标记、回路标签和标记统一字体、字高和白色背景。</FieldDescription>
              </Field>
            )}
            <Field orientation="horizontal">
              <Checkbox
                id={`${idPrefix}-line-codes`}
                data-testid={isDefaultPrefix ? undefined : `${idPrefix}-line-codes`}
                checked={props.showLineCodes !== false}
                disabled={!canEditDetail}
                onCheckedChange={(v) => setQuick({ showLineCodes: v === true }, v === true ? 'show inline service codes' : 'hide inline service codes')}
              />
              <FieldContent>
                <FieldLabel htmlFor={`${idPrefix}-line-codes`} className="font-normal">
                  行内服务代码
                </FieldLabel>
                <FieldDescription className="text-xs">沿单线示意图管线打印重复的系统代码（CW、SAN、G…）。</FieldDescription>
              </FieldContent>
            </Field>
            {(() => {
              const stackedOn = view.viewType === 'ceiling_plan' ? props.offsetStackedRuns === true : props.offsetStackedRuns !== false
              const spacingNum = props.stackedRunSpacingMm ?? 1.6
              const spacingVal = String(spacingNum)
              const presets: readonly { readonly value: string; readonly label: string }[] = [
                { value: '1', label: '1.0 mm（紧凑）' },
                { value: '1.6', label: '1.6 mm（标准）' },
                { value: '1.8', label: '1.8 mm（中等）' },
                { value: '2.2', label: '2.2 mm（宽）' },
                { value: '3', label: '3.0 mm（特宽）' },
              ]
              const hasPreset = presets.some((p) => p.value === spacingVal)
              return (
                <>
                  <Field orientation="horizontal">
                    <Checkbox
                      id={`${idPrefix}-offset-stacked-runs`}
                      data-testid={`${idPrefix}-offset-stacked-runs`}
                      checked={stackedOn}
                      disabled={!canEditDetail}
                      onCheckedChange={(v) => setQuick({ offsetStackedRuns: v === true }, v === true ? 'offset stacked runs on plan' : 'draw stacked runs at true 3D position')}
                    />
                    <FieldContent>
                      <FieldLabel htmlFor={`${idPrefix}-offset-stacked-runs`} className="font-normal">
                        偏移堆叠管线（2D 示意图）
                      </FieldLabel>
                      <FieldDescription className="text-xs">
                        在平面图和 PDF 上将垂直堆叠的单线管线视觉展开（避开墙体），不移动 3D 几何。
                      </FieldDescription>
                    </FieldContent>
                  </Field>
                  {stackedOn && (
                    <div className="flex flex-col gap-2 pl-6">
                      <Field>
                        <FieldLabel htmlFor={`${idPrefix}-stacked-run-spacing`} className="font-normal">
                          堆叠管线间距（图纸）
                        </FieldLabel>
                        <Select
                          value={spacingVal}
                          disabled={!canEditDetail}
                          onValueChange={(v) => {
                            const n = Number(v)
                            if (Number.isFinite(n)) set({ stackedRunSpacingMm: n }, `stacked run spacing ${n} mm`)
                          }}
                        >
                          <SelectTrigger id={`${idPrefix}-stacked-run-spacing`} data-testid={`${idPrefix}-stacked-run-spacing`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {!hasPreset && <SelectItem value={spacingVal}>{spacingNum} mm（自定义）</SelectItem>}
                              {presets.map((opt) => (
                                <SelectItem key={opt.value} value={opt.value}>
                                  {opt.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field orientation="horizontal">
                        <Checkbox
                          id={`${idPrefix}-stacked-run-callout`}
                          data-testid={`${idPrefix}-stacked-run-callout`}
                          checked={props.stackedRunCallout === true}
                          disabled={!canEditDetail}
                          onCheckedChange={(v) => setQuick({ stackedRunCallout: v === true }, v === true ? 'show combined stacked-run callouts' : 'hide combined stacked-run callouts')}
                        />
                        <FieldContent>
                          <FieldLabel htmlFor={`${idPrefix}-stacked-run-callout`} className="font-normal">
                            堆叠管线合并引出标注
                          </FieldLabel>
                          <FieldDescription className="text-xs">
                            在一个多行引出框中列出每条堆叠管线的服务代码、尺寸和标高。
                          </FieldDescription>
                        </FieldContent>
                      </Field>
                    </div>
                  )}
                </>
              )
            })()}
          </>
        )}
        {showVisual && (
          <Field orientation="horizontal">
            <Checkbox
              id={`${idPrefix}-hidden-lines`}
              data-testid={isDefaultPrefix ? undefined : `${idPrefix}-hidden-lines`}
              checked={globalHidden}
              disabled={hiddenLinesUnavailable}
              onCheckedChange={(v) => setQuick({ showHiddenLines: v === true }, v === true ? 'show hidden lines' : 'remove hidden lines')}
            />
            <FieldContent>
              <FieldLabel htmlFor={`${idPrefix}-hidden-lines`} className="font-normal">
                显示隐藏线（所有类别）
              </FieldLabel>
              <FieldDescription className="text-xs">
                {style === 'wireframe'
                  ? '线框已绘制每条边线。'
                  : style === 'shaded'
                    ? '着色不绘制边线；请选择着色加边线或隐藏线。'
                    : showVisibilityGraphicsLink
                      ? '以虚线绘制被遮挡的边线。要覆盖设置，请使用'
                      : '以虚线绘制被遮挡的边线。在「可见性 / 图形」中按类别配置隐藏线。'}
                {showVisibilityGraphicsLink && style !== 'wireframe' && style !== 'shaded' && (
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    className="h-auto max-w-full p-0 text-left align-baseline text-xs whitespace-normal text-foreground underline"
                    data-testid="vp-open-visibility-graphics"
                    onClick={openVisibilityGraphics}
                  >
                    可见性 / 图形（类别）{hiddenOverrideCount > 0 ? `（${hiddenOverrideCount} 项生效）` : ''}
                  </Button>
                )}
                {showVisibilityGraphicsLink && style !== 'wireframe' && style !== 'shaded' && '.'}
              </FieldDescription>
            </FieldContent>
          </Field>
        )}
        {showDetail && cutPatternVisible && (
          <Field>
            <FieldLabel>风管与管道切口填充</FieldLabel>
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={props.cutPattern ?? 'cross'}
              disabled={!canEditDetail}
              aria-label="风管与管道切口的填充方式"
              data-testid={isDefaultPrefix ? undefined : `${idPrefix}-cut-pattern`}
              onValueChange={(v) => {
                const picked = (['cross', 'solid', 'hatch'] as const).find((c) => c === v)
                if (picked) set({ cutPattern: picked }, 'change the cut fill')
              }}
            >
              {(['cross', 'solid', 'hatch'] as const).map((c) => (
                <ToggleGroupItem key={c} value={c}>
                  {CUT_PATTERN_LABEL[c]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>
        )}
        {children}
      </FieldGroup>
    </FieldSet>
  )
}

function autoTopHint(view: ViewElement, levels: readonly Level[]): { readonly short: string; readonly full: string } {
  const levelName = view.props?.level
  if (!levelName) return { short: '自动', full: '自动' }
  const own = levels.find((l) => l.name === levelName)
  const floorMm = own?.elevationMm ?? view.props?.levelElevationMm ?? 0
  let nextStory: Level | null = null
  let highestRoof: Level | null = null
  for (const l of levels) {
    if (l.elevationMm <= floorMm + 1) continue
    if (isBuildingStoryLevel(l)) {
      if (!nextStory || l.elevationMm < nextStory.elevationMm) nextStory = l
    } else if (isRoofDatumLevel(l)) {
      if (!highestRoof || l.elevationMm > highestRoof.elevationMm) highestRoof = l
    }
  }
  const target = nextStory ?? highestRoof
  if (!target) return { short: '自动', full: '自动（到达楼层）' }
  const ft = Math.round(((target.elevationMm - floorMm) / FT) * 10) / 10
  return { short: `自动 (${ft} ft)`, full: `自动至 ${target.name} (${ft} ft)` }
}

/**
 * What a plan shows, top to bottom: the top of the view, where walls are cut,
 * the bottom, and how far below the bottom it still sees. Applies to our model
 * and to the linked models alike. Top and bottom are blank until set (no limit).
 */
export function HeightRangeFields({
  view,
  levels,
  canEdit,
  set,
  showFloorUnderlayOption,
  idPrefix = 'vp',
}: {
  view: ViewElement
  levels: readonly Level[]
  canEdit: boolean
  set: (patch: ViewPropsPatch, label: string) => void
  showFloorUnderlayOption?: boolean
  idPrefix?: string
}) {
  const props = view.props ?? {}
  const isRcp = view.viewType === 'ceiling_plan'
  const showUnderlay = showFloorUnderlayOption ?? isRcp
  const isDefaultPrefix = idPrefix === 'vp'
  const cut = props.cutHeightMm ?? DEFAULT_CUT_HEIGHT_MM
  const autoTop = autoTopHint(view, levels)
  const topMode: 'auto' | 'level_above' | 'associated_level' | 'unlimited' =
    props.viewTopRef === 'unlimited'
      ? 'unlimited'
      : props.viewTopRef === 'level_above'
        ? 'level_above'
        : props.viewTopRef === 'associated_level' || props.viewTopMm !== undefined
          ? 'associated_level'
          : 'auto'
  return (
    <FieldSet
      id={isDefaultPrefix ? 'view-range' : `${idPrefix}-view-range`}
      data-testid={isDefaultPrefix ? 'view-range' : `${idPrefix}-view-range`}
      className="scroll-mt-4"
    >
      <FieldLegend variant="label">{isRcp ? '反射天花板视图范围' : '本视图显示的内容'}</FieldLegend>
      <FieldDescription className="text-xs">
        {isRcp
          ? '从切面向上看向天花板及其上方夹层。本模型和链接模型都遵循它。'
          : '高度相对于本楼层或上一层（Revit 标准）。本模型和链接模型都遵循。'}
      </FieldDescription>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-top-ref`}>顶面</FieldLabel>
        <Select
          value={topMode}
          disabled={!canEdit}
          onValueChange={(v) => {
            if (v === 'auto') set({ viewTopRef: null, viewTopMm: null }, 'reset view top to automatic (level above)')
            else if (v === 'level_above') set({ viewTopRef: 'level_above', viewTopMm: 0 }, 'set view top to level above')
            else if (v === 'associated_level') set({ viewTopRef: 'associated_level', viewTopMm: Math.max(cut, Math.round(12 * FT)) }, 'set view top relative to associated level')
            else if (v === 'unlimited') set({ viewTopRef: 'unlimited', viewTopMm: null }, 'set view top to unlimited')
          }}
        >
          <SelectTrigger id={`${idPrefix}-top-ref`} size="sm" data-testid={`${idPrefix}-top-ref`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="auto">自动 ({autoTop.short})</SelectItem>
              <SelectItem value="level_above">上一层 + 偏移</SelectItem>
              <SelectItem value="associated_level">关联楼层 + 偏移</SelectItem>
              <SelectItem value="unlimited">无限制（无上裁切）</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        {topMode === 'level_above' ? (
          <NumberField
            key={`${idPrefix}-top-above:${props.viewTopMm ?? 0}`}
            id={`${idPrefix}-top`}
            testId={isDefaultPrefix ? undefined : `${idPrefix}-top`}
            label="与上一层的偏移 (ft)"
            value={(props.viewTopMm ?? 0) / FT}
            disabled={!canEdit}
            allowNegative
            description="0 = 与上一层齐平；负值则低于板底。"
            onCommit={(ft) => set({ viewTopRef: 'level_above', viewTopMm: ft * FT }, 'change top offset from level above')}
          />
        ) : topMode === 'unlimited' ? (
          <Field>
            <FieldLabel>顶面 (ft)</FieldLabel>
            <FieldDescription className="text-xs pt-1">无限制——顶部的风管、管道和屋顶设备始终显示。</FieldDescription>
          </Field>
        ) : (
          <NumberField
            key={`${idPrefix}-top:${props.viewTopMm ?? 'none'}`}
            id={`${idPrefix}-top`}
            testId={isDefaultPrefix ? undefined : `${idPrefix}-top`}
            label="顶面 (ft)"
            value={props.viewTopMm === undefined ? null : props.viewTopMm / FT}
            disabled={!canEdit}
            optional
            placeholder={autoTop.short}
            description={props.viewTopMm === undefined ? `${autoTop.full}。` : '此高度以上无内容显示。'}
            onCommit={(ft) => set({ viewTopRef: 'associated_level', viewTopMm: ft * FT }, 'change the top of the view')}
            onClear={() => set({ viewTopRef: null, viewTopMm: null }, 'reset top of the view to automatic')}
          />
        )}
        <NumberField
          key={`${idPrefix}-cut:${cut}`}
          id={`${idPrefix}-cut`}
          testId={isDefaultPrefix ? undefined : `${idPrefix}-cut`}
          label="切口高度 (ft)"
          value={cut / FT}
          disabled={!canEdit}
          description={isRcp ? '天花板图从此向上看。' : '墙体在此切口。'}
          onCommit={(ft) => set({ cutHeightMm: ft * FT }, 'change the cut height')}
        />
        <NumberField
          key={`${idPrefix}-bottom:${props.viewBottomMm ?? 'none'}`}
          id={`${idPrefix}-bottom`}
          testId={isDefaultPrefix ? undefined : `${idPrefix}-bottom`}
          label="底面 (ft)"
          value={props.viewBottomMm === undefined ? null : props.viewBottomMm / FT}
          disabled={!canEdit}
          optional
          allowNegative
          placeholder="无限制"
          description="此高度以下，只能看到深度范围内到达的内容。"
          onCommit={(ft) => set({ viewBottomMm: ft * FT }, 'change the bottom of the view')}
          onClear={() => set({ viewBottomMm: null }, 'show everything below the cut')}
        />
        <NumberField
          key={`${idPrefix}-depth:${props.viewDepthMm ?? 0}`}
          id={`${idPrefix}-view-depth`}
          testId={isDefaultPrefix ? undefined : `${idPrefix}-view-depth`}
          label="底面以下深度 (ft)"
          value={(props.viewDepthMm ?? 0) / FT}
          disabled={!canEdit}
          description={props.viewBottomMm === undefined ? '同时将底面设为楼层高度。' : '可见底面以下的内容。'}
          onCommit={(ft) => set({ viewDepthMm: ft * FT, ...(props.viewBottomMm === undefined ? { viewBottomMm: 0 } : {}) }, 'change how far below the bottom the view sees')}
        />
      </div>
      {showUnderlay && (
        <Field orientation="horizontal">
          <Checkbox
            id={`${idPrefix}-floor-underlay`}
            data-testid={`${idPrefix}-floor-underlay`}
            checked={props.showFloorUnderlay === true}
            disabled={!canEdit}
            onCheckedChange={(v) => set({ showFloorUnderlay: v === true }, v === true ? 'show floor underlay on ceiling plan' : 'hide floor underlay on ceiling plan')}
          />
          <FieldContent>
            <FieldLabel htmlFor={`${idPrefix}-floor-underlay`}>显示地板衬垫</FieldLabel>
            <FieldDescription className="text-xs">在切面下方绘制门窗、开启方向、家具和柜体，供协调参考。</FieldDescription>
          </FieldContent>
        </Field>
      )}
    </FieldSet>
  )
}

/** Shared annotation toggles (clearance labels and repetitive device marks) used by ViewPropertiesPanel and ViewTemplateSection. */
export function AnnotationsFields({
  props,
  canEdit,
  setQuick,
  idPrefix = 'vp',
}: {
  props: ViewProps
  canEdit: boolean
  setQuick: (patch: QuickProps, label: string) => void
  idPrefix?: string
}) {
  return (
    <FieldGroup className="gap-1.5">
      <Field orientation="horizontal">
        <Checkbox
          id={`${idPrefix}-clearance-labels`}
          checked={props.showClearanceLabels !== false}
          disabled={!canEdit}
          data-testid={`${idPrefix}-clearance-labels`}
          onCheckedChange={(v) => setQuick({ showClearanceLabels: v === true }, v === true ? 'show clearance labels' : 'hide clearance labels')}
        />
        <FieldContent>
          <FieldLabel htmlFor={`${idPrefix}-clearance-labels`} className="font-normal">
            显示净距标签
          </FieldLabel>
          <FieldDescription className="text-xs">适用于所有专业（工作净距、服务可达区域等）。取消勾选可保留虚线轮廓但不显示文字。</FieldDescription>
        </FieldContent>
      </Field>
      <Field orientation="horizontal">
        <Checkbox
          id={`${idPrefix}-hide-device-marks`}
          checked={props.hideDeviceMarks === true}
          disabled={!canEdit}
          data-testid={`${idPrefix}-hide-device-marks`}
          onCheckedChange={(v) => setQuick({ hideDeviceMarks: v === true }, v === true ? 'hide repetitive device marks' : 'show device marks')}
        />
        <FieldContent>
          <FieldLabel htmlFor={`${idPrefix}-hide-device-marks`} className="font-normal">
            隐藏重复设备标记
          </FieldLabel>
          <FieldDescription className="text-xs">抑制重复墙面/天花设备上的自动标记，同时保留主要设备标签。</FieldDescription>
        </FieldContent>
      </Field>
    </FieldGroup>
  )
}

/** Shared drafting-category visibility checkboxes used by ViewPropertiesPanel and ViewTemplateSection. */
export function DraftingCategoriesFields({
  props,
  canEdit,
  setQuick,
  idPrefix = 'vp',
}: {
  props: ViewProps
  canEdit: boolean
  setQuick: (patch: QuickProps, label: string) => void
  idPrefix?: string
}) {
  const hiddenDrafting = new Set<DraftingCategory>(props.hiddenDraftingCategories ?? [])
  return (
    <>
      <FieldGroup className="gap-1.5">
        {DRAFTING_CATEGORIES.map((c) => (
          <Field key={c} orientation="horizontal">
            <Checkbox
              id={`${idPrefix}-draft-${c}`}
              checked={!hiddenDrafting.has(c)}
              disabled={!canEdit}
              data-testid={`${idPrefix}-draft-${c}`}
              onCheckedChange={(v) => {
                const next = new Set(hiddenDrafting)
                if (v === true) next.delete(c)
                else next.add(c)
                setQuick({ hiddenDraftingCategories: [...next] }, `${v === true ? '显示' : '隐藏'} ${DRAFTING_LABEL[c].toLowerCase()}`)
              }}
            />
            {c === 'insulation' ? (
              <FieldContent>
                <FieldLabel htmlFor={`${idPrefix}-draft-${c}`} className="font-normal">
                  {DRAFTING_LABEL[c]}
                </FieldLabel>
                <FieldDescription className="text-xs">仅绘制 2D 绘图保温层线。图形管线保温层在「可见性 / 图形 › 管线保温」中。</FieldDescription>
              </FieldContent>
            ) : (
              <FieldLabel htmlFor={`${idPrefix}-draft-${c}`} className="font-normal">
                {DRAFTING_LABEL[c]}
              </FieldLabel>
            )}
          </Field>
        ))}
      </FieldGroup>
      <FieldDescription>
        隐藏的绘图类别仍保留在视图中，只是不在此显示或打印。隐藏「标记」会同时关闭已放置标记和自动标签；如只想隐藏已放置标记、回路标签、设备与设备标记或房间与空间标签，请使用「可见性 / 图形」。放大详图引出标注保持可见，直到隐藏「引出标注」。
      </FieldDescription>
    </>
  )
}

export function NumberField({
  id,
  testId,
  label,
  value,
  disabled,
  description,
  allowNegative = false,
  optional = false,
  placeholder,
  onCommit,
  onClear,
}: {
  id: string
  testId?: string
  label: string
  /** Null shows the field blank (optional fields: no value set). */
  value: number | null
  disabled: boolean
  description: string
  allowNegative?: boolean
  /** Blank is allowed and means "no value": `onClear` runs. */
  optional?: boolean
  placeholder?: string
  onCommit: (value: number) => void
  onClear?: () => void
}) {
  const [text, setText] = useState(value === null ? '' : value.toFixed(2).replace(/\.?0+$/, ''))
  const [error, setError] = useState<string | null>(null)
  const commit = () => {
    if (text.trim() === '' && optional) {
      setError(null)
      if (value !== null) onClear?.()
      return
    }
    const n = Number(text)
    if (text.trim() === '' || !Number.isFinite(n) || (!allowNegative && n < 0)) {
      setError(optional ? '请输入英尺数，如 4 或 4.5，或留空表示无限制。' : '请输入英尺数，如 4 或 4.5。')
      return
    }
    setError(null)
    if (value === null || Math.abs(n - value) > 1e-6) onCommit(n)
  }
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        data-testid={testId}
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
        }}
        className="h-8"
      />
      {(error || description) && <FieldDescription className={error ? 'text-danger-600' : undefined}>{error ?? description}</FieldDescription>}
    </Field>
  )
}
