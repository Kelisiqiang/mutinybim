'use client'

import { TooltipHint } from '../../ui/tooltip'
import { useMemo } from 'react'
import { BookOpen, Focus } from 'lucide-react'
import { coordinationRecordsForSheet, type ModelState } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'

/** Related records belong with sheet properties so they never cover drawing controls or paper. */
export function SheetLinkedRecords({ model, sheetId, onOpen, onFocus }: {
  readonly model: ModelState
  readonly sheetId: string
  readonly onOpen: (section: 'coordination' | 'storybook', id: string) => void
  readonly onFocus: (ids: readonly string[]) => void
}) {
  const links = useMemo(() => coordinationRecordsForSheet(model, sheetId), [model, sheetId])
  if (!links?.total) return null
  const records = [...links.questions, ...links.submittals, ...links.divergences]
  const ids = [...new Set(records.flatMap(record => record.elementIds))]
  const decision = links.determinations[0]
  return (
    <section className="flex flex-col gap-1 border-t pt-3 text-xs" data-testid="sheet-coordination-strip">
      <div className="flex min-h-7 items-center justify-between">
        <h3 className="text-[13px] font-semibold">关联记录</h3>
        {ids.length > 0 && (
          <TooltipHint text={`在 3D 中聚焦来自 ${links.sheetNumber} 的 ${ids.length} 个关联构件`}>
            <Button size="sm" variant="ghost" className="text-xs" onClick={() => onFocus(ids)} data-testid="sheet-link-focus-3d">
              <Focus aria-hidden /> 在 3D 中显示
            </Button>
          </TooltipHint>
        )}
      </div>
      {decision && (
        <TooltipHint text="在图集中打开关联的工程决策">
          <Button size="sm" variant="ghost" className="justify-start gap-2 px-1 text-xs" onClick={() => onOpen(decision.hubSection, decision.id)} data-testid="sheet-link-storybook">
            <BookOpen aria-hidden /> {links.determinations.length} decision{links.determinations.length === 1 ? '' : 's'}
          </Button>
        </TooltipHint>
      )}
      {records.map(record => (
        <TooltipHint key={record.id} text={`${record.numberOrTitle} · ${record.summary}`}>
          <Button
            size="sm"
            variant={record.kind === 'divergence' ? 'destructive' : 'ghost'}
            className="min-w-0 justify-start px-1 text-xs"
            onClick={() => onOpen(record.hubSection, record.id)}
            data-testid={`sheet-link-${record.kind === 'question' ? 'rfi' : record.kind}-${record.id}`}
          >
            <span className="truncate">{record.kind === 'divergence' && '差异 · '}{record.numberOrTitle}</span>
          </Button>
        </TooltipHint>
      ))}
    </section>
  )
}
