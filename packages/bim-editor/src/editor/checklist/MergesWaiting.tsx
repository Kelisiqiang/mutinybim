'use client'

import { useCallback, useEffect, useState } from 'react'
import { GitMerge, Hand, RefreshCw } from 'lucide-react'
import { checkingContextFor, disciplineLabel, writeCheckingContext, type Command, type ModelState } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { ConfirmAction } from '../../ui/confirm-action'
import { Skeleton } from '../../ui/skeleton'
import { Textarea } from '../../ui/textarea'
import type { PartView, ProposalView } from '../../contracts/bim/merge/model'
import type { MergesResponse, ResponsibilitiesResponse } from '../../contracts/bim/responsibilities/api'
import { AssuranceButton } from '../signing/AssuranceButton'
import { SignoffSignatureLine } from '../signing/SignoffSignatureLine'
import { SignoffCheckedAgainst } from '../code-change/SignoffCheckedAgainst'
import { useAssuranceOffer, type AssuranceOffer } from '../signing/useAssuranceOffer'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { secureLatestEntryFrom, secureOutcomeWords, type Assurance } from '../../contracts/bim/signing/client'
import { acceptResponsibilityFrom, decideMergePartFrom, decideRequestFrom, fetchMergesFrom, fetchResponsibilitiesFrom, takeResponsibilityFrom } from '../../contracts/bim/responsibilities/client'
import { recordedWords, takeOutcomeWords } from '../responsibilities/signoff-words'
import { GovernanceImpactBanner, hasGovernanceImpacts, type GovernanceDecisionImpact, type GovernanceImpactData } from './GovernanceImpactBanner'

/**
 * Checklist › Merges waiting for you: responsibilities you were named for
 * and haven't accepted ("You were named responsible for a discipline
 * and scope. Accept?"), then each open merge with your parts first, each
 * with Approve and Decline (a decline says why).
 */

export interface MergesWaitingProps {
  readonly projectId: string
  /** Discipline names as the open model's registry says them. */
  readonly labelOf?: (discipline: string) => string
  /** The open model (C10): an approval pins the code it was checked against, and each decided line says so. */
  readonly model?: ModelState | null
  /** Optional per-proposal governance impacts (`self_clashes`, `decision_impacts`, `detail_impacts`). */
  readonly governanceImpactsByProposal?: Readonly<Record<string, GovernanceImpactData>>
  /** Optional standalone / BYO-AI pending merge governance impacts not attached to a server proposal row. */
  readonly pendingGovernanceImpacts?: GovernanceImpactData | null
  /** Handler when the reviewer clicks "Supersede prior decision" inside GovernanceImpactBanner. */
  readonly onSupersedeDecision?: (impact: GovernanceDecisionImpact, proposalId?: string) => void | Promise<void>
  /** Optional model command submitter for 1-click supersede directly on the open model. */
  readonly submit?: (command: Command, undoLabel: string) => string | null
  readonly actorName?: string
  readonly onSelectElements?: (ids: readonly string[]) => void
  readonly onOpenView?: (viewId: string) => void
}

type Load = { readonly state: 'loading' } | { readonly state: 'error'; readonly message: string } | { readonly state: 'ready'; readonly merges: MergesResponse; readonly named: ResponsibilitiesResponse }

const STATE_WORDS = { approved: '已批准', declined: '已拒绝', waiting: '等待中', stale: '批准后有变化' } as const

