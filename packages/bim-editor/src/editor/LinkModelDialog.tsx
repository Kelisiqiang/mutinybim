'use client'

import { useRef, useState } from 'react'
import { HostLink as Link } from '@permitzip/bim-editor/host'
import { toast } from 'sonner'
import { Building2, FileUp } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '../ui/alert'
import { Button } from '../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../ui/empty'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '../ui/field'
import { Input } from '../ui/input'
import { Progress } from '../ui/progress'
import { Spinner } from '../ui/spinner'
import type { PackSet } from '@permitzip/bim-kernel/packs'
import { LinkedContributorFields, LinkedDisciplinesField } from './linked-display/LinkedDisciplinesField'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs'
import {
  exportStatusLabel,
  formatBytes,
  isInProgress,
  uploadProblem,
  type AutodeskExportView,
  type LinkedDiscipline,
} from '../contracts/building-model/linked-contract'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { canLinkFrom, completeUploadFrom, linkSourcesOf, linkUnavailableReason, putFileFrom, startAutodeskExportFrom, startUploadFrom, UploadCancelled, type UploadHandle } from './linked-api'

interface Props {
  projectId: string
  open: boolean
  onOpenChange(open: boolean): void
  /** The project's connected Revit model; null when none is connected. */
  revitModel: { name: string } | null
  autodeskExport: AutodeskExportView | null
  /** Set when uploading a new version of an existing linked model. */
  replacing: { id: string; label: string } | null
  /** Called after something was queued, so the panel refreshes now instead of at the next poll. */
  onQueued(): void
  /** Opens "Add from Autodesk Docs" for a model that isn't linked in our Revit file; null when it can't be used. */
  onOpenDocsPicker: (() => void) | null
  /** The open model's discipline registry (its add-ons and firm rows); built-in and first-party when absent. */
  disciplineSet?: PackSet
}

