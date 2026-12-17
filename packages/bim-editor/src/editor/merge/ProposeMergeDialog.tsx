'use client'

import { useCallback, useEffect, useState } from 'react'
import { GitMerge, Hand, RefreshCw } from 'lucide-react'
import { MODEL_SETTINGS_DISCIPLINE, disciplineLabel } from '@permitzip/bim-kernel'
import type { LandedPart, MergePreview, WaitingPart } from '@permitzip/bim-sync'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { ConfirmAction } from '../../ui/confirm-action'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '../../ui/empty'
import { Skeleton } from '../../ui/skeleton'
import { Spinner } from '../../ui/spinner'
import type { ProposalView } from '../../contracts/bim/merge/model'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { fetchMergesFrom, proposeMergeFrom, recordLandedFrom, takeResponsibilityFrom } from '../../contracts/bim/responsibilities/client'
import { takeOutcomeWords } from '../responsibilities/signoff-words'

/**
 * In a branch › header › Propose merge to Main. Shows what would merge, by
 * part, with who approves each ("Waiting for approval from: <discipline>
 * (J. Rao), <discipline> (K. The product owner)") and any conflicts in words. Proposing
 * puts it in each approver's Checklist › Merges waiting for you; the
 * proposer then presses Merge approved parts, and the model server lands
 * only what every covering person approved and nothing that hangs on a part
 * still waiting. A merge is never a change order and never a cost.
 *
 * The model-server calls come in as props (lane B's branch session sends
 * `merge_preview` / `merge_apply`), so this screen holds no socket.
 */

export interface MergeApplyResult {
  readonly landed: readonly LandedPart[]
  readonly waiting: readonly WaitingPart[]
  readonly allLanded: boolean
}

export interface ProposeMergeDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly projectId: string
  readonly branchId: string
  /** Null: the person may propose and merge; else why not (shown on the disabled buttons). */
  readonly blockedReason: string | null
  readonly requestPreview: () => Promise<MergePreview>
  readonly requestApply: (proposalId: string) => Promise<MergeApplyResult>
  readonly labelOf?: (discipline: string) => string
}

type Load =
  | { readonly state: 'loading' }
  | { readonly state: 'error'; readonly message: string }
  | { readonly state: 'ready'; readonly preview: MergePreview; readonly proposal: ProposalView | null; readonly viewerId: string }