function PartRow({
  part,
  proposal,
  label,
  onDecide,
  busy,
  take,
  projectId,
  signing,
  model,
}: {
  part: PartView
  proposal: ProposalView
  label: string
  /** `assurance`: sign (Touch ID) or verify (a code) after recording (S9). */
  onDecide: (decision: 'approved' | 'declined', note?: string, assurance?: Assurance) => Promise<void>
  busy: boolean
  projectId: string
  signing: AssuranceOffer
  /** No one is named and no lead: offer "Take responsibility for this" (or say the request went out). */
  take: { readonly sentTo: string | null; readonly onTake: () => Promise<void> } | null
  model: ModelState | null
}) {
  const [declining, setDeclining] = useState(false)
  const [note, setNote] = useState('')
  const mine = part.mine
  return (
    <li className="flex flex-col gap-1.5 py-2" data-testid="merge-part" data-discipline={part.discipline} data-mine={mine ? 'true' : 'false'}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">
          {part.elementCount} 处 {part.elementCount === 1 ? '变化' : '变化'}
        </span>
        {mine ? <Badge>你的{mine.asLead ? '（作为项目负责人）' : ''}</Badge> : null}
        {part.waiting === null ? <Badge variant="secondary">已批准</Badge> : null}
      </div>
      <ul className="flex flex-col gap-1 text-xs" aria-label={`${label} 的批准人`}>
        {part.approvers.map((a) => (
          <li key={`${a.responsibilityId ?? 'lead'}-${a.label}`} className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline">
              {a.label}: {STATE_WORDS[a.state]}
            </Badge>
            {a.decidedAt && a.signoffSeq !== undefined && (a.state === 'approved' || a.state === 'declined') ? (
              <span className="text-muted-foreground" data-testid="merge-recorded">
                {recordedWords(a.decidedAt, a.signoffSeq)}
              </span>
            ) : null}
            {a.decidedAt && a.signoffSeq !== undefined && (a.state === 'approved' || a.state === 'declined') ? <SignoffSignatureLine projectId={projectId} subjectId={proposal.id} seq={a.signoffSeq} /> : null}
            {a.decidedAt && a.signoffSeq !== undefined && a.state === 'approved' ? <SignoffCheckedAgainst projectId={projectId} subjectId={proposal.id} seq={a.signoffSeq} model={model} /> : null}
          </li>
        ))}
      </ul>
      {part.waiting ? <p className="text-xs text-muted-foreground">{part.waiting}</p> : null}
      {take ? (
        take.sentTo !== null ? (
          <p className="text-xs" data-testid="merge-take-sent">
            请求已发送给 {take.sentTo}
          </p>
        ) : (
          <ConfirmAction
            title={`接管 ${label} 的责任？`}
            description={
              part.suggested
                ? `你将负责 ${label} 的 ${part.suggested.words}：即此部分的变化所在（之后可在“管理 › 职责”中调整）。如果你可以编辑项目且无人被指定，则立即生效；否则会询问项目负责人。`
                : `你将负责此模型上 ${label} 的全部内容（之后可在“管理 › 职责”中缩小范围）。如果你可以编辑项目且无人被指定，则立即生效；否则会询问项目负责人。`
            }
            confirmLabel="接管责任"
            onConfirm={take.onTake}
          >
            <Button size="sm" variant="outline" disabled={busy} className="self-start" data-testid="merge-take">
              <Hand data-icon="inline-start" />
              接管此部分的责任
            </Button>
          </ConfirmAction>
        )
      ) : null}
      {mine && !declining ? (
        <div className="flex flex-wrap items-center gap-2">
          {mine.state === 'approved' ? (
            <Badge variant="secondary" data-testid="merge-approved-by-you">
              你已批准
            </Badge>
          ) : (
            <>
              <Button size="sm" disabled={busy} onClick={() => void onDecide('approved')} data-testid="merge-approve">
                批准
              </Button>
              <AssuranceButton size="sm" offer={signing} busy={busy} onSecure={(a) => void onDecide('approved', undefined, a)} action="批准" testId="merge-approve-signed" />
            </>
          )}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setDeclining(true)} data-testid="merge-decline">
            拒绝…
          </Button>
        </div>
      ) : null}
      {mine && declining ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (note.trim() === '') return
            void onDecide('declined', note.trim()).then(() => setDeclining(false))
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              setDeclining(false)
            }
          }}
        >
          <Textarea aria-label={`你在 ${proposal.branchName} 分支上拒绝 ${label} 的原因`} placeholder="分支上应作何修改" value={note} maxLength={2000} autoFocus onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" type="submit" variant="destructive" disabled={busy || note.trim() === ''} title={note.trim() === '' ? '请说明拒绝原因，以便发起人知道该改什么。' : undefined} data-testid="merge-decline-confirm">
              拒绝
            </Button>
            <AssuranceButton
              size="sm"
              variant="destructive"
              offer={signing}
              busy={busy}
              blockedReason={note.trim() === '' ? '请说明拒绝原因，以便发起人知道该改什么。' : null}
              onSecure={(a) => void onDecide('declined', note.trim(), a).then(() => setDeclining(false))}
              action="拒绝"
              testId="merge-decline-signed"
            />
            <Button size="sm" type="button" variant="ghost" onClick={() => setDeclining(false)}>
              取消
            </Button>
          </div>
        </form>
      ) : null}
    </li>
  )
}

