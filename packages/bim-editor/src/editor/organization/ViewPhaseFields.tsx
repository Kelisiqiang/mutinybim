'use client'

import { organizationOf, viewPhaseFilterId, viewPhaseId, type DisplayContext, type ModelState } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'

interface Props {
  readonly model: ModelState
  readonly context: DisplayContext
  /** Saves the change for a saved view, or applies it to the free 3D model; returns the plain reason when refused. */
  readonly onChange: (change: { readonly phaseId?: string; readonly phaseFilterId?: string }) => string | null
  readonly disabledReason: string | null
  readonly onEditFilters: () => void
  readonly idPrefix: string
}

/** A view's Phase and Phase filter. */
export function ViewPhaseFields({ model, context, onChange, disabledReason, onEditFilters, idPrefix }: Props) {
  const org = organizationOf(model)
  const phase = viewPhaseId(org, context)
  const filter = viewPhaseFilterId(org, context)
  return (
    <div className="flex flex-col gap-3" data-testid={`${idPrefix}-phase-fields`}>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-phase`}>阶段</FieldLabel>
        <Select value={phase} disabled={disabledReason !== null} onValueChange={(id) => onChange({ phaseId: id })}>
          <SelectTrigger id={`${idPrefix}-phase`} size="sm" data-testid={`${idPrefix}-phase`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {org.phases.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.entry.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <FieldDescription>{disabledReason ?? '模型截至本阶段结束时的状态。后续工作不显示。'}</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-phase-filter`}>阶段过滤器</FieldLabel>
        <div className="flex items-center gap-2">
          <Select value={filter} disabled={disabledReason !== null} onValueChange={(id) => onChange({ phaseFilterId: id })}>
            <SelectTrigger id={`${idPrefix}-phase-filter`} size="sm" className="flex-1" data-testid={`${idPrefix}-phase-filter`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {org.filters.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.entry.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" onClick={onEditFilters}>
            编辑…
          </Button>
        </div>
        <FieldDescription>新建、既有和拆除的工作在此如何绘制。</FieldDescription>
      </Field>
    </div>
  )
}
