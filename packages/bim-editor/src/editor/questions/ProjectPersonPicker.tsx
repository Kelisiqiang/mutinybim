'use client'

import { Check, RefreshCw, Users } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '../../ui/command'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Spinner } from '../../ui/spinner'
import type { ForwardCandidate } from '../../contracts/bim/questions/contract'

export type PeopleState = { readonly kind: 'loading' } | { readonly kind: 'error'; readonly message: string } | { readonly kind: 'ready'; readonly people: readonly ForwardCandidate[] }

/** "Acme Steel · Guest", "Team · Project Lead": who they are and where their access comes from. */
export function personDetail(p: ForwardCandidate): string {
  return [p.company, p.access].filter((x): x is string => Boolean(x && x.trim())).join(' · ')
}

/**
 * Pick one person on the project: the list comes from the project's real
 * access (members, groups, guests, client organization, administrators),
 * only people who can open the building model, never you. Names and
 * companies are shown, nothing to remember (Nielsen 6). Loading, empty and
 * error are visible, the error with Try again (1, 9).
 */
export function ProjectPersonPicker({ state, selected, onSelect, onRetry }: { readonly state: PeopleState; readonly selected: string | null; readonly onSelect: (person: ForwardCandidate) => void; readonly onRetry: () => void }) {
  if (state.kind === 'loading')
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status" data-testid="person-picker-loading">
        <Spinner />
        正在加载项目成员…
      </p>
    )
  if (state.kind === 'error')
    return (
      <Alert variant="destructive" data-testid="person-picker-error">
        <AlertTitle>项目成员加载失败</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-2">
          <span>{state.message}</span>
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RefreshCw data-icon="inline-start" />
            重试
          </Button>
        </AlertDescription>
      </Alert>
    )
  if (state.people.length === 0)
    return (
      <Empty className="p-4" data-testid="person-picker-empty">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Users />
          </EmptyMedia>
          <EmptyTitle>此项目中没有其他人能打开模型</EmptyTitle>
          <EmptyDescription>请让项目负责人将他们加入项目，或转发给项目外的公司。</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  return (
    <Command className="rounded-md border" data-testid="person-picker">
      <CommandInput placeholder="按姓名或公司搜索" aria-label="搜索项目成员" />
      <CommandList className="max-h-56">
        <CommandEmpty>此项目中无人匹配。</CommandEmpty>
        <CommandGroup heading="本项目成员">
          {state.people.map((p) => (
            <CommandItem key={p.userId} value={`${p.name} ${p.company ?? ''} ${p.email}`} onSelect={() => onSelect(p)} data-testid="person-picker-option" data-user={p.userId} aria-selected={selected === p.userId}>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{p.name}</span>
                <span className="truncate text-xs text-muted-foreground">{personDetail(p)}</span>
              </div>
              {selected === p.userId ? <Check aria-label="已选中" /> : null}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  )
}
