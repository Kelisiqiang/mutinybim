'use client'

import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, EyeOff, RotateCcw, TriangleAlert } from 'lucide-react'
import { diagramKindLabel, elementsOfKind, evaluateDiagram, resolveField, type DiagramHints, type ModelState, type ViewElement } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Separator } from '../../ui/separator'
import { Switch } from '../../ui/switch'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import type { SubmitCommand } from '../views-sheets/types'
import {
  diagramEmptyMessage,
  hintsCommand,
  isComposableSchematicDiagram,
  isPipingDiagram,
  isTreeOrderingDiagram,
  movedCount,
  reorderCommand,
  scopePresetsForDiagramKind,
  siblingsOf,
} from './diagram-commands'
import { PipingDiagramProperties } from './PipingDiagramProperties'

interface Props {
  readonly model: ModelState
  readonly view: ViewElement
  readonly selectedIds: readonly string[]
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: SubmitCommand
  /** Select a model element (a warning's equipment). */
  readonly onSelect: (elementId: string) => void
}

/**
 * A live diagram's own properties: what it draws now and its warnings, and
 * the engineer's layout choices (direction, look, detail, what it shows, the
 * order of what a source feeds). Each change is one undoable hint edit; the
 * drawing itself always comes from the model.
 */
export function DiagramProperties({ model, view, selectedIds, canEdit, blockedReason, submit, onSelect }: Props) {
  const [error, setError] = useState<string | null>(null)
  const def = view.props?.diagram
  const evaluation = useMemo(() => evaluateDiagram(model.elements, view), [model.elements, view])
  if (!def || !evaluation) return null
  const hints: DiagramHints = def.hints ?? {}
  const isOneLine = def.kind === 'one_line'
  const isTreeDiagram = isTreeOrderingDiagram(view)
  const isSchematic = isComposableSchematicDiagram(view)
  const scopePresets = scopePresetsForDiagramKind(def.kind)
  const piping = isPipingDiagram(view)
  if (piping) return <PipingDiagramProperties model={model} view={view} selectedIds={selectedIds} canEdit={canEdit} blockedReason={blockedReason} submit={submit} />
  const disabledReason = canEdit ? null : blockedReason
  const set = (patch: Parameters<typeof hintsCommand>[1], label: string) => {
    const command = hintsCommand(view, patch)
    setError(command ? submit(command, label) : null)
  }
  const selectedId = selectedIds.length === 1 ? (selectedIds[0] ?? null) : null
  const selectedBox = selectedId ? evaluation.boxes.find((b) => b.elementId === selectedId) : undefined
  const siblings = selectedId && selectedBox ? siblingsOf(model, view, selectedId) : null
  const at = siblings && selectedId ? siblings.ids.indexOf(selectedId) : -1
  const pins = movedCount(view)
  const hidden = hints.hidden ?? []
  const reorder = (step: -1 | 1) => {
    if (!selectedId || !selectedBox) return
    const command = reorderCommand(model, view, selectedId, step)
    if (command) setError(submit(command, `在 ${view.name} 上将 ${selectedBox.name} ${step < 0 ? '上移' : '下移'}`))
  }

  const emptyMessage = diagramEmptyMessage(def.kind)

  const currentScope = hints.systemScope?.trim() ?? ''
  const matchedPreset = scopePresets.find((p) => (p.scope ?? '') === currentScope)
  const selectScopeValue = matchedPreset ? matchedPreset.id : currentScope ? '__custom__' : 'all'

  return (
    <section className="flex flex-col gap-3" aria-label="图例" data-testid="diagram-properties">
      <Separator />
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{diagramKindLabel(def.kind)}</span>
        <p className="text-xs text-muted-foreground" data-testid="diagram-summary">
          依据模型绘制：{evaluation.equipment.length === 0 ? emptyMessage : `${evaluation.equipment.length} 件设备，模型变化时重新绘制。`}点击设备可选中它，拖动可在本图上移动它。
        </p>
      </div>

      {evaluation.warnings.length > 0 && (
        <Alert data-testid="diagram-warnings">
          <TriangleAlert />
          <AlertTitle>{evaluation.warnings.length === 1 ? '有 1 项需检查' : `${evaluation.warnings.length} 项需检查`}</AlertTitle>
          <AlertDescription>
            <ul className="flex flex-col gap-1">
              {evaluation.warnings.map((w) => (
                <li key={`${w.kind}:${w.elementId}`} className="flex items-start justify-between gap-2">
                  <span data-testid="diagram-warning">{w.message}</span>
                  <Button variant="ghost" size="sm" onClick={() => onSelect(w.elementId)}>
                    选中
                  </Button>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {isOneLine && (
        <Field>
          <FieldLabel>电力流向</FieldLabel>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={hints.orientation ?? 'vertical'}
            onValueChange={(v) => v && set({ orientation: v === 'horizontal' ? 'horizontal' : undefined }, v === 'horizontal' ? '图从左到右布置' : '图从上到下布置')}
            disabled={!canEdit}
            title={disabledReason ?? undefined}
            data-testid="diagram-orientation"
          >
            <ToggleGroupItem value="vertical">从上到下</ToggleGroupItem>
            <ToggleGroupItem value="horizontal">从左到右</ToggleGroupItem>
          </ToggleGroup>
        </Field>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Field>
          <FieldLabel htmlFor="diagram-style">外观</FieldLabel>
          <Select value={hints.style ?? 'flat'} onValueChange={(v) => set({ style: v === 'box3d' ? 'box3d' : undefined }, v === 'box3d' ? '将设备绘制为 3D 方盒' : '将设备绘制为平面')} disabled={!canEdit}>
            <SelectTrigger id="diagram-style" size="sm" data-testid="diagram-style">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="flat">平面</SelectItem>
                <SelectItem value="box3d">3D 方盒</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="diagram-detail">细节</FieldLabel>
          <Select value={hints.detail ?? 'full'} onValueChange={(v) => set({ detail: v === 'schematic' ? 'schematic' : undefined }, v === 'schematic' ? '以示意图显示' : '显示所有额定值')} disabled={!canEdit}>
            <SelectTrigger id="diagram-detail" size="sm" data-testid="diagram-detail">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="full">全部额定值</SelectItem>
                <SelectItem value="schematic">示意图</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      </div>

      {(
        [
          ...(isOneLine ? ([['utility', '每项服务的公用电源在上方', hints.utility !== false]] as const) : []),
          ['showWarnings', '图上的警告', hints.showWarnings !== false],
          ...(isTreeDiagram ? ([['showLoads', '设备负荷（电机、机组）', hints.showLoads === true]] as const) : []),
          ...(isOneLine ? ([['showLinkLoads', '连接需求负荷', hints.showLinkLoads === true]] as const) : []),
        ] as ReadonlyArray<readonly ['utility' | 'showWarnings' | 'showLoads' | 'showLinkLoads', string, boolean]>
      ).map(([key, label, on]) => (
        <Field key={key} orientation="horizontal">
          <Switch id={`diagram-${key}`} checked={on} disabled={!canEdit} onCheckedChange={(next) => set({ [key]: key === 'showLoads' || key === 'showLinkLoads' ? (next ? true : undefined) : next ? undefined : false }, `${next ? '显示' : '隐藏'}${label}`)} data-testid={`diagram-${key}`} />
          <FieldLabel htmlFor={`diagram-${key}`}>{label}</FieldLabel>
        </Field>
      ))}

      {isSchematic && (
        <>
          <Field orientation="horizontal">
            <Switch
              id="diagram-show-internal-sections"
              checked={hints.showInternalSections !== false}
              disabled={!canEdit}
              onCheckedChange={(next) =>
                set(
                  { showInternalSections: next ? undefined : false },
                  `${next ? '显示' : '隐藏'}${view.name} 上的设备剖切内部视图`,
                )
              }
              data-testid="diagram-show-internal-sections"
            />
            <FieldLabel htmlFor="diagram-show-internal-sections">内部剖切视图（盘管、风机、过滤器）</FieldLabel>
          </Field>
          <Field orientation="horizontal">
            <Switch
              id="diagram-show-controls"
              checked={hints.showControls !== false}
              disabled={!canEdit}
              onCheckedChange={(next) =>
                set(
                  { showControls: next ? undefined : false },
                  `${next ? '显示' : '隐藏'}${view.name} 上的控制与联锁连接`,
                )
              }
              data-testid="diagram-show-controls"
            />
            <FieldLabel htmlFor="diagram-show-controls">控制与信号连接（DDC / VFD 联锁）</FieldLabel>
          </Field>
          <Field>
            <FieldLabel htmlFor="diagram-system-scope">系统范围</FieldLabel>
            {scopePresets.length > 0 ? (
              <Select
                value={selectScopeValue}
                disabled={!canEdit}
                onValueChange={(val) => {
                  const p = scopePresets.find((item) => item.id === val)
                  if (p) {
                    set({ systemScope: p.scope }, p.scope ? `将 ${view.name} 过滤为 ${p.label}` : `显示 ${view.name} 上的全部系统`)
                  }
                }}
              >
                <SelectTrigger id="diagram-system-scope" size="sm" data-testid="diagram-system-scope" title={disabledReason ?? undefined}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {scopePresets.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.label}
                      </SelectItem>
                    ))}
                    {selectScopeValue === '__custom__' ? (
                      <SelectItem value="__custom__">聚焦：{currentScope}</SelectItem>
                    ) : null}
                  </SelectGroup>
                </SelectContent>
              </Select>
            ) : null}
            <Input
              id="diagram-system-scope-custom"
              placeholder="可选设备标记或子系统（如 AHU-1, CHW）"
              value={currentScope}
              disabled={!canEdit}
              maxLength={40}
              onChange={(e) => {
                const trimmed = e.target.value.trim()
                set({ systemScope: trimmed.length > 0 ? trimmed : undefined }, trimmed ? `将 ${view.name} 过滤为 ${trimmed}` : `清除 ${view.name} 上的系统范围`)
              }}
              className="h-7 text-xs"
              data-testid="diagram-system-scope-custom"
            />
            <FieldDescription>隔离一个回路（CHW / HW / 风侧）或单个设备标记。</FieldDescription>
          </Field>
        </>
      )}

      {isOneLine && (
        <div className="grid grid-cols-2 gap-2">
          <Field>
            <FieldLabel htmlFor="diagram-phase-scope">范围</FieldLabel>
            <Select
              value={hints.phaseScope ?? 'all'}
              onValueChange={(v) => {
                const scope = v === 'new' || v === 'existing' || v === 'demolition' ? v : undefined
                set({ phaseScope: scope }, scope ? `在 ${view.name} 上显示${scope === 'new' ? '新建' : scope === 'existing' ? '现有' : '拆除'}设备` : `在 ${view.name} 上显示所有阶段`)
              }}
              disabled={!canEdit}
            >
              <SelectTrigger id="diagram-phase-scope" size="sm" data-testid="diagram-phase-scope">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">所有阶段</SelectItem>
                  <SelectItem value="new">新建工程</SelectItem>
                  <SelectItem value="existing">现有工程</SelectItem>
                  <SelectItem value="demolition">拆除工程</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          {hints.showLoads && (
            <Field>
              <FieldLabel htmlFor="diagram-min-rating">最小负荷额定值</FieldLabel>
              <Select
                value={String(hints.minLoadRatingA ?? 0)}
                onValueChange={(v) => {
                  const minRatingA = Number(v)
                  set({ minLoadRatingA: minRatingA > 0 ? minRatingA : undefined }, minRatingA > 0 ? `在 ${view.name} 上显示 ≥ ${minRatingA} A 的负荷` : `在 ${view.name} 上显示所有负荷额定值`)
                }}
                disabled={!canEdit}
              >
                <SelectTrigger id="diagram-min-rating" size="sm" data-testid="diagram-min-rating">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="0">全部额定值</SelectItem>
                    <SelectItem value="30">≥ 30 A</SelectItem>
                    <SelectItem value="60">≥ 60 A</SelectItem>
                    <SelectItem value="100">≥ 100 A</SelectItem>
                    <SelectItem value="200">≥ 200 A</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
        </div>
      )}

      {isOneLine && (() => {
        const included = hints.includeEquipmentIds ?? []
        const excluded = hints.excludeEquipmentIds ?? []
        const loadChoices = elementsOfKind(model.elements, 'part')
          .filter((el) => {
            const t = model.elements[el.typeId]
            return t?.kind === 'part_type' && t.definition.category.endsWith('_equipment') && !t.definition.category.startsWith('elec')
          })
          .map((el) => ({ id: el.id, name: el.mark || resolveField(model.elements, el.id, 'name').text || el.id }))
          .sort((a, b) => a.name.localeCompare(b.name))
        if (loadChoices.length === 0 && included.length === 0 && excluded.length === 0) return null
        return (
          <Field data-testid="diagram-equipment-overrides">
            <FieldLabel htmlFor="diagram-pin-equipment">设备负荷覆盖</FieldLabel>
            <div className="flex flex-col gap-1.5">
              <Select
                value=""
                disabled={!canEdit}
                onValueChange={(id) => {
                  if (!id) return
                  const nextInc = [...new Set([...included, id])]
                  const nextExc = excluded.filter((x) => x !== id)
                  set({ includeEquipmentIds: nextInc, excludeEquipmentIds: nextExc.length > 0 ? nextExc : undefined }, `在 ${view.name} 上始终显示 ${id}`)
                }}
              >
                <SelectTrigger id="diagram-pin-equipment" size="sm">
                  <SelectValue placeholder="始终包含设备…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {loadChoices
                      .filter((c) => !included.includes(c.id))
                      .map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {included.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {included.map((id) => (
                    <Button
                      key={id}
                      variant="secondary"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      disabled={!canEdit}
                      onClick={() => {
                        const next = included.filter((x) => x !== id)
                        set({ includeEquipmentIds: next.length > 0 ? next : undefined }, `移除 ${view.name} 上 ${id} 的覆盖`)
                      }}
                    >
                      + {resolveField(model.elements, id, 'mark').text || resolveField(model.elements, id, 'name').text || id} ×
                    </Button>
                  ))}
                </div>
              )}
              {excluded.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {excluded.map((id) => (
                    <Button
                      key={id}
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      disabled={!canEdit}
                      onClick={() => {
                        const next = excluded.filter((x) => x !== id)
                        set({ excludeEquipmentIds: next.length > 0 ? next : undefined }, `在 ${view.name} 上重新允许 ${id}`)
                      }}
                    >
                      − {resolveField(model.elements, id, 'mark').text || resolveField(model.elements, id, 'name').text || id} ×
                    </Button>
                  ))}
                </div>
              )}
            </div>
            <FieldDescription>即使低于额定值阈值，也可以将特定负荷或设备固定到本单线图上。</FieldDescription>
          </Field>
        )
      })()}

      {selectedBox && selectedId && (
        <div className="flex flex-col gap-2 rounded-md border p-2" data-testid="diagram-selected">
          <span className="text-xs font-medium">{selectedBox.name} 在本图上</span>
          <div className="flex flex-wrap gap-2">
            {siblings && siblings.ids.length > 1 && (
              <>
                <Button variant="outline" size="sm" onClick={() => reorder(-1)} disabled={!canEdit || at <= 0} title={at <= 0 ? '已在供电来源下方第一位' : (disabledReason ?? undefined)} data-testid="diagram-earlier">
                  <ArrowUp data-icon="inline-start" />
                  靠前
                </Button>
                <Button variant="outline" size="sm" onClick={() => reorder(1)} disabled={!canEdit || at < 0 || at >= siblings.ids.length - 1} title={at >= siblings.ids.length - 1 ? '已在供电来源下方最后一位' : (disabledReason ?? undefined)} data-testid="diagram-later">
                  <ArrowDown data-icon="inline-start" />
                  靠后
                </Button>
              </>
            )}
            {isOneLine && (
              <Button
                variant="outline"
                size="sm"
                disabled={!canEdit}
                onClick={() => set({ futureSpaces: { ...(hints.futureSpaces ?? {}), [selectedId]: Math.min(12, (hints.futureSpaces?.[selectedId] ?? 0) + 1) } }, `在 ${selectedBox.name} 下方添加未来空间`)}
                data-testid="diagram-future-add"
              >
                添加未来空间{hints.futureSpaces?.[selectedId] ? ` (${hints.futureSpaces[selectedId]})` : ''}
              </Button>
            )}
            {isOneLine && (hints.futureSpaces?.[selectedId] ?? 0) > 0 && (
              <Button variant="ghost" size="sm" disabled={!canEdit} onClick={() => set({ futureSpaces: { ...(hints.futureSpaces ?? {}), [selectedId]: 0 } }, `移除 ${selectedBox.name} 下方的未来空间`)}>
                移除空间
              </Button>
            )}
            <Button variant="ghost" size="sm" disabled={!canEdit} onClick={() => set({ hidden: [...hidden, selectedId] }, `将 ${selectedBox.name} 从 ${view.name} 上移除`)} data-testid="diagram-hide">
              <EyeOff data-icon="inline-start" />
              从本图中排除
            </Button>
          </div>
        </div>
      )}

      {hidden.length > 0 && (
        <Field>
          <FieldLabel>从本图中排除</FieldLabel>
          <div className="flex flex-wrap gap-1">
            {hidden.map((id) => (
              <Button key={id} variant="outline" size="sm" disabled={!canEdit} onClick={() => set({ hidden: hidden.filter((h) => h !== id) }, `在 ${view.name} 上重新显示 ${id}`)}>
                重新显示 {resolveField(model.elements, id, 'name').text || id}
              </Button>
            ))}
          </div>
        </Field>
      )}

      <Button variant="outline" size="sm" className="self-start" disabled={!canEdit || pins === 0} title={pins === 0 ? '本图上尚未移动任何内容' : (disabledReason ?? undefined)} onClick={() => set({ pins: undefined, textOffsets: undefined }, `重置 ${view.name} 上的位置`)} data-testid="diagram-reset-pins">
        <RotateCcw data-icon="inline-start" />
        重置位置{pins > 0 ? ` (${pins} 项移动)` : ''}
      </Button>
      {error && <FieldDescription className="text-danger-600">{error}</FieldDescription>}
    </section>
  )
}
