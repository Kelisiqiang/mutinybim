'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import type { PackSet } from '@permitzip/bim-kernel/packs'
import { CloudDownload, Link2, MoreHorizontal, Move, RefreshCw, Upload } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog'
import { Alert, AlertDescription } from '../ui/alert'
import { Button } from '../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../ui/field'
import { Input } from '../ui/input'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../ui/item'
import { Spinner } from '../ui/spinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import {
  ALIGNMENT_LABEL,
  alignmentState,
  disciplinesOf,
  linkedContributorLabel,
  linkedDisciplinesLabel,
  docsImportStatusLabel,
  exportStatusLabel,
  finishedUpdates,
  freshnessLabel,
  isInProgress,
  isUsable,
  PLACEMENT_BASIS_LABEL,
  refreshKindOfView,
  updateOutcomeMessage,
  versionStatusLabel,
  type LinkedFreshnessView,
  type LinkedModelsResponse,
  type LinkedReferenceView,
  type PlacementAdjustment,
} from '../contracts/building-model/linked-contract'
import {
  addDocsItemsFrom,
  canLinkFrom,
  fetchLinkedFreshnessFrom,
  fetchLinkedModelsFrom,
  lineUpDocsReferenceFrom,
  linkButtonHint,
  linkSourcesOf,
  linkUnavailableReason,
  refreshDocsReferenceFrom,
  retryVersionFrom,
  startAutodeskExportFrom,
  unlinkReferenceFrom,
  updateFromRevitFrom,
  updateLinkedReferenceFrom,
} from './linked-api'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { DocsPickerDialog } from './DocsPickerDialog'
import { ExportFailureDetails } from './ExportFailureDetails'
import { LinkModelDialog } from './LinkModelDialog'
import { LinkedIdentityDialog } from './linked-display/LinkedIdentityDialog'
import { ProposeChangesDialog } from './ifc-import/ProposeChangesDialog'
import type { ProposalObjectFocus } from './ifc-import/proposal-object-focus'
import { PROPOSE_WORDS } from '../contracts/building-model/ifc-import/contract'

const POLL_MS = 4000

interface Props {
  projectId: string
  linkOpen: boolean
  onLinkOpenChange(open: boolean): void
  /** The set of models the 3D view should show changed (a version became ready, was switched, moved or unlinked). */
  onViewChange(): void
  /** Whether this person may link, so the empty-state button can say why it's off. */
  onCanEditChange(canEdit: boolean): void
  /** The project's test export, shown read-only (it isn't linked through this panel). */
  fixtureReferences: readonly { readonly id: string; readonly label: string }[]
  /** How this linked model draws in what is open (halftone, see-through…), under its name. */
  displayControl?: (reference: { readonly id: string; readonly label: string }) => ReactNode
  /** The open model's discipline registry, read on each render (its add-ons and firm rows label and fill the pickers). */
  disciplineSet?: () => PackSet | null
  /** The rail draws the "Linked models" title in its section header. */
  headerless?: boolean
  onInspectProposalObject?: (target: ProposalObjectFocus) => void
}

/** What the 3D view shows: each linked model's current version and its adjustment. */
function viewSignature(data: LinkedModelsResponse): string {
  return data.references
    .map((r) => `${r.id}:${r.currentVersionId ?? '-'}:${r.adjustment.x},${r.adjustment.y},${r.adjustment.z},${r.adjustment.rotationDeg}`)
    .sort()
    .join('|')
}

