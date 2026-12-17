'use client'

import { useCallback, useEffect, useState } from 'react'
import { useEditorNavigation } from '@permitzip/bim-editor/host'
import { GitBranch, RefreshCw } from 'lucide-react'
import type { PackSet } from '@permitzip/bim-kernel/packs'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Progress } from '../../ui/progress'
import { ScrollArea } from '../../ui/scroll-area'
import { Spinner } from '../../ui/spinner'
import { ImportHandoff } from './ImportHandoff'
import { withBranch } from '../../contracts/building-model/branch-href'
import { linkedDisciplinesLabel } from '../../contracts/building-model/linked-contract'
import { PROPOSE_WORDS, type ImportReportView, type ProposeProgress, type ProposeState } from '../../contracts/building-model/ifc-import/contract'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { fetchProposalProgressFrom, fetchProposeStateFrom, startProposalFrom, stopProposalFrom } from './propose-api'
import { ImportObjectEvidence } from './ImportObjectEvidence'
import type { ProposalObjectFocus } from './proposal-object-focus'

/**
 * Linked models › a model › Propose changes to this model (round 9 I9): the
 * data-use agreement (once), the branch's name, then progress and the report
 * of what converted and what stays as the linked model, and Open the branch.
 * People only. Any discipline, any company: the words name the model and its
 * disciplines, never who sent it.
 */

const POLL_MS = 1500

