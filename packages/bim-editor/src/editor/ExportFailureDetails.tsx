'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { ChevronDown, ChevronRight, Copy } from 'lucide-react'
import { Button } from '../ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible'
import {
  exportFailureElementLabel,
  exportFailureSupportText,
  type ExportFailureDetailsView,
} from '../contracts/building-model/linked-contract'

interface Props {
  /** What failed, as the card names it ("Sample Warehouse · from Autodesk Docs"). */
  title: string
  jobId: string
  error: string | null
  details: ExportFailureDetailsView
}

/** The exact reason behind a failed export, from Autodesk's job report, under the plain-language line. */
export function ExportFailureDetails({ title, jobId, error, details }: Props) {
  const [open, setOpen] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(exportFailureSupportText({ title, jobId, error }, details))
      toast.success('已复制故障详情供支持使用。')
    } catch (err) {
      console.error('[ExportFailureDetails] copy failed', err)
      toast.error('无法复制到剪贴板。请手动选择详情并复制。')
    }
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="mt-1" data-testid="export-failure-details">
      <div className="flex flex-wrap items-center gap-1">
        <CollapsibleTrigger asChild>
          <Button size="sm" variant="ghost" className="h-7 px-1" data-testid="export-failure-details-toggle">
            {open ? <ChevronDown data-icon="inline-start" /> : <ChevronRight data-icon="inline-start" />}
            {open ? '隐藏详情' : '显示详情'}
          </Button>
        </CollapsibleTrigger>
        <Button size="sm" variant="ghost" className="h-7 px-1" onClick={() => void copy()} data-testid="export-failure-copy">
          <Copy data-icon="inline-start" />
          复制供支持
        </Button>
      </div>
      <CollapsibleContent className="flex flex-col gap-1 break-words pt-1" data-testid="export-failure-details-body">
        {!details.recorded && (
          <span>Autodesk 的报告未留存（运行早于报告存储）。请重试以留存一份。</span>
        )}
        {details.recorded && (
          <>
            {details.exception && (
              <span data-testid="export-failure-exception">
                <span className="font-medium">Revit 报告内容：</span> {details.exception}
              </span>
            )}
            {details.crash && <span data-testid="export-failure-crash">{details.crash}</span>}
            {!details.exception && !details.crash && (
              <span>Autodesk 的报告未说明此故障的异常。请复制详情供支持。</span>
            )}
            {details.step && (
              <span>
                <span className="font-medium">步骤：</span> {details.step}
              </span>
            )}
            {details.elements.length > 0 && (
              <span className="flex flex-col" data-testid="export-failure-elements">
                <span className="font-medium">Revit 点名的构件：</span>
                {details.elements.map((e) => (
                  <span key={e.id}>{exportFailureElementLabel(e)}</span>
                ))}
              </span>
            )}
            {details.skippedElements.length > 0 && (
              <span className="flex flex-col" data-testid="export-failure-skipped">
                <span className="font-medium">为完成导出而省略的：</span>
                {details.skippedElements.map((e) => (
                  <span key={e.id}>{exportFailureElementLabel(e)}</span>
                ))}
              </span>
            )}
            {!details.reportFetched && (
              <span>无法下载 Autodesk 的报告：{details.reportError ?? '未说明原因'}。</span>
            )}
            {details.attempts.length > 1 && (
              <span className="flex flex-col" data-testid="export-failure-attempts">
                <span className="font-medium">尝试次数：</span>
                {details.attempts.map((a) => (
                  <span key={`${a.attempt}-${a.autodeskJobId}`}>
                    {a.attempt}. {a.outcome === 'revit_crashed' ? 'Revit 崩溃' : a.outcome === 'succeeded' ? '已完成' : '失败'}
                    {a.headline ? ` — ${a.headline}` : ''}（Autodesk 任务 {a.autodeskJobId}）
                  </span>
                ))}
              </span>
            )}
            <span className="text-muted-foreground" data-testid="export-failure-job-id">
              Autodesk 任务 {details.autodeskJobId ?? '未知'}
              {details.autodeskStatus ? ` · ${details.autodeskStatus}` : ''}
              {details.engineYear ? ` · Revit ${details.engineYear}` : ''}
            </span>
          </>
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}
