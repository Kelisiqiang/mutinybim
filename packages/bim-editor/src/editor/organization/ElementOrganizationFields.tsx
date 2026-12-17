'use client'

import { useState } from 'react'
import { Hammer, Undo2 } from 'lucide-react'
import { groupIdOf, isOrganized, organizationOf, phaseCreatedOf, phaseDemolishedOf, previewGroupAssignment, type BimElement, type GroupAssignmentReview, type ModelState } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '../../ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import type { SubmitCommand } from '../views-sheets/types'

const NOT_DEMOLISHED = 'none'
const MIXED = 'mixed'

interface Props {
  readonly model: ModelState
  /** What is selected: one element, or a run / branch / system / box selection. */
  readonly ids: readonly string[]
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: SubmitCommand
}

function common(values: readonly string[]): string {
  const first = values[0]
  return first !== undefined && values.every((v) => v === first) ? first : MIXED
}

function scopeWords(review: Extract<GroupAssignmentReview, { ok: true }>): string {
  const applies = review.command?.ids.length ?? 0
  const skipped = review.total - applies
  const reasons = [
    review.locked ? `${review.locked} 个已锁定` : null,
    review.unavailable ? `${review.unavailable} 个不可用或不可分配` : null,
    review.unchanged ? `${review.unchanged} 个已在此分组中` : null,
  ].filter(Boolean).join('，')
  return `应用于所选 ${review.total} 个中的 ${applies} 个。${skipped} 个被跳过${reasons ? `（${reasons}）` : ''}。楼层保持不变。`
}