type Phase =
  | { readonly kind: 'loading' }
  | { readonly kind: 'load_failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly state: ProposeState }
  | { readonly kind: 'starting'; readonly state: ProposeState }
  | { readonly kind: 'running'; readonly state: ProposeState; readonly runId: string; readonly jobId: string; readonly progress: ProposeProgress | null; readonly stopping: boolean }

export function ProposeChangesDialog({
  projectId,
  reference,
  set,
  onClose,
  onInspectObject,
}: {
  readonly projectId: string
  readonly reference: { readonly id: string; readonly label: string } | null
  readonly set?: PackSet
  readonly onClose: () => void
  readonly onInspectObject?: (target: ProposalObjectFocus) => void
}) {
  return (
    <Dialog open={reference !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" data-testid="propose-changes-dialog">
        {reference && <ProposeFlow key={reference.id} projectId={projectId} reference={reference} set={set} onClose={onClose} onInspectObject={onInspectObject} />}
      </DialogContent>
    </Dialog>
  )
}

function ProposeFlow({ projectId, reference, set, onClose, onInspectObject }: { readonly projectId: string; readonly reference: { readonly id: string; readonly label: string }; readonly set?: PackSet; readonly onClose: () => void; readonly onInspectObject?: (target: ProposalObjectFocus) => void }) {
  const ifcImport = useEditorHost().data.ifcImport
  const { router, pathname, searchParams } = useEditorNavigation()
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  const [accepted, setAccepted] = useState(false)
  const [name, setName] = useState('')
  const [startError, setStartError] = useState<string | null>(null)
  const [pollError, setPollError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const load = useCallback(() => {
    const controller = new AbortController()
    fetchProposeStateFrom(ifcImport, projectId, reference.id, controller.signal)
      .then((state) => {
        setPhase({ kind: 'ready', state })
        setName(state.defaultName)
        setAccepted(state.agreement.acceptedAt !== null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        console.error('[ProposeChangesDialog] loading failed', err)
        setPhase({ kind: 'load_failed', message: err instanceof Error ? err.message : '无法读取协议。' })
      })
    return controller
  }, [ifcImport, projectId, reference.id])

  useEffect(() => {
    const controller = load()
    return () => controller.abort()
  }, [load])

  const running = phase.kind === 'running' ? phase : null
  const runId = running?.runId ?? null
  const jobId = running?.jobId ?? null
  const live = running !== null && (running.progress === null || running.progress.status === 'converting' || running.progress.status === 'landing')
  useEffect(() => {
    if (!live || !runId || !jobId) return
    let cancelled = false
    const timer = setTimeout(() => {
      fetchProposalProgressFrom(ifcImport, projectId, reference.id, runId, jobId)
        .then((progress) => {
          if (cancelled) return
          setPollError(null)
          setPhase((p) => (p.kind === 'running' && p.runId === runId ? { ...p, progress } : p))
        })
        .catch((err: unknown) => {
          console.error('[ProposeChangesDialog] checking progress failed', err)
          if (!cancelled) setPollError(err instanceof Error ? err.message : '无法查询提案进度。')
        })
        .finally(() => {
          if (!cancelled) setTick((t) => t + 1)
        })
    }, POLL_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [ifcImport, live, tick, projectId, reference.id, runId, jobId])

  async function start(state: ProposeState) {
    setStartError(null)
    setPhase({ kind: 'starting', state })
    try {
      const started = await startProposalFrom(ifcImport, projectId, reference.id, { agreementVersion: state.agreement.version, name: name.trim() })
      setPhase({ kind: 'running', state, runId: started.runId, jobId: started.jobId, progress: null, stopping: false })
    } catch (err) {
      console.error('[ProposeChangesDialog] starting failed', err)
      setStartError(err instanceof Error ? err.message : '提案无法启动。')
      setPhase({ kind: 'ready', state })
    }
  }

  async function stop() {
    const r = running
    if (!r) return
    setPhase({ ...r, stopping: true })
    try {
      await stopProposalFrom(ifcImport, projectId, reference.id, r.runId)
    } catch (err) {
      console.error('[ProposeChangesDialog] stopping failed', err)
      setPollError(err instanceof Error ? err.message : '无法停止。')
      setPhase((p) => (p.kind === 'running' ? { ...p, stopping: false } : p))
    }
  }

  function openBranch(branchId: string) {
    router.replace(withBranch(`${pathname}?${searchParams.toString()}`, branchId))
    onClose()
  }

  if (phase.kind === 'loading') {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{PROPOSE_WORDS.title(reference.label)}</DialogTitle>
          <DialogDescription>正在读取数据使用协议…</DialogDescription>
        </DialogHeader>
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      </>
    )
  }

  if (phase.kind === 'load_failed') {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{PROPOSE_WORDS.title(reference.label)}</DialogTitle>
        </DialogHeader>
        <Alert variant="destructive">
          <AlertTitle>无法打开此内容</AlertTitle>
          <AlertDescription>{phase.message}</AlertDescription>
        </Alert>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            关闭
          </Button>
          <Button
            onClick={() => {
              setPhase({ kind: 'loading' })
              load()
            }}
          >
            <RefreshCw data-icon="inline-start" />
            重试
          </Button>
        </DialogFooter>
      </>
    )
  }

  const state = phase.state
  const disciplines = linkedDisciplinesLabel(state.reference.disciplines, set)
  const describe = [disciplines, state.reference.contributor].filter(Boolean).join(' · ')

  if (phase.kind === 'running') {
    return <RunningView label={state.reference.label} describe={describe} phase={phase} pollError={pollError} onStop={() => void stop()} onOpen={openBranch} onClose={onClose} onAgain={() => void start(state)}
      onInspectObject={onInspectObject ? (target) => { onClose(); onInspectObject(target) } : undefined} />
  }

  const alreadyAccepted = state.agreement.acceptedAt !== null
  const nameOk = name.trim().length > 0 && name.trim().length <= 70
  const why = state.blocked ?? (!accepted ? '请先接受数据使用协议。' : !nameOk ? '请为分支命名（最多 70 个字符）。' : null)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{PROPOSE_WORDS.title(state.reference.label)}</DialogTitle>
        <DialogDescription>{describe ? `${describe}. ` : ''}{PROPOSE_WORDS.intro}</DialogDescription>
      </DialogHeader>
      {state.blocked ? (
        <Alert>
          <AlertTitle>此处不可用</AlertTitle>
          <AlertDescription>{state.blocked}</AlertDescription>
        </Alert>
      ) : (
        <FieldGroup>
          <Field>
            <FieldLabel>{state.agreement.title}</FieldLabel>
            <ScrollArea className="h-36 rounded-md border p-3 text-sm whitespace-pre-line" data-testid="propose-agreement">
              {state.agreement.body}
            </ScrollArea>
            {alreadyAccepted ? (
              <FieldDescription>您于 {new Date(state.agreement.acceptedAt ?? '').toLocaleDateString()} 接受了此版本。</FieldDescription>
            ) : (
              <Field orientation="horizontal">
                <Checkbox id="propose-accept" checked={accepted} onCheckedChange={(v) => setAccepted(v === true)} aria-label={PROPOSE_WORDS.agree} />
                <FieldLabel htmlFor="propose-accept">{PROPOSE_WORDS.agree}</FieldLabel>
              </Field>
            )}
          </Field>
          <Field>
            <FieldLabel htmlFor="propose-name">分支名称</FieldLabel>
            <Input id="propose-name" value={name} maxLength={70} onChange={(e) => setName(e.target.value)} />
            <FieldDescription>仅您可以编辑。将其任何部分合并到 Main 需要项目为相应专业指定的审批。</FieldDescription>
          </Field>
          {startError && (
            <Alert variant="destructive">
              <AlertTitle>未能启动</AlertTitle>
              <AlertDescription>{startError}</AlertDescription>
            </Alert>
          )}
        </FieldGroup>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          取消
        </Button>
        <Button disabled={why !== null || phase.kind === 'starting'} title={why ?? undefined} onClick={() => void start(state)} data-testid="propose-start">
          {phase.kind === 'starting' ? <Spinner data-icon="inline-start" /> : <GitBranch data-icon="inline-start" />}
          {PROPOSE_WORDS.start}
        </Button>
      </DialogFooter>
      {why && !state.blocked && <p className="text-muted-foreground text-right text-xs">{why}</p>}
    </>
  )
}

function RunningView({
  label,
  describe,
  phase,
  pollError,
  onStop,
  onOpen,
  onClose,
  onAgain,
  onInspectObject,
}: {
  readonly label: string
  readonly describe: string
  readonly phase: Extract<Phase, { kind: 'running' }>
  readonly pollError: string | null
  readonly onStop: () => void
  readonly onOpen: (branchId: string) => void
  readonly onClose: () => void
  readonly onAgain: () => void
  readonly onInspectObject?: (target: ProposalObjectFocus) => void
}) {
  const p = phase.progress
  const status = p?.status ?? 'converting'
  const inFlight = status === 'converting' || status === 'landing'
  return (
    <>
      <DialogHeader>
        <DialogTitle>{PROPOSE_WORDS.title(label)}</DialogTitle>
        <DialogDescription>{describe || '关联模型'}</DialogDescription>
      </DialogHeader>
      {inFlight && (
        <div className="flex flex-col gap-2" role="status" aria-live="polite">
          <p className="text-sm">{status === 'landing' && p ? PROPOSE_WORDS.landing(p.landed, p.total) : PROPOSE_WORDS.converting}</p>
          {status === 'landing' && p && p.total > 0 ? <Progress value={(p.landed / p.total) * 100} /> : <Spinner />}
          <p className="text-muted-foreground text-xs">您可以关闭此窗口；进程会继续，完成后分支会出现在分支选择器中。</p>
        </div>
      )}
      {pollError && (
        <Alert>
          <AlertTitle>暂时无法查询</AlertTitle>
          <AlertDescription>{pollError} 它会自动重试。</AlertDescription>
        </Alert>
      )}
      {status === 'done' && <p className="text-sm font-medium">{PROPOSE_WORDS.done}</p>}
      {status === 'done' && p?.report && p.branchId && <ImportHandoff report={p.report} branchId={p.branchId} />}
      {(status === 'failed' || status === 'cancelled') && (
        <Alert variant={status === 'failed' ? 'destructive' : 'default'}>
          <AlertTitle>{status === 'failed' ? '\u672a\u80fd\u5b8c\u6210' : PROPOSE_WORDS.stopped}</AlertTitle>
          <AlertDescription>{p?.error ?? 'Main \u672a\u53d8\u66f4\u3002'}</AlertDescription>
        </Alert>
      )}
      {p?.report && <ImportReport report={p.report} focus={status === 'done' && p.branchId && onInspectObject ? { branchId: p.branchId, inspect: onInspectObject } : undefined} />}
      <DialogFooter>
        {inFlight ? (
          <>
            <Button variant="outline" onClick={onClose}>
              关闭
            </Button>
            <Button variant="destructive" disabled={phase.stopping} onClick={onStop} data-testid="propose-stop">
              {phase.stopping && <Spinner data-icon="inline-start" />}
              {PROPOSE_WORDS.stop}
            </Button>
          </>
        ) : status === 'done' && p?.branchId ? (
          <>
            <Button variant="outline" onClick={onClose}>
              关闭
            </Button>
            <Button onClick={() => p.branchId && onOpen(p.branchId)} data-testid="propose-open-branch">
              <GitBranch data-icon="inline-start" />
              {PROPOSE_WORDS.openBranch}
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              关闭
            </Button>
            <Button onClick={onAgain}>
              <RefreshCw data-icon="inline-start" />
              重试
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  )
}

/** What converted and what stays as the linked model, by kind, with the reasons. */
export function ImportReport({ report, focus }: { readonly report: ImportReportView; readonly focus?: {
  readonly branchId: string; readonly inspect: (target: ProposalObjectFocus) => void
} }) {
  const left = report.classes.filter((c) => c.linked.length > 0)
  return (
    <div className="flex flex-col gap-2 text-sm" data-testid="propose-report">
      <p>{report.summary}</p>
      {report.levelsAdded.length > 0 && <p className="text-muted-foreground">新增楼层：{report.levelsAdded.join('、')}。</p>}
      {left.length > 0 && (
        <ScrollArea className="max-h-40 rounded-md border p-2">
          <ul className="flex flex-col gap-1">
            {left.map((c) => (
              <li key={c.classId ?? c.label}>
                <span className="font-medium">{c.label}</span>
                {c.converted > 0 ? `（${c.converted} 个已转换）` : ''}：{c.linked.map((r) => `${r.count} 个因 ${r.reason} 保持链接`).join('；')}。
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
      {report.notes.length > 0 && <p className="text-muted-foreground text-xs">{report.notes.slice(0, 5).join('。')}{report.notes.length > 5 ? `（还有 ${report.notes.length - 5} 条）` : ''}。</p>}
      {report.pipeSlopeReview && (
        <section aria-label="源管道坡度标准" className="flex flex-col gap-1">
          <p className="font-medium">源管道坡度标准</p>
          <p className="text-muted-foreground text-xs">关联文件声明的值。已计划的标准不证明其已落地或满足设计要求。</p>
          <ScrollArea className="max-h-40 rounded-md border p-2">
            <ul className="flex flex-col gap-2">
              {report.pipeSlopeReview.groups.map((group) => (
                <li key={group.sourceGroupId}>
                  <p>{group.name} — {group.status === 'planned' ? '已纳入计划' : group.status === 'not_planned' ? '未纳入计划' : '未审查，适用目标规则'}</p>
                  <p className="text-muted-foreground break-all text-xs">IFC GlobalId {group.sourceGroupId}</p>
                  <ul className="text-muted-foreground text-xs">
                    {group.bands.map((band, index) => <li key={index}>公称尺寸至 {band.maxNominalIn}：{band.inPerFt} in/ft</li>)}
                  </ul>
                </li>
              ))}
            </ul>
          </ScrollArea>
          {report.pipeSlopeReview.total > report.pipeSlopeReview.groups.length && (
            <p className="text-muted-foreground text-xs">显示 {report.pipeSlopeReview.groups.length} / {report.pipeSlopeReview.total} 个文件系统。</p>
          )}
        </section>
      )}
      {report.objectEvidence && <ImportObjectEvidence evidence={report.objectEvidence} focus={focus ? { ...focus, sourceVersion: report.source.id } : undefined} />}
    </div>
  )
}
