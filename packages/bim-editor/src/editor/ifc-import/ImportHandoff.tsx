import { Alert, AlertDescription, AlertTitle, Badge, Button } from '@permitzip/bim-ui'
import type { ImportReportView } from '../../contracts/building-model/ifc-import/contract'
import { HANDOFF_LABELS, ifcHandoffReceipt } from './handoff'

export function ImportHandoff({ report, branchId }: { readonly report: ImportReportView; readonly branchId: string }) {
  const receipt = ifcHandoffReceipt(report, branchId)
  if (!receipt) return null

  function download() {
    if (!receipt) return
    const blob = new Blob([JSON.stringify(receipt, null, 2) + '\n'], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'ifc-proposal-handoff.json'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const nonNative = receipt.classes.filter((row) => row.reference_only > 0 || row.source_unreadable > 0)
  return (
    <Alert>
      <AlertTitle>IFC 提案移交</AlertTitle>
      <AlertDescription className="flex min-w-0 flex-col items-start gap-2">
        <p>共 {receipt.totalSourceObjects.toLocaleString()} 个源对象中 {receipt.reportedObjects.toLocaleString()} 个有此证据。
          {receipt.unlistedObjects > 0 ? '这只是样本，并非完整移交。' : ''}</p>
        <div className="flex flex-wrap gap-1" aria-label="已报告对象结果">
          {(Object.keys(HANDOFF_LABELS) as Array<keyof typeof HANDOFF_LABELS>).map((key) => (
            <Badge variant="outline" key={key}>{HANDOFF_LABELS[key]}: {receipt.counts[key]}</Badge>
          ))}
        </div>
        <p>「可编辑」表示已写入原生记录。仅有列出的检查显示差异。这不证明几何或往返一致性。</p>
        {nonNative.length > 0 && (
          <details>
            <summary>仍然仅链接或不可读的源类别</summary>
            <ul className="list-disc pl-5">
              {nonNative.map((row) => <li key={row.sourceClass}>{row.sourceClass}：{row.reference_only} 个仅引用、{row.source_unreadable} 个不可读</li>)}
            </ul>
          </details>
        )}
        <Button type="button" size="sm" variant="outline" onClick={download}>下载移交回执</Button>
      </AlertDescription>
    </Alert>
  )
}
