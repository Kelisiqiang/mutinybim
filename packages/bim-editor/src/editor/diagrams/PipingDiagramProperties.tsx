'use client'

import { useMemo, useState } from 'react'
import { EyeOff, RotateCcw } from 'lucide-react'
import { DIAGRAM_KIND_LABELS, diagramNodes, evaluateDiagram, resolveField, type ModelState, type PipeLabel, type ViewElement } from '@permitzip/bim-kernel'
import { defaultPipeLabels, plumbingDiagramGraph } from '@permitzip/bim-pack-plumbing'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Separator } from '../../ui/separator'
import { Switch } from '../../ui/switch'
import type { SubmitCommand } from '../views-sheets/types'
import { hintsCommand, PIPE_LABEL_CHOICES, PIPING_SYSTEM_PRESETS, pipingPresetOf, type PipingSystemPreset, movedCount } from './diagram-commands'

interface Props {
  readonly model: ModelState
  readonly view: ViewElement
  readonly selectedIds: readonly string[]
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: SubmitCommand
}

/**
 * A plumbing riser's or isometric's own properties: what it draws now, which
 * systems (the sanitary riser, the water riser, the gas riser, or all), what
 * each pipe prints, and fixtures left off. Each change is one undoable hint
 * edit; the drawing always comes from the model.
 */
export function PipingDiagramProperties({ model, view, selectedIds, canEdit, blockedReason, submit }: Props) {
  const [error, setError] = useState<string | null>(null)
  const def = view.props?.diagram
  const evaluation = useMemo(() => evaluateDiagram(model.elements, view), [model.elements, view])
  const graph = useMemo(() => (def ? plumbingDiagramGraph(model.elements, def.hints) : null), [model.elements, def])
  if (!def || !evaluation || !graph) return null
  const hints = def.hints ?? {}
  const nodes = diagramNodes(graph)
  const fixtures = nodes.filter((n) => n.role === 'terminal' && n.name !== 'OPEN END' && n.name !== 'CAP').length
  const systems = new Set(nodes.map((n) => n.service)).size
  const set = (patch: Parameters<typeof hintsCommand>[1], label: string) => {
    const command = hintsCommand(view, patch)
    setError(command ? submit(command, label) : null)
  }
  const preset = pipingPresetOf(view)
  // What the pipes print now: the view's own choice, else every drawn system's defaults together.
  const shown = new Set<PipeLabel>(hints.pipeLabels ?? [...new Set(nodes.map((n) => n.service))].flatMap((k) => [...defaultPipeLabels(k)]))
  const toggle = (id: PipeLabel, on: boolean, label: string) => {
    const next = new Set(shown)
    if (on) next.add(id)
    else next.delete(id)
    // Sizes always print; the rest in the order they read.
    set({ pipeLabels: ['size', ...PIPE_LABEL_CHOICES.map((c) => c.id).filter((c) => next.has(c))] }, `${on ? '显示' : '隐藏'}${view.name} 上的${label}`)
  }
  const selectedId = selectedIds.length === 1 ? (selectedIds[0] ?? null) : null
  const station = selectedId ? nodes.find((n) => n.elementId === selectedId && (n.role === 'terminal' || n.role === 'device')) : undefined
  const hidden = hints.hidden ?? []
  const pins = movedCount(view)
  const disabledReason = canEdit ? undefined : blockedReason

  return (
    <section className="flex flex-col gap-3" aria-label="图例" data-testid="diagram-properties">
      <Separator />
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{DIAGRAM_KIND_LABELS[def.kind]}</span>
        <p className="text-xs text-muted-foreground" data-testid="diagram-summary">
          {fixtures === 0
            ? '依据模型绘制：尚无可绘制的内容。用“路由”布设管道并连接洁具，立管将自动绘制。'
            : `依据模型绘制：${fixtures} 个洁具、${systems} 个系统，模型变化时重新绘制。`}{' '}
          点击管道或洁具可在模型中选中它；模型中选中的内容会在此高亮显示。
        </p>
      </div>

      <Field>
        <FieldLabel htmlFor="diagram-systems">系统</FieldLabel>
        <Select
          value={preset}
          onValueChange={(v) => {
            const p = PIPING_SYSTEM_PRESETS.find((x) => x.id === (v as PipingSystemPreset))
            if (p) set({ systemKinds: p.kinds ? [...p.kinds] : undefined }, `在 ${view.name} 上绘制${p.label}`)
          }}
          disabled={!canEdit}
        >
          <SelectTrigger id="diagram-systems" size="sm" data-testid="diagram-systems" title={disabledReason}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {PIPING_SYSTEM_PRESETS.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.label}
                </SelectItem>
              ))}
              {preset === 'custom' && <SelectItem value="custom">由智能体设置：{(hints.systemKinds ?? []).join(', ').replace(/_/g, ' ')}</SelectItem>}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>

      {PIPE_LABEL_CHOICES.map((c) => (
        <Field key={c.id} orientation="horizontal">
          <Switch id={`diagram-label-${c.id}`} checked={shown.has(c.id)} disabled={!canEdit} onCheckedChange={(on) => toggle(c.id, on, c.label)} data-testid={`diagram-label-${c.id}`} />
          <FieldLabel htmlFor={`diagram-label-${c.id}`}>{c.label}</FieldLabel>
        </Field>
      ))}

      <Field orientation="horizontal">
        <Switch
          id="diagram-show-capacity"
          checked={hints.showCapacity === true}
          disabled={!canEdit}
          onCheckedChange={(on) => set({ showCapacity: on }, `${on ? '显示' : '隐藏'}${view.name} 上的容量`)}
          data-testid="diagram-show-capacity"
        />
        <FieldLabel htmlFor="diagram-show-capacity">显示容量/负荷 (CFH, GPM/WSFU, DFU)</FieldLabel>
      </Field>

      {nodes.some((n) => n.service === 'domestic_cold_water' || n.service === 'domestic_hot_water') && (
        <Field orientation="horizontal">
          <Switch
            id="diagram-highlight-critical-path"
            checked={hints.highlightCriticalPath === true}
            disabled={!canEdit}
            onCheckedChange={(on) => set({ highlightCriticalPath: on }, `${on ? '高亮' : '清除'}${view.name} 上的关键路径`)}
            data-testid="diagram-highlight-critical-path"
          />
          <FieldLabel htmlFor="diagram-highlight-critical-path">高亮关键水力路径</FieldLabel>
        </Field>
      )}

      {station && selectedId && (
        <div className="flex flex-col gap-2 rounded-md border p-2" data-testid="diagram-selected">
          <span className="text-xs font-medium">{station.name} 在本图上</span>
          <Button variant="ghost" size="sm" className="self-start" disabled={!canEdit} title={disabledReason} onClick={() => set({ hidden: [...hidden, station.id] }, `将 ${station.name} 从 ${view.name} 上移除`)} data-testid="diagram-hide">
            <EyeOff data-icon="inline-start" />
            从本图中排除
          </Button>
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

      <Button variant="outline" size="sm" className="self-start" disabled={!canEdit || pins === 0} title={pins === 0 ? '本图上尚未移动任何内容' : disabledReason} onClick={() => set({ pins: undefined, textOffsets: undefined }, `重置 ${view.name} 上的位置`)} data-testid="diagram-reset-pins">
        <RotateCcw data-icon="inline-start" />
        重置位置{pins > 0 ? ` (${pins} 项移动)` : ''}
      </Button>
      {error && <FieldDescription className="text-danger-600">{error}</FieldDescription>}
    </section>
  )
}