export function LinkedModelsPanel({ projectId, linkOpen, onLinkOpenChange, onViewChange, onCanEditChange, fixtureReferences, displayControl, disciplineSet, headerless = false, onInspectProposalObject }: Props) {
  const host = useEditorHost()
  const linked = host.data.linkedModels
  // What this host can link from; a source it doesn't serve gets no button, tab or check.
  const sources = useMemo(() => linkSourcesOf(linked), [linked])
  const unavailable = linked ? null : linkUnavailableReason(sources, host.capabilities.hostName)
  const checksFreshness = Boolean(linked?.freshness)
  const disciplines = disciplineSet?.() ?? undefined
  const [data, setData] = useState<LinkedModelsResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const signatureRef = useRef<string | null>(null)
  const [replacing, setReplacing] = useState<{
    id: string
    label: string
  } | null>(null)
  const [unlinking, setUnlinking] = useState<LinkedReferenceView | null>(null)
  const [adjusting, setAdjusting] = useState<LinkedReferenceView | null>(null)
  const [identifying, setIdentifying] = useState<LinkedReferenceView | null>(null)
  const [proposing, setProposing] = useState<LinkedReferenceView | null>(null)
  const [docsOpen, setDocsOpen] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const refresh = useCallback(() => setRefreshTick((t) => t + 1), [])
  const previousRef = useRef<LinkedModelsResponse | null>(null)
  const [freshness, setFreshness] = useState<ReadonlyMap<string, LinkedFreshnessView> | null>(null)
  const [freshnessError, setFreshnessError] = useState<string | null>(null)
  const [freshTick, setFreshTick] = useState(0)

  useEffect(() => {
    // No linked-models service here: nothing to load, and the section says so in words instead of failing.
    if (!linked) return
    const controller = new AbortController()
    fetchLinkedModelsFrom(linked, projectId, controller.signal)
      .then((next) => {
        for (const done of finishedUpdates(previousRef.current, next)) {
          if (done.status === 'ready') toast.success(`${done.label} 已更新（版本 ${done.versionNumber}）。`)
          else toast.error(`${done.label} 更新失败${done.error ? `：${done.error}` : '。'}`)
        }
        previousRef.current = next
        setData(next)
        setLoadError(null)
        onCanEditChange(next.canEdit)
        const sig = viewSignature(next)
        const previous = signatureRef.current
        signatureRef.current = sig
        if (previous !== null && previous !== sig) onViewChange()
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        console.error('[LinkedModelsPanel] load failed', err)
        setLoadError(err instanceof Error ? err.message : '无法加载关联模型。')
      })
    return () => controller.abort()
  }, [linked, projectId, refreshTick, onViewChange, onCanEditChange])

  const busy = useMemo(
    () =>
      data !== null &&
      ((data.autodeskExport !== null && isInProgress(data.autodeskExport.status)) ||
        data.docsImports.some((j) => isInProgress(j.status)) ||
        data.references.some((r) => r.versions.some((v) => isInProgress(v.status)))),
    [data],
  )

  useEffect(() => {
    if (!busy) return
    const timer = setInterval(refresh, POLL_MS)
    return () => clearInterval(timer)
  }, [busy, refresh])

  // Asking Autodesk takes a moment, so it loads after the list, and again whenever an update finishes.
  const hasReferences = (data?.references.length ?? 0) > 0
  useEffect(() => {
    if (!hasReferences || busy || !checksFreshness) return
    const controller = new AbortController()
    fetchLinkedFreshnessFrom(linked, projectId, controller.signal)
      .then((models) => {
        setFreshness(new Map(models.map((m) => [m.referenceId, m])))
        setFreshnessError(null)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        console.error('[LinkedModelsPanel] checking for new versions failed', err)
        setFreshnessError(err instanceof Error ? err.message : '无法检查 Autodesk Docs 中的新版本。')
      })
    return () => controller.abort()
  }, [linked, projectId, hasReferences, busy, freshTick, checksFreshness])

  const canEdit = data?.canEdit ?? false
  const exportRunning = data?.autodeskExport ? isInProgress(data.autodeskExport.status) : false
  const projectModel = data?.references.find((r) => r.isProjectModel) ?? null
  const projectModelReadyAt = projectModel?.versions.find((v) => v.id === projectModel.currentVersionId)?.readyAt ?? null
  const hostName = data?.revitModel?.name ?? '我们的 Revit 模型'
  // The project's Revit model is connected but has never been exported here.
  const hostNeverExported = sources.revitExport && data !== null && data.revitModel !== null && projectModel === null && data.autodeskExport === null
  const startHostExport = useCallback(async () => {
    try {
      await startAutodeskExportFrom(linked, projectId)
    } catch (err) {
      console.error('[LinkedModelsPanel] starting the export of our Revit model failed', err)
      toast.error(err instanceof Error ? err.message : `${hostName} 无法导出。`)
    }
    refresh()
  }, [linked, projectId, refresh, hostName])
  // Bring our own Revit model in by itself the first time the panel sees it
  // connected without ever having been exported (projects linked before the
  // Integrations link started the export). Once per project per mount.
  const autoStartedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!hostNeverExported || !canEdit || autoStartedFor.current === projectId) return
    autoStartedFor.current = projectId
    void startHostExport()
  }, [hostNeverExported, canEdit, projectId, startHostExport])
  const editReason = canEdit ? null : '你可以查看关联模型。关联与取消关联需要本项目的模型编辑权限。'
  const docsReason = editReason ?? (data && !data.revitModel ? '请先连接本项目的 Revit 模型；Autodesk Docs 项目是选取模型的地方。' : null)

  async function refreshFromDocs(ref: Pick<LinkedReferenceView, 'id' | 'label'>, mode: 'check' | 'relink') {
    try {
      const result = await refreshDocsReferenceFrom(linked, projectId, ref.id, mode)
      if (result.outcome === 'up_to_date') toast.success(`${ref.label} 已是最新的${result.versionNumber !== null ? `（Docs 版本 ${result.versionNumber}）` : ''}。`)
      else if (result.outcome === 'already_running') toast(`${ref.label} 正在从 Autodesk Docs 导入。`)
      else toast.success(mode === 'check' ? `Docs 中有 ${ref.label} 的更新版本，正在导入…` : `正在从 Autodesk Docs 再次导入 ${ref.label}…`)
      refresh()
    } catch (err) {
      console.error(`[LinkedModelsPanel] Docs ${mode} failed`, err)
      toast.error(err instanceof Error ? err.message : 'Autodesk Docs 无响应。')
    }
  }

  async function updateModel(ref: Pick<LinkedReferenceView, 'id' | 'label'>, force: boolean) {
    try {
      const result = await updateFromRevitFrom(linked, projectId, ref.id, force)
      const message = updateOutcomeMessage(ref.label, result, hostName)
      if (result.outcome === 'up_to_date') toast.success(message)
      else toast(message)
      refresh()
      setFreshTick((t) => t + 1)
    } catch (err) {
      console.error('[LinkedModelsPanel] Update from Revit failed', err)
      toast.error(err instanceof Error ? err.message : `${ref.label} 无法更新。`)
    }
  }

  async function act(what: string, run: () => Promise<void>, done?: string) {
    try {
      await run()
      if (done) toast.success(done)
      refresh()
    } catch (err) {
      console.error(`[LinkedModelsPanel] ${what} failed`, err)
      toast.error(err instanceof Error ? err.message : `${what} 未能完成。`)
    }
  }

  return (
    <div className="flex flex-col gap-2" data-testid="linked-models-panel" data-busy={busy ? 'true' : 'false'}>
      <div className={headerless ? 'flex items-center justify-end gap-2' : 'flex items-center justify-between gap-2'}>
        {!headerless && <span className="text-sm font-medium">关联模型</span>}
        <div className="flex flex-wrap items-center justify-end gap-1">
        {sources.autodeskDocs && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>
              <Button size="sm" variant="outline" onClick={() => setDocsOpen(true)} disabled={docsReason !== null} data-testid="docs-picker-open">
                <CloudDownload data-icon="inline-start" />
                从 Autodesk Docs 添加…
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>{docsReason ?? '在本项目的 Autodesk Docs 中选择建筑师（或任何人）的 Revit 或 IFC 文件'}</TooltipContent>
        </Tooltip>
        )}
        {canLinkFrom(sources) && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>
              <Button size="sm" variant="outline" onClick={() => onLinkOpenChange(true)} disabled={!canEdit} data-testid="link-model-open">
                <Link2 data-icon="inline-start" />
                关联
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>{editReason ?? linkButtonHint(sources)}</TooltipContent>
        </Tooltip>
        )}
        </div>
      </div>

      {unavailable && (
        <p className="text-xs text-muted-foreground" data-testid="linked-models-unavailable">
          {unavailable}
        </p>
      )}

      {loadError && (
        <Alert variant="destructive">
          <AlertDescription>
            {loadError}{' '}
            <Button variant="link" size="sm" className="h-auto p-0" onClick={refresh}>
              重试
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {data?.autodeskExport && data.autodeskExport.status !== 'done' && (
        <Alert variant={data.autodeskExport.status === 'failed' ? 'destructive' : 'default'} data-testid="linked-models-export-status">
          {isInProgress(data.autodeskExport.status) && <Spinner />}
          <AlertDescription className="text-xs">
            <span className="block font-medium">{hostName} · 本项目的 Revit 模型</span>
            {exportStatusLabel(data.autodeskExport)}
            {data.autodeskExport.status === 'failed' && data.autodeskExport.details && (
              <ExportFailureDetails
                title={`Export of ${data.revitModel?.name ?? "the project's Revit model"}`}
                jobId={data.autodeskExport.id}
                error={data.autodeskExport.error}
                details={data.autodeskExport.details}
              />
            )}
          </AlertDescription>
        </Alert>
      )}
      {freshnessError && (
        <Alert data-testid="linked-models-freshness-error">
          <AlertDescription className="text-xs">
            无法检查 Autodesk Docs 中的新版本：{freshnessError}{' '}
            <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setFreshTick((t) => t + 1)}>
              重新检查
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {data?.autodeskExport?.leftLocks && (
        <Alert variant="destructive" data-testid="linked-models-left-locks">
          <AlertDescription className="text-xs">
            <span className="block font-medium">上一次导出在 Revit 模型中留下了被借用的构件</span>
            {data.autodeskExport.leftLocks} 按钮位于 Autodesk Revit 卡片上：项目菜单 → Setup → Links。
          </AlertDescription>
        </Alert>
      )}
      {data?.autodeskExport && data.autodeskExport.status === 'done' && data.autodeskExport.notice && (
        <Alert data-testid="linked-models-export-notice">
          <AlertDescription className="text-xs">{data.autodeskExport.notice}</AlertDescription>
        </Alert>
      )}
      {data?.autodeskExport && data.autodeskExport.status === 'done' && data.autodeskExport.foundNoRevitLinks && (
        <Alert data-testid="linked-models-no-revit-links">
          <AlertDescription className="text-xs">
            {data.revitModel?.name ?? 'Revit 模型'} 没有 Revit 关联，因此只有项目自身的模型被导入。如果
            建筑师的模型在 Autodesk Docs 中是独立文件，请使用"从 Autodesk Docs 添加"；否则用"关联"上传其 IFC。
          </AlertDescription>
        </Alert>
      )}
      {data?.autodeskExport && data.autodeskExport.status === 'done' && data.autodeskExport.missingLinks.length > 0 && (
        <Alert data-testid="linked-models-missing-links">
          <AlertDescription className="text-xs">
            <span className="block font-medium">未能从 Revit 导入：</span>
            {data.autodeskExport.missingLinks.map((m) => (
              <span key={m.title} className="block">
                {m.title}：{m.reason}
                {m.detail && (
                  <span className="block break-words text-muted-foreground" data-testid="linked-models-missing-detail">
                    Revit 报告：{m.detail}
                  </span>
                )}
              </span>
            ))}
          </AlertDescription>
        </Alert>
      )}

      {data?.docsImports.map((job) => (
        <Alert
          key={job.jobId}
          variant={job.status === 'failed' ? 'destructive' : 'default'}
          data-testid="docs-import"
          data-status={job.status}
        >
          {isInProgress(job.status) && <Spinner />}
          <AlertDescription className="text-xs">
            <span className="block font-medium">{job.label} · 来自 Autodesk Docs</span>
            {job.status === 'done' && job.notice ? <span data-testid="docs-import-notice">{job.notice}</span> : docsImportStatusLabel(job)}
            {job.status === 'failed' && job.details && (
              <ExportFailureDetails title={`${job.label}（${job.fileName}）来自 Autodesk Docs`} jobId={job.jobId} error={job.error} details={job.details} />
            )}
            {job.status === 'failed' && canEdit && (
              <Button
                size="sm"
                variant="outline"
                className="mt-1 h-7 self-start"
                onClick={() =>
                  void (job.referenceId
                    ? refreshFromDocs({ id: job.referenceId, label: job.label }, 'relink')
                    : act('Trying again', async () => {
                        await addDocsItemsFrom(linked, projectId, [{ itemId: job.itemId, label: job.label, discipline: job.discipline }])
                      }, `Bringing ${job.label} in again…`))
                }
              >
                <RefreshCw data-icon="inline-start" />
                重试
              </Button>
            )}
          </AlertDescription>
        </Alert>
      ))}

      <ItemGroup className="gap-1">
        {linked && data === null && !loadError && (
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner className="size-3" />
            正在加载…
          </span>
        )}
        {data?.references.length === 0 && fixtureReferences.length === 0 && (
          <span className="text-xs text-muted-foreground" data-testid="linked-models-empty">
            尚未关联。关联是可选的：现在即可开始建模，之后随时用"关联"导入建筑师模型。
          </span>
        )}
        {data?.revitModel && projectModel === null && (
          <Item size="sm" variant="outline" data-testid="project-model-pending" data-export={data.autodeskExport?.status ?? 'none'}>
            <ItemContent>
              <ItemTitle className="text-xs">{data.revitModel.name}</ItemTitle>
              <ItemDescription className="text-xs">
                本项目的 Revit 模型
                {exportRunning ? (
                  <span className="flex items-center gap-1">
                    <Spinner className="size-3" />
                    正在从 Revit 导入（通常需 2–5 分钟）…
                  </span>
                ) : data.autodeskExport?.status === 'failed' ? (
                  <span className="block text-destructive">尚未导入：上一次导出未完成（详情见上）。</span>
                ) : data.autodeskExport?.status === 'done' ? (
                  <span className="block">上一次导出已完成但未将其导入。请再次导出。</span>
                ) : (
                  <span className="block">已连接，但尚未进入建筑模型。</span>
                )}
              </ItemDescription>
              {canEdit && !exportRunning && (
                <Button size="sm" className="mt-1 h-7 self-start" data-testid="project-model-export" onClick={() => void startHostExport()}>
                  <RefreshCw data-icon="inline-start" />
                  {data.autodeskExport ? '再次导出' : '导入'}
                </Button>
              )}
              {!canEdit && !exportRunning && (
                <span className="text-xs text-muted-foreground">拥有本项目模型编辑权限的人可以将其导入。</span>
              )}
            </ItemContent>
          </Item>
        )}
        {fixtureReferences.map((ref) => (
          <Item key={ref.id} size="sm" variant="outline" data-testid="fixture-model">
            <ItemContent>
              <ItemTitle className="text-xs">{ref.label}</ItemTitle>
              {displayControl?.(ref)}
              <ItemDescription className="text-xs">来自本项目的测试导出 · 此处只读</ItemDescription>
            </ItemContent>
          </Item>
        ))}
        {data?.references.map((ref) => {
          const latest = ref.versions[0] ?? null
          const current = ref.versions.find((v) => v.id === ref.currentVersionId) ?? null
          const shown = latest && !isUsable(latest) ? latest : current
          const readyVersions = ref.versions.filter(isUsable)
          const alignment = current ? alignmentState(current, ref) : null
          const needsAttention = alignment === 'needs_alignment' || alignment === 'review'
          const fromDocs = ref.source === 'autodesk_docs_item'
          const converting = ref.versions.some((v) => isInProgress(v.status))
          // Our model came in again after this placement, so what it was missing may be there now.
          const hostNewer = projectModelReadyAt !== null && current?.readyAt != null && Date.parse(projectModelReadyAt) > Date.parse(current.readyAt)
          const waitingOnOurModel = fromDocs && current?.alignmentRemedy === 'reexport_host' && !hostNewer
          const offerLineUp = fromDocs && current !== null && (needsAttention || current.placementBasis === 'file_origin') && !waitingOnOurModel
          const kind = refreshKindOfView(ref)
          const fresh = freshness?.get(ref.id) ?? null
          const updating = converting || (exportRunning && (kind === 'project_model' || kind === 'revit_link'))
          return (
            <Item
              key={ref.id}
              size="sm"
              variant="outline"
              data-testid="linked-model"
              data-status={shown?.status ?? 'none'}
              data-alignment={alignment ?? 'none'}
            >
              <ItemContent>
                <ItemTitle className="text-xs">{ref.label}</ItemTitle>
                {current && isUsable(current) && displayControl?.(ref)}
                <ItemDescription className="text-xs">
                  {ref.isProjectModel ? '本项目的 Revit 模型' : linkedDisciplinesLabel(disciplinesOf(ref), disciplines)}
                  {!ref.isProjectModel && linkedContributorLabel(ref.contributor ?? null) ? ` · from ${linkedContributorLabel(ref.contributor ?? null)}` : ''}
                  {current ? ` · version ${current.number}` : ''}
                  {ref.docsItem && (
                    <span className="block" data-testid="linked-model-docs">
                      来自 Autodesk Docs · {ref.docsItem.fileName}
                      {ref.docsItem.versionNumber !== null ? ` · Docs 版本 ${ref.docsItem.versionNumber}` : ''}
                    </span>
                  )}
                  {current?.placementBasis && !ref.isProjectModel && <span className="block">{PLACEMENT_BASIS_LABEL[current.placementBasis]}</span>}
                  {alignment && (
                    <span className={needsAttention ? 'block font-medium text-warning-700' : 'block'} data-testid="linked-model-alignment">
                      {ALIGNMENT_LABEL[alignment]}
                      {needsAttention && current?.alignmentNote ? `: ${current.alignmentNote}` : ''}
                    </span>
                  )}
                  {current && (
                    <span className="block">
                      From {current.suppliedBy.organization ? `${current.suppliedBy.organization} (via ${current.suppliedBy.name})` : current.suppliedBy.name} · {current.originalFileName}
                    </span>
                  )}
                  {shown && !isUsable(shown) && (
                    <span className={shown.status === 'failed' ? 'block text-destructive' : 'flex items-center gap-1'}>
                      {isInProgress(shown.status) && <Spinner className="size-3" />}
                      {versionStatusLabel(shown)}
                    </span>
                  )}
                  {fresh && (
                    <span
                      className={fresh.state === 'newer_available' ? 'block font-medium text-warning-700' : 'block'}
                      data-testid="linked-model-freshness"
                      data-state={fresh.state}
                    >
                      {freshnessLabel(fresh, hostName)}
                    </span>
                  )}
                  {!fresh && kind !== 'upload' && freshness === null && !freshnessError && (
                    <span className="block text-muted-foreground">正在检查 Autodesk Docs 中的更新版本…</span>
                  )}
                </ItemDescription>
                {canEdit && kind !== 'upload' && (
                  <Button
                    size="sm"
                    variant={fresh?.state === 'newer_available' || fresh?.state === 'never_recorded' ? 'default' : 'outline'}
                    className="mt-1 h-7 self-start"
                    disabled={updating}
                    data-testid="linked-model-update"
                    title={kind === 'docs_item' ? `从 Autodesk Docs 导入 ${ref.label} 的最新版本` : `从 Revit 导出 ${hostName}；它及其中的每个关联模型会一起更新`}
                    onClick={() => void updateModel(ref, false)}
                  >
                    {updating ? <Spinner data-icon="inline-start" /> : <RefreshCw data-icon="inline-start" />}
                    {updating ? '正在更新…' : '从 Revit 更新'}
                  </Button>
                )}
                {canEdit && (waitingOnOurModel || offerLineUp || needsAttention) && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {waitingOnOurModel && exportRunning && (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground" data-testid="linked-model-waiting-host">
                        <Spinner className="size-3" />
                        等待 {hostName} 完成导出；然后选择"与项目模型对齐"。
                      </span>
                    )}
                    {waitingOnOurModel && !exportRunning && (
                      <Button
                        size="sm"
                        className="h-7"
                        data-testid="linked-model-reexport-host"
                        title={`导出 ${hostName}（本项目的模型），而非 ${ref.label}`}
                        onClick={() =>
                          void act(
                            '重新导出我们的 Revit 模型',
                            () => startAutodeskExportFrom(linked, projectId),
                            `正在导出 ${hostName}… 完成后，请在 ${ref.label} 上选择"与项目模型对齐"。`,
                          )
                        }
                      >
                        <RefreshCw data-icon="inline-start" />
                        重新导出 {hostName} 以对齐此模型
                      </Button>
                    )}
                    {offerLineUp && (
                      <Button
                        size="sm"
                        className="h-7"
                        disabled={converting}
                        data-testid="linked-model-line-up"
                        onClick={() => void act('对齐', () => lineUpDocsReferenceFrom(linked, projectId, ref.id), `正在将 ${ref.label} 与项目模型对齐…`)}
                      >
                        {converting ? <Spinner data-icon="inline-start" /> : <Link2 data-icon="inline-start" />}
                        {converting ? '正在对齐…' : '与项目模型对齐'}
                      </Button>
                    )}
                    {needsAttention && (
                      <Button size="sm" variant="outline" className="h-7" onClick={() => setAdjusting(ref)}>
                        <Move data-icon="inline-start" />
                        调整位置
                      </Button>
                    )}
                  </div>
                )}
                {shown?.status === 'abandoned' && canEdit && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-1 h-7 self-start"
                    onClick={() => {
                      setReplacing({ id: ref.id, label: ref.label })
                      onLinkOpenChange(true)
                    }}
                  >
                    <Upload data-icon="inline-start" />
                    重新上传
                  </Button>
                )}
                {shown?.status === 'failed' && canEdit && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-1 h-7 self-start"
                    onClick={() => void act('重试', () => retryVersionFrom(linked, projectId, shown.id), '正在重新转换…')}
                  >
                    <RefreshCw data-icon="inline-start" />
                    重试
                  </Button>
                )}
              </ItemContent>
              <ItemActions>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-7" aria-label={`${ref.label} 的选项`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel className="text-xs">{ref.label}</DropdownMenuLabel>
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger disabled={readyVersions.length < 2 || !canEdit}>
                        {readyVersions.length < 2 ? '目前只有一个版本' : '显示版本'}
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        <DropdownMenuRadioGroup
                          value={ref.currentVersionId ?? ''}
                          onValueChange={(versionId) =>
                            void act(
                              '切换版本',
                              () =>
                                updateLinkedReferenceFrom(linked, projectId, ref.id, {
                                  currentVersionId: versionId,
                                }),
                              '已切换版本',
                            )
                          }
                        >
                          {readyVersions.map((v) => (
                            <DropdownMenuRadioItem key={v.id} value={v.id}>
                              版本 {v.number} · {new Date(v.createdAt).toLocaleDateString()} · {v.originalFileName}
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuItem disabled={!canEdit || !current} onSelect={() => setAdjusting(ref)}>
                      调整位置…
                    </DropdownMenuItem>
                    {!ref.isProjectModel && (
                      <DropdownMenuItem disabled={!canEdit} onSelect={() => setIdentifying(ref)} data-testid="linked-model-identity">
                        它显示什么、由谁发送…
                      </DropdownMenuItem>
                    )}
                    {!ref.isProjectModel && (
                      <DropdownMenuItem disabled={current?.status !== 'ready'} onSelect={() => setProposing(ref)} data-testid="linked-model-propose">
                        {current?.status === 'ready' ? `${PROPOSE_WORDS.button}…` : `${PROPOSE_WORDS.button}（此版本就绪后）`}
                      </DropdownMenuItem>
                    )}
                    {ref.source === 'autodesk_docs_item' ? (
                      <>
                        <DropdownMenuItem
                          disabled={!canEdit || !current || converting}
                          onSelect={() => void act('对齐', () => lineUpDocsReferenceFrom(linked, projectId, ref.id), `正在将 ${ref.label} 与项目模型对齐…`)}
                        >
                          {converting ? '正在对齐…' : '与项目模型对齐'}
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={!canEdit} onSelect={() => void refreshFromDocs(ref, 'relink')}>
                          再次从 Autodesk Docs 导出（即使没有变化）
                        </DropdownMenuItem>
                      </>
                    ) : ref.source === 'autodesk_docs' ? (
                      <DropdownMenuItem disabled={!canEdit || updating} onSelect={() => void updateModel(ref, true)} data-testid="linked-model-force-update">
                        再次导出 {hostName}（即使没有变化）
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        disabled={!canEdit || !sources.ifcUpload}
                        onSelect={() => {
                          setReplacing({ id: ref.id, label: ref.label })
                          onLinkOpenChange(true)
                        }}
                      >
                        上传新版本…
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" disabled={!canEdit} onSelect={() => setUnlinking(ref)}>
                      取消关联…
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </ItemActions>
            </Item>
          )
        })}
      </ItemGroup>

      <LinkModelDialog
        key={linkOpen ? `open-${replacing?.id ?? 'new'}-${data?.revitModel ? 'revit' : 'none'}` : 'closed'}
        projectId={projectId}
        open={linkOpen}
        onOpenChange={(open) => {
          onLinkOpenChange(open)
          if (!open) setReplacing(null)
        }}
        revitModel={data?.revitModel ?? null}
        autodeskExport={data?.autodeskExport ?? null}
        replacing={replacing}
        onQueued={refresh}
        disciplineSet={disciplines}
        onOpenDocsPicker={
          sources.autodeskDocs && docsReason === null
            ? () => {
                onLinkOpenChange(false)
                setDocsOpen(true)
              }
            : null
        }
      />

      {sources.autodeskDocs && (
        <DocsPickerDialog
          key={docsOpen ? 'docs-open' : 'docs-closed'}
          projectId={projectId}
          open={docsOpen}
          onOpenChange={setDocsOpen}
          revitModelName={data?.revitModel?.name ?? null}
          onQueued={refresh}
          disciplineSet={disciplines}
        />
      )}

      <AlertDialog open={unlinking !== null} onOpenChange={(open) => !open && setUnlinking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>取消关联 {unlinking?.label}？</AlertDialogTitle>
            <AlertDialogDescription>
              它会从所有人的本项目的建筑模型中消失。其文件和版本会保留，因此重新关联很快。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>保留</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const target = unlinking
                if (target) void act('取消关联', () => unlinkReferenceFrom(linked, projectId, target.id), `${target.label} 已取消关联`)
              }}
            >
              取消关联
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AdjustPositionDialog
        reference={adjusting}
        onClose={() => setAdjusting(null)}
        onSave={(adjustment) => {
          const target = adjusting
          if (!target) return
          setAdjusting(null)
          void act('保存位置', () => updateLinkedReferenceFrom(linked, projectId, target.id, { adjustment }), '位置已保存')
        }}
      />
      <LinkedIdentityDialog projectId={projectId} reference={identifying} set={disciplines} onClose={() => setIdentifying(null)} onSaved={refresh} />
      <ProposeChangesDialog projectId={projectId} reference={proposing} set={disciplines} onClose={() => setProposing(null)} onInspectObject={onInspectProposalObject} />
    </div>
  )
}

function AdjustPositionDialog({
  reference,
  onClose,
  onSave,
}: {
  reference: LinkedReferenceView | null
  onClose(): void
  onSave(adjustment: PlacementAdjustment): void
}) {
  return (
    <Dialog open={reference !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">{reference && <AdjustPositionForm key={reference.id} reference={reference} onSave={onSave} />}</DialogContent>
    </Dialog>
  )
}

function AdjustPositionForm({ reference, onSave }: { reference: LinkedReferenceView; onSave(adjustment: PlacementAdjustment): void }) {
  const a = reference.adjustment
  const [values, setValues] = useState({
    x: String(a.x),
    y: String(a.y),
    z: String(a.z),
    rotationDeg: String(a.rotationDeg),
  })
  const parsed = {
    x: Number(values.x),
    y: Number(values.y),
    z: Number(values.z),
    rotationDeg: Number(values.rotationDeg),
  }
  const invalid = Object.values(parsed).some((v) => !Number.isFinite(v)) || Math.abs(parsed.rotationDeg) >= 360
  const fields: { key: keyof typeof values; label: string; hint: string }[] = [
    {
      key: 'x',
      label: '东向移动（米）',
      hint: '沿模型的东向轴；负值向西移动',
    },
    {
      key: 'y',
      label: '北向移动（米）',
      hint: '沿模型的北向轴；负值向南移动',
    },
    { key: 'z', label: '向上移动（米）', hint: '负值向下移动' },
    {
      key: 'rotationDeg',
      label: '旋转（度）',
      hint: '从上方看为逆时针，围绕文件自身的原点；小于 360',
    },
  ]
  return (
    <>
      <DialogHeader>
        <DialogTitle>调整 {reference.label}</DialogTitle>
        <DialogDescription>
          {reference.isProjectModel
            ? '这是项目自身的 Revit 模型；它的关联模型围绕它定位。仅当它与新风管对不齐时才调整。'
            : reference.source === 'autodesk_docs' || (reference.source === 'autodesk_docs_item' && reference.versions[0]?.placementBasis === 'revit_link')
            ? '该模型已位于 Revit 中的关联位置。仅当它仍然对不齐时才调整。'
            : reference.source === 'autodesk_docs_item' && reference.versions[0]?.placementBasis === 'revit_shared_coordinates'
            ? '该模型按 Revit 共享坐标定位。仅当建筑师的坐标与我们的不一致时才调整。'
            : '将上传的模型与大楼对齐。将所有值设为 0 可恢复到文件中的原始位置。'}
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="grid grid-cols-2 gap-3">
        {fields.map((f) => (
          <Field key={f.key}>
            <FieldLabel htmlFor={`adjust-${f.key}`}>{f.label}</FieldLabel>
            <Input
              id={`adjust-${f.key}`}
              inputMode="decimal"
              value={values[f.key]}
              onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
            />
            <FieldDescription className="text-xs">{f.hint}</FieldDescription>
          </Field>
        ))}
      </FieldGroup>
      <DialogFooter>
        <Button variant="outline" onClick={() => setValues({ x: '0', y: '0', z: '0', rotationDeg: '0' })}>
          重置为 0
        </Button>
        <Button onClick={() => onSave(parsed)} disabled={invalid} title={invalid ? '请只输入数字；旋转必须小于 360 度' : undefined}>
          保存位置
        </Button>
      </DialogFooter>
    </>
  )
}