export function ProposeMergeDialog({ open, onOpenChange, projectId, branchId, blockedReason, requestPreview, requestApply, labelOf = disciplineLabel }: ProposeMergeDialogProps) {
  const responsibilities = useEditorHost().data.responsibilities
  const [attempt, setAttempt] = useState(0)
  const key = `${projectId}|${branchId}|${attempt}`
  // Answers are kept with the request they belong to; any other request reads as loading.
  const [answer, setAnswer] = useState<{ readonly key: string; readonly load: Load } | null>(null)
  const load: Load = open && answer && answer.key === key ? answer.load : { state: 'loading' }
  const [busy, setBusy] = useState<'propose' | 'merge' | null>(null)
  const [notice, setNotice] = useState<{ readonly tone: 'ok' | 'error'; readonly text: string } | null>(null)
  const [result, setResult] = useState<MergeApplyResult | null>(null)
  const [sentTo, setSentTo] = useState<Readonly<Record<string, string>>>({})
  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    if (!open) return
    let live = true
    Promise.all([requestPreview(), fetchMergesFrom(responsibilities, projectId)])
      .then(([preview, merges]) => {
        if (!live) return
        const proposal = merges.proposals.find((p) => p.branchId === branchId) ?? null
        setAnswer({ key, load: { state: 'ready', preview, proposal, viewerId: merges.viewerId } })
      })
      .catch((err: unknown) => {
        if (!live) return
        console.error('[ProposeMerge] loading the merge failed', err)
        setAnswer({ key, load: { state: 'error', message: err instanceof Error ? err.message : '合并预览未能加载。' } })
      })
    return () => {
      live = false
    }
  }, [responsibilities, open, key, projectId, branchId, requestPreview])

  const changeOpen = (next: boolean) => {
    if (!next) {
      setNotice(null)
      setResult(null)
      setAnswer(null)
    }
    onOpenChange(next)
  }

  async function propose(preview: MergePreview) {
    setBusy('propose')
    setNotice(null)
    try {
      const saved = await proposeMergeFrom(responsibilities, projectId, preview)
      setNotice({ tone: 'ok', text: saved.refreshed ? '提案已更新。审批人看到的是此版本。' : '已提议。每位审批人在“清单 › 等待你处理的合并”中看到它。' })
      reload()
    } catch (err) {
      console.error('[ProposeMerge] proposing failed', err)
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '无法提议合并。请重试。' })
    } finally {
      setBusy(null)
    }
  }

  async function take(discipline: string) {
    setNotice(null)
    try {
      const out = await takeResponsibilityFrom(responsibilities, projectId, { discipline })
      if (out.outcome === 'requested') setSentTo((m) => ({ ...m, [discipline]: out.sentTo.join(', ') || 'the project lead' }))
      setNotice({ tone: 'ok', text: takeOutcomeWords(out, labelOf(discipline)) })
      reload()
    } catch (err) {
      console.error('[ProposeMerge] taking responsibility failed', err)
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '无法接管责任。请重试。' })
    }
  }

  async function merge(proposal: ProposalView) {
    setBusy('merge')
    setNotice(null)
    try {
      const out = await requestApply(proposal.id)
      setResult(out)
      if (out.landed.length > 0) await recordLandedFrom(responsibilities, projectId, proposal.id, { landed: out.landed, allLanded: out.allLanded })
      reload()
    } catch (err) {
      console.error('[ProposeMerge] merging failed', err)
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : '合并未完成。请重试。' })
    } finally {
      setBusy(null)
    }
  }

  const ready = load.state === 'ready' ? load : null
  const proposal = ready?.proposal ?? null
  const mine = proposal !== null && ready !== null && proposal.proposedBy === ready.viewerId
  const nothing = ready !== null && ready.preview.parts.length === 0 && ready.preview.conflicts.length === 0
  const proposeBlocked = blockedReason ?? (nothing ? '该分支没有主分支尚未拥有的更改。' : proposal && !mine ? `${proposal.proposedByLabel} 已提议过该分支。` : null)
  const anyApproved = proposal?.parts.some((p) => p.waiting === null) ?? false
  const mergeBlocked =
    blockedReason ??
    (proposal === null
      ? '请先提议，以便审批人能看到它。'
      : !mine
        ? `只有提议人 ${proposal.proposedByLabel} 可以合并它。`
        : !anyApproved
          ? '尚无任何部分获批。每个部分会说明它在等待谁。'
          : null)

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-w-2xl" data-testid="propose-merge-dialog">
        <DialogHeader>
          <DialogTitle>提议合并到主分支</DialogTitle>
          <DialogDescription>主分支仅在获批部分落地时更新。这是设计变更，不是变更单。</DialogDescription>
        </DialogHeader>
        {load.state === 'loading' ? (
          <div aria-busy="true" className="flex flex-col gap-2">
            <span className="sr-only">正在将该分支与主分支进行差异对比</span>
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
        ) : load.state === 'error' ? (
          <Alert variant="destructive" data-testid="propose-merge-error">
            <AlertTitle>合并预览未能加载</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-2">
              <span>{load.message}</span>
              <Button size="sm" variant="outline" onClick={reload}>
                <RefreshCw data-icon="inline-start" />
                重试
              </Button>
            </AlertDescription>
          </Alert>
        ) : nothing ? (
          <Empty data-testid="propose-merge-empty">
            <EmptyHeader>
              <EmptyTitle>没有可合并的内容</EmptyTitle>
              <EmptyDescription>该分支没有主分支尚未拥有的更改。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
            {load.preview.conflicts.length > 0 ? (
              <Alert data-testid="propose-merge-conflicts">
                <AlertTitle>需先在分支上解决的冲突{load.preview.conflicts.length === 1 ? '（1 个）' : `（${load.preview.conflicts.length} 个）`}</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-4">
                    {load.preview.conflicts.map((c) => (
                      <li key={c.elementId}>{c.words}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}
            <p className="text-sm" data-testid="propose-merge-waiting-for">
              {(() => {
                const pending = (proposal?.parts ?? []).filter((p) => p.waiting !== null)
                if (proposal === null) {
                  const who = load.preview.parts.map((p) => `${labelOf(p.discipline)}（${p.approvers.length > 0 ? p.approvers.join(', ') : '未指定人员，也未指定项目负责人'}）`)
                  return `将需要以下人员批准：${who.join('，')}`
                }
                if (pending.length === 0) return '每个部分均已获批。'
                return `等待以下人员批准：${pending.map((p) => `${labelOf(p.discipline)}（${p.approvers.filter((a) => a.state !== 'approved').map((a) => a.label).join(', ') || '未指定人员'}）`).join('，')}`
              })()}
            </p>
            <ul className="divide-y" aria-label="部分">
              {load.preview.parts.map((p) => {
                const view = proposal?.parts.find((v) => v.discipline === p.discipline && v.elementCount === p.elementIds.length)
                const isSettings = p.discipline === MODEL_SETTINGS_DISCIPLINE
                const changedSettingKeys = isSettings ? (load.preview.settingsChange?.changedKeys ?? []) : []
                return (
                  <li key={`${p.discipline}-${p.responsibilityIds.join(',')}`} className="flex flex-wrap items-center gap-2 py-1.5" data-testid="propose-merge-part">
                    <span className="text-sm font-medium">{labelOf(p.discipline)}</span>
                    <span className="text-xs text-muted-foreground">
                      {isSettings
                        ? changedSettingKeys.length > 0
                          ? `${changedSettingKeys.length} 项${changedSettingKeys.length === 1 ? '设置' : '设置'}（${changedSettingKeys.join(', ')}）`
                          : '模型设置'
                        : `${p.elementIds.length} 处${p.elementIds.length === 1 ? '更改' : '更改'}`}
                    </span>
                    {view ? <Badge variant={view.waiting === null ? 'secondary' : 'outline'}>{view.waiting === null ? '已获批' : view.waiting}</Badge> : null}
                    {p.approvers.length === 0 && !isSettings ? (
                      sentTo[p.discipline] ? (
                        <span className="text-xs" data-testid="propose-merge-take-sent">
                          请求已发送给 {sentTo[p.discipline]}
                        </span>
                      ) : (
                        <ConfirmAction
                          title={`接管 ${labelOf(p.discipline)} 的责任？`}
                          description={`${labelOf(p.discipline)} 未指定人员，也未指定项目负责人。你将成为该模型上全部内容的责任人（之后可在“管理 › 责任”中收窄）；如果你可以编辑项目，则立即计入，否则需询问项目负责人。`}
                          confirmLabel="接管责任"
                          onConfirm={() => take(p.discipline)}
                        >
                          <Button size="sm" variant="outline" data-testid="propose-merge-take">
                            <Hand data-icon="inline-start" />
                            接管此部分责任
                          </Button>
                        </ConfirmAction>
                      )
                    ) : null}
                  </li>
                )
              })}
            </ul>
            {result ? (
              <Alert data-testid="propose-merge-result">
                <AlertTitle>{result.allLanded ? '已合并到主分支' : result.landed.length > 0 ? '部分部分已合并到主分支' : '尚未落地任何内容'}</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-4">
                    {result.landed.map((l) => (
                      <li key={`${l.discipline}-${l.deltaDigest}-${l.revision}`}>
                        {labelOf(l.discipline)} 已落地为版本 {l.revision}。
                      </li>
                    ))}
                    {result.waiting.map((w) => (
                      <li key={`${w.discipline}-${w.words}`}>{w.words}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}
          </div>
        )}
        {notice ? (
          <p role="status" className={notice.tone === 'error' ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'} data-testid="propose-merge-notice">
            {notice.text}
          </p>
        ) : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">关闭</Button>
          </DialogClose>
          {ready ? (
            <>
              <Button variant="outline" disabled={proposeBlocked !== null || busy !== null} title={proposeBlocked ?? undefined} onClick={() => void propose(ready.preview)} data-testid="propose-merge-propose">
                {busy === 'propose' ? <Spinner aria-hidden /> : null}
                {proposal && mine ? '更新提案' : '提议合并'}
              </Button>
              <Button disabled={mergeBlocked !== null || busy !== null} title={mergeBlocked ?? undefined} onClick={() => proposal && void merge(proposal)} data-testid="propose-merge-merge">
                {busy === 'merge' ? <Spinner aria-hidden /> : <GitMerge data-icon="inline-start" />}
                合并已获批部分
              </Button>
            </>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