export function MergesWaiting({
  projectId,
  labelOf = disciplineLabel,
  model = null,
  governanceImpactsByProposal,
  pendingGovernanceImpacts = null,
  onSupersedeDecision,
  submit,
  actorName,
  onSelectElements,
  onOpenView,
}: MergesWaitingProps) {
  const host = useEditorHost().data
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<Readonly<Record<string, string>>>({})
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const signing = useAssuranceOffer(true)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([fetchMergesFrom(host.responsibilities, projectId, controller.signal), fetchResponsibilitiesFrom(host.responsibilities, projectId, controller.signal)])
      .then(([merges, named]) => setLoad({ state: 'ready', merges, named }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        console.error('[MergesWaiting] loading failed', err)
        setLoad({ state: 'error', message: err instanceof Error ? err.message : '未能加载等待你处理的合并。' })
      })
    return () => controller.abort()
  }, [host.responsibilities, projectId, attempt])

  const act = async (fn: () => Promise<string>, what: string) => {
    setBusy(true)
    setNotice(null)
    try {
      setNotice(await fn())
      reload()
    } catch (err) {
      console.error(`[MergesWaiting] ${what} failed`, err)
      setNotice(err instanceof Error ? err.message : `${what}未能完成，请重试。`)
    } finally {
      setBusy(false)
    }
  }

  if (load.state === 'loading')
    return (
      <section aria-label="等待你处理的合并" aria-busy="true" data-testid="merges-waiting" className="flex flex-col gap-2">
        <span className="sr-only">正在加载等待你处理的合并</span>
        <Skeleton className="h-8" />
      </section>
    )
  if (load.state === 'error')
    return (
      <section aria-label="等待你处理的合并" data-testid="merges-waiting" className="flex flex-col gap-2">
        {hasGovernanceImpacts(pendingGovernanceImpacts) ? (
          <GovernanceImpactBanner
            impacts={pendingGovernanceImpacts}
            model={model}
            submit={submit}
            actorName={actorName}
            busy={busy}
            onSelectElements={onSelectElements}
            onOpenView={onOpenView}
            onSupersedeDecision={onSupersedeDecision ? (impact) => onSupersedeDecision(impact) : undefined}
          />
        ) : null}
        <Alert variant="destructive" data-testid="merges-waiting-error">
          <AlertTitle>未能加载等待你处理的合并</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            <span>{load.message}</span>
            <Button size="sm" variant="outline" onClick={reload}>
              <RefreshCw data-icon="inline-start" />
              重试
            </Button>
          </AlertDescription>
        </Alert>
      </section>
    )

  const toAccept = load.named.responsibilities.filter((r) => r.isMine && r.partyKind === 'person' && !r.acceptedAt)
  const deciderWords = load.named.deciders.map((d) => d.label).join(', ') || '项目负责人'
  const myPending = (discipline: string) => (load.named.responsibilities.some((r) => r.isMine && r.pendingRequest && r.discipline === discipline) ? deciderWords : null)
  const requests = load.named.canDecideRequests ? load.named.responsibilities.filter((r) => r.pendingRequest && !r.isMine) : []
  const waitingOnMe = load.merges.proposals.filter((p) => p.parts.some((part) => part.mine && part.approvers.some((a) => a.state !== 'approved')))
  const others = load.merges.proposals.filter((p) => !waitingOnMe.includes(p))

  return (
    <section aria-label="等待你处理的合并" data-testid="merges-waiting" className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <GitMerge className="size-4" aria-hidden /> 等待你处理的合并
        <Badge variant={waitingOnMe.length + toAccept.length + requests.length > 0 ? 'default' : 'outline'} data-testid="merges-waiting-count">
          {waitingOnMe.length + toAccept.length + requests.length}
        </Badge>
      </h3>
      {notice ? (
        <p role="status" className="text-xs text-muted-foreground" data-testid="merges-waiting-notice">
          {notice}
        </p>
      ) : null}
      {hasGovernanceImpacts(pendingGovernanceImpacts) ? (
        <GovernanceImpactBanner
          impacts={pendingGovernanceImpacts}
          model={model}
          submit={submit}
          actorName={actorName}
          busy={busy}
          onSelectElements={onSelectElements}
          onOpenView={onOpenView}
          onSupersedeDecision={onSupersedeDecision ? (impact) => onSupersedeDecision(impact) : undefined}
        />
      ) : null}
      {toAccept.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm" data-testid="merges-accept-row">
          <span className="flex-1">
            你被指定负责 {labelOf(r.discipline)}
            {r.wholeDiscipline ? '' : `（${r.scopeWords}）`}。是否接受？
          </span>
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const out = await acceptResponsibilityFrom(host.responsibilities, projectId, r.id)
                return `已接受。你现在可以在该部分批准合并。${out.signoffSeq !== null ? ` ${recordedWords(out.acceptedAt, out.signoffSeq)}。` : ''}`
              }, 'accept it')
            }
            data-testid="merges-accept"
          >
            Accept
          </Button>
        </div>
      ))}
      {requests.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm" data-testid="merges-request-row">
          <span className="flex-1">
            {r.label} 请求负责 {labelOf(r.discipline)}
            {r.wholeDiscipline ? '' : `（${r.scopeWords}）`}。可在“管理 › 职责”中批准或拒绝，或在此批准。
          </span>
          <Button size="sm" disabled={busy} onClick={() => void act(async () => (await decideRequestFrom(host.responsibilities, projectId, r.id, { grant: true })).granted ? `${r.label} 现已成为责任人。` : '已保存。', '批准该请求')} data-testid="merges-request-grant">
            批准
          </Button>
        </div>
      ))}
      {waitingOnMe.length === 0 && toAccept.length === 0 && requests.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="merges-waiting-empty">
          没有正在等待你处理的合并。
        </p>
      ) : null}
      {[...waitingOnMe, ...others].map((p) => (
        <article key={p.id} className="rounded-md border p-2" data-testid="merge-proposal" data-proposal={p.id}>
          <header className="text-sm">
            <span className="font-medium">分支：{p.branchName}</span>
            <span className="text-muted-foreground"> · 由 {p.proposedByLabel} 提出 · 版本 {p.branchHead}</span>
          </header>
          <p className="text-xs text-muted-foreground">设计变更，不是变更单。</p>
          {p.conflicts.length > 0 ? (
            <Alert className="mt-2">
              <AlertTitle>
                {`与 Main 有 ${p.conflicts.length === 1 ? '1 项冲突' : `${p.conflicts.length} 项冲突`}，需先在分支上解决`}
              </AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-4">
                  {p.conflicts.slice(0, 5).map((c) => (
                    <li key={c.elementId}>{c.words}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}
          <GovernanceImpactBanner
            impacts={governanceImpactsByProposal?.[p.id] ?? (p as ProposalView & GovernanceImpactData)}
            model={model}
            submit={submit}
            actorName={actorName}
            busy={busy}
            onSelectElements={onSelectElements}
            onOpenView={onOpenView}
            onSupersedeDecision={onSupersedeDecision ? (impact) => onSupersedeDecision(impact, p.id) : undefined}
          />
          <ul className="divide-y">
            {[...p.parts].sort((a, b) => Number(b.mine !== undefined) - Number(a.mine !== undefined)).map((part) => (
              <PartRow
                key={`${part.discipline}-${part.approvers.map((a) => a.responsibilityId ?? 'lead').join(',')}`}
                part={part}
                proposal={p}
                label={labelOf(part.discipline)}
                busy={busy}
                projectId={projectId}
                signing={signing}
                model={model}
                take={
                  part.uncovered && load.named.leads.length === 0
                    ? {
                        sentTo: sentTo[part.discipline] ?? myPending(part.discipline),
                        onTake: () =>
                          act(async () => {
                            const s = part.suggested
                            const scope = s ? { ...(s.scope.levels ? { levels: [...s.scope.levels] } : {}), ...(s.scope.systems ? { systems: [...s.scope.systems] } : {}) } : null
                            const out = await takeResponsibilityFrom(host.responsibilities, projectId, { discipline: part.discipline, ...(s && scope ? { scope, scopeWords: s.words } : {}) })
                            if (out.outcome === 'requested') setSentTo((m) => ({ ...m, [part.discipline]: out.sentTo.join(', ') || '项目负责人' }))
                            return takeOutcomeWords(out, labelOf(part.discipline))
                          }, 'take responsibility'),
                      }
                    : null
                }
                onDecide={(decision, note, assurance) =>
                  act(
                    async () => {
                      const out = await decideMergePartFrom(host.responsibilities, projectId, p.id, { responsibilityId: part.mine?.responsibilityId ?? null, decision, ...(note ? { note } : {}), branchHead: p.branchHead, deltaDigest: part.deltaDigest, ...(model && decision === 'approved' ? { checkingContext: writeCheckingContext(checkingContextFor(model)) } : {}) })
                      const what = decision === 'approved' ? `已在 ${p.branchName} 分支上批准 ${labelOf(part.discipline)}。` : `已在 ${p.branchName} 分支上拒绝 ${labelOf(part.discipline)}。发起人能看到原因。`
                      if (assurance) return `${what} ${secureOutcomeWords(await secureLatestEntryFrom(host.signing, projectId, p.id, assurance))}`
                      return `${what} ${recordedWords(new Date().toISOString(), out.signoffSeq)}.`
                    },
                    'save your decision',
                  )
                }
              />
            ))}
          </ul>
        </article>
      ))}
    </section>
  )
}
