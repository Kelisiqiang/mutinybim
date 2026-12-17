'use client'

import { organizationOf, type ModelState } from '@permitzip/bim-kernel'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import type { SubmitCommand } from '../views-sheets/types'
import { MANAGE_PATH } from './labels'

interface Props {
  readonly model: ModelState | null
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: SubmitCommand
  readonly onRefused: (message: string) => void
}

/** Bottom strip: which group new work goes in and which phase it is built in, switchable in one click. */
export function OrganizationStatusBar({ model, canEdit, blockedReason, submit, onRefused }: Props) {
  if (!model) return null
  const org = organizationOf(model)
  const group = org.groupById.get(org.activeGroupId)
  const phase = org.phases.find((p) => p.id === org.activePhaseId)
  const send = (refusal: string | null) => {
    if (refusal) onRefused(refusal)
  }
  return (
    <div className="flex shrink-0 items-center gap-3 whitespace-nowrap text-xs" role="status" aria-label="活动分组与阶段" data-testid="organization-status-bar">
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            <span className="shrink-0 whitespace-nowrap text-muted-foreground">分组</span>
            <Select
              value={org.activeGroupId}
              disabled={!canEdit}
              onValueChange={(id) => send(submit({ type: 'set_active_group', groupId: id }, `make ${org.groupById.get(id)?.entry.name ?? 'that group'} active`))}
            >
              <SelectTrigger size="sm" className="h-7 max-w-36 gap-1.5 text-xs [&>span]:truncate [&>svg]:shrink-0" aria-label="活动分组" data-testid="active-group">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full border" style={{ backgroundColor: group?.entry.color }} />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {org.groups.map((g) => (
                    <SelectItem key={g.id} value={g.id} disabled={g.entry.locked}>
                      {g.entry.name}
                      {g.entry.locked ? '（已锁定）' : ''}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </TooltipTrigger>
        <TooltipContent>{canEdit ? `新构件归入此工作组。在${MANAGE_PATH}中编辑分组。` : blockedReason}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            <span className="shrink-0 whitespace-nowrap text-muted-foreground">阶段</span>
            <Select
              value={org.activePhaseId}
              disabled={!canEdit}
              onValueChange={(id) => send(submit({ type: 'set_active_phase', phaseId: id }, `work in ${org.phases.find((p) => p.id === id)?.entry.name ?? 'that phase'}`))}
            >
              <SelectTrigger size="sm" className="h-7 max-w-36 text-xs [&>span]:truncate [&>svg]:shrink-0" aria-label="活动阶段" data-testid="active-phase">
                <SelectValue placeholder={phase?.entry.name} />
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
          </div>
        </TooltipTrigger>
        <TooltipContent>{canEdit ? '新构件在此阶段创建；拆除操作也在此阶段中移除它们。' : blockedReason}</TooltipContent>
      </Tooltip>
    </div>
  )
}
