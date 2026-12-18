'use client'

import { ChevronDown } from 'lucide-react'
import { LINE_WEIGHTS, REFERENCE_DISPLAY_PRESETS, REFERENCE_PRESET_LABEL, MAX_REFERENCE_TRANSPARENCY_PCT, type LineWeight, type ReferenceCategoryDisplay, type ReferenceDisplayPreset } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../../ui/collapsible'
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Slider } from '../../ui/slider'
import type { LinkedDisplay } from './use-linked-display'
import { LinkedDisplayBeforeAfter, LinkedDisplayPreview } from './LinkedDisplayPreview'

/**
 * Controls for how a linked model draws: a one-click choice (Normal,
 * Halftone, See-through, Underlay, Hidden) on each linked model card, and in
 * View properties the same choice plus how see-through it is in 3D and
 * per-category exceptions.
 */

const PRESET_HINT: Record<ReferenceDisplayPreset | 'custom', string> = {
  normal: '完整色彩与线型，与建筑师绘制时一致。',
  halftone: '较浅的灰色线型；在 3D 中略带透视。',
  transparent: '灰色且 3D 中透视明显，其后可以看到你的工作。',
  underlay: '极淡，你的图纸画在其上：纸面比灰度更浅，3D 中基本透视。',
  hidden: '此视图中不绘制、不打印、不可拾取。链接仍在；另选视图即可恢复。',
  custom: '在下方手动设置（透视程度或按类别）。',
}

const PEN_LABEL: Record<LineWeight, string> = { thin: '细', medium: '中', wide: '宽', heavy: '重' }

function isPreset(value: string): value is ReferenceDisplayPreset {
  return (REFERENCE_DISPLAY_PRESETS as readonly string[]).includes(value)
}

interface SelectProps {
  readonly display: LinkedDisplay
  readonly referenceId: string
  readonly label: string
  /** Why it can't change (shown, and the control stays usable for this tab only when the hook allows it). */
  readonly disabledReason?: string | null
}

