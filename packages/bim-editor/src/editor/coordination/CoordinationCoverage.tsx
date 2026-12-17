import { Alert, AlertDescription, AlertTitle, Button } from '@permitzip/bim-ui'
import { coordinationCoverage, coordinationEvidence } from './review-evidence'
import { ruleTitle, type CoordinationState } from './use-coordination'

type Ready = Extract<CoordinationState, { readonly status: 'ready' }>

function linkedWords(links: ReturnType<typeof coordinationCoverage>['links']): string {
  switch (links.status) {
    case 'not_checked': return '关联模型被当前设置排除。'
    case 'not_read': return `关联模型输入不完整。已读取 ${links.readCount}。${links.reason}`
    case 'not_found': return '未找到本检查的关联模型。'
    case 'read': return `已读取 ${links.readCount} 个关联模型。`
  }
}

export function CoordinationCoverage({ state, current }: {
  readonly state: Ready
  readonly current: { readonly modelId: string; readonly revision: number } | null
}) {
  const coverage = coordinationCoverage(state)
  const stale = current === null || current.modelId !== state.modelId || current.revision !== state.revision
  function download() {
    const receipt = current && coordinationEvidence(state, current)
    if (!receipt) return
    const blob = new Blob([JSON.stringify(receipt, null, 2) + '\n'], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `coordination-rev-${receipt.revision}.json`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <Alert data-testid="coordination-coverage" className="min-w-0 max-w-full overflow-hidden">
      <AlertTitle className="min-w-0">版本 {state.revision} 的检查覆盖范围</AlertTitle>
      <AlertDescription className="flex min-w-0 flex-col items-start gap-2">
        <p>{coverage.rulesAvailable} 条已配置规则可供运行。这并不意味着每个构件都能被检查。</p>
        <p>{linkedWords(coverage.links)}</p>
        {coverage.rulesNotAssessable.length > 0 && (
          <details className="min-w-0 max-w-full">
            <summary>{coverage.rulesNotAssessable.length} 条规则无法运行</summary>
            <ul className="list-disc pl-5">
              {coverage.rulesNotAssessable.map(({ rule, reason }) => <li key={rule}>{ruleTitle(rule)}{reason ? ` — ${reason}` : ''}</li>)}
            </ul>
          </details>
        )}
        {stale && <p role="status">下载前请等待最新版本的检查完成。</p>}
        <Button type="button" size="sm" variant="outline" className="max-w-full whitespace-normal text-left" disabled={stale} onClick={download}>下载检查证据</Button>
      </AlertDescription>
    </Alert>
  )
}
