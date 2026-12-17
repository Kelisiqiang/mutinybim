'use client'

import { useState, type ReactNode } from 'react'
import { HistoryIcon, RotateCwIcon, SaveIcon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { FieldError } from '../../ui/field'
import { Input } from '../../ui/input'
import { ItemGroup } from '../../ui/item'
import { Spinner } from '../../ui/spinner'
import type { VersionEntry } from '../../contracts/building-model/branch-versions'
import { VersionRow } from './VersionRow'
import type { VersionsState } from './useVersions'

export interface VersionsListProps {
  readonly state: VersionsState
  readonly onRetry: () => void
  /** Null when the person can save versions and start branches; otherwise why not (shown, controls disabled). */
  readonly cantEditReason: string | null
  readonly onNewBranchFrom: (entry: VersionEntry) => void
  /** Names the model as it is now; throws an Error with words to show. */
  readonly onSaveVersion: (name: string) => Promise<void>
  /** Lane O's slot on each row. */
  readonly renderExtra?: (entry: VersionEntry) => ReactNode
}

/** Building Model › Manage › Versions: the versions you can start a branch from. */
export function VersionsList({ state, onRetry, cantEditReason, onNewBranchFrom, onSaveVersion, renderExtra }: VersionsListProps) {
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  async function save() {
    const trimmed = name.trim()
    if (!trimmed || cantEditReason) return
    setSaving(true)
    setSaveError(null)
    setSaved(null)
    try {
      await onSaveVersion(trimmed)
      setName('')
      setSaved(`已保存“${trimmed}”。`)
    } catch (err) {
      console.error('[VersionsList] saving the version failed', err)
      setSaveError(err instanceof Error ? err.message : '保存版本失败，请重试。')
    } finally {
      setSaving(false)
    }
  }

  const saveBlocked = cantEditReason ?? (name.trim().length === 0 ? '请先为版本命名。' : null)

  return (
    <section aria-label="版本" className="flex flex-col gap-3">
      <form
        className="flex items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className="flex flex-1 flex-col gap-1">
          <Input aria-label="版本名称" placeholder="为此版本命名（如：VE 改造前）" value={name} maxLength={80} disabled={cantEditReason !== null} onChange={(e) => setName(e.target.value)} />
          {cantEditReason ? <p className="text-xs text-muted-foreground">{cantEditReason}</p> : null}
          {saveError ? <FieldError>{saveError}</FieldError> : null}
          {saved ? (
            <p role="status" className="text-xs text-muted-foreground">
              {saved}
            </p>
          ) : null}
        </div>
        <Button type="submit" size="sm" disabled={saveBlocked !== null || saving} title={saveBlocked ?? undefined}>
          {saving ? <Spinner aria-hidden /> : <SaveIcon aria-hidden />}
          保存版本
        </Button>
      </form>

      {state.status === 'loading' ? (
        <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner aria-hidden /> 正在加载版本…
        </div>
      ) : null}

      {state.status === 'error' ? (
        <Alert variant="destructive">
          <AlertTitle>无法加载版本</AlertTitle>
          <AlertDescription>
            {state.message}
            <Button size="sm" variant="outline" className="mt-2" onClick={onRetry}>
              <RotateCwIcon aria-hidden /> 重试
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {state.status === 'ready' ? (
        <>
          {state.issuedError ? (
            <Alert>
              <AlertTitle>已发布的图纸集未列出</AlertTitle>
              <AlertDescription>{state.issuedError}</AlertDescription>
            </Alert>
          ) : null}
          {state.entries.length <= 1 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <HistoryIcon aria-hidden />
                </EmptyMedia>
                <EmptyTitle>暂无已保存的版本</EmptyTitle>
                <EmptyDescription>保存版本以便日后回到该版本或从它创建分支。已发布的图纸集也会显示在这里。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : null}
          <ItemGroup className="gap-2">
            {state.entries.map((entry) => (
              <VersionRow key={entry.key} entry={entry} {...(cantEditReason ? { cantStartReason: cantEditReason } : { onNewBranch: onNewBranchFrom })} {...(renderExtra ? { renderExtra } : {})} />
            ))}
          </ItemGroup>
        </>
      ) : null}
    </section>
  )
}