/** Group and phases of the selection, with controls to change them. */
export function ElementOrganizationFields({ model, ids, canEdit, blockedReason, submit }: Props) {
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, setPending] = useState<{ readonly groupId: string; readonly model: ModelState; readonly selection: string; readonly review: GroupAssignmentReview } | null>(null)
  const org = organizationOf(model)
  const distinct = [...new Set(ids)]
  const bulk = distinct.length > 1
  const elements = distinct.map((id) => model.elements[id]).filter((el): el is BimElement => el !== undefined && isOrganized(el) && !('deleted' in el && el.deleted))
  if (elements.length === 0) return null
  const list = elements.map((el) => el.id)
  const what = elements.length === 1 ? '它' : `这 ${elements.length} 个`
  const group = common(elements.map((el) => groupIdOf(org, el)))
  const created = common(elements.map((el) => phaseCreatedOf(org, el)))
  const demolished = common(elements.map((el) => phaseDemolishedOf(org, el) ?? NOT_DEMOLISHED))
  const anyDemolished = elements.some((el) => phaseDemolishedOf(org, el) !== null)
  const locked = elements.map((el) => org.groupById.get(groupIdOf(org, el))).find((g) => g?.entry.locked)
  const blocked = !canEdit ? blockedReason : locked ? `“${locked.entry.name}”已锁定。请先在管理 › 分组与阶段中解锁，再更改${bulk ? '整个选择的楼层' : what}。` : null
  const activePhase = org.phases.find((p) => p.id === org.activePhaseId)
  const run = (refusal: string | null) => setError(refusal)
  const selection = JSON.stringify(distinct)
  const stale = pending !== null && (pending.model.elements !== model.elements || pending.model.revision !== model.revision || pending.selection !== selection)
  const review = pending?.review
  const apply = () => {
    if (!canEdit || stale || !review?.ok || !review.command) return
    const refusal = submit(review.command, `Move ${review.command.ids.length} to ${review.groupName}`)
    setError(refusal)
    if (refusal) return
    setPending(null)
    setNotice(`分组更改已提交：应用 ${review.command.ids.length} / 共 ${review.total} 个，跳过 ${review.total - review.command.ids.length} 个。`)
  }

  return (
    <FieldSet data-testid="element-organization">
      <FieldLegend variant="label">分组与阶段</FieldLegend>
      <FieldGroup className="gap-3">
        <Field>
          <FieldLabel htmlFor="el-group">分组</FieldLabel>
          <Select
            value={pending?.groupId ?? group}
            disabled={bulk ? !canEdit : blocked !== null}
            onValueChange={(id) => {
              if (id === MIXED || !canEdit) return
              setNotice(null)
              if (!bulk) {
                run(submit({ type: 'assign_elements_to_group', ids: list, groupId: id }, `move ${what} to ${org.groupById.get(id)?.entry.name ?? 'that group'}`))
                return
              }
              setError(null)
              setPending({ groupId: id, model, selection, review: previewGroupAssignment(model, distinct, id) })
            }}
          >
            <SelectTrigger id="el-group" size="sm" data-testid="element-group">
              <SelectValue placeholder="混合分组" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {group === MIXED && (
                  <SelectItem value={MIXED} disabled>
                    混合分组
                  </SelectItem>
                )}
                {org.groups.map((g) => (
                  <SelectItem key={g.id} value={g.id} disabled={g.entry.locked}>
                    {g.entry.name}
                    {g.entry.locked ? '（已锁定）' : ''}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {bulk && (
            <FieldDescription data-testid="element-group-current">
              {group === MIXED ? '当前选择中为混合分组。' : `当前分组：${org.groupById.get(group)?.entry.name ?? group}。`}
              {!pending ? ' 选择其他分组以审阅更改。' : ''}
            </FieldDescription>
          )}
          {pending && (
            <div className="space-y-2" data-testid="element-group-review">
              <FieldDescription role="status">
                {stale ? '模型或选择已更改。请取消并重新选择分组。' : review?.ok ? scopeWords(review) : review?.message}
              </FieldDescription>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" type="button" disabled={!canEdit || stale || !review?.ok || !review.command} onClick={apply}>应用分组更改</Button>
                <Button size="sm" type="button" variant="outline" onClick={() => { setPending(null); setError(null) }}>取消</Button>
              </div>
            </div>
          )}
          {notice && <FieldDescription role="status" data-testid="element-group-result">{notice}</FieldDescription>}
        </Field>
        <Field>
          <FieldLabel htmlFor="el-phase-created">建造于</FieldLabel>
          <Select
            value={created}
            disabled={blocked !== null}
            onValueChange={(id) => id !== MIXED && run(submit({ type: 'set_element_phases', ids: list, phaseCreated: id }, `set ${what} as built in ${org.phases.find((p) => p.id === id)?.entry.name ?? 'that phase'}`))}
          >
            <SelectTrigger id="el-phase-created" size="sm" data-testid="element-phase-created">
              <SelectValue placeholder="混合阶段" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {created === MIXED && (
                  <SelectItem value={MIXED} disabled>
                    混合阶段
                  </SelectItem>
                )}
                {org.phases.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.entry.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="el-phase-demolished">拆除于</FieldLabel>
          <Select
            value={demolished}
            disabled={blocked !== null}
            onValueChange={(id) => id !== MIXED && run(submit({ type: 'set_element_phases', ids: list, phaseDemolished: id === NOT_DEMOLISHED ? null : id }, id === NOT_DEMOLISHED ? `restore ${what}` : `demolish ${what}`))}
          >
            <SelectTrigger id="el-phase-demolished" size="sm" data-testid="element-phase-demolished">
              <SelectValue placeholder="混合" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {demolished === MIXED && (
                  <SelectItem value={MIXED} disabled>
                    混合
                  </SelectItem>
                )}
                <SelectItem value={NOT_DEMOLISHED}>未拆除</SelectItem>
                {org.phases.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.entry.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {anyDemolished ? (
          <Button variant="outline" size="sm" disabled={blocked !== null} onClick={() => run(submit({ type: 'undemolish_elements', ids: list }, `restore ${what}`))} data-testid="element-undemolish">
            <Undo2 data-icon="inline-start" />
            恢复未拆除
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled={blocked !== null} onClick={() => run(submit({ type: 'demolish_elements', ids: list }, `demolish ${what}`))} data-testid="element-demolish">
            <Hammer data-icon="inline-start" />
            在{activePhase?.entry.name ?? '当前楼层'}中拆除
          </Button>
        )}
        {(error ?? blocked) && <FieldDescription className={error ? 'text-danger-600' : undefined}>{error ?? blocked}</FieldDescription>}
      </FieldGroup>
    </FieldSet>
  )
}
