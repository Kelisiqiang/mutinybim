'use client'

import { clientOnly as dynamic } from '@permitzip/bim-editor/client-only'
import { useEffect } from 'react'
import { toast } from 'sonner'
import { documentIndex, elementsOfKind, type ModelState, type Sheet } from '@permitzip/bim-kernel'
import type { EditorHost } from '@permitzip/bim-editor-host'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { agentDrawingPrompt } from '../../contracts/building-model/agent-drawing-prompt'
import type { SaveState } from './DrawingSetDialogs'
import type { PanelRequest } from './ViewsSheetsPanel'
import type { SubmitCommand } from './types'
import { drawingSetsUnavailableReason } from '../host-capability-reasons'

const ArrangeSheetDialog = dynamic(() => import('./DrawingSetDialogs').then((m) => m.ArrangeSheetDialog), { ssr: false })
const RevisionsDialog = dynamic(() => import('./DrawingSetDialogs').then((m) => m.RevisionsDialog), { ssr: false })
const PrintSetDialog = dynamic(() => import('./DrawingSetDialogs').then((m) => m.PrintSetDialog), { ssr: false })
const IssueSetDialog = dynamic(() => import('./DrawingSetDialogs').then((m) => m.IssueSetDialog), { ssr: false })
const IfcExportDialog = dynamic(() => import('../ifc-export/IfcExportDialog').then((m) => m.IfcExportDialog), { ssr: false })
const Export3dDialog = dynamic(() => import('../export-3d/Export3dDialog').then((m) => m.Export3dDialog), { ssr: false })

/** Where the host has no agent that takes a drafted request: what to do instead, and where to connect an AI when the host has such a page. */
function noAgentToMakeDrawings(host: Pick<EditorHost, 'shell' | 'capabilities'>): void {
  const href = host.shell.connectAgentHref ?? null
  const message = `使用智能体制作图纸、视图和明细表需要已连接的 AI，而 ${host.capabilities.hostName} 未内置。`
  const description = href ? '将您自己的 AI 连接到该模型，然后请它制作。' : '通过其工具服务器将您自己的 AI 连接到该模型，然后请它制作。'
  toast.info(message, href ? { description, action: { label: '如何连接 AI', onClick: () => window.open(href, '_blank', 'noopener') } } : { description })
}

/** "Make sheets, views and schedules with the agent": a new Cmd+J thread on this project with the drafted prompt in its composer, unsent. */
export function openAgentToMakeDrawings(
  host: Pick<EditorHost, 'agent' | 'shell' | 'capabilities'>,
  model: ModelState,
  project: { readonly projectId: string; readonly projectName: string; readonly projectNumber: string | null },
): void {
  const agent = host.agent
  if (!agent || !agent.seedComposer) {
    noAgentToMakeDrawings(host)
    return
  }
  const levels = elementsOfKind(model.elements, 'level')
    .filter((l) => !('deleted' in l && l.deleted))
    .sort((a, b) => a.elevationMm - b.elevationMm)
    .map((l) => l.name)
  const index = documentIndex(model)
  const text = agentDrawingPrompt({ projectNumber: project.projectNumber, projectName: project.projectName, levels, sheetCount: index.sheets.length, scheduleCount: index.views.filter((v) => v.viewType === 'schedule').length })
  agent.seedComposer({ text, modelRef: project.projectId })
  toast('Cmd+J 已在新线程中生成了起草请求。编辑后按发送；在您批准之前不会有任何更改。')
}

const NO_MODEL_SERVER = "打印和发布图纸集需要模型服务器，而此项目未连接。请重新加载，或联系管理员连接。"

/** The drawing-set dialogs a Views & Sheets or ribbon request opens (arrange, revisions, print set, issue set, IFC export). */
export function DrawingSetRequests({
  request,
  onDone,
  onRequest,
  projectId,
  projectName = '',
  projectNumber = null,
  modelId,
  model,
  sheets,
  selectedIds = [],
  readSavedExportModel,
  meshReferenceIds,
  save,
  canEdit,
  blockedReason,
  submit,
}: {
  request: PanelRequest | null
  onDone: () => void
  onRequest: (request: PanelRequest) => void
  projectId: string
  /** The project as the drafted agent request names it. */
  projectName?: string
  projectNumber?: string | null
  /** Null when no model server serves this project (fixtures only). */
  modelId: string | null
  model: ModelState | null
  sheets: readonly Sheet[]
  selectedIds?: readonly string[]
  readSavedExportModel: (shownModelId: string | null) => ModelState | null
  meshReferenceIds?: readonly string[]
  save: SaveState
  canEdit: boolean
  blockedReason: string
  submit: SubmitCommand
}) {
  const host = useEditorHost()
  const needsServer = request?.kind === 'print_set' || request?.kind === 'issue_set'
  // The ribbon and panel already show Print set and Issue set disabled where the host prints no sets;
  // a request that still arrives (search, Print again) says why instead of opening a dialog that can only fail.
  const setsUnavailable = drawingSetsUnavailableReason(host.data, host.capabilities)
  useEffect(() => {
    if (!needsServer) return
    if (setsUnavailable) {
      toast.info(setsUnavailable)
      onDone()
    } else if (!modelId || !model) {
      toast.error(NO_MODEL_SERVER)
      onDone()
    }
  }, [needsServer, setsUnavailable, modelId, model, onDone])

  // Make with the agent: no dialog here; Cmd+J opens with the drafted request, and this request is done.
  useEffect(() => {
    if (request?.kind !== 'agent_make') return
    if (model) openAgentToMakeDrawings(host, model, { projectId, projectName, projectNumber })
    else toast.error("模型尚未加载完成。请等待加载完成后再试。")
    onDone()
  }, [host, request, model, projectId, projectName, projectNumber, onDone])

  if (!request) return null
  if (request.kind === 'export_3d') {
    const saved = readSavedExportModel(model?.modelId ?? null)
    if (saved) return <Export3dDialog
      model={saved}
      isCurrentSavedModel={() => readSavedExportModel(saved.modelId) === saved}
      referenceIds={meshReferenceIds}
      projectName={projectName}
      selectedIds={selectedIds}
      onClose={onDone}
    />
    return <Dialog open onOpenChange={(open) => { if (!open) onDone() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>导出 3D 模型 / AutoCAD DWG</DialogTitle>
          <DialogDescription>此编辑器中暂无可导出的完整已保存模型。请打开完整模型或重新连接以准备导出。</DialogDescription>
        </DialogHeader>
        <DialogFooter><Button type="button" onClick={onDone}>关闭</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  }
  if (!model) return null
  switch (request.kind) {
    case 'arrange_sheet':
      return <ArrangeSheetDialog model={model} sheet={request.sheet} onCancel={onDone} submit={submit} />
    case 'sheet_revisions':
      return <RevisionsDialog sheet={request.sheet} allSheets={sheets} onCancel={onDone} submit={submit} />
    case 'print_set':
      return modelId && !setsUnavailable ? <PrintSetDialog projectId={projectId} modelId={modelId} model={model} save={save} onCancel={onDone} /> : null
    case 'issue_set':
      return modelId && !setsUnavailable ? (
        <IssueSetDialog projectId={projectId} modelId={modelId} model={model} save={save} canIssue={canEdit} blockedReason={blockedReason} onCancel={onDone} onPrintAgain={() => onRequest({ kind: 'print_set' })} />
      ) : null
    case 'export_ifc':
      return <IfcExportDialog projectId={projectId} modelId={modelId} pendingEdits={save.pending} onClose={onDone} />
    default:
      return null
  }
}