export function LinkModelDialog({ projectId, open, onOpenChange, revitModel, autodeskExport, replacing, onQueued, onOpenDocsPicker, disciplineSet }: Props) {
  const host = useEditorHost()
  const linked = host.data.linkedModels
  // Only the sources this host serves are offered: no tab, button or wording for one it doesn't.
  const sources = linkSourcesOf(linked)
  const [tab, setTab] = useState<'autodesk' | 'upload'>(replacing ? 'upload' : sources.revitExport && (revitModel || !sources.ifcUpload) ? 'autodesk' : 'upload')
  const [file, setFile] = useState<File | null>(null)
  const [label, setLabel] = useState('')
  const [suppliedByName, setSuppliedByName] = useState('')
  const [disciplines, setDisciplines] = useState<readonly LinkedDiscipline[]>(['architecture'])
  const [contributor, setContributor] = useState({ organization: '', contact: '' })
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const uploadRef = useRef<UploadHandle | null>(null)


  const problem = file ? uploadProblem(file) : null
  const uploading = progress !== null
  const exportRunning = autodeskExport !== null && isInProgress(autodeskExport.status)

  function close(next: boolean) {
    if (!next && uploadRef.current) {
      uploadRef.current.cancel()
      return
    }
    onOpenChange(next)
  }

  async function upload() {
    if (!file || problem) return
    setError(null)
    setProgress(0)
    try {
      const started = await startUploadFrom(linked, projectId, {
        fileName: file.name,
        bytes: file.size,
        label: replacing?.label ?? (label.trim() || file.name.replace(/\.ifc$/i, '')),
        discipline: disciplines[0] ?? 'architecture',
        ...(replacing ? {} : { disciplines, contributor: { organization: contributor.organization.trim(), contact: contributor.contact.trim() } }),
        suppliedByName: suppliedByName.trim() || undefined,
        referenceId: replacing?.id,
      })
      const handle = await putFileFrom(linked, started.sourcePath, file, setProgress)
      uploadRef.current = handle
      await handle.done
      uploadRef.current = null
      await completeUploadFrom(linked, projectId, started.versionId)
      toast.success(`${file.name} 已上传。正在为 3D 视图转换…`)
      onQueued()
      onOpenChange(false)
    } catch (err) {
      uploadRef.current = null
      if (err instanceof UploadCancelled) {
        toast('上传已取消。')
        setProgress(null)
        return
      }
      console.error('[LinkModelDialog] upload failed', err)
      setError(err instanceof Error ? err.message : '上传失败。')
      setProgress(null)
    }
  }

  async function exportFromRevit() {
    setError(null)
    setExporting(true)
    try {
      await startAutodeskExportFrom(linked, projectId)
      toast.success('正在从 Revit 导出。完成后模型会出现在这里（通常需 2–5 分钟）。')
      onQueued()
      onOpenChange(false)
    } catch (err) {
      console.error('[LinkModelDialog] Autodesk export failed to start', err)
      setError(err instanceof Error ? err.message : 'Revit 导出未能启动。')
    } finally {
      setExporting(false)
    }
  }

  const uploadBlockedReason = !file ? '请先选择一个 IFC 文件' : problem
  const exportBlockedReason = exportRunning ? '已有一个 Revit 导出正在进行' : null

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg" data-testid="link-model-dialog">
        <DialogHeader>
          <DialogTitle>{replacing ? `上传 ${replacing.label} 的新版本` : '关联模型'}</DialogTitle>
          <DialogDescription>
            {replacing
              ? '新文件将成为当前版本。之前的版本仍会列出，你可以切回。'
              : '关联模型以只读方式显示在新风管旁边，方便你围绕建筑师的大楼进行设计。'}
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => (v === 'autodesk' || v === 'upload') && setTab(v)}>
          {!replacing && sources.revitExport && sources.ifcUpload && (
            <TabsList className="w-full">
              <TabsTrigger value="autodesk" disabled={uploading}>
                <Building2 data-icon="inline-start" />
                从我们 Revit 文件中的关联模型
              </TabsTrigger>
              <TabsTrigger value="upload" disabled={uploading}>
                <FileUp data-icon="inline-start" />
                上传 IFC 文件
              </TabsTrigger>
            </TabsList>
          )}

          {sources.revitExport && (
          <TabsContent value="autodesk" className="pt-2">
            {revitModel ? (
              <div className="flex flex-col gap-3 text-sm">
                <p>
                  这会打开 Revit 中的 <span className="font-medium">{revitModel.name}</span>（只读）并在此处添加它，同时添加它所关联的所有模型（建筑师、结构等），位置与 Revit 中的关联位置一致。Revit 中不会发生任何变化。
                </p>
                <p className="text-muted-foreground">通常需 2–5 分钟。你可以关闭此对话框继续工作，导出会自动完成。</p>
                {onOpenDocsPicker && (
                  <p className="text-muted-foreground">
                    建筑师模型已上传到 Docs 但未在我们的文件中关联？{' '}
                    <Button variant="link" size="sm" className="h-auto p-0" onClick={onOpenDocsPicker} data-testid="link-dialog-open-docs">
                      从 Autodesk Docs 添加…
                    </Button>
                  </p>
                )}
                {autodeskExport && (
                  <Alert variant={autodeskExport.status === 'failed' ? 'destructive' : 'default'}>
                    {exportRunning && <Spinner />}
                    <AlertTitle>{autodeskExport.status === 'failed' ? '上一次导出失败' : '从 Revit 导出'}</AlertTitle>
                    <AlertDescription>{exportStatusLabel(autodeskExport)}</AlertDescription>
                  </Alert>
                )}
              </div>
            ) : (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Building2 />
                  </EmptyMedia>
                  <EmptyTitle>本项目尚未连接 Revit 模型</EmptyTitle>
                  <EmptyDescription>请先在 Autodesk Docs 中连接本项目的 Revit 模型{sources.ifcUpload ? '，或改为上传一个 IFC 文件' : ''}。</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/projects/${projectId}?tab=integrations`}>连接 Revit 模型</Link>
                  </Button>
                </EmptyContent>
              </Empty>
            )}
          </TabsContent>
          )}

          {sources.ifcUpload && (
          <TabsContent value="upload" className="pt-2">
            <FieldGroup>
              <Field data-invalid={problem ? true : undefined}>
                <FieldLabel htmlFor="link-model-file">IFC 文件</FieldLabel>
                <Input
                  id="link-model-file"
                  type="file"
                  accept=".ifc"
                  disabled={uploading}
                  aria-invalid={problem ? true : undefined}
                  onChange={(e) => {
                    const chosen = e.target.files?.[0] ?? null
                    setFile(chosen)
                    setError(null)
                    if (chosen && !label) setLabel(chosen.name.replace(/\.ifc$/i, ''))
                  }}
                />
                {problem ? (
                  <FieldError>{problem}</FieldError>
                ) : (
                  <FieldDescription>
                    {file ? `${formatBytes(file.size)}` : '目前上限 150 MB。若文件包含位置数据，模型将按其定位；否则可在导入后手动对齐。'}
                  </FieldDescription>
                )}
              </Field>
              {!replacing && (
                <>
                  <Field>
                    <FieldLabel htmlFor="link-model-label">模型中的名称</FieldLabel>
                    <Input id="link-model-label" value={label} onChange={(e) => setLabel(e.target.value)} disabled={uploading} maxLength={200} placeholder="例如：建筑师模型，7 月 15 日" />
                  </Field>
                  <LinkedDisciplinesField id="link-model-discipline" value={disciplines} onChange={setDisciplines} set={disciplineSet} disabled={uploading} />
                  <LinkedContributorFields id="link-model-contributor" organization={contributor.organization} contact={contributor.contact} onChange={setContributor} disabled={uploading} />
                </>
              )}
              <Field>
                <FieldLabel htmlFor="link-model-supplier">发送者（可选）</FieldLabel>
                <Input
                  id="link-model-supplier"
                  value={suppliedByName}
                  onChange={(e) => setSuppliedByName(e.target.value)}
                  disabled={uploading}
                  maxLength={200}
                  placeholder="例如：Acme 建筑师事务所，通过邮件"
                />
                <FieldDescription>随此版本保存，任何人都能看到文件来源。</FieldDescription>
              </Field>
              {uploading && (
                <Field>
                  <FieldLabel>正在上传… {Math.round((progress ?? 0) * 100)}%</FieldLabel>
                  <Progress value={(progress ?? 0) * 100} aria-label="上传进度" />
                </Field>
              )}
            </FieldGroup>
          </TabsContent>
          )}
        </Tabs>

        {!canLinkFrom(sources) && (
          <Alert data-testid="link-model-unavailable">
            <AlertTitle>此处无法关联任何模型</AlertTitle>
            <AlertDescription>{linkUnavailableReason(sources, host.capabilities.hostName) ?? '请改用"关联模型"部分中的"从 Autodesk Docs 添加"。'}</AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertTitle>操作失败</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            {uploading ? '取消上传' : '取消'}
          </Button>
          {tab === 'autodesk' && sources.revitExport && revitModel ? (
            <Button onClick={() => void exportFromRevit()} disabled={exporting || exportBlockedReason !== null} title={exportBlockedReason ?? undefined}>
              {exporting && <Spinner data-icon="inline-start" />}
              {exportBlockedReason ?? '导入其关联模型'}
            </Button>
          ) : tab === 'upload' && sources.ifcUpload ? (
            <Button onClick={() => void upload()} disabled={uploading || uploadBlockedReason !== null} title={uploadBlockedReason ?? undefined}>
              {uploading && <Spinner data-icon="inline-start" />}
              {uploading ? '正在上传…' : '上传并关联'}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