/** The one-click display choice for one linked model in whatever is open. */
export function LinkedModelDisplaySelect({ display, referenceId, label, disabledReason = null }: SelectProps) {
  const { preset } = display.entry(referenceId)
  const id = `linked-display-${referenceId}`
  return (
    <Field orientation="horizontal" className="gap-2" data-testid="linked-model-display">
      <FieldLabel htmlFor={id} className="shrink-0 text-xs font-normal text-muted-foreground">
        在 {display.targetLabel}
      </FieldLabel>
      <Select
        value={preset}
        disabled={disabledReason !== null}
        onValueChange={(value) => {
          if (isPreset(value)) display.setPreset(referenceId, label, value)
        }}
      >
        <SelectTrigger id={id} size="sm" className="h-7 min-w-32 text-xs" aria-label={`${label} 在 ${display.targetLabel} 中的显示方式`} title={disabledReason ?? PRESET_HINT[preset]}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {REFERENCE_DISPLAY_PRESETS.map((p) => (
              <SelectItem key={p} value={p} className="text-xs" title={PRESET_HINT[p]}>
                <LinkedDisplayPreview preset={p} className="h-5 w-8" />
                {REFERENCE_PRESET_LABEL[p]}
              </SelectItem>
            ))}
            {preset === 'custom' && (
              <SelectItem value="custom" disabled className="text-xs">
                {REFERENCE_PRESET_LABEL.custom}
              </SelectItem>
            )}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

/** Common categories of an architect's model a person turns down or off. */
export const LINKED_CATEGORY_CHOICES: readonly { readonly category: string; readonly label: string }[] = [
  { category: 'IFCWALL', label: '墙体' },
  { category: 'IFCDOOR', label: '门' },
  { category: 'IFCWINDOW', label: '窗' },
  { category: 'IFCSLAB', label: '楼板' },
  { category: 'IFCROOF', label: '屋顶' },
  { category: 'IFCCOVERING', label: '吊顶与饰面' },
  { category: 'IFCCOLUMN', label: '柱' },
  { category: 'IFCFURNISHINGELEMENT', label: '家具' },
]

type CategoryChoice = 'follow' | 'halftone' | 'ink' | 'hidden'
const CATEGORY_CHOICES: readonly CategoryChoice[] = ['follow', 'halftone', 'ink', 'hidden']
const CATEGORY_CHOICE_LABEL: Record<CategoryChoice, string> = { follow: '跟随模型', halftone: '灰度', ink: '全色', hidden: '隐藏' }

function categoryChoice(c: ReferenceCategoryDisplay | undefined): CategoryChoice {
  if (!c) return 'follow'
  if (c.visible === false) return 'hidden'
  if (c.halftone === true) return 'halftone'
  if (c.halftone === false) return 'ink'
  return 'follow'
}

function categoryOverride(choice: CategoryChoice): ReferenceCategoryDisplay | null {
  switch (choice) {
    case 'follow':
      return null
    case 'hidden':
      return { visible: false }
    case 'halftone':
      return { halftone: true }
    case 'ink':
      return { halftone: false }
  }
}

function isCategoryChoice(value: string): value is CategoryChoice {
  return (CATEGORY_CHOICES as readonly string[]).includes(value)
}

interface FieldsProps {
  readonly display: LinkedDisplay
  readonly references: readonly { readonly id: string; readonly label: string }[]
  readonly canEdit: boolean
  readonly disabledHint: string | null
}

/** View properties › Linked models in this view. */
export function LinkedModelDisplayFields({ display, references, canEdit, disabledHint }: FieldsProps) {
  const reason = canEdit ? null : disabledHint
  return (
    <FieldGroup className="gap-3" data-testid="linked-model-display-fields">
      {references.map((r) => {
        const { stored, resolved, preset } = display.entry(r.id)
        const sliderId = `linked-transparency-${r.id}`
        return (
          <div key={r.id} className="flex flex-col gap-2" data-testid="linked-model-display-row" data-preset={preset}>
            <p className="text-xs font-medium">{r.label}</p>
            <LinkedModelDisplaySelect display={display} referenceId={r.id} label={r.label} disabledReason={reason} />
            <FieldDescription className="text-xs">{reason ?? PRESET_HINT[preset]}</FieldDescription>
            <LinkedDisplayBeforeAfter preset={preset} />
            {display.surface === 'drawing' && resolved.visible && (
              <div className="grid grid-cols-2 gap-2" data-testid="linked-model-pens">
                {(['cut', 'beyond'] as const).map((kind) => {
                  const current = kind === 'cut' ? stored?.cutPen : stored?.beyondPen
                  return (
                    <Field key={kind}>
                      <FieldLabel htmlFor={`linked-pen-${kind}-${r.id}`} className="text-xs font-normal">
                        {kind === 'cut' ? '剖切线（墙体）' : '剖切线以下'}
                      </FieldLabel>
                      <Select
                        value={current ?? 'default'}
                        disabled={!canEdit}
                        onValueChange={(value) => {
                          const pen = LINE_WEIGHTS.find((w) => w === value) ?? null
                          if (pen !== (current ?? null)) display.setPen(r.id, r.label, kind, pen)
                        }}
                      >
                        <SelectTrigger id={`linked-pen-${kind}-${r.id}`} size="sm" className="h-7 text-xs" aria-label={`${r.label} ${kind === 'cut' ? '剖切' : '剖切以下'}线宽`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value="default" className="text-xs">
                              {kind === 'cut' ? '默认（宽）' : '默认（细）'}
                            </SelectItem>
                            {LINE_WEIGHTS.map((w) => (
                              <SelectItem key={w} value={w} className="text-xs">
                                {PEN_LABEL[w]}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                  )
                })}
              </div>
            )}
            {display.surface === '3d' && resolved.visible && (
              <Field>
                <FieldLabel htmlFor={sliderId} className="text-xs font-normal">
                  3D 中透视度：{resolved.transparencyPct}%
                </FieldLabel>
                <Slider
                  id={sliderId}
                  min={0}
                  max={MAX_REFERENCE_TRANSPARENCY_PCT}
                  step={5}
                  value={[resolved.transparencyPct]}
                  disabled={!canEdit}
                  aria-label={`${r.label} 在 3D 中的透视程度`}
                  onValueCommit={([pct]) => {
                    if (pct !== undefined && pct !== resolved.transparencyPct) display.setTransparency(r.id, r.label, pct)
                  }}
                />
              </Field>
            )}
            {resolved.visible && (
              <Collapsible>
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="sm" className="h-7 w-fit px-1 text-xs">
                    <ChevronDown data-icon="inline-start" />
                    按类别{Object.keys(resolved.categories).length > 0 ? `（${Object.keys(resolved.categories).length} 项已更改）` : ''}
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <FieldGroup className="gap-1 pl-2">
                    {LINKED_CATEGORY_CHOICES.map((c) => {
                      const id = `linked-cat-${r.id}-${c.category}`
                      const choice = categoryChoice(stored?.categories?.[c.category])
                      return (
                        <Field key={c.category} orientation="horizontal" className="justify-between gap-2">
                          <FieldContent>
                            <FieldLabel htmlFor={id} className="text-xs font-normal">
                              {c.label}
                            </FieldLabel>
                          </FieldContent>
                          <Select
                            value={choice}
                            disabled={!canEdit}
                            onValueChange={(value) => {
                              if (isCategoryChoice(value) && value !== choice) display.setCategory(r.id, r.label, c.category, categoryOverride(value))
                            }}
                          >
                            <SelectTrigger id={id} size="sm" className="h-7 w-32 text-xs" aria-label={`${c.label}（${r.label}）`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectGroup>
                                {CATEGORY_CHOICES.map((k) => (
                                  <SelectItem key={k} value={k} className="text-xs">
                                    {CATEGORY_CHOICE_LABEL[k]}
                                  </SelectItem>
                                ))}
                              </SelectGroup>
                            </SelectContent>
                          </Select>
                        </Field>
                      )
                    })}
                  </FieldGroup>
                </CollapsibleContent>
              </Collapsible>
            )}
          </div>
        )
      })}
    </FieldGroup>
  )
}
