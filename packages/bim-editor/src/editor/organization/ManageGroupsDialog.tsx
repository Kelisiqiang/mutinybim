'use client'

import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { DEFAULT_GROUP_ID, GROUP_VISIBILITIES, elementValues, groupIdOf, isOrganized, organizationOf, typicalCapStatus, type GroupVisibility, type ModelState } from '@permitzip/bim-kernel'
import { Alert, AlertDescription } from '../../ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui/alert-dialog'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Item, ItemActions, ItemContent, ItemGroup } from '../../ui/item'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Switch } from '../../ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import { newId, type SubmitCommand } from '../views-sheets/types'
import { GROUP_VISIBILITY_LABEL } from './labels'
import { TypicalCapNotice } from './TypicalCapNotice'
import { TypicalDialog } from './TypicalDialog'

interface Props {
  readonly model: ModelState
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: SubmitCommand
  readonly onClose: () => void
}

/** Elements per group; one pass, only while the dialog is open. */
function memberCounts(model: ModelState): ReadonlyMap<string, number> {
  const org = organizationOf(model)
  const counts = new Map<string, number>()
  for (const el of elementValues(model.elements)) {
    if (!isOrganized(el)) continue
    const id = groupIdOf(org, el)
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

/** Create, rename, colour, lock and delete the model's groups. */
export function ManageGroupsDialog({ model, canEdit, blockedReason, submit, onClose }: Props) {
  const org = organizationOf(model)
  const counts = useMemo(() => memberCounts(model), [model])
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [deleting, setDeleting] = useState<{ id: string; name: string; count: number } | null>(null)
  const [moveTo, setMoveTo] = useState<string>(DEFAULT_GROUP_ID)
  const [typicalFor, setTypicalFor] = useState<string | null>(null)
  const typicalGroup = typicalFor ? org.groupById.get(typicalFor) : undefined
  const run = (refusal: string | null) => {
    setError(refusal)
    return refusal
  }
  const add = () => {
    const name = draft.trim()
    if (!name) return
    if (!run(submit({ type: 'create_group', groupId: newId('grp'), name }, `add group ${name}`))) setDraft('')
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl" data-testid="manage-groups-dialog">
        <DialogHeader>
          <DialogTitle>分组</DialogTitle>
          <DialogDescription>每根风管、管道和构件都属于一个分组。视图可以显示、半色调显示或隐藏某个分组，而锁定的分组任何人（包括代理）都无法更改。</DialogDescription>
        </DialogHeader>
        {!canEdit && (
          <Alert>
            <AlertDescription>{blockedReason}</AlertDescription>
          </Alert>
        )}
        <TypicalCapNotice model={model} canEdit={canEdit} blockedReason={blockedReason} submit={(c, label) => run(submit(c, label))} />
        <ItemGroup className="max-h-[50vh] overflow-y-auto">
          {org.groups.map((g) => {
            const count = counts.get(g.id) ?? 0
            const active = org.activeGroupId === g.id
            return (
              <Item key={g.id} variant="outline" size="sm" data-testid={`manage-group-${g.id}`}>
                <Input
                  type="color"
                  aria-label={`${g.entry.name} 颜色`}
                  className="h-8 w-10 shrink-0 p-1"
                  defaultValue={g.entry.color}
                  disabled={!canEdit}
                  onBlur={(e) => e.target.value !== g.entry.color && run(submit({ type: 'update_group', groupId: g.id, color: e.target.value }, `recolour ${g.entry.name}`))}
                />
                <ItemContent className="min-w-0">
                  <Input
                    key={`${g.id}:${g.entry.name}`}
                    aria-label="分组名称"
                    defaultValue={g.entry.name}
                    disabled={!canEdit}
                    className="h-8"
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    onBlur={(e) => {
                      const name = e.target.value.trim()
                      if (name && name !== g.entry.name) run(submit({ type: 'update_group', groupId: g.id, name }, `rename ${g.entry.name} to ${name}`))
                    }}
                  />
                  <span className="text-xs text-muted-foreground">
                    {count.toLocaleString()} 个构件
                    {active ? ' · 新工作在此进行' : ''}
                    {g.entry.typical ? ` · 典型${g.entry.typical.label.toLowerCase()}，全部共 ${g.entry.typical.copies.length + 1} 个` : ''}
                  </span>
                </ItemContent>
                <ItemActions className="gap-2">
                  {g.id !== DEFAULT_GROUP_ID && (
                    <Button variant="ghost" size="sm" onClick={() => setTypicalFor(g.id)} data-testid={`typical-group-${g.id}`} title="重复此分组（典型单元或跨间）：副本绘制在图纸上并计入负荷">
                      {g.entry.typical ? `典型 ×${g.entry.typical.copies.length + 1}` : '典型…'}
                    </Button>
                  )}
                  {active ? (
                    <Badge variant="secondary">活动</Badge>
                  ) : (
                    <Button variant="ghost" size="sm" disabled={!canEdit || g.entry.locked} onClick={() => run(submit({ type: 'set_active_group', groupId: g.id }, `make ${g.entry.name} active`))}>
                      设为活动
                    </Button>
                  )}
                  <Select value={g.entry.defaultVisibility} disabled={!canEdit} onValueChange={(v) => {
                    const next = GROUP_VISIBILITIES.find((x) => x === v)
                    if (next) run(submit({ type: 'update_group', groupId: g.id, defaultVisibility: next }, `show ${g.entry.name} as ${GROUP_VISIBILITY_LABEL[next].toLowerCase()} by default`))
                  }}>
                    <SelectTrigger size="sm" className="w-28" aria-label={`未设置时在视图中${g.entry.name}的显示`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {GROUP_VISIBILITIES.map((v: GroupVisibility) => (
                          <SelectItem key={v} value={v}>
                            {GROUP_VISIBILITY_LABEL[v]}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <Field orientation="horizontal" className="w-auto">
                    <Switch
                      id={`lock-${g.id}`}
                      checked={g.entry.locked}
                      disabled={!canEdit}
                      data-testid={`lock-group-${g.id}`}
                      onCheckedChange={(locked) => run(submit({ type: 'lock_group', groupId: g.id, locked }, `${locked ? 'lock' : 'unlock'} ${g.entry.name}`))}
                    />
                    <FieldLabel htmlFor={`lock-${g.id}`} className="font-normal">
                      已锁定
                    </FieldLabel>
                  </Field>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`删除 ${g.entry.name}`}
                          disabled={!canEdit || g.id === DEFAULT_GROUP_ID || g.entry.locked}
                          onClick={() => {
                            setMoveTo(DEFAULT_GROUP_ID)
                            setDeleting({ id: g.id, name: g.entry.name, count })
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {g.id === DEFAULT_GROUP_ID ? '通用分组容纳未归入其他分组的所有内容，因此保留它。请改用重命名。' : g.entry.locked ? '删除前请先解锁。' : `删除 ${g.entry.name}`}
                    </TooltipContent>
                  </Tooltip>
                </ItemActions>
              </Item>
            )
          })}
        </ItemGroup>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <Field className="flex-1">
            <FieldLabel htmlFor="new-group-name">新分组</FieldLabel>
            <Input id="new-group-name" value={draft} placeholder="例如：二期租户装修" disabled={!canEdit} onChange={(e) => setDraft(e.target.value)} data-testid="new-group-name" />
          </Field>
          <Button type="submit" disabled={!canEdit || draft.trim() === ''} data-testid="add-group">
            <Plus data-icon="inline-start" />
            添加分组
          </Button>
        </form>
        {error && (
          <Alert variant="destructive" data-testid="manage-groups-error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            完成
          </Button>
        </DialogFooter>
      </DialogContent>
      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除{deleting?.name}？</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="flex flex-col gap-3">
                {deleting && deleting.count > 0 ? (
                  <>
                    <p>
                      其中有 {deleting.count.toLocaleString()} 个构件。它们将移到你选择的分组。此操作可以撤销。
                    </p>
                    <Select value={moveTo} onValueChange={setMoveTo}>
                      <SelectTrigger size="sm" aria-label="将其构件移动到">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {org.groups
                            .filter((g) => g.id !== deleting.id && !g.entry.locked)
                            .map((g) => (
                              <SelectItem key={g.id} value={g.id}>
                                {g.entry.name}
                              </SelectItem>
                            ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </>
                ) : (
                  <p>其中没有任何内容。此操作可以撤销。</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>保留</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!deleting) return
                run(submit({ type: 'delete_group', groupId: deleting.id, ...(deleting.count > 0 ? { moveTo } : {}) }, `delete group ${deleting.name}`))
                setDeleting(null)
              }}
            >
              删除分组
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {typicalGroup && <TypicalDialog group={typicalGroup} elementCount={counts.get(typicalGroup.id) ?? 0} capStatus={typicalCapStatus(model)} canEdit={canEdit} blockedReason={blockedReason} submit={submit} onClose={() => setTypicalFor(null)} />}
    </Dialog>
  )
}
