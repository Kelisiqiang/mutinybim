'use client'

import { useCallback, useEffect, useState } from 'react'
import { Download, FileBox, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Spinner } from '../../ui/spinner'
import type { IfcExportView } from '../../contracts/building-model/ifc-export-contract'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { fetchIfcExportsFrom, ifcExportDownloadUrlFrom, startIfcExportFrom } from './ifc-export-client'
import { ifcExportUnavailableReason } from '../host-capability-reasons'

/**
 * Building Model › Sheets › Issue › Export IFC. Writes the last saved model
 * as an IFC 4.3 file (spaces, zones, systems, circuits, equipment with its
 * parameters; planned equipment without a body) and lists this project's
 * exports with their state: exporting, ready to download, or failed with
 * the reason and Retry.
 */

const STATUS_WORDS: Readonly<Record<IfcExportView['status'], string>> = { exporting: '导出中', ready: '就绪', failed: '失败' }

function sizeWords(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function whenWords(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString()
}

function summary(e: IfcExportView): string {
  const parts = [e.revision !== null ? `Rev ${e.revision}` : null, e.byName, whenWords(e.startedAt)]
  const c = e.counts
  if (c) parts.push(`${c.spaces} 个空间、${c.systems} 个系统、${c.elements} 个构件（${c.planned} 个已计划）`)
  return parts.filter((p): p is string => !!p).join(' · ')
}

export function IfcExportDialog({ projectId, modelId, pendingEdits, onClose }: {
  projectId: string
  /** Null when no model server serves this project. */
  modelId: string | null
  /** Edits not saved yet: the export writes the last saved revision. */
  pendingEdits: number
  onClose: () => void
}) {
  const host = useEditorHost()
  const ifcExport = host.data.ifcExport
  // Where the host has no IFC export the ribbon shows Export IFC disabled; a request that still arrives says why and asks nothing.
  const unavailable = ifcExportUnavailableReason(host.data, host.capabilities)
  const [exports, setExports] = useState<IfcExportView[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [downloading, setDownloading] = useState<string | null>(null)

  const fetchList = useCallback(
    () =>
      fetchIfcExportsFrom(ifcExport, projectId).then(
        (list) => ({ list, error: null }),
        (err: unknown) => {
          console.error('[IfcExportDialog] loading exports failed', err)
          return { list: null, error: err instanceof Error ? err.message : '无法加载此项目的 IFC 导出，请重试。' }
        },
      ),
    [ifcExport, projectId],
  )

  const load = async () => {
    setLoadError(null)
    const got = await fetchList()
    if (got.list) setExports(got.list)
    setLoadError(got.error)
  }

  useEffect(() => {
    if (unavailable) return
    let live = true
    void fetchList().then((got) => {
      if (!live) return
      if (got.list) setExports(got.list)
      setLoadError(got.error)
    })
    return () => {
      live = false
    }
  }, [fetchList, unavailable])

  const run = async () => {
    if (!modelId) return
    setRunning(true)
    try {
      const done = await startIfcExportFrom(ifcExport, projectId, modelId)
      setExports((list) => [done, ...(list ?? []).filter((e) => e.jobId !== done.jobId)])
      if (done.status === 'ready') toast.success(`IFC 文件已就绪${done.file ? `：${done.file.name}` : ''}。`)
      else toast.error(done.error ?? 'IFC 导出未完成。')
    } catch (err) {
      console.error('[IfcExportDialog] export failed', err)
      toast.error(err instanceof Error ? err.message : 'IFC 导出无法启动，请重试。')
      await load()
    } finally {
      setRunning(false)
    }
  }

  const download = async (e: IfcExportView) => {
    if (!e.file) return
    setDownloading(e.jobId)
    try {
      window.open(await ifcExportDownloadUrlFrom(ifcExport, projectId, e.file.artifactId), '_blank', 'noopener,noreferrer')
    } catch (err) {
      console.error('[IfcExportDialog] download link failed', err)
      toast.error(err instanceof Error ? err.message : '无法生成下载链接，请重试。')
    } finally {
      setDownloading(null)
    }
  }

  const exportDisabled = unavailable ?? (!modelId ? '此项目的模型服务器未连接，因此没有可导出的已保存模型。请重新加载，或联系管理员接入。' : running ? '正在导出。' : null)
  const anyRunning = running || (exports ?? []).some((e) => e.status === 'exporting')

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl" data-testid="ifc-export-dialog">
        <DialogHeader>
          <DialogTitle>导出 IFC</DialogTitle>
          <DialogDescription>
            最后保存模型的 IFC 4.3 文件，供 Revit、Navisworks 与承包商使用：楼层、空间、区域、系统与回路，以及带有各自参数的每个构件。已计划设备仅列出而无实体。重新导出会保留每个构件的 IFC id。
          </DialogDescription>
        </DialogHeader>
        {pendingEdits > 0 && <p className="text-xs text-muted-foreground">您的 {pendingEdits} 项修改尚未保存；导出按最后保存的模型写入。</p>}
        {loadError && (
          <Alert variant="destructive">
            <AlertTitle>无法加载导出列表</AlertTitle>
            <AlertDescription className="flex flex-col gap-2">
              {loadError}
              <Button variant="outline" size="sm" className="self-start" onClick={() => void load()}>
                <RotateCcw data-icon="inline-start" />
                重试
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {unavailable ? null : exports === null && !loadError ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner />
            正在加载导出…
          </div>
        ) : exports && exports.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileBox />
              </EmptyMedia>
              <EmptyTitle>尚无 IFC 导出</EmptyTitle>
              <EmptyDescription>导出 IFC 会写入第一个；此处保留供项目所有人使用。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : exports ? (
          <ItemGroup className="max-h-80 overflow-y-auto" data-testid="ifc-export-list">
            {exports.map((e) => (
              <Item key={e.jobId} variant="outline" size="sm" data-testid="ifc-export-row" data-status={e.status}>
                <ItemContent>
                  <ItemTitle>
                    {e.file?.name ?? (e.status === 'exporting' ? '正在写入文件…' : '无文件')}
                    <Badge variant={e.status === 'failed' ? 'destructive' : e.status === 'ready' ? 'secondary' : 'outline'}>{STATUS_WORDS[e.status]}</Badge>
                  </ItemTitle>
                  <ItemDescription>{e.status === 'failed' ? e.error : `${summary(e)}${e.file ? ` · ${sizeWords(e.file.bytes)}` : ''}${e.warnings > 0 ? ` · ${e.warnings} 项已按通用或调整后写入` : ''}`}</ItemDescription>
                  {e.status === 'ready' && e.workspace && (
                    <ItemDescription data-testid="ifc-export-files-status">
                      {e.workspace.status === 'filed' ? `已同步到项目「文件 › ${e.workspace.folder}」，名称为 ${e.workspace.name}` : `未添加到项目「文件」：${e.workspace.reason}。请在此下载。`}
                    </ItemDescription>
                  )}
                </ItemContent>
                <ItemActions>
                  {e.status === 'exporting' && <Spinner />}
                  {e.status === 'ready' && e.file && (
                    <Button variant="outline" size="sm" onClick={() => void download(e)} disabled={downloading !== null} data-testid="ifc-export-download">
                      {downloading === e.jobId ? <Spinner data-icon="inline-start" /> : <Download data-icon="inline-start" />}
                      下载
                    </Button>
                  )}
                  {e.status === 'failed' && (
                    <Button variant="outline" size="sm" onClick={() => void run()} disabled={exportDisabled !== null || anyRunning} title={exportDisabled ?? (anyRunning ? '正在导出。' : undefined)} data-testid="ifc-export-retry">
                      <RotateCcw data-icon="inline-start" />
                      重试
                    </Button>
                  )}
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        ) : null}
        {exportDisabled && !running && <p className="text-xs text-muted-foreground">{exportDisabled}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            关闭
          </Button>
          <Button onClick={() => void run()} disabled={exportDisabled !== null || anyRunning} data-testid="ifc-export-start">
            {running ? <Spinner data-icon="inline-start" /> : <FileBox data-icon="inline-start" />}
            {running ? '导出中…' : '导出 IFC'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
