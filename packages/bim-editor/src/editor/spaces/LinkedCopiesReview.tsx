'use client'

import { useMemo, useState } from 'react'
import { linkedCopiesOf, linkedCopyReview, unitSystemOf, type Command, type ModelState } from '@permitzip/bim-kernel'
import { Alert, AlertDescription } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { keepMineCommand, updateFromLinkCommand } from '../linked-reference/linked-copies-for-loads'
import { linkedReferenceWords } from '../linked-reference/linked-reference-store'
import { useLinkedReferenceState } from '../linked-reference/use-linked-reference'
import { newElementId } from '../placement'

/**
 * Spaces › Copies from the linked model: the walls and openings copied from
 * the link whose source moved, changed or left it since they were copied.
 * Each is settled on its own: "Update from the link" (one undo) or "Keep
 * mine". Shown only when the model has copies.
 */
export function LinkedCopiesReview({ model, submit, editReason }: { readonly model: ModelState; readonly submit: (command: Command, undoLabel: string) => string | null; readonly editReason: string | null }) {
  const linked = useLinkedReferenceState()
  const [refusal, setRefusal] = useState<string | null>(null)
  const count = useMemo(() => linkedCopiesOf(model.elements).length, [model])
  const review = useMemo(() => (linked.status === 'ready' && count > 0 ? linkedCopyReview(model.elements, linked.index, unitSystemOf(model)) : null), [linked, model, count])
  if (count === 0) return null

  const send = (command: Command | string, label: string) => {
    if (typeof command === 'string') {
      setRefusal(command)
      return
    }
    setRefusal(submit(command, label))
  }

  return (
    <section className="flex flex-col gap-2 border-t pt-2" aria-label="来自关联模型的复制" data-testid="linked-copies-review">
      <h3 className="text-xs font-medium text-muted-foreground">来自关联模型的复制</h3>
      {!review ? (
        <p className="text-xs text-muted-foreground">{linkedReferenceWords(linked) ?? `${count} 个复制；关联模型尚未加载，暂无法核对其是否仍然匹配。`}</p>
      ) : review.rows.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="linked-copies-current">
          全部 {review.current} 个复制均与关联模型匹配{review.notLoaded > 0 ? `（${review.notLoaded} 个来自未在此加载的关联模型）` : ''}。
        </p>
      ) : (
        <ItemGroup>
          {review.rows.map((row) => (
            <Item key={row.elementId} size="sm" variant="outline" data-testid="linked-copy-row" data-status={row.status}>
              <ItemContent>
                <ItemTitle>{row.status === 'gone' ? `${row.kind}（其来源已不存在）` : `${row.kind}（其来源已变更）`}</ItemTitle>
                <ItemDescription>{row.words}</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button size="sm" disabled={editReason !== null} title={editReason ?? (row.status === 'gone' ? '移除此复制，因为关联模型中已不存在' : '使此复制与关联模型的新版本保持一致')} onClick={() => linked.status === 'ready' && send(updateFromLinkCommand(model, linked.index, row, newElementId), `从关联模型更新 ${row.kind}`)} data-testid="linked-copy-update">
                  从关联模型更新
                </Button>
                <Button size="sm" variant="outline" disabled={editReason !== null} title={editReason ?? (row.status === 'gone' ? '保留此复制，停止跟随关联模型' : '保留此复制原样，并将此变更标记为已查看')} onClick={() => linked.status === 'ready' && send(keepMineCommand(linked.index, row), `保留我的 ${row.kind}`)} data-testid="linked-copy-keep">
                  保留我的
                </Button>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      )}
      {refusal ? (
        <Alert variant="destructive" data-testid="linked-copies-refused">
          <AlertDescription>{refusal}</AlertDescription>
        </Alert>
      ) : null}
    </section>
  )
}
