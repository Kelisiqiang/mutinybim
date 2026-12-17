'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { DEFAULT_PHASE_ID, organizationOf, type ModelState } from '@permitzip/bim-kernel'
import { Alert, AlertDescription } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Item, ItemActions, ItemContent, ItemGroup } from '../../ui/item'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import { newId, type SubmitCommand } from '../views-sheets/types'

interface Props {
  readonly model: ModelState
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: SubmitCommand
  readonly onClose: () => void
}

/** The model's phases in time order: add, rename, reorder, delete. */
export function ManagePhasesDialog({ model, canEdit, blockedReason, submit, onClose }: Props) {
  const org = organizationOf(model)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const run = (refusal: string | null) => {
    setError(refusal)
    return refusal
  }
  const phases = org.phases
  const moveUp = (i: number) => {
    const p = phases[i]
    if (!p) return
    run(submit({ type: 'update_phase', phaseId: p.id, after: i >= 2 ? (phases[i - 2]?.id ?? null) : null }, `move ${p.entry.name} earlier`))
  }
  const moveDown = (i: number) => {
    const p = phases[i]
    const next = phases[i + 1]
    if (!p || !next) return
    run(submit({ type: 'update_phase', phaseId: p.id, after: next.id }, `move ${p.entry.name} later`))
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="manage-phases-dialog">
        <DialogHeader>
          <DialogTitle>阶段</DialogTitle>
          <DialogDescription>阶段是按时间先后排列的步骤。每个构件在一个阶段中建造，并可能在后续阶段中拆除；每个视图显示模型截至其阶段的状态。</DialogDescription>
        </DialogHeader>
        {!canEdit && (
          <Alert>
            <AlertDescription>{blockedReason}</AlertDescription>
          </Alert>
        )}
        <ItemGroup>
          {phases.map((p, i) => (
            <Item key={p.id} variant="outline" size="sm" data-testid={`manage-phase-${p.id}`}>
              <span className="w-5 text-center text-xs text-muted-foreground">{i + 1}</span>
              <ItemContent>
                <Input
                  key={`${p.id}:${p.entry.name}`}
                  aria-label="阶段名称"
                  defaultValue={p.entry.name}
                  disabled={!canEdit}
                  className="h-8"
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  onBlur={(e) => {
                    const name = e.target.value.trim()
                    if (name && name !== p.entry.name) run(submit({ type: 'update_phase', phaseId: p.id, name }, `rename ${p.entry.name} to ${name}`))
                  }}
                />
              </ItemContent>
              <ItemActions>
                {org.activePhaseId === p.id ? (
                  <Badge variant="secondary">活动</Badge>
                ) : (
                  <Button variant="ghost" size="sm" disabled={!canEdit} onClick={() => run(submit({ type: 'set_active_phase', phaseId: p.id }, `work in ${p.entry.name}`))}>
                    设为活动
                  </Button>
                )}
                <Button variant="ghost" size="icon-sm" aria-label={`将 ${p.entry.name} 提前`} disabled={!canEdit || i === 0} onClick={() => moveUp(i)}>
                  <ArrowUp />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`将 ${p.entry.name} 延后`} disabled={!canEdit || i === phases.length - 1} onClick={() => moveDown(i)}>
                  <ArrowDown />
                </Button>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`删除 ${p.entry.name}`}
                        disabled={!canEdit || p.id === DEFAULT_PHASE_ID || phases.length <= 1}
                        onClick={() => run(submit({ type: 'delete_phase', phaseId: p.id }, `delete phase ${p.entry.name}`))}
                      >
                        <Trash2 />
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{p.id === DEFAULT_PHASE_ID ? '没有阶段的构件在此建造，因此保留它。请改用重命名。' : `删除 ${p.entry.name}（仅当没有任何内容和视图使用它时；撤销可恢复）`}</TooltipContent>
                </Tooltip>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const name = draft.trim()
            if (name && !run(submit({ type: 'create_phase', phaseId: newId('phase'), name }, `add phase ${name}`))) setDraft('')
          }}
        >
          <Field className="flex-1">
            <FieldLabel htmlFor="new-phase-name">新阶段（添加到末尾）</FieldLabel>
            <Input id="new-phase-name" value={draft} placeholder="例如：阶段 2" disabled={!canEdit} onChange={(e) => setDraft(e.target.value)} />
          </Field>
          <Button type="submit" disabled={!canEdit || draft.trim() === ''}>
            <Plus data-icon="inline-start" />
            添加阶段
          </Button>
        </form>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            完成
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
